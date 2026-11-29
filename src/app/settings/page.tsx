"use client";

import * as React from "react";
import { toast } from "sonner";
import { Cloud, Copy, Database, Download, FileSpreadsheet, FileText, KeyRound, Layers, MapPin, Moon, Plus, RefreshCw, RotateCcw, Search, Sparkles, Sun, Trash, Upload } from "lucide-react";
import { EMPTY_COLLECTIONS, useAllPlants, useFarm } from "@/lib/store";
import { pullFromCloud, pushToCloud, useCloud } from "@/lib/cloud";
import { buildDemo, DEMO_SETTINGS } from "@/lib/demo";
import { exportNurseryOrderCsv, exportPermacultureMasterPlanPdf } from "@/lib/export";
import { CLIMATES, type Climate } from "@/lib/types";
import { fetchElevation, geocode, guessClimate, type GeoResult } from "@/lib/weather";
import { downloadFile } from "@/lib/utils";
import { Badge, Button, Card, CardHeader, ConfirmButton, Field, Input, PageHeader, Select } from "@/components/ui";
import { CloudAuthModal } from "@/components/cloud-auth-modal";

export default function SettingsPage() {
  const state = useFarm();
  const { settings, scenarios, activeScenarioId, theme, setTheme, updateSettings, createScenario, switchScenario, deleteScenario, replaceAll, reset } = state;
  const allPlants = useAllPlants();
  const cloud = useCloud();
  const [geminiKey, setGeminiKey] = React.useState("");
  const [authOpen, setAuthOpen] = React.useState(false);
  const [scenarioName, setScenarioName] = React.useState("");

  // Address geocoding state
  const [addressInput, setAddressInput] = React.useState(settings.address);
  const [geoResults, setGeoResults] = React.useState<GeoResult[]>([]);
  const [searchingGeo, setSearchingGeo] = React.useState(false);
  const lastAppliedAddressRef = React.useRef(settings.address);

  React.useEffect(() => {
    setAddressInput(settings.address);
    lastAppliedAddressRef.current = settings.address;
  }, [settings.address]);

  React.useEffect(() => {
    setGeminiKey(localStorage.getItem("canopy:geminiKey") ?? "");
  }, []);

  const labelFor = (r: GeoResult) => r.displayName || [r.name, r.admin1, r.country].filter(Boolean).join(", ");

  const applyGeoResult = React.useCallback(
    async (r: GeoResult) => {
      const label = labelFor(r);
      lastAppliedAddressRef.current = label;
      setAddressInput(label);
      setGeoResults([]);
      const elevation = await fetchElevation(r.latitude, r.longitude);
      updateSettings({
        address: label,
        lat: Number(r.latitude.toFixed(5)),
        lng: Number(r.longitude.toFixed(5)),
        climate: guessClimate(r.latitude),
        ...(elevation !== undefined ? { elevation } : {}),
      });
      toast.success(`Updated coordinates to ${r.latitude.toFixed(4)}, ${r.longitude.toFixed(4)}`);
    },
    [updateSettings],
  );

  // Live autocomplete while typing in Settings address input
  React.useEffect(() => {
    const q = addressInput.trim();
    if (q.length < 3 || q === lastAppliedAddressRef.current) {
      setGeoResults([]);
      return;
    }
    const timer = setTimeout(async () => {
      setSearchingGeo(true);
      try {
        const list = await geocode(q);
        setGeoResults(list);
      } finally {
        setSearchingGeo(false);
      }
    }, 320);
    return () => clearTimeout(timer);
  }, [addressInput]);

  const searchAndApplyAddress = async () => {
    const q = addressInput.trim();
    if (!q) return;
    setSearchingGeo(true);
    try {
      const list = await geocode(q);
      if (list.length > 0) {
        await applyGeoResult(list[0]);
        if (list.length > 1) setGeoResults(list.slice(1));
      } else {
        updateSettings({ address: q });
        toast.error("Could not find coordinates for that address — try adding your suburb/town and state.");
      }
    } finally {
      setSearchingGeo(false);
    }
  };

  const useCurrentGps = () => {
    if (!navigator.geolocation) {
      toast.error("Geolocation is not supported by your browser");
      return;
    }
    navigator.geolocation.getCurrentPosition(
      async (p) => {
        const lat = Number(p.coords.latitude.toFixed(5));
        const lng = Number(p.coords.longitude.toFixed(5));
        const elevation = await fetchElevation(lat, lng);
        updateSettings({
          lat,
          lng,
          ...(elevation !== undefined ? { elevation } : {}),
        });
        toast.success(`Updated farm coordinates to ${lat}, ${lng}`);
      },
      () => toast.error("Could not read your GPS location"),
    );
  };

  const saveKey = () => {
    if (geminiKey.trim()) localStorage.setItem("canopy:geminiKey", geminiKey.trim());
    else localStorage.removeItem("canopy:geminiKey");
    toast.success("Saved your Gemini API key locally");
  };

  const exportBackup = () => {
    const keys = Object.keys(EMPTY_COLLECTIONS) as (keyof typeof EMPTY_COLLECTIONS)[];
    const data: Record<string, unknown> = { settings };
    keys.forEach((k) => (data[k] = state[k]));
    downloadFile(`canopy-backup-${new Date().toISOString().slice(0, 10)}.json`, JSON.stringify(data, null, 2));
  };

  const importBackup = (file: File) => {
    file.text().then((txt) => {
      try {
        const j = JSON.parse(txt);
        replaceAll(j);
        toast.success("Restored farm backup");
      } catch {
        toast.error("Invalid backup file");
      }
    });
  };

  return (
    <div className="space-y-6">
      <PageHeader
        emoji="⚙️"
        title="Settings, Cloud Sync & AI"
        subtitle="Farm profile, automatic cloud sync, Bring-Your-Own Gemini API key and portable backups."
      />

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <Card>
          <CardHeader title="Farm profile & location" subtitle="Used for your satellite farm map, live weather, solar angles and sowing calendars" />
          <div className="px-5 pb-5 grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Field label="Farm name">
              <Input value={settings.name} onChange={(e) => updateSettings({ name: e.target.value })} />
            </Field>
            <Field label="Grower name">
              <Input value={settings.owner} onChange={(e) => updateSettings({ owner: e.target.value })} />
            </Field>

            <Field
              label="Address / locality"
              hint="Type your address and select a match or click Search to automatically update your map coordinates."
              className="sm:col-span-2"
            >
              <div className="flex gap-2">
                <Input
                  value={addressInput}
                  onChange={(e) => {
                    setAddressInput(e.target.value);
                    updateSettings({ address: e.target.value });
                  }}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.preventDefault();
                      searchAndApplyAddress();
                    }
                  }}
                  placeholder="Street address, town, state or postcode…"
                />
                <Button onClick={searchAndApplyAddress} loading={searchingGeo} title="Find address & update coordinates">
                  <Search className="h-4 w-4" /> Find
                </Button>
              </div>
              <div className="mt-1.5 flex items-center justify-between">
                <button
                  type="button"
                  onClick={useCurrentGps}
                  className="inline-flex items-center gap-1 text-xs font-medium text-forest hover:underline"
                >
                  <MapPin className="h-3.5 w-3.5" /> Use my current GPS coordinates
                </button>
                <span className="text-[11px] text-muted">
                  Current map centre: {settings.lat.toFixed(4)}, {settings.lng.toFixed(4)}
                </span>
              </div>

              {geoResults.length > 0 && (
                <div className="mt-2 space-y-1 rounded-xl border border-border bg-surface-2 p-1.5 max-h-48 overflow-y-auto">
                  {geoResults.map((r, idx) => {
                    const label = labelFor(r);
                    return (
                      <button
                        key={`${r.latitude}-${r.longitude}-${idx}`}
                        type="button"
                        onClick={() => applyGeoResult(r)}
                        className="flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-left text-xs hover:bg-forest/10 transition"
                      >
                        <span className="flex items-center gap-2 min-w-0">
                          <MapPin className="h-3.5 w-3.5 shrink-0 text-forest" />
                          <span className="truncate font-medium text-ink">{label}</span>
                        </span>
                        <span className="shrink-0 text-[10px] text-muted">
                          {r.latitude.toFixed(4)}, {r.longitude.toFixed(4)}
                        </span>
                      </button>
                    );
                  })}
                </div>
              )}
            </Field>

            <Field label="Latitude">
              <Input
                type="number"
                step="0.0001"
                value={settings.lat}
                onChange={(e) => updateSettings({ lat: Number(e.target.value) })}
              />
            </Field>
            <Field label="Longitude">
              <Input
                type="number"
                step="0.0001"
                value={settings.lng}
                onChange={(e) => updateSettings({ lng: Number(e.target.value) })}
              />
            </Field>
            <Field label="Climate zone">
              <Select value={settings.climate} onChange={(e) => updateSettings({ climate: e.target.value as Climate })}>
                {CLIMATES.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.label}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Property size (ha)">
              <Input
                type="number"
                step="0.1"
                value={settings.areaHa}
                onChange={(e) => updateSettings({ areaHa: Number(e.target.value) })}
              />
            </Field>
            <Field label="Currency">
              <Input value={settings.currency} onChange={(e) => updateSettings({ currency: e.target.value })} />
            </Field>
            <Field label="NSW Lot / DP (optional)">
              <Input
                value={settings.lotDp ?? ""}
                onChange={(e) => updateSettings({ lotDp: e.target.value })}
                placeholder="e.g. Lot 12 DP 755684"
              />
            </Field>
            <Field label="Appearance">
              <div className="flex gap-1.5">
                {(
                  [
                    { id: "light", label: "Light", icon: Sun },
                    { id: "dark", label: "Dark", icon: Moon },
                    { id: "system", label: "Auto", icon: Sparkles },
                  ] as const
                ).map((opt) => {
                  const Icon = opt.icon;
                  const active = theme === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setTheme(opt.id)}
                      className={`flex-1 inline-flex items-center justify-center gap-1.5 h-10 rounded-xl border text-xs font-medium transition ${
                        active ? "border-forest bg-forest/10 text-forest" : "border-border bg-surface text-ink-2 hover:border-forest/30"
                      }`}
                    >
                      <Icon className="h-3.5 w-3.5" /> {opt.label}
                    </button>
                  );
                })}
              </div>
            </Field>
          </div>
        </Card>

        <div className="space-y-6">
          {/* Cloud Sync */}
          <Card>
            <CardHeader
              icon={<Cloud className="h-4 w-4" />}
              title="Cloud Sync"
              subtitle="Automatically keep your farm synced to the cloud across your phone, tablet and computer"
              action={
                <Badge tone={cloud.user ? "forest" : "default"}>
                  {cloud.user ? (cloud.status === "syncing" ? "Syncing…" : "Synced") : "Sync to cloud"}
                </Badge>
              }
            />
            <div className="px-5 pb-5 space-y-3 text-sm">
              {cloud.user ? (
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs text-muted">
                    Signed in as <strong className="text-ink">{cloud.user.email}</strong>
                  </span>
                  <div className="flex gap-2">
                    <Button size="sm" onClick={() => pushToCloud()} loading={cloud.status === "syncing"}>
                      <RefreshCw className="h-3.5 w-3.5" /> Sync to cloud
                    </Button>
                    <Button size="sm" variant="secondary" onClick={() => pullFromCloud()}>
                      Restore from cloud
                    </Button>
                    <Button size="sm" variant="ghost" onClick={() => setAuthOpen(true)}>
                      Account
                    </Button>
                  </div>
                </div>
              ) : (
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <p className="text-xs text-muted max-w-md">
                    Sign in or create an account to automatically sync your farm to the cloud across all your devices.
                  </p>
                  <Button onClick={() => setAuthOpen(true)}>
                    <Cloud className="h-4 w-4" /> Sync to cloud
                  </Button>
                </div>
              )}
            </div>
          </Card>

          {/* BYO Gemini Key */}
          <Card>
            <CardHeader
              icon={<KeyRound className="h-4 w-4" />}
              title="Bring Your Own Gemini API Key"
              subtitle="Calls Google Gemini 2.5 Flash directly from your browser — your key never leaves your device."
            />
            <div className="px-5 pb-5 space-y-3">
              <Field
                label="Google Gemini API Key"
                hint="Get a free key from aistudio.google.com/apikey — unlocks live AI chat & leaf/pest/mushroom photo diagnosis."
              >
                <div className="flex gap-2">
                  <Input type="password" value={geminiKey} onChange={(e) => setGeminiKey(e.target.value)} placeholder="AIza…" />
                  <Button onClick={saveKey}>Save</Button>
                </div>
              </Field>
            </div>
          </Card>

          {/* Multiple Design Scenarios / Properties */}
          <Card>
            <CardHeader
              icon={<Layers className="h-4 w-4" />}
              title="Properties & Design Scenarios"
              subtitle="Compare 'Current Land' vs '5-Year Vision' or manage multiple properties without overwriting your map."
            />
            <div className="px-5 pb-5 space-y-3">
              <div className="flex flex-wrap gap-2">
                <Input
                  value={scenarioName}
                  onChange={(e) => setScenarioName(e.target.value)}
                  placeholder="e.g. 5-Year Food Forest Vision"
                  className="flex-1 min-w-[180px]"
                />
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={() => {
                    const sc = createScenario(scenarioName || `${settings.name} — 5-Yr Vision`, "duplicate");
                    setScenarioName("");
                    toast.success(`Duplicated scenario: ${sc.name}`);
                  }}
                >
                  <Copy className="h-3.5 w-3.5" /> Duplicate
                </Button>
                <Button
                  size="sm"
                  onClick={() => {
                    const sc = createScenario(scenarioName || "New Property", "blank");
                    setScenarioName("");
                    toast.success(`Created blank property: ${sc.name}`);
                  }}
                >
                  <Plus className="h-3.5 w-3.5" /> New Blank
                </Button>
              </div>
              {scenarios.length > 0 && (
                <div className="space-y-1.5">
                  {scenarios.map((sc) => {
                    const active = sc.id === activeScenarioId;
                    return (
                      <div key={sc.id} className="flex items-center justify-between gap-2 rounded-xl border border-border bg-surface-2/60 px-3 py-2 text-xs">
                        <button
                          type="button"
                          onClick={() => {
                            switchScenario(sc.id);
                            toast.success(`Switched to ${sc.name}`);
                          }}
                          className="text-left flex-1 min-w-0"
                        >
                          <div className="font-semibold truncate text-ink">
                            {active ? "✓ " : ""}{sc.name}
                          </div>
                          <div className="text-[11px] text-muted">
                            {sc.data.features.length} map features · {sc.data.guilds.length} guilds
                          </div>
                        </button>
                        {active ? (
                          <Badge tone="forest">Active</Badge>
                        ) : (
                          <div className="flex items-center gap-1">
                            <Button size="sm" variant="secondary" onClick={() => switchScenario(sc.id)}>Load</Button>
                            <ConfirmButton onConfirm={() => { deleteScenario(sc.id); toast.success("Deleted scenario"); }}>
                              <Trash className="h-3.5 w-3.5 text-muted" />
                            </ConfirmButton>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </Card>

          {/* Export Master Plan PDF, Nursery CSV & Local Backup */}
          <Card>
            <CardHeader icon={<Database className="h-4 w-4" />} title="Master Plan PDF, Nursery CSV & Backup" subtitle="Export a print-ready permaculture report, alphabetical nursery order list, or JSON backup." />
            <div className="px-5 pb-5 flex flex-wrap gap-2">
              <Button
                onClick={() => {
                  exportPermacultureMasterPlanPdf(state, settings, allPlants);
                  toast.success("Downloaded Permaculture Master Plan PDF");
                }}
              >
                <FileText className="h-4 w-4" /> Master Plan PDF
              </Button>
              <Button
                variant="secondary"
                onClick={() => {
                  const n = exportNurseryOrderCsv(state, settings, allPlants);
                  toast.success(`Exported ${n} species to Nursery CSV`);
                }}
              >
                <FileSpreadsheet className="h-4 w-4" /> Nursery Order CSV
              </Button>
              <Button variant="secondary" onClick={exportBackup}>
                <Download className="h-4 w-4" /> Export backup (.json)
              </Button>
              <label className="inline-flex cursor-pointer items-center gap-2 rounded-xl border border-border bg-surface px-4 h-10 text-sm font-medium hover:bg-surface-2">
                <Upload className="h-4 w-4" /> Import backup
                <input type="file" accept=".json" className="hidden" onChange={(e) => e.target.files?.[0] && importBackup(e.target.files[0])} />
              </label>
              <Button
                variant="secondary"
                onClick={() => {
                  replaceAll({ ...buildDemo(), settings: DEMO_SETTINGS });
                  toast.success("Loaded Field to Forest demo farm");
                }}
              >
                <Sparkles className="h-4 w-4" /> Load Field to Forest demo
              </Button>
              <Button
                variant="danger"
                onClick={() => {
                  if (confirm("Reset all farm data? Export a backup first if needed.")) {
                    reset();
                    toast.success("Farm reset");
                  }
                }}
              >
                <RotateCcw className="h-4 w-4" /> Reset all data
              </Button>
            </div>
          </Card>
        </div>
      </div>

      <CloudAuthModal open={authOpen} onClose={() => setAuthOpen(false)} />
    </div>
  );
}
