"use client";

import * as React from "react";
import { toast } from "sonner";
import { Plus, Sprout, Trash } from "lucide-react";
import { useAllPlants, useFarm, usePlantLookup } from "@/lib/store";
import { CLIMATES, LAYERS, type Climate, type PlantingStatus } from "@/lib/types";
import { MONTHS, moonInfo, sowMonths } from "@/lib/seasons";
import { cn, fmtDate, todayISO } from "@/lib/utils";
import { Badge, Button, Card, CardHeader, ConfirmButton, Field, Input, Modal, PageHeader, Select } from "@/components/ui";

const STATUS_TONE: Record<PlantingStatus, "default" | "sun" | "forest" | "moss" | "terra"> = {
  planned: "default",
  sown: "sun",
  growing: "moss",
  harvesting: "forest",
  done: "default",
  failed: "terra",
};

export default function CalendarPage() {
  const settings = useFarm((s) => s.settings);
  const plantings = useFarm((s) => s.plantings);
  const features = useFarm((s) => s.features);
  const add = useFarm((s) => s.add);
  const update = useFarm((s) => s.update);
  const remove = useFarm((s) => s.remove);
  const plants = useAllPlants();
  const byId = usePlantLookup();

  const [climate, setClimate] = React.useState<Climate>(settings.climate);
  const [open, setOpen] = React.useState(false);
  const [plantId, setPlantId] = React.useState("tomato");
  const [variety, setVariety] = React.useState("");
  const [location, setLocation] = React.useState("");
  const [qty, setQty] = React.useState(12);
  const [date, setDate] = React.useState(todayISO());

  const currentMonth = new Date().getMonth() + 1;
  const moon = moonInfo();
  const rows = plants.filter((p) => sowMonths(p, climate, settings.lat).size > 0);

  const createPlanting = () => {
    add("plantings", {
      plantId,
      variety,
      location: location || (features[0]?.name ?? "Garden"),
      date,
      qty,
      status: date > todayISO() ? "planned" : "sown",
      notes: "",
    });
    toast.success("Added planting");
    setOpen(false);
  };

  return (
    <div className="space-y-6">
      <PageHeader
        emoji="📅"
        title="Planting Calendar"
        subtitle={`Month-by-month sowing windows adjusted for the ${settings.lat < 0 ? "Southern" : "Northern"} hemisphere · ${moon.emoji} ${moon.name}: ${moon.advice}`}
        actions={
          <>
            <Select value={climate} onChange={(e) => setClimate(e.target.value as Climate)} className="w-auto">
              {CLIMATES.map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}
            </Select>
            <Button onClick={() => setOpen(true)}><Plus className="h-4 w-4" /> Log planting</Button>
          </>
        }
      />

      {/* Active plantings */}
      <Card>
        <CardHeader
          icon={<Sprout className="h-4 w-4" />}
          title="Active & planned plantings"
          subtitle={`${plantings.length} beds / batches tracked`}
        />
        <div className="px-5 pb-5 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
          {plantings.map((pl) => {
            const p = byId(pl.plantId);
            return (
              <div key={pl.id} className="flex items-center gap-3 rounded-xl border border-border bg-surface-2/60 p-3">
                <span className="text-2xl">{p?.emoji ?? "🌱"}</span>
                <div className="min-w-0 flex-1">
                  <div className="text-sm font-semibold truncate">{p?.name ?? pl.plantId} {pl.variety && <span className="font-normal text-muted">· {pl.variety}</span>}</div>
                  <div className="text-xs text-muted truncate">{pl.qty}× · {pl.location} · {fmtDate(pl.date)}</div>
                </div>
                <Select
                  value={pl.status}
                  onChange={(e) => update("plantings", pl.id, { status: e.target.value as PlantingStatus })}
                  className="h-8 w-auto text-xs px-2 pr-6"
                >
                  {(["planned", "sown", "growing", "harvesting", "done", "failed"] as PlantingStatus[]).map((s) => (
                    <option key={s} value={s}>{s}</option>
                  ))}
                </Select>
                <Badge tone={STATUS_TONE[pl.status]} className="hidden sm:inline-flex">{pl.status}</Badge>
                <ConfirmButton onConfirm={() => remove("plantings", pl.id)}><Trash className="h-3.5 w-3.5 text-muted" /></ConfirmButton>
              </div>
            );
          })}
        </div>
      </Card>

      {/* Gantt matrix */}
      <Card className="overflow-hidden">
        <div className="overflow-x-auto scrollbar-thin">
          <table className="w-full text-xs border-collapse">
            <thead>
              <tr className="border-b border-border bg-bg-2/60">
                <th className="sticky left-0 bg-bg-2/95 backdrop-blur px-4 py-3 text-left font-semibold min-w-[200px]">Crop</th>
                {MONTHS.map((m, i) => (
                  <th key={m} className={cn("px-2 py-3 text-center font-semibold min-w-[52px]", i + 1 === currentMonth && "bg-forest/15 text-forest")}>
                    {m}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((p) => {
                const months = sowMonths(p, climate, settings.lat);
                const layerColor = LAYERS.find((l) => l.id === p.layer)?.color ?? "var(--forest)";
                return (
                  <tr key={p.id} className="border-b border-border/50 hover:bg-bg-2/40">
                    <td className="sticky left-0 bg-surface px-4 py-2 font-medium">
                      <div className="flex items-center gap-2">
                        <span className="text-base">{p.emoji}</span>
                        <div>
                          <div className="text-ink">{p.name}</div>
                          <div className="text-[10px] text-muted">{p.yieldIn}</div>
                        </div>
                      </div>
                    </td>
                    {MONTHS.map((m, i) => {
                      const on = months.has(i + 1);
                      return (
                        <td key={m} className={cn("p-1 text-center", i + 1 === currentMonth && "bg-forest/5")}>
                          {on && <div className="mx-auto h-5 rounded-md opacity-85" style={{ background: layerColor }} title={`Sow ${p.name} in ${m}`} />}
                        </td>
                      );
                    })}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </Card>

      <Modal open={open} onClose={() => setOpen(false)} title="Log a planting" footer={<><Button variant="ghost" onClick={() => setOpen(false)}>Cancel</Button><Button onClick={createPlanting}>Save</Button></>}>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <Field label="Crop"><Select value={plantId} onChange={(e) => setPlantId(e.target.value)}>{plants.map((p) => <option key={p.id} value={p.id}>{p.emoji} {p.name}</option>)}</Select></Field>
          <Field label="Variety"><Input value={variety} onChange={(e) => setVariety(e.target.value)} placeholder="e.g. Cherokee Purple" /></Field>
          <Field label="Bed / Location"><Input value={location} onChange={(e) => setLocation(e.target.value)} placeholder="e.g. Bed 3" /></Field>
          <Field label="Quantity"><Input type="number" value={qty} onChange={(e) => setQty(Number(e.target.value))} /></Field>
          <Field label="Date" className="sm:col-span-2"><Input type="date" value={date} onChange={(e) => setDate(e.target.value)} /></Field>
        </div>
      </Modal>
    </div>
  );
}
