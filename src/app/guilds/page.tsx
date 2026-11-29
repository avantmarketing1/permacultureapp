"use client";

import * as React from "react";
import { toast } from "sonner";
import { Check, FileSpreadsheet, FileText, Plus, Sparkles, Sprout, Trash, WandSparkles } from "lucide-react";
import { useAllPlants, useFarm, usePlantLookup } from "@/lib/store";
import { exportNurseryOrderCsv, exportPermacultureMasterPlanPdf } from "@/lib/export";
import { FUNCTIONS, LAYERS, type GuildMember, type PlantFunction } from "@/lib/types";
import { cn, todayISO } from "@/lib/utils";
import { Badge, Button, Card, CardHeader, ConfirmButton, EmptyState, FadeIn, Field, Input, Modal, PageHeader, Progress, Select, Textarea } from "@/components/ui";

const ESSENTIAL_FUNCTIONS: PlantFunction[] = [
  "food", "nitrogen-fixer", "dynamic-accumulator", "pollinator", "pest-repellent", "beneficial-insects", "mulch", "groundcover",
];

export default function GuildsPage() {
  const store = useFarm();
  const { guilds, features, settings, add, update, remove } = store;
  const plants = useAllPlants();
  const byId = usePlantLookup();

  const [selectedId, setSelectedId] = React.useState<string | null>(guilds[0]?.id ?? null);
  const selected = guilds.find((g) => g.id === selectedId) ?? guilds[0] ?? null;
  const [newOpen, setNewOpen] = React.useState(false);
  const [plantOpen, setPlantOpen] = React.useState(false);
  const [targetFeatureId, setTargetFeatureId] = React.useState("");
  const [plantDate, setPlantDate] = React.useState(todayISO());
  const [name, setName] = React.useState("");
  const [center, setCenter] = React.useState("apple");

  const plantGuildNow = () => {
    if (!selected) return;
    const feat = features.find((f) => f.id === targetFeatureId);
    const locLabel = feat ? feat.name : selected.name;
    const centerPlant = byId(selected.centerPlantId);

    // 1. Link guild to target map feature if chosen
    if (feat) {
      update("features", feat.id, { guildId: selected.id });
    }

    // 2. Log center tree + every companion member as planned/sown plantings
    const allMembers = [{ plantId: selected.centerPlantId, qty: 1 }, ...selected.members];
    for (const m of allMembers) {
      const p = byId(m.plantId);
      add("plantings", {
        plantId: m.plantId,
        variety: p?.name ?? m.plantId,
        featureId: feat?.id,
        location: locLabel,
        date: plantDate,
        qty: Math.max(1, m.qty || 1),
        status: "planned",
        notes: `Planted as part of ${selected.name} guild`,
      });
    }

    // 3. Auto-generate planting & spent-block mulching tasks
    const waterDue = new Date(`${plantDate}T12:00:00`);
    waterDue.setDate(waterDue.getDate() + 2);
    add("tasks", {
      title: `Plant & deep-water ${selected.name} (${allMembers.reduce((a, m) => a + (m.qty || 1), 0)} plants)`,
      description: `Anchor: ${centerPlant?.name ?? selected.centerPlantId}. Location: ${locLabel}.`,
      status: "todo",
      priority: "high",
      category: "planting",
      due: plantDate,
      recurrence: "none",
      featureId: feat?.id,
      createdAt: todayISO(),
    });
    add("tasks", {
      title: `Mulch ${selected.name} with woodchips & spent mushroom blocks`,
      description: `Top-dress fungal mulch 10 cm clear of tree collars around ${locLabel}.`,
      status: "todo",
      priority: "medium",
      category: "soil",
      due: waterDue.toISOString().slice(0, 10),
      recurrence: "none",
      featureId: feat?.id,
      createdAt: todayISO(),
    });

    setPlantOpen(false);
    toast.success(`Logged ${allMembers.length} species plantings + 2 setup tasks for ${selected.name}!`);
  };

  const trees = plants.filter((p) => p.layer === "canopy" || p.layer === "sub-canopy");

  const createGuild = (autoFill = false) => {
    const c = byId(center) ?? trees[0];
    const members: GuildMember[] = [];
    if (autoFill && c) {
      for (const comp of c.companions.slice(0, 6)) {
        if (byId(comp)) members.push({ plantId: comp, qty: 3 });
      }
      // Ensure core support roles exist
      const ensure = (fn: PlantFunction, fallback: string, qty = 3) => {
        const has = members.some((m) => byId(m.plantId)?.functions.includes(fn));
        if (!has && byId(fallback) && fallback !== c.id) members.push({ plantId: fallback, qty });
      };
      ensure("dynamic-accumulator", "comfrey", 4);
      ensure("nitrogen-fixer", settings.climate === "tropical" || settings.climate === "subtropical" ? "pigeon-pea" : "white-clover", 3);
      ensure("pest-repellent", "nasturtium", 5);
      ensure("pollinator", "borage", 3);
    }
    const g = add("guilds", {
      name: name.trim() || `${c.name} Guild`,
      centerPlantId: c.id,
      members,
      notes: "",
      createdAt: todayISO(),
    });
    setSelectedId(g.id);
    setNewOpen(false);
    setName("");
    toast.success(`Created ${g.name}`);
  };

  // Score & analysis of selected guild
  const analysis = React.useMemo(() => {
    if (!selected) return null;
    const centerPlant = byId(selected.centerPlantId);
    const allIds = [selected.centerPlantId, ...selected.members.map((m) => m.plantId)];
    const allPlants = allIds.map((id) => byId(id)).filter(Boolean) as typeof plants;
    const functions = new Set<PlantFunction>();
    const layers = new Set<string>();
    allPlants.forEach((p) => {
      p.functions.forEach((f) => functions.add(f));
      layers.add(p.layer);
    });
    const conflicts: [string, string][] = [];
    const synergies: [string, string][] = [];
    for (let i = 0; i < allPlants.length; i++) {
      for (let j = i + 1; j < allPlants.length; j++) {
        const a = allPlants[i], b = allPlants[j];
        if (a.antagonists.includes(b.id) || b.antagonists.includes(a.id)) conflicts.push([a.name, b.name]);
        if (a.companions.includes(b.id) || b.companions.includes(a.id)) synergies.push([a.name, b.name]);
      }
    }
    const covered = ESSENTIAL_FUNCTIONS.filter((f) => functions.has(f));
    const score = Math.max(0, Math.min(100, Math.round((covered.length / ESSENTIAL_FUNCTIONS.length) * 70 + Math.min(30, layers.size * 6) - conflicts.length * 15)));
    return { centerPlant, allPlants, functions, layers, conflicts, synergies, covered, score };
  }, [selected, byId]);

  const addMember = (plantId: string) => {
    if (!selected) return;
    const exists = selected.members.find((m) => m.plantId === plantId);
    const next = exists
      ? selected.members.map((m) => (m.plantId === plantId ? { ...m, qty: m.qty + 1 } : m))
      : [...selected.members, { plantId, qty: 3 }];
    update("guilds", selected.id, { members: next });
  };

  const setQty = (plantId: string, qty: number) => {
    if (!selected) return;
    const next = qty <= 0 ? selected.members.filter((m) => m.plantId !== plantId) : selected.members.map((m) => (m.plantId === plantId ? { ...m, qty } : m));
    update("guilds", selected.id, { members: next });
  };

  return (
    <div className="space-y-6">
      <PageHeader
        emoji="🌳"
        title="Guild Builder"
        subtitle="Design multi-layered plant communities where every species supports the centre tree — fixing nitrogen, mining minerals, attracting beneficials and suppressing weeds."
        actions={
          <div className="flex flex-wrap gap-2">
            {selected && (
              <Button variant="secondary" onClick={() => setPlantOpen(true)}>
                <Sprout className="h-4 w-4" /> Plant This Guild
              </Button>
            )}
            <Button
              variant="secondary"
              onClick={() => {
                const n = exportNurseryOrderCsv(store, settings, plants);
                toast.success(`Exported ${n} species to Nursery CSV`);
              }}
            >
              <FileSpreadsheet className="h-4 w-4" /> Nursery CSV
            </Button>
            <Button
              variant="secondary"
              onClick={() => {
                exportPermacultureMasterPlanPdf(store, settings, plants);
                toast.success("Downloaded Master Plan PDF");
              }}
            >
              <FileText className="h-4 w-4" /> PDF Plan
            </Button>
            <Button onClick={() => setNewOpen(true)}>
              <Plus className="h-4 w-4" /> New guild
            </Button>
          </div>
        }
      />

      {guilds.length === 0 || !selected || !analysis ? (
        <EmptyState
          emoji="🌳"
          title="No guilds designed yet"
          description="Start with a fruit or nut tree and we'll help you surround it with nitrogen fixers, dynamic accumulators, pollinators and living mulch."
          action={<Button onClick={() => setNewOpen(true)}><Plus className="h-4 w-4" /> Design your first guild</Button>}
        />
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* Guild selector + ecological score */}
          <div className="lg:col-span-4 space-y-4">
            <Card className="p-3 space-y-1">
              {guilds.map((g) => {
                const c = byId(g.centerPlantId);
                return (
                  <button
                    key={g.id}
                    onClick={() => setSelectedId(g.id)}
                    className={cn(
                      "flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left transition",
                      g.id === selected.id ? "bg-forest/12 text-forest font-semibold" : "hover:bg-bg-2",
                    )}
                  >
                    <span className="text-2xl">{c?.emoji ?? "🌳"}</span>
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-sm">{g.name}</div>
                      <div className="text-xs text-muted">{g.members.length} companion species</div>
                    </div>
                  </button>
                );
              })}
            </Card>

            <Card className="p-5 space-y-4">
              <div className="flex items-center justify-between">
                <div>
                  <div className="text-xs font-semibold uppercase tracking-wider text-muted">Guild completeness</div>
                  <div className="font-display text-3xl font-semibold mt-0.5">{analysis.score}/100</div>
                </div>
                <Badge tone={analysis.score >= 75 ? "forest" : analysis.score >= 50 ? "sun" : "terra"}>
                  {analysis.layers.size} layers · {analysis.covered.length}/{ESSENTIAL_FUNCTIONS.length} roles
                </Badge>
              </div>
              <Progress value={analysis.score} />

              <div className="space-y-1.5">
                <div className="text-xs font-semibold text-ink-2">Ecological functions covered</div>
                <div className="grid grid-cols-2 gap-1.5">
                  {ESSENTIAL_FUNCTIONS.map((fn) => {
                    const meta = FUNCTIONS.find((f) => f.id === fn)!;
                    const ok = analysis.functions.has(fn);
                    return (
                      <div key={fn} className={cn("flex items-center gap-1.5 rounded-lg px-2 py-1 text-xs", ok ? "bg-forest/10 text-forest font-medium" : "bg-bg-2 text-muted")}>
                        <span>{ok ? "✓" : "○"}</span>
                        <span className="truncate">{meta.emoji} {meta.label}</span>
                      </div>
                    );
                  })}
                </div>
              </div>

              {analysis.conflicts.length > 0 && (
                <div className="rounded-xl bg-terra/12 p-3 text-xs text-terra">
                  <strong>⚠️ Allelopathic / antagonist conflict:</strong>{" "}
                  {analysis.conflicts.map(([a, b]) => `${a} × ${b}`).join(", ")}
                </div>
              )}
              {analysis.synergies.length > 0 && (
                <div className="rounded-xl bg-forest/10 p-3 text-xs text-forest">
                  <strong>💚 Known synergies:</strong>{" "}
                  {analysis.synergies.map(([a, b]) => `${a} + ${b}`).join(" · ")}
                </div>
              )}
            </Card>
          </div>

          {/* Visualizer + members */}
          <FadeIn className="lg:col-span-8 space-y-6">
            <Card className="p-5">
              <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
                <div>
                  <h2 className="font-display text-2xl font-semibold">{selected.name}</h2>
                  <p className="text-xs text-muted">Centred on {analysis.centerPlant?.name} ({analysis.centerPlant?.latin}) — drip line radius ~{(analysis.centerPlant?.spacing ?? 4) / 2}m</p>
                </div>
                <ConfirmButton onConfirm={() => { remove("guilds", selected.id); setSelectedId(null); }}>
                  <Trash className="h-4 w-4 text-terra" />
                </ConfirmButton>
              </div>

              {/* Radial + cross-section SVG */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="rounded-2xl border border-border bg-bg-2/50 p-3">
                  <div className="text-[11px] font-semibold uppercase tracking-wider text-muted mb-1">Plan view (drip-line rings)</div>
                  <svg viewBox="-120 -120 240 240" className="w-full h-60">
                    <circle r="105" fill="#79a94418" stroke="#79a94455" strokeDasharray="3 3" />
                    <circle r="74" fill="#4f8a3c18" stroke="#4f8a3c55" strokeDasharray="3 3" />
                    <circle r="42" fill="#2f6b3a22" stroke="#2f6b3a66" />
                    {selected.members.map((m, idx) => {
                      const pl = byId(m.plantId);
                      if (!pl) return null;
                      const ring = pl.layer === "groundcover" || pl.layer === "root" ? 46 : pl.layer === "herbaceous" ? 76 : 98;
                      const dots = Math.min(8, m.qty);
                      return Array.from({ length: dots }).map((_, k) => {
                        const a = ((idx * 1.7 + (k / dots) * Math.PI * 2) % (Math.PI * 2));
                        const x = Math.cos(a) * ring;
                        const y = Math.sin(a) * ring;
                        return (
                          <g key={`${m.plantId}-${k}`} transform={`translate(${x},${y})`}>
                            <circle r="12" fill="var(--surface)" stroke="var(--border)" />
                            <text textAnchor="middle" dominantBaseline="central" fontSize="13">{pl.emoji}</text>
                          </g>
                        );
                      });
                    })}
                    <circle r="22" fill="var(--forest)" />
                    <text textAnchor="middle" dominantBaseline="central" fontSize="22">{analysis.centerPlant?.emoji ?? "🌳"}</text>
                  </svg>
                </div>

                {/* Vertical layer profile */}
                <div className="rounded-2xl border border-border bg-bg-2/50 p-3 flex flex-col justify-between">
                  <div className="text-[11px] font-semibold uppercase tracking-wider text-muted mb-2">Seven-layer profile</div>
                  <div className="space-y-1.5">
                    {LAYERS.map((l) => {
                      const inLayer = analysis.allPlants.filter((p) => p.layer === l.id);
                      return (
                        <div key={l.id} className="flex items-center gap-2 text-xs">
                          <span className="h-2.5 w-2.5 rounded-full shrink-0" style={{ background: l.color }} />
                          <span className="w-28 font-medium text-ink-2 truncate">{l.label}</span>
                          <div className="flex-1 flex flex-wrap gap-1">
                            {inLayer.length === 0 ? (
                              <span className="text-[11px] text-muted/60">— empty layer</span>
                            ) : (
                              inLayer.map((p) => (
                                <span key={p.id} className="inline-flex items-center gap-1 rounded-full bg-surface px-2 py-0.5 text-[11px] border border-border">
                                  {p.emoji} {p.name}
                                </span>
                              ))
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              </div>

              {/* Member list */}
              <div className="mt-5">
                <div className="text-xs font-semibold uppercase tracking-wider text-muted mb-2">Guild members</div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {selected.members.map((m) => {
                    const pl = byId(m.plantId);
                    if (!pl) return null;
                    return (
                      <div key={m.plantId} className="flex items-center gap-3 rounded-xl border border-border bg-surface-2/60 p-2.5">
                        <span className="text-2xl">{pl.emoji}</span>
                        <div className="min-w-0 flex-1">
                          <div className="text-sm font-semibold truncate">{pl.name}</div>
                          <div className="text-[11px] text-muted truncate">
                            {pl.layer} · {pl.functions.slice(0, 2).join(", ")}
                          </div>
                        </div>
                        <div className="flex items-center gap-1">
                          <button onClick={() => setQty(m.plantId, m.qty - 1)} className="h-7 w-7 rounded-lg border border-border bg-surface text-sm">−</button>
                          <span className="w-6 text-center text-xs font-semibold">{m.qty}</span>
                          <button onClick={() => setQty(m.plantId, m.qty + 1)} className="h-7 w-7 rounded-lg border border-border bg-surface text-sm">+</button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              <div className="mt-4">
                <Field label="Guild notes">
                  <Textarea value={selected.notes} onChange={(e) => update("guilds", selected.id, { notes: e.target.value })} placeholder="Chop-and-drop schedule, irrigation, observations…" />
                </Field>
              </div>
            </Card>

            {/* Suggestions */}
            <Card>
              <CardHeader
                icon={<WandSparkles className="h-4 w-4" />}
                title="Add companion species"
                subtitle="Recommended for your climate and missing guild roles"
              />
              <div className="px-5 pb-5 grid grid-cols-2 sm:grid-cols-4 gap-2">
                {plants
                  .filter((p) => p.id !== selected.centerPlantId && p.climates.includes(settings.climate))
                  .sort((a, b) => {
                    const aComp = analysis.centerPlant?.companions.includes(a.id) ? -2 : 0;
                    const bComp = analysis.centerPlant?.companions.includes(b.id) ? -2 : 0;
                    return aComp - bComp;
                  })
                  .slice(0, 16)
                  .map((p) => {
                    const isComp = analysis.centerPlant?.companions.includes(p.id);
                    return (
                      <button
                        key={p.id}
                        onClick={() => addMember(p.id)}
                        className="flex items-center gap-2 rounded-xl border border-border bg-surface-2/60 p-2.5 text-left text-xs transition hover:border-forest/40"
                      >
                        <span className="text-xl">{p.emoji}</span>
                        <div className="min-w-0 flex-1">
                          <div className="font-semibold truncate">{p.name}</div>
                          <div className="text-[10px] text-muted truncate">{isComp ? "💚 Companion" : p.functions[0]}</div>
                        </div>
                        <Plus className="h-3.5 w-3.5 text-forest shrink-0" />
                      </button>
                    );
                  })}
              </div>
            </Card>
          </FadeIn>
        </div>
      )}

      <Modal
        open={newOpen}
        onClose={() => setNewOpen(false)}
        title="New tree guild"
        description="Choose a focal canopy or sub-canopy tree. Canopy can auto-populate companions for your climate."
        footer={
          <>
            <Button variant="ghost" onClick={() => setNewOpen(false)}>Cancel</Button>
            <Button variant="secondary" onClick={() => createGuild(false)}>Start blank</Button>
            <Button onClick={() => createGuild(true)}><Sparkles className="h-4 w-4" /> Auto-build guild</Button>
          </>
        }
      >
        <div className="space-y-4">
          <Field label="Centre tree">
            <Select value={center} onChange={(e) => setCenter(e.target.value)}>
              {trees.map((t) => <option key={t.id} value={t.id}>{t.emoji} {t.name} ({t.latin})</option>)}
            </Select>
          </Field>
          <Field label="Guild name (optional)">
            <Input value={name} onChange={(e) => setName(e.target.value)} placeholder={`e.g. Orchard ${byId(center)?.name} Guild`} />
          </Field>
        </div>
      </Modal>

      <Modal
        open={plantOpen}
        onClose={() => setPlantOpen(false)}
        title={`Plant Guild: ${selected?.name ?? ""}`}
        description="Logs the anchor tree + every companion species into your plantings, links the guild to a map zone, and schedules watering & spent-block mulching tasks."
        footer={
          <>
            <Button variant="ghost" onClick={() => setPlantOpen(false)}>Cancel</Button>
            <Button onClick={plantGuildNow}><Sprout className="h-4 w-4" /> Log Plantings &amp; Tasks</Button>
          </>
        }
      >
        <div className="space-y-4">
          <Field label="Target Map Zone / Food Forest (optional)">
            <Select value={targetFeatureId} onChange={(e) => setTargetFeatureId(e.target.value)}>
              <option value="">No map zone linked</option>
              {features.map((f) => (
                <option key={f.id} value={f.id}>{f.name} ({f.category})</option>
              ))}
            </Select>
          </Field>
          <Field label="Target planting date">
            <Input type="date" value={plantDate} onChange={(e) => setPlantDate(e.target.value)} />
          </Field>
          {selected && (
            <div className="rounded-xl bg-bg-2 p-3 text-xs text-muted">
              Will log <strong className="text-ink">{selected.members.length + 1} species</strong> ({selected.members.reduce((a, m) => a + (m.qty || 1), 1)} total stems) plus 2 setup tasks.
            </div>
          )}
        </div>
      </Modal>
    </div>
  );
}
