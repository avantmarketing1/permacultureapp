"use client";

import * as React from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { AnimatePresence, motion } from "motion/react";
import { Toaster } from "sonner";
import { Search, Moon, Sun, Menu, X, Plus, Command, Cloud } from "lucide-react";
import { NAV, MOBILE_NAV } from "@/lib/nav";
import { useFarm } from "@/lib/store";
import { initCloudAutoSync, useCloud } from "@/lib/cloud";
import { cn } from "@/lib/utils";
import { Kbd, Skeleton } from "./ui";
import { CommandPalette } from "./command-palette";
import { AccountGate, CloudAuthModal, EntitlementGate } from "./cloud-auth-modal";
import { Onboarding } from "./onboarding";
import { Logo } from "./logo";
import { seasonFor, SEASON_META } from "@/lib/seasons";

function useIsDark() {
  const theme = useFarm((s) => s.theme);
  const setTheme = useFarm((s) => s.setTheme);
  const hydrated = useFarm((s) => s.hydrated);
  const [systemDark, setSystemDark] = React.useState(true);

  // Sync with platform-wide ftf_theme (defaulting to dark across Field to Forest)
  React.useEffect(() => {
    if (!hydrated) return;
    try {
      const shared = window.localStorage.getItem("ftf_theme");
      if (shared === "light" || shared === "dark") {
        if (theme !== shared) setTheme(shared);
      } else if (theme === "system") {
        setTheme("dark");
      }
    } catch {
      /* ignore */
    }
  }, [hydrated]); // eslint-disable-line react-hooks/exhaustive-deps

  React.useEffect(() => {
    const mq = window.matchMedia("(prefers-color-scheme: dark)");
    setSystemDark(mq.matches);
    const onChange = (e: MediaQueryListEvent) => setSystemDark(e.matches);
    const onStorage = (e: StorageEvent) => {
      if (e.key === "ftf_theme" && (e.newValue === "dark" || e.newValue === "light")) {
        setTheme(e.newValue);
      }
    };
    mq.addEventListener("change", onChange);
    window.addEventListener("storage", onStorage);
    return () => {
      mq.removeEventListener("change", onChange);
      window.removeEventListener("storage", onStorage);
    };
  }, [setTheme]);

  const isDark = theme === "dark" || (theme === "system" && systemDark);

  React.useEffect(() => {
    document.documentElement.classList.toggle("dark", isDark);
    document.documentElement.style.colorScheme = isDark ? "dark" : "light";
  }, [isDark]);

  return isDark;
}

function Sidebar({ onNavigate }: { onNavigate?: () => void }) {
  const pathname = usePathname();
  const settings = useFarm((s) => s.settings);
  const scenarios = useFarm((s) => s.scenarios);
  const activeScenarioId = useFarm((s) => s.activeScenarioId);
  const switchScenario = useFarm((s) => s.switchScenario);
  const openTasks = useFarm((s) => s.tasks.filter((t) => t.status !== "done").length);
  const groups = ["Plan", "Grow", "Manage", "Insight"] as const;
  const season = seasonFor(new Date(), settings.lat);

  return (
    <div className="flex h-full flex-col">
      <div className="px-5 pt-5 pb-3 space-y-2.5">
        <Link href="/" onClick={onNavigate} className="flex items-center gap-2.5">
          <Logo className="h-9 w-9" />
          <div className="min-w-0">
            <div className="font-display text-xl font-semibold leading-none text-ink">Canopy</div>
            <div className="text-[11px] text-muted mt-1 truncate max-w-[155px]">{settings.name}</div>
          </div>
        </Link>

        {scenarios.length > 1 && (
          <select
            value={activeScenarioId}
            onChange={(e) => switchScenario(e.target.value)}
            aria-label="Switch design scenario or property"
            className="w-full h-8 rounded-lg border border-border bg-surface-2 px-2 text-[11px] font-medium text-ink focus:border-forest focus:outline-none"
          >
            {scenarios.map((sc) => (
              <option key={sc.id} value={sc.id}>
                📋 {sc.name}
              </option>
            ))}
          </select>
        )}
      </div>

      <nav className="flex-1 overflow-y-auto scrollbar-thin px-3 pb-4">
        {groups.map((g) => (
          <div key={g} className="mt-4 first:mt-1">
            <div className="px-3 pb-1.5 text-[10px] font-bold uppercase tracking-[0.14em] text-muted/80">{g}</div>
            {NAV.filter((n) => n.group === g).map((item) => {
              const active = item.href === "/" ? pathname === "/" : pathname.startsWith(item.href);
              const Icon = item.icon;
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  onClick={onNavigate}
                  className={cn(
                    "group relative flex items-center gap-3 rounded-xl px-3 py-2 text-sm font-medium transition-colors",
                    active ? "text-forest" : "text-ink-2 hover:text-ink hover:bg-bg-2/70",
                  )}
                >
                  {active && (
                    <motion.span
                      layoutId="nav-active"
                      className="absolute inset-0 rounded-xl bg-forest/10 ring-1 ring-forest/15"
                      transition={{ type: "spring", damping: 30, stiffness: 380 }}
                    />
                  )}
                  <Icon className="relative h-[18px] w-[18px]" strokeWidth={active ? 2.2 : 1.8} />
                  <span className="relative">{item.label}</span>
                  {item.href === "/tasks" && openTasks > 0 && (
                    <span className="relative ml-auto rounded-full bg-terra/15 px-1.5 text-[10px] font-bold text-terra">{openTasks}</span>
                  )}
                  {item.href === "/assistant" && (
                    <span className="relative ml-auto rounded-full bg-gradient-to-r from-moss to-forest px-1.5 text-[9px] font-bold text-white">AI</span>
                  )}
                </Link>
              );
            })}
          </div>
        ))}
      </nav>

      <div className="m-3 rounded-2xl border border-border bg-gradient-to-br p-3.5 text-xs from-surface to-surface-2 space-y-2.5">
        <div>
          <div className="flex items-center gap-2 font-semibold text-ink">
            <span className="text-base">{SEASON_META[season].emoji}</span> {season}
          </div>
          <p className="mt-1 leading-relaxed text-muted line-clamp-2">{SEASON_META[season].tip}</p>
        </div>
        <div className="pt-2 border-t border-border space-y-1.5 text-[11px]">
          <div className="text-[9px] font-bold uppercase tracking-[0.14em] text-muted/80">Field to Forest Suite</div>
          <div className="grid grid-cols-2 gap-1">
            <a href="/grazing/app" className="rounded-lg bg-bg-2/80 px-2 py-1 font-medium text-ink-2 hover:text-forest hover:bg-forest/10 transition truncate">
              🐄 Grazing OS
            </a>
            <a href="/rainforest/app" className="rounded-lg bg-bg-2/80 px-2 py-1 font-medium text-ink-2 hover:text-forest hover:bg-forest/10 transition truncate">
              🌿 Regen Plan
            </a>
            <a href="/billing?next=/permaculture/app" className="rounded-lg bg-bg-2/80 px-2 py-1 font-medium text-ink-2 hover:text-forest hover:bg-forest/10 transition truncate">
              💳 Membership
            </a>
            <a href="/" className="rounded-lg bg-bg-2/80 px-2 py-1 font-medium text-forest hover:bg-forest/10 transition truncate">
              ← Main Site
            </a>
          </div>
        </div>
      </div>
    </div>
  );
}

function TopBar({
  onMenu,
  onSearch,
  onCloud,
  isDark,
}: {
  onMenu: () => void;
  onSearch: () => void;
  onCloud: () => void;
  isDark: boolean;
}) {
  const setTheme = useFarm((s) => s.setTheme);
  const cloudUser = useCloud((s) => s.user);
  const syncStatus = useCloud((s) => s.status);
  const router = useRouter();

  const toggleTheme = () => {
    const next = isDark ? "light" : "dark";
    document.documentElement.classList.toggle("dark", next === "dark");
    document.documentElement.style.colorScheme = next;
    setTheme(next);
  };

  return (
    <header className="sticky top-0 z-[1100] flex h-16 items-center gap-2 sm:gap-3 border-b border-border/70 bg-bg/85 px-3 sm:px-4 backdrop-blur-xl lg:px-8">
      <button onClick={onMenu} className="lg:hidden shrink-0 rounded-lg p-2 hover:bg-bg-2" aria-label="Open menu">
        <Menu className="h-5 w-5" />
      </button>
      <button
        onClick={onSearch}
        className="flex h-10 min-w-0 flex-1 max-w-md items-center gap-2 rounded-xl border border-border bg-surface px-3 text-sm text-muted shadow-card transition hover:border-forest/30"
      >
        <Search className="h-4 w-4 shrink-0" />
        <span className="flex-1 truncate text-left">
          <span className="sm:hidden">Search farm…</span>
          <span className="hidden sm:inline">Search plants, tasks, places…</span>
        </span>
        <span className="hidden sm:flex items-center gap-1 shrink-0">
          <Kbd><Command className="inline h-2.5 w-2.5" /></Kbd>
          <Kbd>K</Kbd>
        </span>
      </button>
      <div className="ml-auto flex items-center gap-1.5">
        <button
          onClick={onCloud}
          className={cn(
            "inline-flex h-10 items-center gap-1.5 rounded-xl border px-3 text-xs font-semibold shadow-card transition",
            cloudUser
              ? "border-forest/30 bg-forest/10 text-forest"
              : "border-border bg-surface text-ink-2 hover:border-forest/30",
          )}
          title="Cloud Sync"
        >
          <Cloud className="h-4 w-4" />
          <span className="hidden md:inline">
            {cloudUser
              ? syncStatus === "syncing"
                ? "Syncing…"
                : "Synced"
              : "Sync to cloud"}
          </span>
        </button>
        <button
          onClick={() => router.push("/tasks?new=1")}
          className="hidden sm:inline-flex h-10 items-center gap-1.5 rounded-xl bg-forest px-3.5 text-sm font-medium text-white dark:text-[#0d130f] shadow-card hover:bg-forest-2"
        >
          <Plus className="h-4 w-4" /> Quick task
        </button>
        <button
          onClick={toggleTheme}
          className="grid h-10 w-10 place-items-center rounded-xl border border-border bg-surface text-ink-2 shadow-card hover:text-ink"
          aria-label={isDark ? "Switch to light mode" : "Switch to dark mode"}
          title={isDark ? "Switch to light mode" : "Switch to dark mode"}
        >
          <AnimatePresence mode="wait" initial={false}>
            <motion.span
              key={isDark ? "d" : "l"}
              initial={{ rotate: -90, opacity: 0 }}
              animate={{ rotate: 0, opacity: 1 }}
              exit={{ rotate: 90, opacity: 0 }}
              transition={{ duration: 0.2 }}
            >
              {isDark ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </motion.span>
          </AnimatePresence>
        </button>
      </div>
    </header>
  );
}

function MobileNav() {
  const pathname = usePathname();
  return (
    <nav className="lg:hidden fixed bottom-0 inset-x-0 z-[1100] border-t border-border bg-surface/95 backdrop-blur-xl pb-[env(safe-area-inset-bottom)]">
      <div className="grid grid-cols-5">
        {MOBILE_NAV.map((href) => {
          const item = NAV.find((n) => n.href === href)!;
          const active = href === "/" ? pathname === "/" : pathname.startsWith(href);
          const Icon = item.icon;
          return (
            <Link key={href} href={href} className={cn("flex flex-col items-center gap-0.5 py-2.5 text-[10px] font-medium", active ? "text-forest" : "text-muted")}>
              <Icon className="h-5 w-5" strokeWidth={active ? 2.3 : 1.8} />
              {item.label.split(" ")[0]}
            </Link>
          );
        })}
      </div>
    </nav>
  );
}

function LoadingShell() {
  return (
    <div className="flex min-h-screen">
      <div className="hidden lg:block w-64 border-r border-border p-5 space-y-3">
        <Skeleton className="h-10 w-36" />
        {Array.from({ length: 10 }).map((_, i) => <Skeleton key={i} className="h-8" />)}
      </div>
      <div className="flex-1 p-8 space-y-4">
        <Skeleton className="h-10 w-72" />
        <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
          {Array.from({ length: 4 }).map((_, i) => <Skeleton key={i} className="h-28" />)}
        </div>
        <Skeleton className="h-80" />
      </div>
    </div>
  );
}

export function AppShell({ children }: { children: React.ReactNode }) {
  const hydrated = useFarm((s) => s.hydrated);
  const onboarded = useFarm((s) => s.settings.onboarded);
  const cloudHydrated = useCloud((s) => s.hydrated);
  const cloudUser = useCloud((s) => s.user);
  const entitlement = useCloud((s) => s.entitlement);
  const [mobileOpen, setMobileOpen] = React.useState(false);
  const [paletteOpen, setPaletteOpen] = React.useState(false);
  const [cloudOpen, setCloudOpen] = React.useState(false);
  const pathname = usePathname();
  const isDark = useIsDark();

  React.useEffect(() => {
    initCloudAutoSync();
  }, []);

  React.useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setPaletteOpen((o) => !o);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  React.useEffect(() => {
    if (!mobileOpen) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prev;
    };
  }, [mobileOpen]);

  React.useEffect(() => {
    if ("serviceWorker" in navigator && process.env.NODE_ENV === "production") {
      navigator.serviceWorker.register("/permaculture/app/sw.js", { scope: "/permaculture/app/" }).catch(() => {});
    }
  }, []);

  if (!hydrated || !cloudHydrated) return <LoadingShell />;
  if (!cloudUser) {
    return (
      <>
        <AccountGate />
        <Toaster position="bottom-right" richColors closeButton toastOptions={{ style: { borderRadius: 14 } }} />
      </>
    );
  }
  if (entitlement && (!entitlement.emailVerified || !entitlement.onboardingComplete || !entitlement.allowed)) {
    return (
      <>
        <EntitlementGate />
        <Toaster position="bottom-right" richColors closeButton toastOptions={{ style: { borderRadius: 14 } }} />
      </>
    );
  }
  if (!onboarded) {
    return (
      <>
        <Onboarding />
        <Toaster position="bottom-right" richColors closeButton toastOptions={{ style: { borderRadius: 14 } }} />
      </>
    );
  }

  const fullBleed = pathname.startsWith("/map");

  return (
    <div className="relative z-10 flex min-h-dvh">
      <aside className="hidden lg:block fixed inset-y-0 left-0 w-64 border-r border-border/70 bg-surface/60 backdrop-blur-xl">
        <Sidebar />
      </aside>

      <AnimatePresence>
        {mobileOpen && (
          <div className="lg:hidden fixed inset-0 z-[1300]">
            <motion.div className="absolute inset-0 bg-black/55 backdrop-blur-[2px]" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={() => setMobileOpen(false)} />
            <motion.aside
              className="absolute inset-y-0 left-0 w-72 max-w-[85vw] bg-surface shadow-float pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)]"
              initial={{ x: -300 }}
              animate={{ x: 0 }}
              exit={{ x: -300 }}
              transition={{ type: "spring", damping: 30, stiffness: 300 }}
            >
              <button onClick={() => setMobileOpen(false)} className="absolute right-3 top-5 z-10 rounded-lg p-2 hover:bg-bg-2" aria-label="Close menu">
                <X className="h-5 w-5" />
              </button>
              <Sidebar onNavigate={() => setMobileOpen(false)} />
            </motion.aside>
          </div>
        )}
      </AnimatePresence>

      <div className="flex min-w-0 flex-1 flex-col lg:pl-64">
        <TopBar
          onMenu={() => setMobileOpen(true)}
          onSearch={() => setPaletteOpen(true)}
          onCloud={() => setCloudOpen(true)}
          isDark={isDark}
        />
        {entitlement?.tier === "trial" && entitlement.allowed && (
          <div className="flex flex-wrap items-center justify-center gap-x-3 gap-y-1 border-b border-sun/30 bg-sun/12 px-4 py-1.5 text-xs text-ink">
            <span>
              <strong>30-Day Free Trial</strong> · {entitlement.trialDaysLeft ?? 1}{" "}
              {(entitlement.trialDaysLeft ?? 1) === 1 ? "day" : "days"} left across all 3 Field to Forest apps
            </span>
            <a
              href="/billing?next=/permaculture/app"
              className="font-semibold text-forest underline underline-offset-2 hover:opacity-80"
            >
              Upgrade ($20 AUD/mo) →
            </a>
          </div>
        )}
        <main className={cn("flex-1", fullBleed ? "pb-0" : "px-4 pt-5 pb-[calc(7rem+env(safe-area-inset-bottom))] sm:px-6 lg:px-10 lg:pt-8 lg:pb-10 max-w-[1500px] w-full mx-auto")}>
          {children}
        </main>
      </div>

      <MobileNav />
      <CommandPalette open={paletteOpen} onClose={() => setPaletteOpen(false)} />
      <CloudAuthModal open={cloudOpen} onClose={() => setCloudOpen(false)} />
      <Toaster position="top-center" richColors closeButton toastOptions={{ style: { borderRadius: 14, zIndex: 1500 } }} />
    </div>
  );
}
