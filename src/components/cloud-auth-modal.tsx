"use client";

import * as React from "react";
import { toast } from "sonner";
import { Cloud, LogOut, RefreshCw, Check, ArrowRight, KeyRound, Mail, ArrowLeft, Lock, MapPin, Trees } from "lucide-react";
import {
  authenticateCloud,
  changeCloudPassword,
  completePasswordReset,
  pullFromCloud,
  pushToCloud,
  refreshCloudEntitlement,
  requestPasswordReset,
  useCloud,
} from "@/lib/cloud";
import { Badge, Button, Field, Input, Modal, Tabs } from "./ui";
import { Logo } from "./logo";

function readResetTokenFromUrl(): string {
  if (typeof window === "undefined") return "";
  const sp = new URLSearchParams(window.location.search);
  return (sp.get("reset") || "").trim();
}

function clearResetTokenFromUrl() {
  if (typeof window === "undefined") return;
  const url = new URL(window.location.href);
  if (url.searchParams.has("reset")) {
    url.searchParams.delete("reset");
    window.history.replaceState({}, "", url.pathname + url.search + url.hash);
  }
}

export function CloudAuthModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { user, token, status, lastSyncedAt, error, setSession } = useCloud();
  const [mode, setMode] = React.useState<"login" | "register">("login");
  const [view, setView] = React.useState<"auth" | "forgot">("auth");
  const [email, setEmail] = React.useState("");
  const [password, setPassword] = React.useState("");
  const [name, setName] = React.useState("");
  const [loading, setLoading] = React.useState(false);

  // Change password state (signed-in users)
  const [showChangePw, setShowChangePw] = React.useState(false);
  const [currentPw, setCurrentPw] = React.useState("");
  const [newPw, setNewPw] = React.useState("");
  const [pwLoading, setPwLoading] = React.useState(false);

  const submit = async () => {
    setLoading(true);
    try {
      const res = await authenticateCloud(mode, { email, password, name });
      if (!res.ok) {
        toast.error(res.error || "Could not sign in.");
        return;
      }
      toast.success(mode === "register" ? "Account created — farm synced to cloud!" : "Signed in — farm synced!");
      onClose();
    } finally {
      setLoading(false);
    }
  };

  const submitForgot = async () => {
    setLoading(true);
    try {
      const res = await requestPasswordReset(email);
      if (!res.ok) {
        toast.error(res.error || "Could not send reset email.");
        return;
      }
      toast.success(res.message || "Reset link sent — check your inbox.");
      setView("auth");
    } finally {
      setLoading(false);
    }
  };

  const submitChangePw = async (e: React.FormEvent) => {
    e.preventDefault();
    setPwLoading(true);
    try {
      const res = await changeCloudPassword(currentPw, newPw);
      if (!res.ok) {
        toast.error(res.error || "Could not update password.");
        return;
      }
      toast.success("Password updated!");
      setCurrentPw("");
      setNewPw("");
      setShowChangePw(false);
    } finally {
      setPwLoading(false);
    }
  };

  const logout = async () => {
    await fetch("/permaculture/app/api/auth/logout", {
      method: "POST",
      credentials: "include",
      headers: token ? { Authorization: `Bearer ${token}` } : undefined,
    }).catch(() => {});
    try {
      localStorage.removeItem("canopy_auth_token");
      localStorage.removeItem("canopy_auth_user");
    } catch {
      /* ignore */
    }
    setSession(null, null, null);
    toast.success("Signed out of your account");
    onClose();
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="☁️ Cloud Sync"
      description={
        user
          ? `Signed in as ${user.email}`
          : "Create an account or sign in to keep your farm automatically synced to the cloud across all your devices."
      }
    >
      {user ? (
        <div className="space-y-4">
          <div className="rounded-2xl border border-border bg-bg-2/70 p-4 space-y-2 text-xs">
            <div className="flex items-center justify-between">
              <span className="font-semibold text-ink flex items-center gap-1.5">
                <Cloud className="h-4 w-4 text-forest" /> Cloud Account ({user.email})
              </span>
              <Badge tone={status === "syncing" ? "sun" : "forest"}>
                {status === "syncing" ? "Syncing…" : "Synced"}
              </Badge>
            </div>
            {lastSyncedAt && <div className="text-muted">Last synced: {new Date(lastSyncedAt).toLocaleTimeString()}</div>}
            {error && <div className="text-terra">Note: {error}</div>}
            <div className="pt-1 flex items-center justify-between border-t border-border/60">
              <span className="text-muted">{useCloud.getState().entitlement?.label || "Field to Forest Account"}</span>
              <a href="/billing?next=/permaculture/app" className="font-semibold text-forest hover:underline">
                Membership &amp; Billing →
              </a>
            </div>
          </div>

          <div className="flex flex-wrap gap-2">
            <Button onClick={() => pushToCloud()} loading={status === "syncing"}>
              <RefreshCw className="h-4 w-4" /> Sync to cloud
            </Button>
            <Button variant="secondary" onClick={() => pullFromCloud()} loading={status === "syncing"}>
              Restore from cloud
            </Button>
            <Button variant="secondary" onClick={() => setShowChangePw((v) => !v)}>
              <KeyRound className="h-4 w-4" /> Change password
            </Button>
            <Button variant="ghost" onClick={logout} className="ml-auto text-terra">
              <LogOut className="h-4 w-4" /> Sign out
            </Button>
          </div>

          {showChangePw && (
            <form onSubmit={submitChangePw} className="rounded-2xl border border-border bg-surface-2 p-4 space-y-3">
              <div className="text-xs font-semibold text-ink">Update Account Password</div>
              <Field label="Current password">
                <Input type="password" required value={currentPw} onChange={(e) => setCurrentPw(e.target.value)} placeholder="••••••••" />
              </Field>
              <Field label="New password" hint="Minimum 6 characters">
                <Input type="password" required minLength={6} value={newPw} onChange={(e) => setNewPw(e.target.value)} placeholder="••••••••" />
              </Field>
              <div className="flex justify-end gap-2">
                <Button type="button" variant="ghost" onClick={() => setShowChangePw(false)}>
                  Cancel
                </Button>
                <Button type="submit" loading={pwLoading}>
                  Save new password
                </Button>
              </div>
            </form>
          )}
        </div>
      ) : view === "forgot" ? (
        <div className="space-y-4">
          <p className="text-xs text-muted">
            Enter your account email and we&apos;ll send you a one-time link to set a new password.
          </p>
          <Field label="Email">
            <Input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && submitForgot()}
              placeholder="you@example.com"
            />
          </Field>
          <div className="flex items-center justify-between pt-2">
            <Button variant="ghost" onClick={() => setView("auth")}>
              <ArrowLeft className="h-4 w-4" /> Back to sign in
            </Button>
            <Button onClick={submitForgot} loading={loading}>
              <Mail className="h-4 w-4" /> Send reset link
            </Button>
          </div>
        </div>
      ) : (
        <div className="space-y-4">
          <Tabs
            value={mode}
            onChange={setMode}
            tabs={[
              { id: "register", label: "Create account" },
              { id: "login", label: "Sign in" },
            ]}
          />
          {mode === "register" && (
            <Field label="Your name">
              <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Alex" />
            </Field>
          )}
          <Field label="Email">
            <Input type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@example.com" />
          </Field>
          <Field label="Password" hint="Minimum 6 characters">
            <Input
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && submit()}
              placeholder="••••••••"
            />
          </Field>
          {mode === "login" && (
            <div className="text-right -mt-2">
              <button
                type="button"
                onClick={() => setView("forgot")}
                className="text-xs font-medium text-forest hover:underline cursor-pointer"
              >
                Forgot password?
              </button>
            </div>
          )}
          <div className="flex items-center justify-between pt-2">
            <span className="text-xs text-muted flex items-center gap-1">
              <Check className="h-3.5 w-3.5 text-forest" /> Synced automatically to cloud
            </span>
            <Button onClick={submit} loading={loading}>
              <Cloud className="h-4 w-4" /> {mode === "register" ? "Create account & sync" : "Sign in & sync"}
            </Button>
          </div>
        </div>
      )}
    </Modal>
  );
}

/** Mandatory full-screen account creation / sign-in / password reset gate before accessing the farm. */
export function AccountGate() {
  const [mode, setMode] = React.useState<"register" | "login">("login");
  const [view, setView] = React.useState<"auth" | "forgot" | "reset">("auth");
  const [resetToken, setResetToken] = React.useState("");
  const [name, setName] = React.useState("");
  const [email, setEmail] = React.useState("");
  const [password, setPassword] = React.useState("");
  const [confirmPassword, setConfirmPassword] = React.useState("");
  const [loading, setLoading] = React.useState(false);
  const [err, setErr] = React.useState<string | null>(null);
  const [info, setInfo] = React.useState<string | null>(null);

  React.useEffect(() => {
    const token = readResetTokenFromUrl();
    if (token) {
      setResetToken(token);
      setView("reset");
    }
  }, []);

  const submit = async (e?: React.FormEvent) => {
    e?.preventDefault();
    setErr(null);
    setInfo(null);
    setLoading(true);
    try {
      const res = await authenticateCloud(mode, { email, password, name });
      if (!res.ok) {
        setErr(res.error || "Authentication failed.");
        return;
      }
      toast.success(mode === "register" ? "Account created — cloud sync enabled!" : "Welcome back — synced with cloud!");
    } finally {
      setLoading(false);
    }
  };

  const submitForgot = async (e: React.FormEvent) => {
    e.preventDefault();
    setErr(null);
    setInfo(null);
    setLoading(true);
    try {
      const res = await requestPasswordReset(email);
      if (!res.ok) {
        setErr(res.error || "Could not send password reset email.");
        return;
      }
      setInfo(res.message || "Check your email for a password reset link.");
    } finally {
      setLoading(false);
    }
  };

  const submitReset = async (e: React.FormEvent) => {
    e.preventDefault();
    setErr(null);
    setInfo(null);
    if (password.length < 6) {
      setErr("New password must be at least 6 characters.");
      return;
    }
    if (password !== confirmPassword) {
      setErr("Passwords do not match.");
      return;
    }
    setLoading(true);
    try {
      const res = await completePasswordReset(resetToken, password);
      if (!res.ok) {
        setErr(res.error || "Could not reset password.");
        return;
      }
      clearResetTokenFromUrl();
      toast.success("Password updated — welcome back to Canopy!");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="relative z-10 flex min-h-screen items-center justify-center p-4">
      <div className="pointer-events-none absolute inset-0 overflow-hidden">
        <div className="absolute -left-40 -top-40 h-[480px] w-[480px] rounded-full bg-moss/20 blur-3xl" />
        <div className="absolute -bottom-40 -right-40 h-[520px] w-[520px] rounded-full bg-sun/15 blur-3xl" />
      </div>

      <div className="relative w-full max-w-md rounded-[28px] border border-border bg-surface/95 p-8 sm:p-10 shadow-float backdrop-blur-xl">
        <div className="text-center mb-6">
          <Logo className="mx-auto h-14 w-14 animate-float" />
          <h1 className="mt-4 font-display text-3xl font-semibold text-ink">
            {view === "forgot" ? "Reset your password" : view === "reset" ? "Choose a new password" : "Welcome to Canopy"}
          </h1>
          <p className="mt-1.5 text-sm text-muted">
            {view === "forgot"
              ? "Enter your account email and we'll send you a secure one-time reset link."
              : view === "reset"
                ? "Set a new password for your Canopy account to sign right back in."
                : "Sign in or create your account to design and manage your permaculture farm."}
          </p>
        </div>

        {view === "forgot" ? (
          <form onSubmit={submitForgot} className="space-y-4">
            <Field label="Email address">
              <Input
                type="email"
                required
                autoFocus
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@example.com"
                className="h-11"
              />
            </Field>

            {err && (
              <div className="rounded-xl border border-terra/40 bg-terra/10 px-3.5 py-2.5 text-xs font-medium text-terra">
                {err}
              </div>
            )}
            {info && (
              <div className="rounded-xl border border-forest/30 bg-forest/10 px-3.5 py-2.5 text-xs font-medium text-forest">
                {info}
              </div>
            )}

            <Button type="submit" size="lg" className="w-full justify-center" loading={loading}>
              <Mail className="h-4 w-4" /> Send password reset link
            </Button>

            <button
              type="button"
              onClick={() => {
                setView("auth");
                setErr(null);
                setInfo(null);
              }}
              className="w-full text-center text-xs font-medium text-muted hover:text-ink cursor-pointer pt-1"
            >
              ← Back to sign in
            </button>
          </form>
        ) : view === "reset" ? (
          <form onSubmit={submitReset} className="space-y-4">
            <Field label="New password" hint="Minimum 6 characters">
              <Input
                type="password"
                required
                autoFocus
                minLength={6}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••"
                className="h-11"
              />
            </Field>
            <Field label="Confirm new password">
              <Input
                type="password"
                required
                minLength={6}
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                placeholder="••••••••"
                className="h-11"
              />
            </Field>

            {err && (
              <div className="rounded-xl border border-terra/40 bg-terra/10 px-3.5 py-2.5 text-xs font-medium text-terra">
                {err}
              </div>
            )}

            <Button type="submit" size="lg" className="w-full justify-center" loading={loading}>
              <KeyRound className="h-4 w-4" /> Save new password &amp; sign in
            </Button>

            <button
              type="button"
              onClick={() => {
                clearResetTokenFromUrl();
                setView("auth");
                setErr(null);
              }}
              className="w-full text-center text-xs font-medium text-muted hover:text-ink cursor-pointer pt-1"
            >
              ← Back to sign in
            </button>
          </form>
        ) : (
          <>
            <form onSubmit={submit} className="space-y-4">
              <Field label="Email address">
                <Input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@example.com"
                  className="h-11"
                />
              </Field>
              <Field label="Password" hint="Minimum 6 characters">
                <Input
                  type="password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                  className="h-11"
                />
              </Field>

              <div className="text-right -mt-2">
                <button
                  type="button"
                  onClick={() => {
                    setView("forgot");
                    setErr(null);
                    setInfo(null);
                  }}
                  className="text-xs font-medium text-forest hover:underline cursor-pointer"
                >
                  Forgot password?
                </button>
              </div>

              {err && (
                <div className="rounded-xl border border-terra/40 bg-terra/10 px-3.5 py-2.5 text-xs font-medium text-terra">
                  {err}
                </div>
              )}

              <Button type="submit" size="lg" className="w-full justify-center" loading={loading}>
                Sign in to my farm <ArrowRight className="h-4 w-4" />
              </Button>
            </form>

            <div className="mt-5 rounded-2xl border border-forest/25 bg-forest/8 p-4 text-center space-y-2.5">
              <div className="text-xs font-semibold text-ink flex items-center justify-center gap-1.5">
                <Trees className="h-4 w-4 text-forest" /> New to Field to Forest?
              </div>
              <p className="text-xs text-muted leading-relaxed">
                Create one account for all three farm apps — <strong>free for landowners in the Northern Rivers region of NSW</strong>, or start a full 30-day free trial anywhere else.
              </p>
              <a
                href="/signup?next=/permaculture/app"
                className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl border border-forest/35 bg-surface px-4 py-2.5 text-xs font-semibold text-forest hover:bg-forest/10 transition"
              >
                Create Free Account &amp; Map Property <ArrowRight className="h-3.5 w-3.5" />
              </a>
            </div>
          </>
        )}

        <div className="mt-5 flex items-center justify-center gap-1.5 text-xs text-muted">
          <Cloud className="h-3.5 w-3.5 text-forest" />
          <span>Your farm is automatically synced to the cloud</span>
        </div>
      </div>
    </div>
  );
}

/** Full-screen onboarding or subscription gate when entitlement requires action. */
export function EntitlementGate() {
  const { user, token, entitlement, setSession } = useCloud();
  const [refreshing, setRefreshing] = React.useState(false);

  const handleRefresh = async () => {
    setRefreshing(true);
    try {
      const next = await refreshCloudEntitlement();
      if (next?.allowed) {
        toast.success("Access unlocked — welcome back to Canopy!");
      } else {
        toast.info("Still waiting on confirmation — complete the step below.");
      }
    } finally {
      setRefreshing(false);
    }
  };

  const handleLogout = async () => {
    await fetch("/permaculture/app/api/auth/logout", {
      method: "POST",
      credentials: "include",
      headers: token ? { Authorization: `Bearer ${token}` } : undefined,
    }).catch(() => {});
    try {
      localStorage.removeItem("canopy_auth_token");
      localStorage.removeItem("canopy_auth_user");
    } catch {
      /* ignore */
    }
    setSession(null, null, null);
  };

  const needsVerify = entitlement && !entitlement.emailVerified;
  const needsOnboarding = entitlement && entitlement.emailVerified && !entitlement.onboardingComplete;

  return (
    <div className="relative z-10 flex min-h-screen items-center justify-center p-4">
      <div className="pointer-events-none absolute inset-0 overflow-hidden">
        <div className="absolute -left-40 -top-40 h-[480px] w-[480px] rounded-full bg-moss/20 blur-3xl" />
        <div className="absolute -bottom-40 -right-40 h-[520px] w-[520px] rounded-full bg-sun/15 blur-3xl" />
      </div>

      <div className="relative w-full max-w-md rounded-[28px] border border-border bg-surface/95 p-8 sm:p-10 shadow-float backdrop-blur-xl space-y-5 text-center">
        <div className="mx-auto grid h-14 w-14 place-items-center rounded-2xl bg-forest/15 text-forest">
          {needsOnboarding ? <MapPin className="h-7 w-7" /> : needsVerify ? <Mail className="h-7 w-7" /> : <Lock className="h-7 w-7" />}
        </div>

        <div className="space-y-1.5">
          <h1 className="font-display text-2xl sm:text-3xl font-semibold text-ink">
            {needsVerify
              ? "Confirm Your Email First"
              : needsOnboarding
                ? "Pin Your Property to Unlock Canopy"
                : "Your 30-Day Free Trial Has Ended"}
          </h1>
          <p className="text-sm text-muted leading-relaxed">
            {needsVerify
              ? `We sent a verification link to ${user?.email}. Click that link to confirm your email and pin your property on the map.`
              : needsOnboarding
                ? "Mark your property on the map so we can check your Northern Rivers NSW free access and load your Lot/DP boundaries & creeks automatically."
                : "All your saved farm maps, guilds, and plantings are safely kept on your account. Activate your $20 AUD/month membership to keep using Canopy, Grazing OS, and Rainforest Regen together."}
          </p>
        </div>

        <div className="space-y-2.5 pt-1">
          {needsVerify ? (
            <a
              href="/signup?next=/permaculture/app"
              className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-forest px-5 py-3 text-sm font-semibold text-white dark:text-[#0d130f] hover:bg-forest-2 transition"
            >
              Resend Verification Link <ArrowRight className="h-4 w-4" />
            </a>
          ) : needsOnboarding ? (
            <a
              href="/onboarding?next=/permaculture/app"
              className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-forest px-5 py-3 text-sm font-semibold text-white dark:text-[#0d130f] hover:bg-forest-2 transition"
            >
              Complete Property Map Onboarding <ArrowRight className="h-4 w-4" />
            </a>
          ) : (
            <a
              href="/billing?next=/permaculture/app"
              className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-forest px-5 py-3 text-sm font-semibold text-white dark:text-[#0d130f] hover:bg-forest-2 transition"
            >
              Activate $20 AUD/mo Membership <ArrowRight className="h-4 w-4" />
            </a>
          )}

          <div className="flex items-center justify-center gap-3 pt-1">
            <Button variant="secondary" size="sm" onClick={handleRefresh} loading={refreshing}>
              <RefreshCw className="h-3.5 w-3.5" /> Refresh Access
            </Button>
            <Button variant="ghost" size="sm" onClick={handleLogout} className="text-terra">
              <LogOut className="h-3.5 w-3.5" /> Sign Out
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}
