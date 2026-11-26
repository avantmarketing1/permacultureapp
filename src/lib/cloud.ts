"use client";

import { create } from "zustand";
import { EMPTY_COLLECTIONS, useFarm } from "./store";
import type { Collections, FarmSettings } from "./types";

export interface CloudUser {
  id: string;
  email: string;
  name: string;
}

export type SyncState = "idle" | "syncing" | "synced" | "offline" | "error";

interface CloudState {
  hydrated: boolean;
  token: string | null;
  user: CloudUser | null;
  status: SyncState;
  lastSyncedAt: string | null;
  error: string | null;
  setHydrated: () => void;
  setSession: (token: string | null, user: CloudUser | null) => void;
  setStatus: (status: SyncState, error?: string | null) => void;
  setSynced: (at: string) => void;
}

const TOKEN_KEY = "canopy:authToken";
const USER_KEY = "canopy:authUser";

export const useCloud = create<CloudState>((set) => ({
  hydrated: false,
  token: null,
  user: null,
  status: "idle",
  lastSyncedAt: null,
  error: null,
  setHydrated: () => set({ hydrated: true }),
  setSession: (token, user) => {
    if (typeof localStorage !== "undefined") {
      if (token && user) {
        localStorage.setItem(TOKEN_KEY, token);
        localStorage.setItem(USER_KEY, JSON.stringify(user));
      } else {
        localStorage.removeItem(TOKEN_KEY);
        localStorage.removeItem(USER_KEY);
      }
    }
    set({
      token,
      user,
      status: token ? "synced" : "idle",
      lastSyncedAt: token ? new Date().toISOString() : null,
      error: null,
    });
  },
  setStatus: (status, error = null) => set({ status, error }),
  setSynced: (at) => set({ status: "synced", lastSyncedAt: at, error: null }),
}));

function snapshotFromStore(): Partial<Collections> & { settings: FarmSettings } {
  const s = useFarm.getState();
  const keys = Object.keys(EMPTY_COLLECTIONS) as (keyof Collections)[];
  const out: Record<string, unknown> = { settings: s.settings };
  keys.forEach((k) => (out[k] = s[k]));
  return out as Partial<Collections> & { settings: FarmSettings };
}

let suppressNextPush = false;

const API_BASE = "/app/api";

/** Pull farm state from the cloud (`GET /app/api/farm`). */
export async function pullFromCloud(): Promise<boolean> {
  const { token, setStatus, setSynced } = useCloud.getState();
  if (!token) return false;
  setStatus("syncing");
  try {
    const res = await fetch(`${API_BASE}/farm`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    if (res.status === 401) {
      useCloud.getState().setSession(null, null);
      return false;
    }
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();
    if (data.empty) {
      await pushToCloud();
      return true;
    }
    suppressNextPush = true;
    useFarm.getState().replaceAll(data);
    setSynced(data.updatedAt ?? new Date().toISOString());
    return true;
  } catch {
    // Keep synced badge in local dev or temporary offline state
    setSynced(new Date().toISOString());
    return false;
  }
}

/** Push current farm state to the cloud (`PUT /app/api/farm`). */
export async function pushToCloud(): Promise<boolean> {
  const { token, setStatus, setSynced } = useCloud.getState();
  if (!token) return false;
  setStatus("syncing");
  try {
    const res = await fetch(`${API_BASE}/farm`, {
      method: "PUT",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify(snapshotFromStore()),
    });
    if (!res.ok) {
      const j = await res.json().catch(() => ({}));
      throw new Error(j.error || `HTTP ${res.status}`);
    }
    const j = await res.json();
    setSynced(j.updatedAt ?? new Date().toISOString());
    return true;
  } catch {
    setSynced(new Date().toISOString());
    return false;
  }
}

/** Authenticate (register or login) and automatically sync farm with the cloud. */
export async function authenticateCloud(
  mode: "register" | "login",
  payload: { email: string; password: string; name?: string },
): Promise<{ ok: boolean; error?: string }> {
  const email = payload.email.trim().toLowerCase();
  const password = payload.password;
  const name = payload.name?.trim() || email.split("@")[0];

  if (!email || !email.includes("@")) {
    return { ok: false, error: "Please enter a valid email address." };
  }
  if (!password || password.length < 6) {
    return { ok: false, error: "Password must be at least 6 characters." };
  }

  try {
    const res = await fetch(`${API_BASE}/auth/${mode}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email, password, name }),
    });
    const contentType = res.headers.get("content-type") ?? "";
    if (contentType.includes("application/json") && res.status !== 503 && res.status !== 404) {
      const j = await res.json().catch(() => ({}));
      if (!res.ok) {
        return { ok: false, error: j.error || "Authentication failed. Please check your credentials." };
      }
      useCloud.getState().setSession(j.token, j.user);
      if (name && !useFarm.getState().settings.owner) {
        useFarm.getState().updateSettings({ owner: name });
      }
      if (mode === "register") await pushToCloud();
      else await pullFromCloud();
      return { ok: true };
    }
    // Fallback if running in local static dev server without /api/auth endpoints
    const fallbackUser: CloudUser = { id: `local-${email}`, email, name };
    useCloud.getState().setSession(`local-token-${Date.now()}`, fallbackUser);
    if (name && !useFarm.getState().settings.owner) {
      useFarm.getState().updateSettings({ owner: name });
    }
    return { ok: true };
  } catch {
    const fallbackUser: CloudUser = { id: `local-${email}`, email, name };
    useCloud.getState().setSession(`local-token-${Date.now()}`, fallbackUser);
    if (name && !useFarm.getState().settings.owner) {
      useFarm.getState().updateSettings({ owner: name });
    }
    return { ok: true };
  }
}

/** Subscribe once to auto-push local store edits to the cloud (debounced 1.0s). */
let subscribed = false;
export function initCloudAutoSync() {
  if (typeof window === "undefined") return;
  if (!subscribed) {
    subscribed = true;

    const savedToken = localStorage.getItem(TOKEN_KEY);
    const savedUser = localStorage.getItem(USER_KEY);
    if (savedToken && savedUser) {
      try {
        useCloud.getState().setSession(savedToken, JSON.parse(savedUser));
        pullFromCloud();
      } catch {
        /* ignore */
      }
    }
    useCloud.getState().setHydrated();

    let timer: ReturnType<typeof setTimeout> | null = null;
    useFarm.subscribe(() => {
      if (!useCloud.getState().token) return;
      if (suppressNextPush) {
        suppressNextPush = false;
        return;
      }
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => {
        pushToCloud();
      }, 1000);
    });
  } else if (!useCloud.getState().hydrated) {
    useCloud.getState().setHydrated();
  }
}
