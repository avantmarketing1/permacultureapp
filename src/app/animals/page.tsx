"use client";

import * as React from "react";
import { toast } from "sonner";
import { Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { Egg, Plus, Sparkles, Trash } from "lucide-react";
import { useAllAnimalBreeds, useFarm } from "@/lib/store";
import { ANIMAL_ROLES, type AnimalBreed, type AnimalRole } from "@/lib/animal-catalog";
import { CLIMATES, type Climate, type Species } from "@/lib/types";
import { fmtDate, todayISO } from "@/lib/utils";
import { Badge, Button, Card, CardHeader, ConfirmButton, EmptyState, Field, Input, Modal, PageHeader, Select, Textarea, Toggle } from "@/components/ui";
import type { AnimalLogType } from "@/lib/types";

const SPECIES_EMOJI: Record<Species, string> = {
  chicken: "🐓", duck: "🦆", goose: "🪿", goat: "🐐", sheep: "🐑",
  cattle: "🐄", pig: "🐖", bees: "🐝", rabbit: "🐇", quail: "🐦", other: "🐾",
};

export default function AnimalsPage() {
  const animals = useFarm((s) => s.animals);
  const logs = useFarm((s) => s.animalLogs);
  const features = useFarm((s) => s.features);
  const settings = useFarm((s) => s.settings);
  const updateSettings = useFarm((s) => s.updateSettings);
  const add = useFarm((s) => s.add);
  const remove = useFarm((s) => s.remove);
  const breeds = useAllAnimalBreeds();

  const [newOpen, setNewOpen] = React.useState(false);
  const [logOpen, setLogOpen] = React.useState(false);
  const [matchClimate, setMatchClimate] = React.useState(true);
  const [roleFilter, setRoleFilter] = React.useState<AnimalRole | "all">("all");

  const eggSeries = React.useMemo(() => {
    const out: { date: string; eggs: number }[] = [];
    for (let i = 29; i >= 0; i--) {
      const d = new Date(Date.now() - i * 86_400_000).toISOString().slice(0, 10);
      const eggs = logs.filter((l) => l.type === "eggs" && l.date === d).reduce((a, l) => a + l.value, 0);
      out.push({ date: fmtDate(d), eggs });
    }
    return out;
  }, [logs]);

  const filteredBreeds = breeds.filter((b) => {
    if (matchClimate && !b.climates.includes(settings.climate)) return false;
    if (roleFilter !== "all" && !b.roles.includes(roleFilter)) return false;
    return true;
  });

  const [quickBreedTarget, setQuickBreedTarget] = React.useState<AnimalBreed | null>(null);
  const [quickBreedCount, setQuickBreedCount] = React.useState("6");

  const quickAddBreed = (b: AnimalBreed) => {
    setQuickBreedTarget(b);
    setQuickBreedCount("6");
  };

  const confirmQuickAddBreed = () => {
    if (!quickBreedTarget) return;
    const count = Number(quickBreedCount);
    if (!Number.isFinite(count) || count <= 0) return;
    add("animals", {
      name: quickBreedTarget.name,
      species: quickBreedTarget.species,
      breed: quickBreedTarget.name,
      count,
      notes: quickBreedTarget.notes,
    });
    toast.success(`Added ${count} × ${quickBreedTarget.name}`);
    setQuickBreedTarget(null);
  };

  return (
    <div className="space-y-6">
      <PageHeader
        emoji="🐓"
        title="Livestock, Bees & Beneficials"
        subtitle="Manage your active flocks, herds, hives & worm farms, or pick climate-suited breeds from the pre-configured library below."
        actions={
          <>
            <Button variant="secondary" onClick={() => setLogOpen(true)}><Egg className="h-4 w-4" /> Log eggs / event</Button>
            <Button onClick={() => setNewOpen(true)}><Plus className="h-4 w-4" /> Add custom animal / flock</Button>
          </>
        }
      />

      {animals.length === 0 ? (
        <EmptyState emoji="🐓" title="No animals on the farm yet" description="Pick a breed from the library below or add your own flock, herd or hive." action={<Button onClick={() => setNewOpen(true)}>Add flock or herd</Button>} />
      ) : (
        <>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {animals.map((a) => {
              const feat = features.find((f) => f.id === a.featureId);
              return (
                <Card key={a.id} className="p-5 space-y-2">
                  <div className="flex items-start justify-between">
                    <div className="flex items-center gap-3">
                      <span className="text-3xl">{SPECIES_EMOJI[a.species]}</span>
                      <div>
                        <div className="font-semibold text-ink">{a.name}</div>
                        <div className="text-xs text-muted">{a.count} × {a.breed || a.species}</div>
                      </div>
                    </div>
                    <ConfirmButton onConfirm={() => remove("animals", a.id)}><Trash className="h-3.5 w-3.5 text-muted" /></ConfirmButton>
                  </div>
                  {feat && <Badge tone="forest">📍 {feat.name}</Badge>}
                  {a.notes && <p className="text-xs text-muted">{a.notes}</p>}
                </Card>
              );
            })}
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <Card className="lg:col-span-7">
              <CardHeader icon={<Egg className="h-4 w-4" />} title="Daily egg tally" subtitle="Last 30 days" />
              <div className="h-64 px-5 pb-5">
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart data={eggSeries}>
                    <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
                    <XAxis dataKey="date" stroke="var(--muted)" fontSize={11} />
                    <YAxis stroke="var(--muted)" fontSize={11} />
                    <Tooltip contentStyle={{ background: "var(--surface)", border: "1px solid var(--border)", borderRadius: 12 }} />
                    <Area type="monotone" dataKey="eggs" stroke="var(--sun)" fill="var(--sun)" fillOpacity={0.25} strokeWidth={2} />
                  </AreaChart>
                </ResponsiveContainer>
              </div>
            </Card>

            <Card className="lg:col-span-5">
              <CardHeader title="Recent logs" subtitle="Eggs, honey, health & moves" />
              <div className="px-5 pb-5 space-y-2 max-h-64 overflow-y-auto scrollbar-thin">
                {logs.slice(0, 20).map((l) => {
                  const an = animals.find((a) => a.id === l.animalId);
                  return (
                    <div key={l.id} className="flex items-center justify-between rounded-xl border border-border bg-surface-2/60 px-3 py-2 text-xs">
                      <div>
                        <span className="font-semibold">{an?.name ?? "Animal"}</span> · <span className="capitalize">{l.type}</span>
                        {l.value > 0 && ` (${l.value})`}
                        {l.notes && <div className="text-muted">{l.notes}</div>}
                      </div>
                      <span className="text-muted">{fmtDate(l.date)}</span>
                    </div>
                  );
                })}
              </div>
            </Card>
          </div>
        </>
      )}

      {/* Pre-configured Animal Breed Library */}
      <Card>
        <CardHeader
          icon={<Sparkles className="h-4 w-4" />}
          title={`Pre-Configured Animal & Beneficial Species Library (${filteredBreeds.length})`}
          subtitle="Filter by your farm's climate and permaculture function, then click any breed to add it to your farm."
          action={
            <div className="flex flex-wrap items-center gap-2">
              <Select
                value={settings.climate}
                onChange={(e) => updateSettings({ climate: e.target.value as Climate })}
                className="h-8 w-auto text-xs px-2 pr-6"
              >
                {CLIMATES.map((c) => <option key={c.id} value={c.id}>🌍 {c.label}</option>)}
              </Select>
              <Select
                value={roleFilter}
                onChange={(e) => setRoleFilter(e.target.value as AnimalRole | "all")}
                className="h-8 w-auto text-xs px-2 pr-6"
              >
                <option value="all">All roles</option>
                {ANIMAL_ROLES.map((r) => <option key={r.id} value={r.id}>{r.emoji} {r.label}</option>)}
              </Select>
              <Toggle checked={matchClimate} onChange={setMatchClimate} label={`Suits ${settings.climate}`} />
            </div>
          }
        />
        <div className="px-5 pb-5 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          {filteredBreeds.map((b) => (
            <div key={b.id} className="rounded-2xl border border-border bg-surface-2/60 p-4 flex flex-col justify-between gap-3">
              <div>
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2.5">
                    <span className="text-2xl">{b.emoji}</span>
                    <div>
                      <div className="font-semibold text-sm text-ink">{b.name}</div>
                      <div className="text-[11px] italic text-muted">{b.latin}</div>
                    </div>
                  </div>
                  <Button size="sm" variant="secondary" onClick={() => quickAddBreed(b)}>
                    <Plus className="h-3.5 w-3.5" /> Add
                  </Button>
                </div>
                <div className="mt-2.5 flex flex-wrap gap-1">
                  {b.roles.map((r) => {
                    const rm = ANIMAL_ROLES.find((x) => x.id === r);
                    return <Badge key={r} tone="forest">{rm?.emoji} {rm?.label}</Badge>;
                  })}
                </div>
                <p className="mt-2 text-xs text-muted">{b.notes}</p>
              </div>
              <div className="pt-2 border-t border-border/60 text-[11px] text-ink-2 space-y-0.5">
                <div><strong>Yield:</strong> {b.yieldInfo}</div>
                <div><strong>Forage:</strong> {b.forage}</div>
              </div>
            </div>
          ))}
        </div>
      </Card>

      <NewAnimalModal open={newOpen} onClose={() => setNewOpen(false)} onAdd={(x) => add("animals", x)} />
      <NewLogModal open={logOpen} onClose={() => setLogOpen(false)} animals={animals} onAdd={(x) => add("animalLogs", x)} />
      <Modal
        open={Boolean(quickBreedTarget)}
        onClose={() => setQuickBreedTarget(null)}
        title={quickBreedTarget ? `Add ${quickBreedTarget.emoji} ${quickBreedTarget.name}` : ""}
        footer={
          <>
            <Button variant="ghost" onClick={() => setQuickBreedTarget(null)}>Cancel</Button>
            <Button onClick={confirmQuickAddBreed}>Add to Farm</Button>
          </>
        }
      >
        <Field label="How many (head / hives / bins)?">
          <Input type="number" min={1} value={quickBreedCount} onChange={(e) => setQuickBreedCount(e.target.value)} autoFocus />
        </Field>
      </Modal>
    </div>
  );
}

function NewAnimalModal({ open, onClose, onAdd }: { open: boolean; onClose: () => void; onAdd: (a: Omit<import("@/lib/types").Animal, "id">) => void }) {
  const [name, setName] = React.useState("");
  const [species, setSpecies] = React.useState<Species>("chicken");
  const [breed, setBreed] = React.useState("");
  const [count, setCount] = React.useState(6);
  const [notes, setNotes] = React.useState("");
  return (
    <Modal open={open} onClose={onClose} title="Add flock, herd or hive" footer={<><Button variant="ghost" onClick={onClose}>Cancel</Button><Button onClick={() => { if (!name) return; onAdd({ name, species, breed, count, notes }); toast.success("Added"); onClose(); }}>Save</Button></>}>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <Field label="Name"><Input value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Laying flock" /></Field>
        <Field label="Species"><Select value={species} onChange={(e) => setSpecies(e.target.value as Species)}>{(Object.keys(SPECIES_EMOJI) as Species[]).map((s) => <option key={s} value={s}>{SPECIES_EMOJI[s]} {s}</option>)}</Select></Field>
        <Field label="Breed"><Input value={breed} onChange={(e) => setBreed(e.target.value)} /></Field>
        <Field label="Head / hives"><Input type="number" value={count} onChange={(e) => setCount(Number(e.target.value))} /></Field>
        <Field label="Notes" className="sm:col-span-2"><Textarea value={notes} onChange={(e) => setNotes(e.target.value)} /></Field>
      </div>
    </Modal>
  );
}

function NewLogModal({ open, onClose, animals, onAdd }: { open: boolean; onClose: () => void; animals: import("@/lib/types").Animal[]; onAdd: (l: Omit<import("@/lib/types").AnimalLog, "id">) => void }) {
  const [animalId, setAnimal] = React.useState(animals[0]?.id ?? "");
  const [type, setType] = React.useState<AnimalLogType>("eggs");
  const [value, setValue] = React.useState(12);
  const [date, setDate] = React.useState(todayISO());
  const [notes, setNotes] = React.useState("");
  React.useEffect(() => { if (animals[0] && !animalId) setAnimal(animals[0].id); }, [animals, animalId]);
  return (
    <Modal open={open} onClose={onClose} title="Log animal event" footer={<><Button variant="ghost" onClick={onClose}>Cancel</Button><Button onClick={() => { if (!animalId) return; onAdd({ animalId, type, value, date, notes }); toast.success("Logged"); onClose(); }}>Save</Button></>}>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <Field label="Group"><Select value={animalId} onChange={(e) => setAnimal(e.target.value)}>{animals.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}</Select></Field>
        <Field label="Type"><Select value={type} onChange={(e) => setType(e.target.value as AnimalLogType)}>{(["eggs", "milk", "honey", "health", "feed", "move", "birth", "loss"] as AnimalLogType[]).map((t) => <option key={t} value={t}>{t}</option>)}</Select></Field>
        <Field label="Count / amount"><Input type="number" value={value} onChange={(e) => setValue(Number(e.target.value))} /></Field>
        <Field label="Date"><Input type="date" value={date} onChange={(e) => setDate(e.target.value)} /></Field>
        <Field label="Notes" className="sm:col-span-2"><Input value={notes} onChange={(e) => setNotes(e.target.value)} /></Field>
      </div>
    </Modal>
  );
}
