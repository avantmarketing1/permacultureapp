"use client";

import { create } from "zustand";
import { persist, createJSONStorage, type StateStorage } from "zustand/middleware";
import { get as idbGet, set as idbSet, del as idbDel } from "idb-keyval";
import type { CollectionKey, Collections, FarmScenario, FarmSettings, ItemOf, Plant, Task, TaskStatus } from "./types";
import { PLANTS } from "./plants";
import { ANIMAL_CATALOG, type AnimalBreed } from "./animal-catalog";
import { todayISO, uid, nowISO } from "./utils";

const SHARED_PROP_KEY = "ftf_shared_property";

function persistSharedProperty(settings: FarmSettings) {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(
      SHARED_PROP_KEY,
      JSON.stringify({
        name: settings.name,
        address: settings.address,
        lotDp: settings.lotDp ?? "",
        lat: settings.lat,
        lng: settings.lng,
        areaHa: settings.areaHa,
        updatedAt: nowISO(),
      }),
    );
  } catch {
    /* ignore */
  }
}

function extractCollections(state: Collections): Collections {
  return {
    features: state.features,
    guilds: state.guilds,
    plantings: state.plantings,
    tasks: state.tasks,
    harvests: state.harvests,
    animals: state.animals,
    animalLogs: state.animalLogs,
    water: state.water,
    soilTests: state.soilTests,
    compost: state.compost,
    seeds: state.seeds,
    journal: state.journal,
    customPlants: state.customPlants,
    customAnimalBreeds: state.customAnimalBreeds,
    chat: state.chat,
  };
}

function nextDueForRecurrence(baseDue: string | undefined, rec: Task["recurrence"]): string {
  const base = baseDue && /^\d{4}-\d{2}-\d{2}$/.test(baseDue) ? new Date(`${baseDue}T12:00:00`) : new Date();
  const today = new Date();
  const start = base.getTime() > today.getTime() ? base : today;
  const d = new Date(start);
  if (rec === "daily") d.setDate(d.getDate() + 1);
  else if (rec === "weekly") d.setDate(d.getDate() + 7);
  else if (rec === "fortnightly") d.setDate(d.getDate() + 14);
  else if (rec === "monthly") d.setMonth(d.getMonth() + 1);
  else if (rec === "yearly") d.setFullYear(d.getFullYear() + 1);
  return d.toISOString().slice(0, 10);
}

const idbStorage: StateStorage = {
  getItem: async (name) => (await idbGet<string>(name)) ?? null,
  setItem: async (name, value) => idbSet(name, value),
  removeItem: async (name) => idbDel(name),
};

export const DEFAULT_SETTINGS: FarmSettings = {
  name: "My Farm",
  owner: "",
  lat: -28.65,
  lng: 153.56,
  address: "",
  climate: "subtropical",
  areaHa: 2,
  onboarded: false,
  currency: "AUD",
};

export const EMPTY_COLLECTIONS: Collections = {
  features: [],
  guilds: [],
  plantings: [],
  tasks: [],
  harvests: [],
  animals: [],
  animalLogs: [],
  water: [],
  soilTests: [],
  compost: [],
  seeds: [],
  journal: [],
  customPlants: [],
  customAnimalBreeds: [],
  chat: [],
};

type NewItem<K extends CollectionKey> = Omit<ItemOf<K>, "id"> & { id?: string };

interface FarmState extends Collections {
  settings: FarmSettings;
  scenarios: FarmScenario[];
  activeScenarioId: string;
  theme: "light" | "dark" | "system";
  hydrated: boolean;
  setHydrated: () => void;
  setTheme: (t: FarmState["theme"]) => void;
  updateSettings: (patch: Partial<FarmSettings>) => void;
  add: <K extends CollectionKey>(key: K, item: NewItem<K>) => ItemOf<K>;
  update: <K extends CollectionKey>(key: K, id: string, patch: Partial<ItemOf<K>>) => void;
  remove: <K extends CollectionKey>(key: K, id: string) => void;
  setTaskStatus: (id: string, status: TaskStatus) => { spawned?: Task };
  createScenario: (name: string, mode: "duplicate" | "blank") => FarmScenario;
  switchScenario: (id: string) => void;
  renameScenario: (id: string, name: string) => void;
  deleteScenario: (id: string) => void;
  replaceAll: (
    data: Partial<Collections> & {
      settings?: FarmSettings;
      scenarios?: FarmScenario[];
      activeScenarioId?: string;
    },
  ) => void;
  reset: () => void;
}

export const useFarm = create<FarmState>()(
  persist(
    (set) => ({
      ...EMPTY_COLLECTIONS,
      settings: DEFAULT_SETTINGS,
      scenarios: [],
      activeScenarioId: "default",
      theme: "dark",
      hydrated: false,
      setHydrated: () => set({ hydrated: true }),
      setTheme: (theme) => {
        if (typeof window !== "undefined") {
          try {
            if (theme === "dark" || theme === "light") {
              window.localStorage.setItem("ftf_theme", theme);
            } else {
              window.localStorage.removeItem("ftf_theme");
            }
          } catch {
            /* ignore storage errors */
          }
        }
        set({ theme });
      },
      updateSettings: (patch) =>
        set((s) => {
          const nextSettings = { ...s.settings, ...patch };
          persistSharedProperty(nextSettings);
          return { settings: nextSettings };
        }),
      add: (key, item) => {
        const full = { ...item, id: item.id ?? uid() } as ItemOf<typeof key>;
        set((s) => ({ [key]: [full, ...(s[key] as unknown[])] }) as Partial<FarmState>);
        return full;
      },
      update: (key, id, patch) =>
        set(
          (s) =>
            ({
              [key]: (s[key] as { id: string }[]).map((x) => (x.id === id ? { ...x, ...patch } : x)),
            }) as Partial<FarmState>,
        ),
      remove: (key, id) =>
        set(
          (s) =>
            ({
              [key]: (s[key] as { id: string }[]).filter((x) => x.id !== id),
            }) as Partial<FarmState>,
        ),
      setTaskStatus: (id, status) => {
        let spawned: Task | undefined;
        set((s) => {
          const target = s.tasks.find((t) => t.id === id);
          if (!target) return s;
          const wasDone = target.status === "done";
          const updatedTasks = s.tasks.map((t) =>
            t.id === id ? { ...t, status, completedAt: status === "done" ? todayISO() : undefined } : t,
          );
          if (status === "done" && !wasDone && target.recurrence && target.recurrence !== "none") {
            const nextDue = nextDueForRecurrence(target.due, target.recurrence);
            spawned = {
              ...target,
              id: uid(),
              status: "todo",
              due: nextDue,
              createdAt: todayISO(),
              completedAt: undefined,
            };
            return { tasks: [spawned, ...updatedTasks] };
          }
          return { tasks: updatedTasks };
        });
        return { spawned };
      },
      createScenario: (name, mode) => {
        const label = name.trim() || "New Design Scenario";
        let created!: FarmScenario;
        set((s) => {
          const now = nowISO();
          const currentSnapshot: FarmScenario = {
            id: s.activeScenarioId || "default",
            name:
              s.scenarios.find((sc) => sc.id === (s.activeScenarioId || "default"))?.name ||
              s.settings.name ||
              "Current Property",
            updatedAt: now,
            settings: s.settings,
            data: extractCollections(s),
          };
          const others = s.scenarios.filter((sc) => sc.id !== currentSnapshot.id);
          const nextId = uid();
          const nextData = mode === "duplicate" ? structuredClone(extractCollections(s)) : structuredClone(EMPTY_COLLECTIONS);
          const nextSettings: FarmSettings =
            mode === "duplicate"
              ? { ...s.settings, name: label }
              : { ...DEFAULT_SETTINGS, owner: s.settings.owner, lat: s.settings.lat, lng: s.settings.lng, address: s.settings.address, climate: s.settings.climate, currency: s.settings.currency, onboarded: true, name: label };
          created = {
            id: nextId,
            name: label,
            updatedAt: now,
            settings: nextSettings,
            data: nextData,
          };
          return {
            ...nextData,
            settings: nextSettings,
            activeScenarioId: nextId,
            scenarios: [created, currentSnapshot, ...others],
          };
        });
        return created;
      },
      switchScenario: (id) =>
        set((s) => {
          if (id === s.activeScenarioId) return s;
          const target = s.scenarios.find((sc) => sc.id === id);
          if (!target) return s;
          const now = nowISO();
          const currentId = s.activeScenarioId || "default";
          const currentName =
            s.scenarios.find((sc) => sc.id === currentId)?.name || s.settings.name || "Current Property";
          const savedCurrent: FarmScenario = {
            id: currentId,
            name: currentName,
            updatedAt: now,
            settings: s.settings,
            data: extractCollections(s),
          };
          const nextScenarios = s.scenarios.map((sc) => (sc.id === currentId ? savedCurrent : sc));
          if (!nextScenarios.some((sc) => sc.id === currentId)) {
            nextScenarios.push(savedCurrent);
          }
          persistSharedProperty(target.settings);
          return {
            ...EMPTY_COLLECTIONS,
            ...target.data,
            settings: target.settings,
            activeScenarioId: target.id,
            scenarios: nextScenarios,
          };
        }),
      renameScenario: (id, name) =>
        set((s) => {
          const clean = name.trim();
          if (!clean) return s;
          const nextScenarios = s.scenarios.map((sc) =>
            sc.id === id ? { ...sc, name: clean, settings: { ...sc.settings, name: clean }, updatedAt: nowISO() } : sc,
          );
          if (id === s.activeScenarioId) {
            return { scenarios: nextScenarios, settings: { ...s.settings, name: clean } };
          }
          return { scenarios: nextScenarios };
        }),
      deleteScenario: (id) =>
        set((s) => {
          const remaining = s.scenarios.filter((sc) => sc.id !== id);
          if (id !== s.activeScenarioId) return { scenarios: remaining };
          const fallback = remaining[0];
          if (!fallback) return { scenarios: [], activeScenarioId: "default" };
          return {
            ...EMPTY_COLLECTIONS,
            ...fallback.data,
            settings: fallback.settings,
            activeScenarioId: fallback.id,
            scenarios: remaining,
          };
        }),
      replaceAll: (data) =>
        set((s) => ({
          ...s,
          ...EMPTY_COLLECTIONS,
          ...data,
          settings: data.settings
            ? {
                ...data.settings,
                boundaryRings:
                  data.settings.boundaryRings && data.settings.boundaryRings.length > 0
                    ? data.settings.boundaryRings
                    : data.settings.lotDp && data.settings.lotDp === s.settings.lotDp
                      ? s.settings.boundaryRings
                      : data.settings.boundaryRings,
                mappedCreeks:
                  data.settings.mappedCreeks && data.settings.mappedCreeks.length > 0
                    ? data.settings.mappedCreeks
                    : data.settings.lotDp && data.settings.lotDp === s.settings.lotDp
                      ? s.settings.mappedCreeks
                      : data.settings.mappedCreeks,
              }
            : s.settings,
          scenarios: data.scenarios ?? s.scenarios,
          activeScenarioId: data.activeScenarioId ?? s.activeScenarioId,
        })),
      reset: () => set({ ...EMPTY_COLLECTIONS, settings: DEFAULT_SETTINGS, scenarios: [], activeScenarioId: "default" }),
    }),
    {
      name: "canopy-farm-v1",
      storage: createJSONStorage(() => idbStorage),
      partialize: ({ hydrated: _h, setHydrated: _s, ...rest }) => {
        void _h;
        void _s;
        return Object.fromEntries(Object.entries(rest).filter(([, v]) => typeof v !== "function"));
      },
      onRehydrateStorage: () => (state) => state?.setHydrated(),
    },
  ),
);

/** All plants: built-in library + user-defined. */
export function useAllPlants(): Plant[] {
  const custom = useFarm((s) => s.customPlants) ?? [];
  return custom.length ? [...PLANTS, ...custom] : PLANTS;
}

/** All animal breeds: built-in library + user-defined. */
export function useAllAnimalBreeds(): AnimalBreed[] {
  const custom = useFarm((s) => s.customAnimalBreeds) ?? [];
  return custom.length ? [...ANIMAL_CATALOG, ...custom] : ANIMAL_CATALOG;
}

export function usePlantLookup() {
  const all = useAllPlants();
  const map = new Map(all.map((p) => [p.id, p]));
  return (id?: string) => (id ? map.get(id) : undefined);
}

export const stamp = () => nowISO();
