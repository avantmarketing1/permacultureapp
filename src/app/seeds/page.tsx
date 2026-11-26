"use client";

import * as React from "react";
import { toast } from "sonner";
import { Package, Plus, Trash } from "lucide-react";
import { useAllPlants, useFarm } from "@/lib/store";
import { Badge, Button, Card, ConfirmButton, EmptyState, Field, Input, Modal, PageHeader, Progress, Select, Toggle } from "@/components/ui";

export default function SeedsPage() {
  const seeds = useFarm((s) => s.seeds);
  const add = useFarm((s) => s.add);
  const remove = useFarm((s) => s.remove);
  const plants = useAllPlants();

  const [open, setOpen] = React.useState(false);
  const [name, setName] = React.useState("");
  const [variety, setVariety] = React.useState("");
  const [qty, setQty] = React.useState(100);
  const [unit, setUnit] = React.useState<"seeds" | "g" | "packets">("seeds");
  const [source, setSource] = React.useState("Saved");
  const [year, setYear] = React.useState(new Date().getFullYear());
  const [viabilityYears, setViability] = React.useState(4);
  const [saved, setSaved] = React.useState(true);

  const nowYear = new Date().getFullYear();

  const create = () => {
    if (!name.trim()) return;
    add("seeds", { name, variety, qty, unit, source, year, viabilityYears, saved, notes: "" });
    toast.success(`Added ${name} (${variety || "seed"})`);
    setOpen(false);
    setName(""); setVariety("");
  };

  return (
    <div className="space-y-6">
      <PageHeader
        emoji="🌰"
        title="Seed Bank"
        subtitle="Track heirloom and farm-saved seed stock, sources and remaining germination viability."
        actions={<Button onClick={() => setOpen(true)}><Plus className="h-4 w-4" /> Add seed lot</Button>}
      />

      {seeds.length === 0 ? (
        <EmptyState emoji="🌰" title="Seed tin is empty" description="Catalogue your packets and home-saved seed so you know what's viable before sowing season." action={<Button onClick={() => setOpen(true)}>Add seed</Button>} />
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {seeds.map((s) => {
            const age = Math.max(0, nowYear - s.year);
            const pct = Math.max(0, Math.round(((s.viabilityYears - age) / s.viabilityYears) * 100));
            return (
              <Card key={s.id} className="p-5 space-y-3">
                <div className="flex items-start justify-between">
                  <div>
                    <div className="font-semibold text-ink">{s.name} {s.variety && <span className="text-muted font-normal">· {s.variety}</span>}</div>
                    <div className="text-xs text-muted">{s.qty} {s.unit} · {s.source} ({s.year})</div>
                  </div>
                  <div className="flex items-center gap-1">
                    {s.saved && <Badge tone="forest">Farm-saved</Badge>}
                    <ConfirmButton onConfirm={() => remove("seeds", s.id)}><Trash className="h-3.5 w-3.5 text-muted" /></ConfirmButton>
                  </div>
                </div>
                <div>
                  <div className="flex justify-between text-xs mb-1">
                    <span className="text-muted">Viability ({s.viabilityYears}yr shelf life)</span>
                    <span className={pct <= 25 ? "text-terra font-semibold" : "font-medium"}>{pct <= 0 ? "Test before sowing" : `${pct}%`}</span>
                  </div>
                  <Progress value={pct} color={pct <= 25 ? "var(--terra)" : "var(--forest)"} />
                </div>
              </Card>
            );
          })}
        </div>
      )}

      <Modal open={open} onClose={() => setOpen(false)} title="Add seed lot" footer={<><Button variant="ghost" onClick={() => setOpen(false)}>Cancel</Button><Button onClick={create}>Save</Button></>}>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <Field label="Crop">
            <Input list="seed-crops" value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Tomato" />
            <datalist id="seed-crops">{plants.map((p) => <option key={p.id} value={p.name} />)}</datalist>
          </Field>
          <Field label="Variety"><Input value={variety} onChange={(e) => setVariety(e.target.value)} placeholder="e.g. Rainbow Chard" /></Field>
          <Field label="Quantity"><Input type="number" value={qty} onChange={(e) => setQty(Number(e.target.value))} /></Field>
          <Field label="Unit"><Select value={unit} onChange={(e) => setUnit(e.target.value as typeof unit)}><option value="seeds">seeds</option><option value="g">grams</option><option value="packets">packets</option></Select></Field>
          <Field label="Source"><Input value={source} onChange={(e) => setSource(e.target.value)} /></Field>
          <Field label="Harvest / packet year"><Input type="number" value={year} onChange={(e) => setYear(Number(e.target.value))} /></Field>
          <Field label="Viability (years)"><Input type="number" value={viabilityYears} onChange={(e) => setViability(Number(e.target.value))} /></Field>
          <div className="flex items-end pb-2"><Toggle checked={saved} onChange={setSaved} label="Saved on this farm" /></div>
        </div>
      </Modal>
    </div>
  );
}
