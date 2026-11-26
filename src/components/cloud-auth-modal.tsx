"use client";

import * as React from "react";
import { toast } from "sonner";
import { Cloud, LogOut, RefreshCw, Check, ArrowRight } from "lucide-react";
import { authenticateCloud, pullFromCloud, pushToCloud, useCloud } from "@/lib/cloud";
import { Badge, Button, Field, Input, Modal, Tabs } from "./ui";
import { Logo } from "./logo";

export function CloudAuthModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { user, token, status, lastSyncedAt, error, setSession } = useCloud();
  const [mode, setMode] = React.useState<"login" | "register">("register");
  const [email, setEmail] = React.useState("");
  const [password, setPassword] = React.useState("");
  const [name, setName] = React.useState("");
  const [loading, setLoading] = React.useState(false);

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

  const logout = async () => {
    if (token) {
      fetch("/app/api/auth/logout", { method: "POST", headers: { Authorization: `Bearer ${token}` } }).catch(() => {});
    }
    setSession(null, null);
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
          </div>

          <div className="flex flex-wrap gap-2">
            <Button onClick={() => pushToCloud()} loading={status === "syncing"}>
              <RefreshCw className="h-4 w-4" /> Sync to cloud
            </Button>
            <Button variant="secondary" onClick={() => pullFromCloud()} loading={status === "syncing"}>
              Restore from cloud
            </Button>
            <Button variant="ghost" onClick={logout} className="ml-auto text-terra">
              <LogOut className="h-4 w-4" /> Sign out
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

/** Mandatory full-screen account creation / sign-in gate before accessing the farm. */
export function AccountGate() {
  const [mode, setMode] = React.useState<"register" | "login">("register");
  const [name, setName] = React.useState("");
  const [email, setEmail] = React.useState("");
  const [password, setPassword] = React.useState("");
  const [loading, setLoading] = React.useState(false);
  const [err, setErr] = React.useState<string | null>(null);

  const submit = async (e?: React.FormEvent) => {
    e?.preventDefault();
    setErr(null);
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

  return (
    <div className="relative z-10 flex min-h-screen items-center justify-center p-4">
      <div className="pointer-events-none absolute inset-0 overflow-hidden">
        <div className="absolute -left-40 -top-40 h-[480px] w-[480px] rounded-full bg-moss/20 blur-3xl" />
        <div className="absolute -bottom-40 -right-40 h-[520px] w-[520px] rounded-full bg-sun/15 blur-3xl" />
      </div>

      <div className="relative w-full max-w-md rounded-[28px] border border-border bg-surface/95 p-8 sm:p-10 shadow-float backdrop-blur-xl">
        <div className="text-center mb-6">
          <Logo className="mx-auto h-14 w-14 animate-float" />
          <h1 className="mt-4 font-display text-3xl font-semibold text-ink">Welcome to Canopy</h1>
          <p className="mt-1.5 text-sm text-muted">
            Create your account to design and manage your permaculture farm — automatically synced to the cloud.
          </p>
        </div>

        <Tabs
          value={mode}
          onChange={(m) => {
            setMode(m);
            setErr(null);
          }}
          tabs={[
            { id: "register", label: "Create account" },
            { id: "login", label: "Sign in" },
          ]}
        />

        <form onSubmit={submit} className="mt-5 space-y-4">
          {mode === "register" && (
            <Field label="Your name">
              <Input
                autoFocus
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. Alex"
                className="h-11"
              />
            </Field>
          )}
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

          {err && (
            <div className="rounded-xl border border-terra/40 bg-terra/10 px-3.5 py-2.5 text-xs font-medium text-terra">
              {err}
            </div>
          )}

          <Button type="submit" size="lg" className="w-full justify-center" loading={loading}>
            {mode === "register" ? "Create account & continue" : "Sign in to my farm"} <ArrowRight className="h-4 w-4" />
          </Button>
        </form>

        <div className="mt-5 flex items-center justify-center gap-1.5 text-xs text-muted">
          <Cloud className="h-3.5 w-3.5 text-forest" />
          <span>Your farm is automatically synced to the cloud</span>
        </div>
      </div>
    </div>
  );
}
