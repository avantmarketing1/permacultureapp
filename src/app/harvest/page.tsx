"use client";

import * as React from "react";
import { useSearchParams } from "next/navigation";
import { toast } from "sonner";
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { Download, Plus, Trash, Wheat } from "lucide-react";
import { useAllPlants, useFarm } from "@/lib/store";
import type { HarvestUnit } from "@/lib/types";
import { downloadFile, fmtDate, fmtMoney, fmtNumber, toCSV, todayISO } from "@/lib/utils";
import { Button, Card, CardHeader, ConfirmButton, EmptyState, Field, Input, Modal, PageHeader, Select, Stat } from "@/components/ui";

export default function HarvestPage() {
  const sp = useSearchParams();
  const harvests = useFarm((s) => s.harvests);
  const settings = useFarm((s) => s.settings);
  const add = useFarm((s) => s.add);
  const remove = useFarm((s) => s.remove);
  const plants = useAllPlants();

  const [open, setOpen] = React.useState(false);
  React.useEffect(() => { if (sp.get("new") === "1") setOpen(true); }, [sp]);

  const [crop, setCrop] = React.useState("Tomato");
  const [qty, setQty] = React.useState(2);
  const [unit, setUnit] = React.useState<HarvestUnit>("kg");
  const [value, setValue] = React.useState(8);
  const [date, setDate] = React.useState(todayISO());
  const [notes, setNotes] = React.useState("");

  const totalValue = harvests.reduce((a, h) => a + h.qty * h.value, 0);
  const totalKg = harvests.filter((h) => h.unit === "kg").reduce((a, h) => a + h.qty, 0);

  // Monthly chart (last 6 months)
  const monthly = React.useMemo(() => {
    const out: { month: string; key: string; value: number }[] = [];
    for (let i = 5; i >= 0; i--) {
      const d = new Date();
      d.setMonth(d.getMonth() - i);
      const key = d.toISOString().slice(0, 7);
      const label = d.toLocaleDateString(undefined, { month: "short" });
      const val = harvests.filter((h) => h.date.startsWith(key)).reduce((a, h) => a + h.qty * h.value, 0);
      out.push({ month: label, key, value: Math.round(val) });
    }
    return out;
  }, [harvests]);

  // Top crops by value
  const topCrops = React.useMemo(() => {
    const map = new Map<string, number>();
    harvests.forEach((h) => map.set(h.crop, (map.get(h.crop) ?? 0) + h.qty * h.value));
    return [...map.entries()].sort((a, b) => b[1] - a[1]).slice(0, 6);
  }, [harvests]);

  const save = () => {
    if (!crop.trim() || !qty) return;
    const match = plants.find((p) => p.name.toLowerCase() === crop.toLowerCase());
    add("harvests", { date, crop, plantId: match?.id, qty, unit, value, notes });
    toast.success(`Logged ${qty} ${unit} ${crop}`);
    setOpen(false);
    setNotes("");
  };

  return (
    <div className="space-y-6">
      <PageHeader
        emoji="🧺"
        title="Harvest Log"
        subtitle="Obtain a yield — track every pick, weight and grocery-equivalent value."
        actions={
          <>
            <Button variant="secondary" onClick={() => downloadFile("harvests.csv", toCSV(harvests as unknown as Record<string, unknown>[]), "text/csv")}>
              <Download className="h-4 w-4" /> Export CSV
            </Button>
            <Button onClick={() => setOpen(true)}><Plus className="h-4 w-4" /> Log harvest</Button>
          </>
        }
      />

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <Stat label="Total value" value={fmtMoney(totalValue, settings.currency)} sub={`${harvests.length} logged harvests`} />
        <Stat label="Weight harvested" value={`${fmtNumber(totalKg, 1)} kg`} sub="Plus bunches, dozens & counts" tone="moss" />
        <Stat label="Value / ha" value={fmtMoney(totalValue / Math.max(0.1, settings.areaHa), settings.currency)} sub={`${settings.areaHa} ha farm`} tone="sun" />
        <Stat label="Top crop" value={topCrops[0]?.[0] ?? "—"} sub={topCrops[0] ? fmtMoney(topCrops[0][1], settings.currency) : ""} tone="terra" />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <Card className="lg:col-span-7">
          <CardHeader icon={<Wheat className="h-4 w-4" />} title="Monthly harvest value" subtitle="Last 6 months" />
          <div className="h-64 px-5 pb-5">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={monthly}>
                <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
                <XAxis dataKey="month" stroke="var(--muted)" fontSize={12} />
                <YAxis stroke="var(--muted)" fontSize={12} />
                <Tooltip contentStyle={{ background: "var(--surface)", border: "1px solid var(--border)", borderRadius: 12 }} formatter={(v) => [fmtMoney(Number(v), settings.currency), "Value"]} />
                <Bar dataKey="value" fill="var(--forest)" radius={[8, 8, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Card>

        <Card className="lg:col-span-5">
          <CardHeader title="Top crops by value" subtitle="Cumulative" />
          <div className="px-5 pb-5 space-y-3">
            {topCrops.map(([c, v]) => (
              <div key={c} className="space-y-1 text-xs">
                <div className="flex justify-between font-medium"><span>{c}</span><span>{fmtMoney(v, settings.currency)}</span></div>
                <div className="h-2 rounded-full bg-bg-2 overflow-hidden">
                  <div className="h-full rounded-full bg-moss" style={{ width: `${(v / (topCrops[0]?.[1] || 1)) * 100}%` }} />
                </div>
              </div>
            ))}
          </div>
        </Card>
      </div>

      {harvests.length === 0 ? (
        <EmptyState emoji="🧺" title="No harvests recorded yet" action={<Button onClick={() => setOpen(true)}>Log first harvest</Button>} />
      ) : (
        <Card className="overflow-hidden">
          <div className="max-h-[420px] overflow-y-auto scrollbar-thin">
            <table className="w-full text-sm">
              <thead className="sticky top-0 bg-bg-2 text-xs text-muted">
                <tr>
                  <th className="px-4 py-2.5 text-left">Date</th>
                  <th className="px-4 py-2.5 text-left">Crop</th>
                  <th className="px-4 py-2.5 text-right">Qty</th>
                  <th className="px-4 py-2.5 text-right">Value</th>
                  <th className="px-4 py-2.5 w-10" />
                </tr>
              </thead>
              <tbody>
                {harvests.slice(0, 80).map((h) => (
                  <tr key={h.id} className="border-t border-border/60">
                    <td className="px-4 py-2.5 text-xs text-muted">{fmtDate(h.date)}</td>
                    <td className="px-4 py-2.5 font-medium">{h.crop}</td>
                    <td className="px-4 py-2.5 text-right">{h.qty} {h.unit}</td>
                    <td className="px-4 py-2.5 text-right font-medium text-forest">{fmtMoney(h.qty * h.value, settings.currency)}</td>
                    <td className="px-2 py-2 text-right">
                      <ConfirmButton onConfirm={() => remove("harvests", h.id)}><Trash className="h-3.5 w-3.5 text-muted" /></ConfirmButton>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      <Modal open={open} onClose={() => setOpen(false)} title="Log a harvest" footer={<><Button variant="ghost" onClick={() => setOpen(false)}>Cancel</Button><Button onClick={save}>Save</Button></>}>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <Field label="Crop">
            <Input list="crops" value={crop} onChange={(e) => setCrop(e.target.value)} />
            <datalist id="crops">{plants.map((p) => <option key={p.id} value={p.name} />)}</datalist>
          </Field>
          <Field label="Date"><Input type="date" value={date} onChange={(e) => setDate(e.target.value)} /></Field>
          <Field label="Quantity"><Input type="number" step="0.1" value={qty} onChange={(e) => setQty(Number(e.target.value))} /></Field>
          <Field label="Unit"><Select value={unit} onChange={(e) => setUnit(e.target.value as HarvestUnit)}><option value="kg">kg</option><option value="g">g</option><option value="bunch">bunch</option><option value="count">count</option><option value="dozen">dozen</option><option value="L">L</option></Select></Field>
          <Field label={`Value per ${unit} (${settings.currency})`} className="sm:col-span-2"><Input type="number" step="0.5" value={value} onChange={(e) => setValue(Number(e.target.value))} /></Field>
        </div>
      </Modal>
    </div>
  );
}
