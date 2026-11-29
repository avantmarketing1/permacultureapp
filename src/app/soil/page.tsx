"use client";

import * as React from "react";
import { toast } from "sonner";
import { Flame, Mountain, Plus, Recycle, Trash } from "lucide-react";
import { useFarm } from "@/lib/store";
import { fmtDate, todayISO } from "@/lib/utils";
import { Badge, Button, Card, CardHeader, ConfirmButton, Field, Input, Modal, PageHeader, Select, Textarea } from "@/components/ui";

export default function SoilPage() {
  const soilTests = useFarm((s) => s.soilTests);
  const compost = useFarm((s) => s.compost);
  const features = useFarm((s) => s.features);
  const add = useFarm((s) => s.add);
  const update = useFarm((s) => s.update);
  const remove = useFarm((s) => s.remove);

  const [testOpen, setTestOpen] = React.useState(false);
  const [pileOpen, setPileOpen] = React.useState(false);
  const [tempTargetId, setTempTargetId] = React.useState<string | null>(null);
  const [tempVal, setTempVal] = React.useState("60");
  const [tempTurned, setTempTurned] = React.useState(true);

  // C:N ratio calculator
  const [greens, setGreens] = React.useState(2); // buckets of kitchen/manure/grass (C:N ~15)
  const [browns, setBrowns] = React.useState(3); // buckets of dry leaves/woodchips/straw (C:N ~60)
  const cnRatio = Math.round((greens * 15 + browns * 60) / Math.max(1, greens + browns));

  const tempTarget = compost.find((c) => c.id === tempTargetId) ?? null;

  const submitTemp = () => {
    if (!tempTarget) return;
    const t = Number(tempVal);
    if (!Number.isFinite(t) || t <= 0) return;
    update("compost", tempTarget.id, {
      readings: [...tempTarget.readings, { date: todayISO(), tempC: t, turned: tempTurned }],
    });
    setTempTargetId(null);
    toast.success(`Logged ${t}°C for ${tempTarget.name}`);
  };

  return (
    <div className="space-y-6">
      <PageHeader
        emoji="🪱"
        title="Soil & Compost"
        subtitle="Feed the soil food web — track pH, organic matter, NPK tests and hot/worm compost bays."
        actions={
          <>
            <Button variant="secondary" onClick={() => setPileOpen(true)}><Recycle className="h-4 w-4" /> New compost pile</Button>
            <Button onClick={() => setTestOpen(true)}><Plus className="h-4 w-4" /> Log soil test</Button>
          </>
        }
      />

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Compost */}
        <Card className="lg:col-span-7">
          <CardHeader icon={<Flame className="h-4 w-4" />} title="Compost bays & worm farms" subtitle="Hot compost ideally hits 55–65°C to kill weed seeds" />
          <div className="px-5 pb-5 space-y-3">
            {compost.map((p) => {
              const last = p.readings.at(-1);
              return (
                <div key={p.id} className="rounded-2xl border border-border bg-surface-2/60 p-4 space-y-2">
                  <div className="flex items-start justify-between">
                    <div>
                      <div className="font-semibold">{p.name}</div>
                      <div className="text-xs text-muted capitalize">
                        {p.method === "mushroom-blocks" ? "🍄 Spent Mushroom Blocks" : p.method} · started {fmtDate(p.started)}
                        {p.featureId ? ` · → ${features.find((f) => f.id === p.featureId)?.name ?? "Food Forest"}` : ""}
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      {last && <Badge tone="terra">🌡️ {last.tempC}°C</Badge>}
                      <Select value={p.status} onChange={(e) => update("compost", p.id, { status: e.target.value as typeof p.status })} className="h-8 w-auto text-xs px-2 pr-6">
                        {(["building", "cooking", "curing", "ready", "used"] as const).map((s) => <option key={s} value={s}>{s}</option>)}
                      </Select>
                      <Button size="sm" variant="secondary" onClick={() => { setTempVal(String(last?.tempC ?? 60)); setTempTurned(true); setTempTargetId(p.id); }}>+ Temp</Button>
                      <ConfirmButton onConfirm={() => remove("compost", p.id)}><Trash className="h-3.5 w-3.5 text-muted" /></ConfirmButton>
                    </div>
                  </div>
                  {p.readings.length > 0 && (
                    <div className="flex items-end gap-1.5 pt-2 h-14">
                      {p.readings.map((r, i) => (
                        <div key={i} className="flex-1 flex flex-col items-center gap-0.5">
                          <div className="w-full rounded-t bg-terra/75" style={{ height: `${Math.min(100, (r.tempC / 75) * 100)}%` }} title={`${r.date}: ${r.tempC}°C`} />
                          <span className="text-[9px] text-muted">{r.tempC}°{r.turned ? "↻" : ""}</span>
                        </div>
                      ))}
                    </div>
                  )}
                  {p.notes && <p className="text-xs text-muted">{p.notes}</p>}
                </div>
              );
            })}
          </div>
        </Card>

        {/* C:N calculator */}
        <Card className="lg:col-span-5">
          <CardHeader icon={<Recycle className="h-4 w-4" />} title="Compost C:N ratio mixer" subtitle="Target 25–35 : 1 for sweet-smelling, fast hot compost" />
          <div className="px-5 pb-5 space-y-4">
            <Field label={`🟢 Greens (manure, food scraps, fresh grass) — ${greens} parts`}>
              <input type="range" min={1} max={10} value={greens} onChange={(e) => setGreens(Number(e.target.value))} className="w-full" />
            </Field>
            <Field label={`🟤 Browns (dry leaves, straw, woodchips, spent blocks) — ${browns} parts`}>
              <input type="range" min={1} max={10} value={browns} onChange={(e) => setBrowns(Number(e.target.value))} className="w-full" />
            </Field>
            <div className="rounded-2xl border border-border bg-bg-2 p-4">
              <div className="text-xs text-muted">Estimated carbon : nitrogen</div>
              <div className="font-display text-3xl font-semibold">{cnRatio} : 1</div>
              <div className="text-xs mt-1 text-ink-2">
                {cnRatio < 25 ? "Too nitrogen-rich — may smell of ammonia. Add more dry browns." : cnRatio > 38 ? "Carbon-heavy — will break down slowly (great for fungal mulch)." : "Sweet spot! Keep moist like a wrung-out sponge."}
              </div>
            </div>
          </div>
        </Card>
      </div>

      {/* Soil tests */}
      <Card>
        <CardHeader icon={<Mountain className="h-4 w-4" />} title="Soil test history" subtitle="Watch organic matter climb season after season" />
        <div className="px-5 pb-5 grid grid-cols-1 md:grid-cols-3 gap-4">
          {soilTests.map((t) => (
            <div key={t.id} className="rounded-2xl border border-border bg-surface-2/60 p-4 space-y-2">
              <div className="flex items-start justify-between">
                <div>
                  <div className="font-semibold">{t.location}</div>
                  <div className="text-xs text-muted">{fmtDate(t.date)} · {t.texture}</div>
                </div>
                <ConfirmButton onConfirm={() => remove("soilTests", t.id)}><Trash className="h-3.5 w-3.5 text-muted" /></ConfirmButton>
              </div>
              <div className="grid grid-cols-2 gap-2 text-xs pt-1">
                <div className="rounded-lg bg-surface p-2"><span className="text-muted">pH</span> <strong className="float-right">{t.ph}</strong></div>
                <div className="rounded-lg bg-surface p-2"><span className="text-muted">Organic %</span> <strong className="float-right text-forest">{t.organicMatter}%</strong></div>
                <div className="rounded-lg bg-surface p-2"><span className="text-muted">N / P / K</span> <strong className="float-right">{t.nitrogen}/{t.phosphorus}/{t.potassium}</strong></div>
              </div>
              {t.notes && <p className="text-xs text-muted">{t.notes}</p>}
            </div>
          ))}
        </div>
      </Card>

      <NewTestModal open={testOpen} onClose={() => setTestOpen(false)} onAdd={(x) => { add("soilTests", x); toast.success("Saved soil test"); }} />
      <NewPileModal open={pileOpen} onClose={() => setPileOpen(false)} features={features} onAdd={(x) => { add("compost", x); toast.success("Started compost / fungal mulch batch"); }} />
      <Modal
        open={Boolean(tempTarget)}
        onClose={() => setTempTargetId(null)}
        title={`Log Temperature — ${tempTarget?.name ?? ""}`}
        footer={
          <>
            <Button variant="ghost" onClick={() => setTempTargetId(null)}>Cancel</Button>
            <Button onClick={submitTemp}>Save Reading</Button>
          </>
        }
      >
        <div className="space-y-3">
          <Field label="Core temperature (°C)">
            <Input type="number" min={5} max={90} value={tempVal} onChange={(e) => setTempVal(e.target.value)} />
          </Field>
          <label className="flex items-center gap-2 text-sm cursor-pointer">
            <input type="checkbox" checked={tempTurned} onChange={(e) => setTempTurned(e.target.checked)} className="h-4 w-4 accent-forest" />
            Turned / aerated the pile today
          </label>
        </div>
      </Modal>
    </div>
  );
}

function NewTestModal({ open, onClose, onAdd }: { open: boolean; onClose: () => void; onAdd: (t: Omit<import("@/lib/types").SoilTest, "id">) => void }) {
  const [location, setLoc] = React.useState("");
  const [ph, setPh] = React.useState(6.4);
  const [organicMatter, setOm] = React.useState(5);
  const [nitrogen, setN] = React.useState(30);
  const [phosphorus, setP] = React.useState(35);
  const [potassium, setK] = React.useState(180);
  const [notes, setNotes] = React.useState("");
  return (
    <Modal open={open} onClose={onClose} title="Log soil test" footer={<><Button variant="ghost" onClick={onClose}>Cancel</Button><Button onClick={() => { if (!location) return; onAdd({ date: todayISO(), location, ph, organicMatter, nitrogen, phosphorus, potassium, texture: "loam", notes }); onClose(); }}>Save</Button></>}>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Bed / paddock" className="col-span-2"><Input value={location} onChange={(e) => setLoc(e.target.value)} placeholder="e.g. Market beds" /></Field>
        <Field label="pH"><Input type="number" step="0.1" value={ph} onChange={(e) => setPh(Number(e.target.value))} /></Field>
        <Field label="Organic matter (%)"><Input type="number" step="0.1" value={organicMatter} onChange={(e) => setOm(Number(e.target.value))} /></Field>
        <Field label="N (ppm)"><Input type="number" value={nitrogen} onChange={(e) => setN(Number(e.target.value))} /></Field>
        <Field label="P (ppm)"><Input type="number" value={phosphorus} onChange={(e) => setP(Number(e.target.value))} /></Field>
        <Field label="K (ppm)" className="col-span-2"><Input type="number" value={potassium} onChange={(e) => setK(Number(e.target.value))} /></Field>
        <Field label="Notes" className="col-span-2"><Textarea value={notes} onChange={(e) => setNotes(e.target.value)} /></Field>
      </div>
    </Modal>
  );
}

function NewPileModal({
  open,
  onClose,
  features,
  onAdd,
}: {
  open: boolean;
  onClose: () => void;
  features: import("@/lib/types").MapFeature[];
  onAdd: (p: Omit<import("@/lib/types").CompostPile, "id">) => void;
}) {
  const [name, setName] = React.useState("");
  const [method, setMethod] = React.useState<import("@/lib/types").CompostPile["method"]>("hot");
  const [featureId, setFeatureId] = React.useState("");
  const [notes, setNotes] = React.useState("");
  return (
    <Modal open={open} onClose={onClose} title="New compost / spent-block batch" footer={<><Button variant="ghost" onClick={onClose}>Cancel</Button><Button onClick={() => { if (!name) return; onAdd({ name, method, featureId: featureId || undefined, started: todayISO(), status: "building", readings: [], notes }); setName(""); setNotes(""); onClose(); }}>Save</Button></>}>
      <div className="space-y-3">
        <Field label="Name"><Input value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Spent Lion's Mane Blocks → Orchard" /></Field>
        <Field label="Method">
          <Select value={method} onChange={(e) => setMethod(e.target.value as typeof method)}>
            <option value="mushroom-blocks">🍄 Spent Mushroom Blocks (Fungal Mulch)</option>
            <option value="hot">Berkeley 18-day hot</option>
            <option value="cold">Cold / passive</option>
            <option value="worm">Vermicompost (worms)</option>
            <option value="bokashi">Bokashi</option>
            <option value="jadam">JADAM / Korean natural</option>
            <option value="hugel">Hugelkultur mound</option>
          </Select>
        </Field>
        {features.length > 0 && (
          <Field label="Target Food Forest / Zone (optional)">
            <Select value={featureId} onChange={(e) => setFeatureId(e.target.value)}>
              <option value="">Not assigned</option>
              {features.map((f) => <option key={f.id} value={f.id}>{f.name}</option>)}
            </Select>
          </Field>
        )}
        <Field label="Ingredients / notes"><Textarea value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="e.g. 24 spent Oyster & Lion's Mane blocks capped with hardwood woodchips" /></Field>
      </div>
    </Modal>
  );
}
