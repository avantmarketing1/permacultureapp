"use client";

import * as React from "react";
import { toast } from "sonner";
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { Calculator, CloudRain, Droplets, Plus, Trash } from "lucide-react";
import { useFarm } from "@/lib/store";
import { MONTHS } from "@/lib/seasons";
import { fetchMonthlyRainfall, useWeather } from "@/lib/weather";
import { fmtNumber } from "@/lib/utils";
import { Badge, Button, Card, CardHeader, ConfirmButton, Field, Input, Modal, PageHeader, Progress, Select } from "@/components/ui";

export default function WaterPage() {
  const water = useFarm((s) => s.water);
  const settings = useFarm((s) => s.settings);
  const add = useFarm((s) => s.add);
  const update = useFarm((s) => s.update);
  const remove = useFarm((s) => s.remove);
  const { data: forecast } = useWeather(settings.lat, settings.lng);

  const [rain, setRain] = React.useState<number[]>([120, 140, 130, 90, 70, 55, 45, 40, 45, 70, 95, 115]);
  const [roofM2, setRoofM2] = React.useState(280);
  const [eff, setEff] = React.useState(0.85);
  const [dailyUseL, setDailyUseL] = React.useState(600);
  const [swaleLen, setSwaleLen] = React.useState(80);
  const [swaleCatchM, setSwaleCatchM] = React.useState(25);
  const [stormMm, setStormMm] = React.useState(50);
  const [open, setOpen] = React.useState(false);

  React.useEffect(() => {
    fetchMonthlyRainfall(settings.lat, settings.lng).then(setRain).catch(() => {});
  }, [settings.lat, settings.lng]);

  const totalCapL = water.reduce((a, w) => a + w.capacityL, 0);
  const totalLevelL = water.reduce((a, w) => a + w.levelL, 0);
  const totalCatchM2 = water.reduce((a, w) => a + w.catchmentM2, 0) || roofM2;
  const rain7dMm = forecast ? Math.round(forecast.daily.reduce((a, d) => a + (d.rain ?? 0), 0) * 10) / 10 : 0;
  const forecastHarvestL = Math.round(totalCatchM2 * rain7dMm * eff);
  const projectedLevelL = Math.min(totalCapL || totalLevelL + forecastHarvestL, totalLevelL + forecastHarvestL);
  const projectedPct = totalCapL ? Math.round((projectedLevelL / totalCapL) * 100) : 0;
  const daysAutonomy = dailyUseL > 0 ? Math.round(totalLevelL / dailyUseL) : 0;

  const annualRain = rain.reduce((a, b) => a + b, 0);
  const annualHarvestL = Math.round(roofM2 * annualRain * eff);
  const swaleVolumeM3 = Math.round((swaleLen * swaleCatchM * (stormMm / 1000) * 0.6) * 10) / 10;

  const chart = MONTHS.map((m, i) => ({
    month: m,
    mm: rain[i] ?? 0,
    kl: Math.round((roofM2 * (rain[i] ?? 0) * eff) / 100) / 10,
  }));

  return (
    <div className="space-y-6">
      <PageHeader
        emoji="💧"
        title="Water Systems"
        subtitle="Slow it, spread it, sink it, store it — track tanks & dams and size your roof catchment and contour swales."
        actions={<Button onClick={() => setOpen(true)}><Plus className="h-4 w-4" /> Add tank / dam</Button>}
      />

      {/* Live 7-Day Rainfall-to-Tank Harvest Forecast */}
      <Card className="p-5 bg-gradient-to-br from-water/10 via-surface to-surface border-water/25">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-water">
              <CloudRain className="h-4 w-4" /> Live 7-Day Rainfall-to-Tank Forecast
            </div>
            <div className="font-display text-2xl font-semibold">
              +{fmtNumber(forecastHarvestL)} L projected from {rain7dMm} mm rain
            </div>
            <p className="text-xs text-muted">
              Across {fmtNumber(totalCatchM2)} m² catchment ({Math.round(eff * 100)}% runoff)
              {totalCapL > 0 ? ` · Projected tanks after rain: ${projectedPct}% (${fmtNumber(projectedLevelL)} L)` : ""}
            </p>
          </div>
          <div className="flex items-center gap-3">
            <div className="rounded-xl border border-border bg-surface px-3 py-2 text-xs">
              <div className="text-muted">Daily farm use (L/day)</div>
              <input
                type="number"
                min={50}
                step={50}
                value={dailyUseL}
                onChange={(e) => setDailyUseL(Math.max(50, Number(e.target.value) || 50))}
                className="mt-0.5 w-24 bg-transparent font-semibold text-ink focus:outline-none"
              />
            </div>
            <Badge tone={daysAutonomy < 14 ? "terra" : "forest"}>
              {daysAutonomy} days stored autonomy
            </Badge>
          </div>
        </div>
      </Card>

      {/* Storage cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {water.map((w) => {
          const pct = Math.round((w.levelL / Math.max(1, w.capacityL)) * 100);
          return (
            <Card key={w.id} className="p-5 space-y-3">
              <div className="flex items-start justify-between">
                <div>
                  <div className="font-semibold">{w.name}</div>
                  <div className="text-xs text-muted capitalize">{w.kind} · {fmtNumber(w.capacityL)} L</div>
                </div>
                <ConfirmButton onConfirm={() => remove("water", w.id)}><Trash className="h-3.5 w-3.5 text-muted" /></ConfirmButton>
              </div>
              <div className="font-display text-3xl font-semibold text-water">{pct}%</div>
              <Progress value={pct} color="var(--water)" />
              <input
                type="range"
                min={0}
                max={w.capacityL}
                step={Math.max(100, Math.round(w.capacityL / 100))}
                value={w.levelL}
                onChange={(e) => update("water", w.id, { levelL: Number(e.target.value) })}
                className="w-full"
              />
              <div className="text-[11px] text-muted">{fmtNumber(w.levelL)} L on hand</div>
            </Card>
          );
        })}
      </div>

      {/* Calculators */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <Card className="lg:col-span-7">
          <CardHeader
            icon={<Droplets className="h-4 w-4" />}
            title="Roof rainwater harvesting calculator"
            subtitle={`10-year historical rainfall at your farm: ~${annualRain} mm/yr`}
          />
          <div className="px-5 pb-5 space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <Field label="Roof catchment (m²)"><Input type="number" value={roofM2} onChange={(e) => setRoofM2(Number(e.target.value))} /></Field>
              <Field label={`Runoff efficiency (${Math.round(eff * 100)}%)`}><Input type="number" step="0.05" min="0.5" max="0.95" value={eff} onChange={(e) => setEff(Number(e.target.value))} /></Field>
              <div className="rounded-xl bg-water/10 p-3">
                <div className="text-xs text-water font-semibold">Annual yield</div>
                <div className="font-display text-2xl font-semibold">{fmtNumber(annualHarvestL)} L</div>
                <div className="text-[11px] text-muted">{Math.round(annualHarvestL / 365)} L/day average</div>
              </div>
            </div>
            <div className="h-56">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={chart}>
                  <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
                  <XAxis dataKey="month" stroke="var(--muted)" fontSize={12} />
                  <YAxis stroke="var(--muted)" fontSize={12} unit=" kL" />
                  <Tooltip contentStyle={{ background: "var(--surface)", border: "1px solid var(--border)", borderRadius: 12 }} />
                  <Bar dataKey="kl" fill="var(--water)" radius={[6, 6, 0, 0]} name="Harvest (kL)" />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>
        </Card>

        <Card className="lg:col-span-5">
          <CardHeader icon={<Calculator className="h-4 w-4" />} title="Contour swale sizing" subtitle="Infiltrate storm runoff into the landscape" />
          <div className="px-5 pb-5 space-y-3">
            <Field label={`Swale length — ${swaleLen} m`}><input type="range" min={10} max={400} value={swaleLen} onChange={(e) => setSwaleLen(Number(e.target.value))} className="w-full" /></Field>
            <Field label={`Upslope catchment width — ${swaleCatchM} m`}><input type="range" min={5} max={150} value={swaleCatchM} onChange={(e) => setSwaleCatchM(Number(e.target.value))} className="w-full" /></Field>
            <Field label={`Design storm event — ${stormMm} mm`}><input type="range" min={10} max={200} value={stormMm} onChange={(e) => setStormMm(Number(e.target.value))} className="w-full" /></Field>
            <div className="rounded-2xl border border-water/30 bg-water/10 p-4 space-y-1">
              <div className="text-xs font-semibold text-water">Runoff captured per storm</div>
              <div className="font-display text-3xl font-semibold">{fmtNumber(swaleVolumeM3 * 1000)} L <span className="text-base font-normal text-muted">({swaleVolumeM3} m³)</span></div>
              <div className="text-xs text-muted">
                Suggested trench cross-section: <strong>{((swaleVolumeM3 / swaleLen) * 1.6).toFixed(1)} m wide × 0.45 m deep</strong>, planted on the berm with vetiver, comfrey & support legumes.
              </div>
            </div>
          </div>
        </Card>
      </div>

      <NewWaterModal open={open} onClose={() => setOpen(false)} onAdd={(w) => { add("water", w); toast.success("Added water store"); }} />
    </div>
  );
}

function NewWaterModal({ open, onClose, onAdd }: { open: boolean; onClose: () => void; onAdd: (w: Omit<import("@/lib/types").WaterStore, "id">) => void }) {
  const [name, setName] = React.useState("");
  const [kind, setKind] = React.useState<"tank" | "dam" | "pond" | "bore">("tank");
  const [capacityL, setCap] = React.useState(22500);
  const [levelL, setLvl] = React.useState(20000);
  return (
    <Modal open={open} onClose={onClose} title="Add water storage" footer={<><Button variant="ghost" onClick={onClose}>Cancel</Button><Button onClick={() => { if (!name) return; onAdd({ name, kind, capacityL, levelL, catchmentM2: 150, notes: "" }); onClose(); }}>Save</Button></>}>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <Field label="Name"><Input value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Barn Tank" /></Field>
        <Field label="Type"><Select value={kind} onChange={(e) => setKind(e.target.value as typeof kind)}><option value="tank">Tank</option><option value="dam">Dam</option><option value="pond">Pond</option><option value="bore">Bore</option></Select></Field>
        <Field label="Capacity (L)"><Input type="number" value={capacityL} onChange={(e) => setCap(Number(e.target.value))} /></Field>
        <Field label="Current level (L)"><Input type="number" value={levelL} onChange={(e) => setLvl(Number(e.target.value))} /></Field>
      </div>
    </Modal>
  );
}
