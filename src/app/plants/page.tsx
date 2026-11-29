"use client";

import * as React from "react";
import { useSearchParams } from "next/navigation";
import { toast } from "sonner";
import { Globe, Plus, Search, Sprout, Trash } from "lucide-react";
import { useAllAnimalBreeds, useAllPlants, useFarm, usePlantLookup } from "@/lib/store";
import { ANIMAL_ROLES, type AnimalBreed, type AnimalRole } from "@/lib/animal-catalog";
import {
  CLIMATES, FUNCTIONS, LAYERS,
  type Climate, type Layer, type Lifecycle, type Plant, type PlantFunction, type Species, type Sun, type Water,
} from "@/lib/types";
import { canSowNow, MONTHS, sowMonths } from "@/lib/seasons";
import { cn, todayISO } from "@/lib/utils";
import {
  Badge, Button, Card, ConfirmButton, Field, Input, Modal, PageHeader, Select, Tabs, Textarea, Toggle,
} from "@/components/ui";

type Kingdom = "all" | "plants" | "fungi" | "animals";

export default function PlantsPage() {
  const sp = useSearchParams();
  const settings = useFarm((s) => s.settings);
  const updateSettings = useFarm((s) => s.updateSettings);
  const features = useFarm((s) => s.features);
  const add = useFarm((s) => s.add);
  const remove = useFarm((s) => s.remove);
  const plants = useAllPlants();
  const breeds = useAllAnimalBreeds();
  const byId = usePlantLookup();

  const [kingdom, setKingdom] = React.useState<Kingdom>("all");
  const [q, setQ] = React.useState("");
  const [layer, setLayer] = React.useState<Layer | "all">("all");
  const [fn, setFn] = React.useState<PlantFunction | "all">("all");
  const [sunFilter, setSunFilter] = React.useState<Sun | "all">("all");
  const [waterFilter, setWaterFilter] = React.useState<Water | "all">("all");
  const [roleFilter, setRoleFilter] = React.useState<AnimalRole | "all">("all");
  const [matchClimate, setMatchClimate] = React.useState(true);
  const [sowNowOnly, setSowNowOnly] = React.useState(false);

  const [detailPlant, setDetailPlant] = React.useState<Plant | null>(() => byId(sp.get("id") ?? undefined) ?? null);
  const [detailBreed, setDetailBreed] = React.useState<AnimalBreed | null>(null);
  const [customOpen, setCustomOpen] = React.useState(false);

  React.useEffect(() => {
    const id = sp.get("id");
    if (id) setDetailPlant(byId(id) ?? null);
  }, [sp, byId]);

  const onlyPlants = plants.filter((p) => p.layer !== "fungi");
  const onlyFungi = plants.filter((p) => p.layer === "fungi");

  const filteredPlants = plants.filter((p) => {
    if (kingdom === "plants" && p.layer === "fungi") return false;
    if (kingdom === "fungi" && p.layer !== "fungi") return false;
    if (kingdom === "animals") return false;
    if (layer !== "all" && p.layer !== layer) return false;
    if (fn !== "all" && !p.functions.includes(fn)) return false;
    if (sunFilter !== "all" && p.sun !== sunFilter) return false;
    if (waterFilter !== "all" && p.water !== waterFilter) return false;
    if (matchClimate && !p.climates.includes(settings.climate)) return false;
    if (sowNowOnly && !canSowNow(p, settings.climate, settings.lat)) return false;
    if (q.trim()) {
      const s = q.toLowerCase();
      return p.name.toLowerCase().includes(s) || p.latin.toLowerCase().includes(s) || p.notes.toLowerCase().includes(s);
    }
    return true;
  });

  const filteredBreeds = breeds.filter((b) => {
    if (kingdom === "plants" || kingdom === "fungi") return false;
    if (roleFilter !== "all" && !b.roles.includes(roleFilter)) return false;
    if (matchClimate && !b.climates.includes(settings.climate)) return false;
    if (q.trim()) {
      const s = q.toLowerCase();
      return b.name.toLowerCase().includes(s) || b.latin.toLowerCase().includes(s) || b.notes.toLowerCase().includes(s) || b.forage.toLowerCase().includes(s);
    }
    return true;
  });

  const [quickPlant, setQuickPlant] = React.useState<Plant | null>(null);
  const [quickPlantQty, setQuickPlantQty] = React.useState("6");
  const [quickPlantFeatureId, setQuickPlantFeatureId] = React.useState("");
  const [quickBreed, setQuickBreed] = React.useState<AnimalBreed | null>(null);
  const [quickBreedQty, setQuickBreedQty] = React.useState("6");

  const logPlanting = (plant: Plant) => {
    setQuickPlant(plant);
    setQuickPlantQty("6");
    setQuickPlantFeatureId(features[0]?.id ?? "");
  };

  const confirmLogPlanting = () => {
    if (!quickPlant) return;
    const qty = Number(quickPlantQty);
    if (!Number.isFinite(qty) || qty <= 0) return;
    const feat = features.find((f) => f.id === quickPlantFeatureId);
    add("plantings", {
      plantId: quickPlant.id,
      variety: "",
      featureId: feat?.id,
      location: feat?.name ?? "Garden",
      date: todayISO(),
      qty,
      status: "sown",
      notes: "",
    });
    toast.success(`Logged ${qty} × ${quickPlant.name}`);
    setQuickPlant(null);
  };

  const addBreedToFarm = (b: AnimalBreed) => {
    setQuickBreed(b);
    setQuickBreedQty("6");
  };

  const confirmAddBreed = () => {
    if (!quickBreed) return;
    const count = Number(quickBreedQty);
    if (!Number.isFinite(count) || count <= 0) return;
    add("animals", {
      name: quickBreed.name,
      species: quickBreed.species,
      breed: quickBreed.name,
      count,
      notes: quickBreed.notes,
    });
    toast.success(`Added ${count} × ${quickBreed.name} to your farm`);
    setQuickBreed(null);
    setDetailBreed(null);
  };

  return (
    <div className="space-y-6">
      <PageHeader
        emoji="🌿"
        title="Species Encyclopedia"
        subtitle={`${onlyPlants.length} permaculture plants, ${onlyFungi.length} gourmet & medicinal fungi, and ${breeds.length} livestock & beneficial animal breeds — pre-configured for every climate.`}
        actions={
          <Button onClick={() => setCustomOpen(true)}>
            <Plus className="h-4 w-4" /> Add custom species
          </Button>
        }
      />

      {/* Farm Climate Banner */}
      <Card className="p-4 bg-gradient-to-r from-forest/8 via-surface to-moss/10 border-forest/25">
        <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
          <div className="flex items-center gap-3">
            <div className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-forest text-white dark:text-[#0d130f]">
              <Globe className="h-5 w-5" />
            </div>
            <div>
              <div className="text-xs font-semibold uppercase tracking-wider text-forest">Your Farm Climate Zone</div>
              <div className="text-sm text-ink-2">
                Assign your farm&apos;s climate below to filter the entire plant, mushroom &amp; animal library for your conditions.
              </div>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Select
              value={settings.climate}
              onChange={(e) => {
                const c = e.target.value as Climate;
                updateSettings({ climate: c });
                toast.success(`Farm climate set to ${c}`);
              }}
              className="w-auto font-semibold"
            >
              {CLIMATES.map((c) => (
                <option key={c.id} value={c.id}>
                  🌍 {c.label} — {c.blurb}
                </option>
              ))}
            </Select>
            <Toggle
              checked={matchClimate}
              onChange={setMatchClimate}
              label={`Only show species for ${settings.climate}`}
            />
          </div>
        </div>
      </Card>

      {/* Kingdom + Condition Filters */}
      <Card className="p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <Tabs
            value={kingdom}
            onChange={(k) => {
              setKingdom(k);
              if (k === "fungi") setLayer("all");
            }}
            tabs={[
              { id: "all", label: "All Species", count: filteredPlants.length + filteredBreeds.length },
              { id: "plants", label: "🌿 Plants & Trees", count: filteredPlants.filter((p) => p.layer !== "fungi").length },
              { id: "fungi", label: "🍄 Fungi & Mushrooms", count: filteredPlants.filter((p) => p.layer === "fungi").length },
              { id: "animals", label: "🐓 Animals & Bees", count: filteredBreeds.length },
            ]}
          />
          {kingdom !== "animals" && (
            <Toggle checked={sowNowOnly} onChange={setSowNowOnly} label="Sow / inoculate this month" />
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <div className="relative flex-1 min-w-[220px]">
            <Search className="absolute left-3 top-3 h-4 w-4 text-muted" />
            <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search common name, Latin name, notes or forage…" className="pl-9" />
          </div>

          {kingdom !== "animals" && (
            <>
              <Select value={fn} onChange={(e) => setFn(e.target.value as PlantFunction | "all")} className="w-auto">
                <option value="all">All ecological functions</option>
                {FUNCTIONS.map((f) => <option key={f.id} value={f.id}>{f.emoji} {f.label}</option>)}
              </Select>
              <Select value={sunFilter} onChange={(e) => setSunFilter(e.target.value as Sun | "all")} className="w-auto">
                <option value="all">☀️ Any sun</option>
                <option value="full">☀️ Full sun</option>
                <option value="part">⛅ Part shade</option>
                <option value="shade">🌑 Deep shade</option>
              </Select>
              <Select value={waterFilter} onChange={(e) => setWaterFilter(e.target.value as Water | "all")} className="w-auto">
                <option value="all">💧 Any water</option>
                <option value="low">💧 Low / Drought-hardy</option>
                <option value="medium">💧💧 Medium</option>
                <option value="high">💧💧💧 High / Moisture-loving</option>
              </Select>
            </>
          )}

          {(kingdom === "animals" || kingdom === "all") && (
            <Select value={roleFilter} onChange={(e) => setRoleFilter(e.target.value as AnimalRole | "all")} className="w-auto">
              <option value="all">🐾 All animal roles</option>
              {ANIMAL_ROLES.map((r) => <option key={r.id} value={r.id}>{r.emoji} {r.label}</option>)}
            </Select>
          )}
        </div>

        {kingdom !== "fungi" && kingdom !== "animals" && (
          <Tabs
            value={layer}
            onChange={setLayer}
            tabs={[{ id: "all", label: "All layers" }, ...LAYERS.map((l) => ({ id: l.id, label: l.label }))]}
          />
        )}
      </Card>

      {/* Plants & Fungi Grid */}
      {filteredPlants.length > 0 && (
        <div className="space-y-3">
          {kingdom === "all" && (
            <h2 className="font-display text-xl font-semibold text-ink">
              🌿 Plants &amp; 🍄 Fungi ({filteredPlants.length})
            </h2>
          )}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
            {filteredPlants.map((p) => {
              const sow = canSowNow(p, settings.climate, settings.lat);
              const suitsFarm = p.climates.includes(settings.climate);
              const layerMeta = LAYERS.find((l) => l.id === p.layer);
              return (
                <Card
                  key={p.id}
                  onClick={() => setDetailPlant(p)}
                  className="group cursor-pointer p-4 transition hover:-translate-y-0.5 hover:border-forest/40 flex flex-col justify-between"
                >
                  <div>
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-center gap-3 min-w-0">
                        <span className="grid h-12 w-12 shrink-0 place-items-center rounded-2xl bg-bg-2 text-2xl">{p.emoji}</span>
                        <div className="min-w-0">
                          <div className="font-semibold text-ink group-hover:text-forest truncate">{p.name}</div>
                          <div className="text-xs italic text-muted truncate">{p.latin}</div>
                        </div>
                      </div>
                      <div className="flex flex-col items-end gap-1 shrink-0">
                        {sow && <Badge tone="forest">Sow now</Badge>}
                        {p.custom && <Badge tone="sun">Custom</Badge>}
                      </div>
                    </div>
                    <div className="mt-3 flex flex-wrap gap-1">
                      <span className="rounded-full px-2 py-0.5 text-[10px] font-semibold text-white" style={{ background: layerMeta?.color }}>
                        {layerMeta?.label}
                      </span>
                      {p.functions.slice(0, 3).map((f) => {
                        const fm = FUNCTIONS.find((x) => x.id === f);
                        return <Badge key={f}>{fm?.emoji} {fm?.label}</Badge>;
                      })}
                    </div>
                    {p.notes && <p className="mt-2 text-xs text-muted line-clamp-2">{p.notes}</p>}
                  </div>
                  <div className="mt-3 pt-2.5 border-t border-border/60 flex items-center justify-between text-[11px] text-muted">
                    <span>☀️ {p.sun} · 💧 {p.water}</span>
                    <span>{suitsFarm ? `✓ ${settings.climate}` : p.climates.slice(0, 2).join(", ")} · {p.yieldIn}</span>
                  </div>
                </Card>
              );
            })}
          </div>
        </div>
      )}

      {/* Animals & Beneficials Grid */}
      {filteredBreeds.length > 0 && (
        <div className="space-y-3 pt-2">
          {kingdom === "all" && (
            <h2 className="font-display text-xl font-semibold text-ink">
              🐓 Livestock, Bees, Worms &amp; Aquaculture ({filteredBreeds.length})
            </h2>
          )}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
            {filteredBreeds.map((b) => (
              <Card
                key={b.id}
                onClick={() => setDetailBreed(b)}
                className="group cursor-pointer p-4 transition hover:-translate-y-0.5 hover:border-forest/40 flex flex-col justify-between"
              >
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-3 min-w-0">
                      <span className="grid h-12 w-12 shrink-0 place-items-center rounded-2xl bg-bg-2 text-2xl">{b.emoji}</span>
                      <div className="min-w-0">
                        <div className="font-semibold text-ink group-hover:text-forest truncate">{b.name}</div>
                        <div className="text-xs italic text-muted truncate">{b.latin}</div>
                      </div>
                    </div>
                    {b.custom && <Badge tone="sun">Custom</Badge>}
                  </div>
                  <div className="mt-3 flex flex-wrap gap-1">
                    {b.roles.map((r) => {
                      const rm = ANIMAL_ROLES.find((x) => x.id === r);
                      return <Badge key={r} tone="forest">{rm?.emoji} {rm?.label}</Badge>;
                    })}
                  </div>
                  <p className="mt-2 text-xs text-muted line-clamp-2">{b.notes}</p>
                </div>
                <div className="mt-3 pt-2.5 border-t border-border/60 flex items-center justify-between text-[11px] text-muted">
                  <span className="truncate">{b.yieldInfo}</span>
                </div>
              </Card>
            ))}
          </div>
        </div>
      )}

      {/* Plant / Fungi Detail Modal */}
      <Modal
        open={!!detailPlant}
        onClose={() => setDetailPlant(null)}
        title={detailPlant ? `${detailPlant.emoji} ${detailPlant.name}` : ""}
        description={detailPlant?.latin}
        size="lg"
        footer={
          detailPlant && (
            <>
              {detailPlant.custom && (
                <ConfirmButton
                  onConfirm={() => {
                    remove("customPlants", detailPlant.id);
                    setDetailPlant(null);
                    toast.success("Removed custom species");
                  }}
                >
                  <Trash className="h-4 w-4 text-terra" />
                </ConfirmButton>
              )}
              <Button variant="ghost" onClick={() => setDetailPlant(null)}>Close</Button>
              <Button onClick={() => logPlanting(detailPlant)}>
                <Sprout className="h-4 w-4" /> {detailPlant.layer === "fungi" ? "Log inoculation / batch" : "Plant this on my farm"}
              </Button>
            </>
          )
        }
      >
        {detailPlant && (
          <div className="space-y-4 text-sm">
            {detailPlant.notes && <p className="rounded-xl bg-bg-2 p-3.5 text-ink-2">{detailPlant.notes}</p>}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
              <div className="rounded-xl border border-border p-3"><div className="text-muted">Layer</div><div className="font-semibold capitalize mt-0.5">{detailPlant.layer}</div></div>
              <div className="rounded-xl border border-border p-3"><div className="text-muted">Spacing / Height</div><div className="font-semibold mt-0.5">{detailPlant.spacing}m · {detailPlant.height}m tall</div></div>
              <div className="rounded-xl border border-border p-3"><div className="text-muted">Sun / Water</div><div className="font-semibold capitalize mt-0.5">{detailPlant.sun} sun · {detailPlant.water}</div></div>
              <div className="rounded-xl border border-border p-3"><div className="text-muted">Time to yield</div><div className="font-semibold mt-0.5">{detailPlant.yieldIn}</div></div>
            </div>

            <div>
              <div className="text-xs font-semibold uppercase tracking-wider text-muted mb-1.5">Suitable Climates</div>
              <div className="flex flex-wrap gap-1.5">
                {CLIMATES.map((c) => {
                  const ok = detailPlant.climates.includes(c.id);
                  return (
                    <Badge key={c.id} tone={ok ? (c.id === settings.climate ? "forest" : "moss") : "default"}>
                      {ok ? "✓" : "—"} {c.label}
                    </Badge>
                  );
                })}
              </div>
            </div>

            <div>
              <div className="text-xs font-semibold uppercase tracking-wider text-muted mb-1.5">Sowing / Inoculation window ({settings.climate})</div>
              <div className="grid grid-cols-12 gap-1 text-center text-[11px]">
                {MONTHS.map((m, i) => {
                  const on = sowMonths(detailPlant, settings.climate, settings.lat).has(i + 1);
                  return (
                    <div key={m} className={cn("rounded-lg py-1.5 font-medium", on ? "bg-forest text-white dark:text-[#0d130f]" : "bg-bg-2 text-muted")}>{m}</div>
                  );
                })}
              </div>
            </div>

            {detailPlant.companions.length > 0 && (
              <div>
                <div className="text-xs font-semibold uppercase tracking-wider text-muted mb-1.5">Companions (helps or is helped by)</div>
                <div className="flex flex-wrap gap-1.5">
                  {detailPlant.companions.map((id) => {
                    const c = byId(id);
                    return c ? (
                      <button key={id} onClick={() => setDetailPlant(c)} className="rounded-full border border-forest/30 bg-forest/10 px-2.5 py-1 text-xs font-medium text-forest">
                        {c.emoji} {c.name}
                      </button>
                    ) : null;
                  })}
                </div>
              </div>
            )}

            {detailPlant.antagonists.length > 0 && (
              <div>
                <div className="text-xs font-semibold uppercase tracking-wider text-muted mb-1.5">Keep apart from</div>
                <div className="flex flex-wrap gap-1.5">
                  {detailPlant.antagonists.map((id) => {
                    const c = byId(id);
                    return <Badge key={id} tone="terra">{c ? `${c.emoji} ${c.name}` : id}</Badge>;
                  })}
                </div>
              </div>
            )}
          </div>
        )}
      </Modal>

      {/* Animal Breed Detail Modal */}
      <Modal
        open={!!detailBreed}
        onClose={() => setDetailBreed(null)}
        title={detailBreed ? `${detailBreed.emoji} ${detailBreed.name}` : ""}
        description={detailBreed?.latin}
        size="lg"
        footer={
          detailBreed && (
            <>
              {detailBreed.custom && (
                <ConfirmButton
                  onConfirm={() => {
                    remove("customAnimalBreeds", detailBreed.id);
                    setDetailBreed(null);
                    toast.success("Removed custom breed");
                  }}
                >
                  <Trash className="h-4 w-4 text-terra" />
                </ConfirmButton>
              )}
              <Button variant="ghost" onClick={() => setDetailBreed(null)}>Close</Button>
              <Button onClick={() => addBreedToFarm(detailBreed)}>
                <Plus className="h-4 w-4" /> Add to my farm
              </Button>
            </>
          )
        }
      >
        {detailBreed && (
          <div className="space-y-4 text-sm">
            <p className="rounded-xl bg-bg-2 p-3.5 text-ink-2">{detailBreed.notes}</p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
              <div className="rounded-xl border border-border p-3"><div className="text-muted">Yield &amp; Output</div><div className="font-semibold mt-0.5">{detailBreed.yieldInfo}</div></div>
              <div className="rounded-xl border border-border p-3"><div className="text-muted">Space &amp; Housing</div><div className="font-semibold mt-0.5">{detailBreed.space}</div></div>
              <div className="rounded-xl border border-border p-3 sm:col-span-2"><div className="text-muted">Permaculture Forage &amp; Diet</div><div className="font-semibold mt-0.5">{detailBreed.forage}</div></div>
            </div>
            <div>
              <div className="text-xs font-semibold uppercase tracking-wider text-muted mb-1.5">Suitable Climates</div>
              <div className="flex flex-wrap gap-1.5">
                {CLIMATES.map((c) => {
                  const ok = detailBreed.climates.includes(c.id);
                  return (
                    <Badge key={c.id} tone={ok ? (c.id === settings.climate ? "forest" : "moss") : "default"}>
                      {ok ? "✓" : "—"} {c.label}
                    </Badge>
                  );
                })}
              </div>
            </div>
          </div>
        )}
      </Modal>

      <NewSpeciesModal open={customOpen} onClose={() => setCustomOpen(false)} />

      <Modal
        open={Boolean(quickPlant)}
        onClose={() => setQuickPlant(null)}
        title={quickPlant ? `Log Planting — ${quickPlant.emoji} ${quickPlant.name}` : ""}
        footer={
          <>
            <Button variant="ghost" onClick={() => setQuickPlant(null)}>Cancel</Button>
            <Button onClick={confirmLogPlanting}>Save Planting</Button>
          </>
        }
      >
        <div className="space-y-3">
          <Field label="Quantity planting / inoculating">
            <Input type="number" min={1} value={quickPlantQty} onChange={(e) => setQuickPlantQty(e.target.value)} autoFocus />
          </Field>
          {features.length > 0 && (
            <Field label="Map Zone / Bed">
              <Select value={quickPlantFeatureId} onChange={(e) => setQuickPlantFeatureId(e.target.value)}>
                <option value="">Garden (unassigned)</option>
                {features.map((f) => <option key={f.id} value={f.id}>{f.name}</option>)}
              </Select>
            </Field>
          )}
        </div>
      </Modal>

      <Modal
        open={Boolean(quickBreed)}
        onClose={() => setQuickBreed(null)}
        title={quickBreed ? `Add ${quickBreed.emoji} ${quickBreed.name}` : ""}
        footer={
          <>
            <Button variant="ghost" onClick={() => setQuickBreed(null)}>Cancel</Button>
            <Button onClick={confirmAddBreed}>Add to Farm</Button>
          </>
        }
      >
        <Field label="How many (head / hives / bins)?">
          <Input type="number" min={1} value={quickBreedQty} onChange={(e) => setQuickBreedQty(e.target.value)} autoFocus />
        </Field>
      </Modal>
    </div>
  );
}

function NewSpeciesModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const add = useFarm((s) => s.add);
  const settings = useFarm((s) => s.settings);
  const [kind, setKind] = React.useState<"plant" | "fungi" | "animal">("plant");
  const [name, setName] = React.useState("");
  const [latin, setLatin] = React.useState("");
  const [emoji, setEmoji] = React.useState("🌱");
  const [layer, setLayer] = React.useState<Layer>("herbaceous");
  const [lifecycle, setLifecycle] = React.useState<Lifecycle>("perennial");
  const [sun, setSun] = React.useState<Sun>("full");
  const [water, setWater] = React.useState<Water>("medium");
  const [spacing, setSpacing] = React.useState(0.5);
  const [height, setHeight] = React.useState(1);
  const [yieldIn, setYieldIn] = React.useState("1 season");
  const [sowSpec, setSowSpec] = React.useState("9-11,3-4");
  const [selectedClimates, setSelectedClimates] = React.useState<Climate[]>([settings.climate]);
  const [selectedFns, setSelectedFns] = React.useState<PlantFunction[]>(["food"]);
  const [species, setSpecies] = React.useState<Species>("chicken");
  const [selectedRoles, setSelectedRoles] = React.useState<AnimalRole[]>(["eggs"]);
  const [space, setSpace] = React.useState("4 m²/head");
  const [forage, setForage] = React.useState("Pasture, fodder trees & scraps");
  const [notes, setNotes] = React.useState("");

  React.useEffect(() => {
    if (kind === "fungi") {
      setEmoji("🍄");
      setLayer("fungi");
      setSun("shade");
      setWater("high");
      setYieldIn("3–5 weeks");
    } else if (kind === "animal") {
      setEmoji("🐓");
    } else {
      setEmoji("🌱");
      if (layer === "fungi") setLayer("herbaceous");
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [kind]);

  const toggleClimate = (c: Climate) => {
    setSelectedClimates((prev) => (prev.includes(c) ? prev.filter((x) => x !== c) : [...prev, c]));
  };

  const toggleFn = (f: PlantFunction) => {
    setSelectedFns((prev) => (prev.includes(f) ? prev.filter((x) => x !== f) : [...prev, f]));
  };

  const toggleRole = (r: AnimalRole) => {
    setSelectedRoles((prev) => (prev.includes(r) ? prev.filter((x) => x !== r) : [...prev, r]));
  };

  const save = () => {
    if (!name.trim()) return;
    const climates = selectedClimates.length ? selectedClimates : [settings.climate];
    if (kind === "animal") {
      add("customAnimalBreeds", {
        name,
        latin,
        emoji,
        species,
        climates,
        roles: selectedRoles.length ? selectedRoles : ["eggs"],
        space,
        yieldInfo: yieldIn,
        forage,
        notes,
        custom: true,
      });
      toast.success(`Added ${name} to your Animal Library`);
    } else {
      const sowMap: Partial<Record<Climate, string>> = {};
      climates.forEach((c) => (sowMap[c] = sowSpec));
      add("customPlants", {
        name,
        latin,
        emoji,
        layer: kind === "fungi" ? "fungi" : layer,
        lifecycle,
        functions: selectedFns.length ? selectedFns : ["food"],
        sun,
        water,
        climates,
        spacing,
        height,
        yieldIn,
        companions: [],
        antagonists: [],
        sow: sowMap,
        notes,
        custom: true,
      });
      toast.success(`Added ${name} to your Species Library`);
    }
    setName("");
    setLatin("");
    setNotes("");
    onClose();
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Add custom plant, fungus or animal breed"
      size="lg"
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>Cancel</Button>
          <Button onClick={save}>Save to library</Button>
        </>
      }
    >
      <div className="space-y-4">
        <Tabs
          value={kind}
          onChange={setKind}
          tabs={[
            { id: "plant", label: "🌿 Plant / Tree" },
            { id: "fungi", label: "🍄 Fungus / Mushroom" },
            { id: "animal", label: "🐓 Animal Breed" },
          ]}
        />

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <Field label="Common / Breed name" className="sm:col-span-2">
            <Input value={name} onChange={(e) => setName(e.target.value)} placeholder={kind === "fungi" ? "e.g. Blue Oyster" : kind === "animal" ? "e.g. Araucana" : "e.g. Atherton Raspberry"} />
          </Field>
          <Field label="Emoji">
            <Input value={emoji} onChange={(e) => setEmoji(e.target.value)} />
          </Field>
          <Field label="Latin / Scientific name" className="sm:col-span-2">
            <Input value={latin} onChange={(e) => setLatin(e.target.value)} placeholder="Optional" />
          </Field>
          <Field label={kind === "animal" ? "Expected yield / output" : "Time to yield"}>
            <Input value={yieldIn} onChange={(e) => setYieldIn(e.target.value)} placeholder={kind === "animal" ? "240 blue eggs/yr" : "60 days / 3 yrs"} />
          </Field>
        </div>

        {/* Climate selector */}
        <div>
          <div className="text-xs font-semibold text-ink-2 mb-1.5">Suitable climates (click to toggle)</div>
          <div className="flex flex-wrap gap-1.5">
            {CLIMATES.map((c) => {
              const on = selectedClimates.includes(c.id);
              return (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => toggleClimate(c.id)}
                  className={cn(
                    "rounded-full px-3 py-1 text-xs font-medium border transition",
                    on ? "bg-forest text-white dark:text-[#0d130f] border-forest" : "border-border bg-surface-2 text-muted",
                  )}
                >
                  {on ? "✓ " : ""}{c.label}
                </button>
              );
            })}
          </div>
        </div>

        {kind === "animal" ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Field label="Species category">
              <Select value={species} onChange={(e) => setSpecies(e.target.value as Species)}>
                {(["chicken", "duck", "goose", "quail", "goat", "sheep", "cattle", "pig", "bees", "rabbit", "other"] as Species[]).map((s) => (
                  <option key={s} value={s}>{s}</option>
                ))}
              </Select>
            </Field>
            <Field label="Space requirement">
              <Input value={space} onChange={(e) => setSpace(e.target.value)} />
            </Field>
            <Field label="Forage & diet" className="sm:col-span-2">
              <Input value={forage} onChange={(e) => setForage(e.target.value)} />
            </Field>
            <div className="sm:col-span-2">
              <div className="text-xs font-semibold text-ink-2 mb-1.5">Permaculture roles</div>
              <div className="flex flex-wrap gap-1.5">
                {ANIMAL_ROLES.map((r) => {
                  const on = selectedRoles.includes(r.id);
                  return (
                    <button
                      key={r.id}
                      type="button"
                      onClick={() => toggleRole(r.id)}
                      className={cn(
                        "rounded-full px-2.5 py-1 text-xs font-medium border transition",
                        on ? "bg-forest/15 text-forest border-forest/40" : "border-border bg-surface-2 text-muted",
                      )}
                    >
                      {r.emoji} {r.label}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        ) : (
          <>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              {kind === "plant" && (
                <Field label="Layer">
                  <Select value={layer} onChange={(e) => setLayer(e.target.value as Layer)}>
                    {LAYERS.filter((l) => l.id !== "fungi").map((l) => <option key={l.id} value={l.id}>{l.label}</option>)}
                  </Select>
                </Field>
              )}
              <Field label="Lifecycle">
                <Select value={lifecycle} onChange={(e) => setLifecycle(e.target.value as Lifecycle)}>
                  <option value="perennial">Perennial</option>
                  <option value="annual">Annual</option>
                  <option value="biennial">Biennial</option>
                </Select>
              </Field>
              <Field label="Sun">
                <Select value={sun} onChange={(e) => setSun(e.target.value as Sun)}>
                  <option value="full">Full sun</option>
                  <option value="part">Part shade</option>
                  <option value="shade">Shade</option>
                </Select>
              </Field>
              <Field label="Water">
                <Select value={water} onChange={(e) => setWater(e.target.value as Water)}>
                  <option value="low">Low</option>
                  <option value="medium">Medium</option>
                  <option value="high">High</option>
                </Select>
              </Field>
              <Field label="Spacing (m)">
                <Input type="number" step="0.1" value={spacing} onChange={(e) => setSpacing(Number(e.target.value))} />
              </Field>
              <Field label="Height (m)">
                <Input type="number" step="0.1" value={height} onChange={(e) => setHeight(Number(e.target.value))} />
              </Field>
              <Field label="Sow months (1-12, e.g. 9-11,3-4)" className="col-span-2">
                <Input value={sowSpec} onChange={(e) => setSowSpec(e.target.value)} />
              </Field>
            </div>

            <div>
              <div className="text-xs font-semibold text-ink-2 mb-1.5">Ecological functions</div>
              <div className="flex flex-wrap gap-1.5">
                {FUNCTIONS.map((f) => {
                  const on = selectedFns.includes(f.id);
                  return (
                    <button
                      key={f.id}
                      type="button"
                      onClick={() => toggleFn(f.id)}
                      className={cn(
                        "rounded-full px-2.5 py-1 text-xs font-medium border transition",
                        on ? "bg-forest/15 text-forest border-forest/40" : "border-border bg-surface-2 text-muted",
                      )}
                    >
                      {f.emoji} {f.label}
                    </button>
                  );
                })}
              </div>
            </div>
          </>
        )}

        <Field label="Notes & cultivation tips">
          <Textarea value={notes} onChange={(e) => setNotes(e.target.value)} />
        </Field>
      </div>
    </Modal>
  );
}
