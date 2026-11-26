"use client";

import * as React from "react";
import { AnimatePresence, motion } from "motion/react";
import { ArrowRight, MapPin, Search, Sparkles, Check, Cloud } from "lucide-react";
import { toast } from "sonner";
import { useFarm } from "@/lib/store";
import { pushToCloud, useCloud } from "@/lib/cloud";
import { buildDemo, DEMO_SETTINGS } from "@/lib/demo";
import { CLIMATES, type Climate } from "@/lib/types";
import { fetchElevation, fetchMonthlyRainfall, geocode, guessClimate, type GeoResult } from "@/lib/weather";
import { cn } from "@/lib/utils";
import { Button, Field, Input } from "./ui";
import { Logo } from "./logo";

export function Onboarding() {
  const updateSettings = useFarm((s) => s.updateSettings);
  const replaceAll = useFarm((s) => s.replaceAll);
  const cloudUser = useCloud((s) => s.user);

  const [step, setStep] = React.useState(0);
  const [name, setName] = React.useState("");
  const [owner, setOwner] = React.useState(cloudUser?.name ?? "");
  const [q, setQ] = React.useState("");
  const [results, setResults] = React.useState<GeoResult[]>([]);
  const [noResults, setNoResults] = React.useState(false);
  const [loc, setLoc] = React.useState<{ lat: number; lng: number; address: string } | null>(null);
  const [climate, setClimate] = React.useState<Climate>("subtropical");
  const [area, setArea] = React.useState(2);
  const [searching, setSearching] = React.useState(false);
  const [rain, setRain] = React.useState<number | null>(null);

  const labelFor = (r: GeoResult) => r.displayName || [r.name, r.admin1, r.country].filter(Boolean).join(", ");

  const pick = React.useCallback(async (r: { latitude: number; longitude: number; label: string }) => {
    setLoc({ lat: r.latitude, lng: r.longitude, address: r.label });
    setQ(r.label);
    setResults([]);
    setNoResults(false);
    setClimate(guessClimate(r.latitude));
    try {
      const months = await fetchMonthlyRainfall(r.latitude, r.longitude);
      const annual = months.reduce((a, b) => a + b, 0);
      setRain(annual);
      setClimate(guessClimate(r.latitude, annual));
    } catch {
      /* offline is fine */
    }
  }, []);

  // Debounced live autocomplete when typing a partial address
  React.useEffect(() => {
    const trimmed = q.trim();
    if (trimmed.length < 3 || (loc && loc.address === trimmed)) {
      return;
    }
    const timer = setTimeout(async () => {
      setSearching(true);
      try {
        const list = await geocode(trimmed);
        setResults(list);
        setNoResults(list.length === 0);
      } finally {
        setSearching(false);
      }
    }, 320);
    return () => clearTimeout(timer);
  }, [q, loc]);

  const search = async () => {
    const trimmed = q.trim();
    if (!trimmed) return;
    setSearching(true);
    setNoResults(false);
    try {
      const list = await geocode(trimmed);
      setResults(list);
      if (list.length > 0) {
        const first = list[0];
        await pick({ latitude: first.latitude, longitude: first.longitude, label: labelFor(first) });
        if (list.length > 1) {
          setResults(list.slice(1));
        }
      } else {
        setNoResults(true);
        toast.error("No matching address found — try adding your town, state or postcode.");
      }
    } finally {
      setSearching(false);
    }
  };

  const useMyLocation = () => {
    if (!navigator.geolocation) {
      toast.error("Geolocation is not supported by your browser");
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (p) =>
        pick({
          latitude: p.coords.latitude,
          longitude: p.coords.longitude,
          label: `${p.coords.latitude.toFixed(4)}, ${p.coords.longitude.toFixed(4)}`,
        }),
      () => toast.error("Could not access your current location"),
    );
  };

  const handleContinue = async () => {
    if (step === 2 && !loc && q.trim()) {
      setSearching(true);
      try {
        const list = await geocode(q.trim());
        if (list.length > 0) {
          const first = list[0];
          await pick({ latitude: first.latitude, longitude: first.longitude, label: labelFor(first) });
        }
      } finally {
        setSearching(false);
      }
    }
    setStep((s) => s + 1);
  };

  const finish = async () => {
    let finalLoc = loc;
    if (!finalLoc && q.trim()) {
      const list = await geocode(q.trim());
      if (list.length > 0) {
        finalLoc = { lat: list[0].latitude, lng: list[0].longitude, address: labelFor(list[0]) };
      }
    }
    const elevation = finalLoc ? await fetchElevation(finalLoc.lat, finalLoc.lng) : undefined;
    updateSettings({
      name: name || "My Farm",
      owner,
      lat: finalLoc?.lat ?? DEMO_SETTINGS.lat,
      lng: finalLoc?.lng ?? DEMO_SETTINGS.lng,
      address: finalLoc?.address ?? q.trim(),
      climate,
      areaHa: area,
      elevation,
      onboarded: true,
    });
    pushToCloud();
  };

  const loadDemo = () => {
    replaceAll({ ...buildDemo(), settings: DEMO_SETTINGS });
    pushToCloud();
  };

  const steps = [
    // 0 — welcome
    <div key="0" className="text-center">
      <Logo className="mx-auto h-16 w-16 animate-float" />
      <h1 className="mt-6 font-display text-4xl sm:text-5xl font-semibold text-ink">Set up your farm</h1>
      <p className="mx-auto mt-3 max-w-md text-muted">
        Design, plant and run your regenerative farm in one place — from zones and guilds to harvests, water and soil.
      </p>
      <div className="mt-8 flex flex-col sm:flex-row items-center justify-center gap-3">
        <Button size="lg" onClick={() => setStep(1)}>
          Set up my farm <ArrowRight className="h-4 w-4" />
        </Button>
        <Button size="lg" variant="secondary" onClick={loadDemo}>
          <Sparkles className="h-4 w-4" /> Explore a demo farm
        </Button>
      </div>
      <p className="mt-6 inline-flex items-center gap-1.5 text-xs text-muted">
        <Cloud className="h-3.5 w-3.5 text-forest" /> Synced to cloud · Export a backup any time
      </p>
    </div>,
    // 1 — name
    <div key="1">
      <h2 className="font-display text-3xl font-semibold text-ink">What&apos;s your farm called?</h2>
      <p className="mt-2 text-muted">Every great design starts with a name.</p>
      <div className="mt-6 space-y-4">
        <Field label="Farm name">
          <Input autoFocus value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Field to Forest" className="h-12 text-base" />
        </Field>
        <Field label="Your name (optional)">
          <Input value={owner} onChange={(e) => setOwner(e.target.value)} placeholder="So we can say g'day" />
        </Field>
      </div>
    </div>,
    // 2 — location
    <div key="2">
      <h2 className="font-display text-3xl font-semibold text-ink">Where is it?</h2>
      <p className="mt-2 text-muted">Enter your street address, rural road, town or postcode to centre your satellite map and weather.</p>
      <div className="mt-6 flex gap-2">
        <Input
          value={q}
          onChange={(e) => {
            setQ(e.target.value);
            setNoResults(false);
          }}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              search();
            }
          }}
          placeholder="Street address, town or postcode…"
          className="h-12"
        />
        <Button size="lg" onClick={search} loading={searching} aria-label="Search address">
          <Search className="h-4 w-4" />
        </Button>
      </div>
      <button onClick={useMyLocation} className="mt-2 inline-flex items-center gap-1.5 text-sm font-medium text-forest hover:underline">
        <MapPin className="h-3.5 w-3.5" /> Use my current GPS location
      </button>

      {noResults && !searching && (
        <div className="mt-3 rounded-xl border border-terra/30 bg-terra/10 px-3.5 py-2.5 text-xs text-terra">
          No address match found for &ldquo;{q}&rdquo;. Try entering your suburb/town and state (e.g. &ldquo;Koonorigan NSW 2480&rdquo;), or enter coordinates below.
        </div>
      )}

      {results.length > 0 && (
        <div className="mt-3 space-y-1.5 max-h-52 overflow-y-auto pr-1">
          {results.map((r, idx) => {
            const label = labelFor(r);
            return (
              <button
                key={`${r.latitude}-${r.longitude}-${idx}`}
                onClick={() => pick({ ...r, label })}
                className="flex w-full items-center justify-between gap-3 rounded-xl border border-border bg-surface p-3 text-left text-sm hover:border-forest/50 hover:bg-forest/5 transition"
              >
                <span className="flex items-center gap-2.5 min-w-0">
                  <MapPin className="h-4 w-4 shrink-0 text-forest" />
                  <span className="truncate">{label}</span>
                </span>
                <span className="shrink-0 text-[11px] text-muted">
                  {r.latitude.toFixed(3)}, {r.longitude.toFixed(3)}
                </span>
              </button>
            );
          })}
        </div>
      )}

      {loc && (
        <div className="mt-4 rounded-2xl border border-forest/30 bg-forest/5 p-4 text-sm">
          <div className="flex items-center gap-2 font-semibold text-forest">
            <Check className="h-4 w-4 shrink-0" /> {loc.address}
          </div>
          <div className="mt-1 text-muted">
            {loc.lat.toFixed(4)}, {loc.lng.toFixed(4)} · {loc.lat < 0 ? "Southern" : "Northern"} hemisphere
            {rain !== null && ` · ~${rain}mm/yr rainfall`}
          </div>
        </div>
      )}

      <div className="mt-4 grid grid-cols-2 gap-2 pt-2 border-t border-border/60">
        <Field label="Latitude">
          <Input
            type="number"
            step="0.0001"
            value={loc?.lat ?? ""}
            placeholder="-28.6180"
            onChange={(e) => {
              const lat = parseFloat(e.target.value);
              if (Number.isFinite(lat)) {
                setLoc((prev) => ({ lat, lng: prev?.lng ?? DEMO_SETTINGS.lng, address: prev?.address || q || `${lat}, ${prev?.lng ?? DEMO_SETTINGS.lng}` }));
              }
            }}
          />
        </Field>
        <Field label="Longitude">
          <Input
            type="number"
            step="0.0001"
            value={loc?.lng ?? ""}
            placeholder="153.2850"
            onChange={(e) => {
              const lng = parseFloat(e.target.value);
              if (Number.isFinite(lng)) {
                setLoc((prev) => ({ lat: prev?.lat ?? DEMO_SETTINGS.lat, lng, address: prev?.address || q || `${prev?.lat ?? DEMO_SETTINGS.lat}, ${lng}` }));
              }
            }}
          />
        </Field>
      </div>
    </div>,
    // 3 — climate + size
    <div key="3">
      <h2 className="font-display text-3xl font-semibold text-ink">Climate & size</h2>
      <p className="mt-2 text-muted">We&apos;ve matched your climate zone from your location — adjust if needed.</p>
      <div className="mt-6 grid grid-cols-1 sm:grid-cols-2 gap-2">
        {CLIMATES.map((c) => (
          <button
            key={c.id}
            onClick={() => setClimate(c.id)}
            className={cn(
              "rounded-xl border p-3 text-left transition",
              climate === c.id ? "border-forest bg-forest/8 ring-4 ring-[var(--ring)]" : "border-border bg-surface hover:border-forest/30",
            )}
          >
            <div className="text-sm font-semibold text-ink">{c.label}</div>
            <div className="text-xs text-muted">{c.blurb}</div>
          </button>
        ))}
      </div>
      <div className="mt-6">
        <Field label={`Property size — ${area} ha (${(area * 2.471).toFixed(1)} acres)`}>
          <input type="range" min={0.05} max={100} step={0.05} value={area} onChange={(e) => setArea(parseFloat(e.target.value))} className="w-full" />
        </Field>
      </div>
    </div>,
  ];

  return (
    <div className="relative z-10 flex min-h-screen items-center justify-center p-4">
      <div className="pointer-events-none absolute inset-0 overflow-hidden">
        <div className="absolute -left-40 -top-40 h-[480px] w-[480px] rounded-full bg-moss/20 blur-3xl" />
        <div className="absolute -bottom-40 -right-40 h-[520px] w-[520px] rounded-full bg-sun/15 blur-3xl" />
      </div>
      <div className="relative w-full max-w-xl rounded-[28px] border border-border bg-surface/90 p-8 sm:p-10 shadow-float backdrop-blur-xl">
        {step > 0 && (
          <div className="mb-8 flex gap-1.5">
            {[1, 2, 3].map((i) => (
              <div key={i} className={cn("h-1 flex-1 rounded-full transition-colors", i <= step ? "bg-forest" : "bg-border")} />
            ))}
          </div>
        )}
        <AnimatePresence mode="wait">
          <motion.div key={step} initial={{ opacity: 0, x: 20 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -20 }} transition={{ duration: 0.25 }}>
            {steps[step]}
          </motion.div>
        </AnimatePresence>
        {step > 0 && (
          <div className="mt-8 flex justify-between">
            <Button variant="ghost" onClick={() => setStep(step - 1)}>Back</Button>
            {step < 3 ? (
              <Button onClick={handleContinue} loading={searching} disabled={step === 1 && !name.trim()}>
                Continue <ArrowRight className="h-4 w-4" />
              </Button>
            ) : (
              <Button onClick={finish}>
                Start designing <Sparkles className="h-4 w-4" />
              </Button>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
