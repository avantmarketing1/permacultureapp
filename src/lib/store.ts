"use client";

import { create } from "zustand";
import { persist, createJSONStorage, type StateStorage } from "zustand/middleware";
import { get as idbGet, set as idbSet, del as idbDel } from "idb-keyval";
import type { CollectionKey, Collections, FarmSettings, ItemOf, Plant } from "./types";
import { PLANTS } from "./plants";
import { ANIMAL_CATALOG, type AnimalBreed } from "./animal-catalog";
import { uid, nowISO } from "./utils";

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
  theme: "light" | "dark" | "system";
  hydrated: boolean;
  setHydrated: () => void;
  setTheme: (t: FarmState["theme"]) => void;
  updateSettings: (patch: Partial<FarmSettings>) => void;
  add: <K extends CollectionKey>(key: K, item: NewItem<K>) => ItemOf<K>;
  update: <K extends CollectionKey>(key: K, id: string, patch: Partial<ItemOf<K>>) => void;
  remove: <K extends CollectionKey>(key: K, id: string) => void;
  replaceAll: (data: Partial<Collections> & { settings?: FarmSettings }) => void;
  reset: () => void;
}

export const useFarm = create<FarmState>()(
  persist(
    (set) => ({
      ...EMPTY_COLLECTIONS,
      settings: DEFAULT_SETTINGS,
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
      updateSettings: (patch) => set((s) => ({ settings: { ...s.settings, ...patch } })),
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
      replaceAll: (data) => set((s) => ({ ...s, ...EMPTY_COLLECTIONS, ...data, settings: data.settings ?? s.settings })),
      reset: () => set({ ...EMPTY_COLLECTIONS, settings: DEFAULT_SETTINGS }),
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
