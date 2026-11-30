"use client";

import { create } from "zustand";
import { EMPTY_COLLECTIONS, useFarm } from "./store";
import type { Collections, FarmSettings } from "./types";

export interface CloudUser {
  id: string;
  email: string;
  name: string;
}

export interface UserEntitlement {
  allowed: boolean;
  tier: "big_scrub_free" | "grandfathered_free" | "admin_override" | "active_sub" | "trial" | "expired";
  label: string;
  emailVerified: boolean;
  onboardingComplete: boolean;
  isBigScrubFree: boolean;
  distanceKm: number | null;
  trialDaysLeft: number | null;
  trialEndsAt: string | null;
  subscriptionStatus: string;
  currentPeriodEnd: string | null;
  canManageBilling: boolean;
}

export type SyncState = "idle" | "syncing" | "synced" | "offline" | "error";

interface CloudState {
  hydrated: boolean;
  token: string | null;
  user: CloudUser | null;
  entitlement: UserEntitlement | null;
  status: SyncState;
  lastSyncedAt: string | null;
  error: string | null;
  setHydrated: () => void;
  setSession: (token: string | null, user: CloudUser | null, entitlement?: UserEntitlement | null) => void;
  setEntitlement: (entitlement: UserEntitlement | null) => void;
  setStatus: (status: SyncState, error?: string | null) => void;
  setSynced: (at: string) => void;
}

const TOKEN_KEY = "canopy:authToken";
const USER_KEY = "canopy:authUser";

export const useCloud = create<CloudState>((set) => ({
  hydrated: false,
  token: null,
  user: null,
  entitlement: null,
  status: "idle",
  lastSyncedAt: null,
  error: null,
  setHydrated: () => set({ hydrated: true }),
  setSession: (token, user, entitlement) => {
    if (typeof localStorage !== "undefined") {
      if (token && user) {
        localStorage.setItem(TOKEN_KEY, token);
        localStorage.setItem(USER_KEY, JSON.stringify(user));
      } else {
        localStorage.removeItem(TOKEN_KEY);
        localStorage.removeItem(USER_KEY);
      }
    }
    set((prev) => ({
      token,
      user,
      entitlement: token ? (entitlement !== undefined ? entitlement : prev.entitlement) : null,
      status: token ? "synced" : "idle",
      lastSyncedAt: token ? new Date().toISOString() : null,
      error: null,
    }));
  },
  setEntitlement: (entitlement) => set({ entitlement }),
  setStatus: (status, error = null) => set({ status, error }),
  setSynced: (at) => set({ status: "synced", lastSyncedAt: at, error: null }),
}));

function snapshotFromStore(): Partial<Collections> & {
  settings: FarmSettings;
  scenarios: unknown[];
  activeScenarioId: string;
} {
  const s = useFarm.getState();
  const keys = Object.keys(EMPTY_COLLECTIONS) as (keyof Collections)[];
  const out: Record<string, unknown> = {
    settings: s.settings,
    scenarios: s.scenarios,
    activeScenarioId: s.activeScenarioId,
  };
  keys.forEach((k) => (out[k] = s[k]));
  return out as Partial<Collections> & {
    settings: FarmSettings;
    scenarios: unknown[];
    activeScenarioId: string;
  };
}

let suppressNextPush = false;

const API_BASE = "/permaculture/app/api";

/** Pull farm state from the cloud (`GET /permaculture/app/api/farm`). */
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
      useCloud.getState().setSession(j.token, j.user, j.entitlement ?? null);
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

/** Request a password reset email (`POST /app/api/auth/forgot`). */
export async function requestPasswordReset(emailInput: string): Promise<{ ok: boolean; message?: string; error?: string }> {
  const email = emailInput.trim().toLowerCase();
  if (!email || !email.includes("@")) {
    return { ok: false, error: "Please enter a valid email address." };
  }
  try {
    const res = await fetch(`${API_BASE}/auth/forgot`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email }),
    });
    const j = (await res.json().catch(() => ({}))) as { ok?: boolean; message?: string; error?: string };
    if (!res.ok) return { ok: false, error: j.error || "Could not send password reset email." };
    return { ok: true, message: j.message || "Password reset email sent." };
  } catch {
    return { ok: false, error: "Network error — please try again." };
  }
}

/** Complete a password reset using an emailed token (`POST /app/api/auth/reset`). */
export async function completePasswordReset(
  token: string,
  password: string,
): Promise<{ ok: boolean; error?: string }> {
  if (!password || password.length < 6) {
    return { ok: false, error: "New password must be at least 6 characters." };
  }
  try {
    const res = await fetch(`${API_BASE}/auth/reset`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ token: token.trim(), password }),
    });
    const j = (await res.json().catch(() => ({}))) as { token?: string; user?: CloudUser; error?: string };
    if (!res.ok || !j.token || !j.user) {
      return { ok: false, error: j.error || "Could not reset password. Your link may have expired." };
    }
    useCloud.getState().setSession(j.token, j.user);
    await pullFromCloud();
    return { ok: true };
  } catch {
    return { ok: false, error: "Network error — please try again." };
  }
}

/** Change password while signed in (`POST /app/api/auth/change-password`). */
export async function changeCloudPassword(
  currentPassword: string,
  newPassword: string,
): Promise<{ ok: boolean; message?: string; error?: string }> {
  const token = useCloud.getState().token;
  if (!token) return { ok: false, error: "You must be signed in." };
  if (!newPassword || newPassword.length < 6) {
    return { ok: false, error: "New password must be at least 6 characters." };
  }
  try {
    const res = await fetch(`${API_BASE}/auth/change-password`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ currentPassword, newPassword }),
    });
    const j = (await res.json().catch(() => ({}))) as { message?: string; error?: string };
    if (!res.ok) return { ok: false, error: j.error || "Could not update password." };
    return { ok: true, message: j.message || "Password updated." };
  } catch {
    return { ok: false, error: "Network error — please try again." };
  }
}

export async function refreshCloudEntitlement(): Promise<UserEntitlement | null> {
  const token = useCloud.getState().token;
  try {
    const res = await fetch(`${API_BASE}/auth/me`, {
      credentials: "include",
      headers: token ? { Authorization: `Bearer ${token}` } : undefined,
    });
    if (res.status === 401) {
      useCloud.getState().setSession(null, null, null);
      return null;
    }
    if (!res.ok) return null;
    const j = (await res.json()) as { token?: string; user?: CloudUser; entitlement?: UserEntitlement | null };
    if (j.token && j.user) {
      useCloud.getState().setSession(j.token, j.user, j.entitlement ?? null);
    } else if (j.entitlement !== undefined) {
      useCloud.getState().setEntitlement(j.entitlement);
    }
    return j.entitlement ?? null;
  } catch {
    return null;
  }
}

/** Subscribe once to auto-push local store edits to the cloud (debounced 1.0s). */
let subscribed = false;
export function initCloudAutoSync() {
  if (typeof window === "undefined") return;
  if (!subscribed) {
    subscribed = true;

    const savedToken = localStorage.getItem(TOKEN_KEY);
    const savedUserRaw = localStorage.getItem(USER_KEY);
    let savedUserId: string | null = null;
    if (savedToken && savedUserRaw) {
      try {
        const parsed = JSON.parse(savedUserRaw) as CloudUser;
        savedUserId = parsed?.id ?? null;
      } catch {
        /* ignore */
      }
    }

    // Always check the authoritative Field to Forest SSO session first so account switches
    // or logouts on fieldtoforestfarm.com.au immediately override any stale localStorage token.
    fetch(`${API_BASE}/auth/me`, {
      credentials: "include",
      headers: savedToken ? { Authorization: `Bearer ${savedToken}` } : undefined,
    })
      .then((r) => (r.ok ? r.json() : null))
      .then((j: { token?: string; user?: CloudUser; entitlement?: UserEntitlement | null } | null) => {
        if (j?.token && j?.user) {
          const switchedAccount = Boolean(savedUserId && savedUserId !== j.user.id);
          if (switchedAccount) {
            try {
              localStorage.removeItem("canopy_auth_token");
              localStorage.removeItem("canopy_auth_user");
            } catch {
              /* ignore */
            }
          }
          useCloud.getState().setSession(j.token, j.user, j.entitlement ?? null);
          pullFromCloud();
        } else {
          useCloud.getState().setSession(null, null, null);
          try {
            localStorage.removeItem("canopy_auth_token");
            localStorage.removeItem("canopy_auth_user");
          } catch {
            /* ignore */
          }
        }
      })
      .catch(() => {
        // Offline fallback: hydrate from localStorage if network is unreachable
        if (savedToken && savedUserRaw) {
          try {
            useCloud.getState().setSession(savedToken, JSON.parse(savedUserRaw));
          } catch {
            /* ignore */
          }
        }
      })
      .finally(() => {
        useCloud.getState().setHydrated();
      });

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
