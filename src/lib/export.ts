"use client";

import jsPDF from "jspdf";
import autoTable from "jspdf-autotable";
import type { Collections, FarmSettings, MapFeature, Plant } from "./types";
import { downloadFile, fmtDate, fmtNumber } from "./utils";

function featureMeasure(g: GeoJSON.Geometry): { areaM2?: number; lengthM?: number } {
  const R = 6378137;
  const rad = (d: number) => (d * Math.PI) / 180;
  const dist = (a: number[], b: number[]) => {
    const dLat = rad(b[1] - a[1]);
    const dLng = rad(b[0] - a[0]);
    const s =
      Math.sin(dLat / 2) ** 2 +
      Math.cos(rad(a[1])) * Math.cos(rad(b[1])) * Math.sin(dLng / 2) ** 2;
    return 2 * R * Math.asin(Math.sqrt(s));
  };
  if (g.type === "LineString") {
    let len = 0;
    for (let i = 1; i < g.coordinates.length; i++) len += dist(g.coordinates[i - 1], g.coordinates[i]);
    return { lengthM: len };
  }
  if (g.type === "Polygon") {
    const ring = g.coordinates[0];
    let area = 0;
    for (let i = 0; i < ring.length - 1; i++) {
      const p1 = ring[i];
      const p2 = ring[i + 1];
      area += rad(p2[0] - p1[0]) * (2 + Math.sin(rad(p1[1])) + Math.sin(rad(p2[1])));
    }
    return { areaM2: Math.abs((area * R * R) / 2) };
  }
  return {};
}

export interface NurseryOrderRow {
  plantId: string;
  name: string;
  latin: string;
  layer: string;
  spacingM: number;
  totalQty: number;
  sources: string[];
  sowWindow: string;
}

/** Consolidate plant quantities across all guilds, plantings, and mapped specimen trees alphabetically. */
export function buildNurseryOrderList(
  state: Pick<Collections, "guilds" | "plantings" | "features">,
  settings: FarmSettings,
  allPlants: Plant[],
): NurseryOrderRow[] {
  const byId = new Map(allPlants.map((p) => [p.id, p]));
  const totals = new Map<string, { qty: number; sources: Set<string> }>();

  const bump = (plantId: string | undefined, qty: number, source: string) => {
    if (!plantId || qty <= 0) return;
    const cur = totals.get(plantId) ?? { qty: 0, sources: new Set<string>() };
    cur.qty += qty;
    cur.sources.add(source);
    totals.set(plantId, cur);
  };

  for (const g of state.guilds) {
    bump(g.centerPlantId, 1, `Guild: ${g.name}`);
    for (const m of g.members) {
      bump(m.plantId, m.qty || 1, `Guild: ${g.name}`);
    }
  }
  for (const pl of state.plantings) {
    if (pl.status === "planned" || pl.status === "sown" || pl.status === "growing") {
      bump(pl.plantId, pl.qty || 1, `Planting (${pl.location || pl.status})`);
    }
  }
  for (const f of state.features) {
    if (f.plantId) {
      bump(f.plantId, 1, `Map: ${f.name}`);
    }
  }

  const rows: NurseryOrderRow[] = [];
  for (const [plantId, info] of totals.entries()) {
    const p = byId.get(plantId);
    rows.push({
      plantId,
      name: p?.name ?? plantId,
      latin: p?.latin ?? "",
      layer: p?.layer ?? "custom",
      spacingM: p?.spacing ?? 1,
      totalQty: info.qty,
      sources: Array.from(info.sources),
      sowWindow: p?.sow?.[settings.climate] ?? "Year-round / local",
    });
  }

  return rows.sort((a, b) => a.name.localeCompare(b.name));
}

export function exportNurseryOrderCsv(
  state: Pick<Collections, "guilds" | "plantings" | "features">,
  settings: FarmSettings,
  allPlants: Plant[],
) {
  const rows = buildNurseryOrderList(state, settings, allPlants);
  const esc = (v: string | number) => `"${String(v ?? "").replace(/"/g, '""')}"`;
  const header = ["Species", "Botanical Name", "Stratum / Layer", "Qty Needed", "Spacing (m)", "Sowing Months", "Used In"];
  const body = rows.map((r) => [
    esc(r.name),
    esc(r.latin),
    esc(r.layer),
    esc(r.totalQty),
    esc(r.spacingM),
    esc(r.sowWindow),
    esc(r.sources.join("; ")),
  ].join(","));
  const csv = [header.map(esc).join(","), ...body].join("\n");
  const slug = (settings.name || "canopy-farm").toLowerCase().replace(/[^a-z0-9]+/g, "-");
  downloadFile(`${slug}-nursery-order-list.csv`, csv, "text/csv;charset=utf-8");
  return rows.length;
}

export function exportPermacultureMasterPlanPdf(
  state: Collections,
  settings: FarmSettings,
  allPlants: Plant[],
) {
  const doc = new jsPDF({ orientation: "portrait", unit: "mm", format: "a4" });
  const byId = new Map(allPlants.map((p) => [p.id, p]));
  const forest: [number, number, number] = [31, 58, 46];
  const ochre: [number, number, number] = [200, 137, 47];

  // Header Banner
  doc.setFillColor(...forest);
  doc.rect(0, 0, 210, 34, "F");
  doc.setTextColor(251, 248, 242);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(18);
  doc.text(`${settings.name || "Canopy Farm"} — Permaculture Master Plan`, 14, 15);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(9.5);
  const subtitle = [
    settings.owner ? `Steward: ${settings.owner}` : null,
    settings.lotDp ? `Parcel: ${settings.lotDp}` : null,
    settings.address || null,
  ]
    .filter(Boolean)
    .join("  |  ");
  doc.text(subtitle || "Generated with Canopy · Field to Forest Farm (fieldtoforestfarm.com.au)", 14, 22);
  doc.setTextColor(221, 165, 82);
  doc.setFontSize(8.5);
  doc.text(
    `Climate: ${settings.climate.toUpperCase()}  ·  Area: ${settings.areaHa} ha  ·  Coords: ${settings.lat.toFixed(4)}, ${settings.lng.toFixed(4)}  ·  Generated ${fmtDate(new Date().toISOString())}`,
    14,
    29,
  );

  let y = 42;
  doc.setTextColor(30, 30, 30);

  // 1. Executive Summary Stats
  const totalWaterCap = state.water.reduce((a, w) => a + w.capacityL, 0);
  const totalCatchment = state.water.reduce((a, w) => a + w.catchmentM2, 0);
  const openTasks = state.tasks.filter((t) => t.status !== "done");
  const nurseryRows = buildNurseryOrderList(state, settings, allPlants);
  const totalStems = nurseryRows.reduce((a, r) => a + r.totalQty, 0);

  autoTable(doc, {
    startY: y,
    head: [["Mapped Features", "7-Layer Guilds", "Nursery Stems", "Water Storage", "Open Tasks"]],
    body: [[
      String(state.features.length),
      String(state.guilds.length),
      `${fmtNumber(totalStems)} (${nurseryRows.length} spp.)`,
      `${fmtNumber(totalWaterCap)} L (${fmtNumber(totalCatchment)} m²)`,
      String(openTasks.length),
    ]],
    theme: "grid",
    headStyles: { fillColor: forest, textColor: [251, 248, 242], fontSize: 8.5 },
    bodyStyles: { fontSize: 9.5, fontStyle: "bold" },
    margin: { left: 14, right: 14 },
  });
  y = ((doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? y + 20) + 8;

  // 2. Mapped Zones, Water & Elements
  if (state.features.length > 0) {
    doc.setFont("helvetica", "bold");
    doc.setFontSize(12);
    doc.setTextColor(...forest);
    doc.text("1. Mapped Zones, Waterworks & Elements", 14, y);
    y += 3;

    const featureRows = state.features.map((f: MapFeature) => {
      const m = featureMeasure(f.geometry);
      const dim =
        m.areaM2 !== undefined
          ? `${fmtNumber(m.areaM2, 0)} m² (${(m.areaM2 / 10_000).toFixed(2)} ha)`
          : m.lengthM !== undefined
            ? `${fmtNumber(m.lengthM, 0)} m`
            : f.azimuth !== undefined
              ? `Bearing ${f.azimuth}° (±${Math.round((f.spread ?? 55) / 2)}°)`
              : "Point";
      const guildName = f.guildId ? state.guilds.find((g) => g.id === f.guildId)?.name : "";
      const plantName = f.plantId ? byId.get(f.plantId)?.name : "";
      return [f.name, f.category, dim, [guildName, plantName, f.notes].filter(Boolean).join(" · ") || "—"];
    });

    autoTable(doc, {
      startY: y,
      head: [["Feature", "Category", "Dimensions / Bearing", "Guild / Species / Notes"]],
      body: featureRows,
      styles: { fontSize: 8, cellPadding: 2.2 },
      headStyles: { fillColor: forest, textColor: [251, 248, 242] },
      margin: { left: 14, right: 14 },
    });
    y = ((doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? y + 20) + 8;
  }

  // 3. 7-Layer Food Forest Guilds
  if (state.guilds.length > 0) {
    if (y > 235) {
      doc.addPage();
      y = 18;
    }
    doc.setFont("helvetica", "bold");
    doc.setFontSize(12);
    doc.setTextColor(...forest);
    doc.text("2. 7-Layer Food Forest Guild Designs", 14, y);
    y += 3;

    const guildRows = state.guilds.map((g) => {
      const center = byId.get(g.centerPlantId)?.name ?? g.centerPlantId;
      const comps = g.members
        .map((m) => `${m.qty}× ${byId.get(m.plantId)?.name ?? m.plantId}`)
        .join(", ");
      return [g.name, center, comps || "—", g.notes || "—"];
    });

    autoTable(doc, {
      startY: y,
      head: [["Guild Name", "Anchor Species", "Companion Stack", "Notes"]],
      body: guildRows,
      styles: { fontSize: 8, cellPadding: 2.2 },
      headStyles: { fillColor: forest, textColor: [251, 248, 242] },
      margin: { left: 14, right: 14 },
    });
    y = ((doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? y + 20) + 8;
  }

  // 4. Consolidated Nursery Order List
  if (nurseryRows.length > 0) {
    if (y > 225) {
      doc.addPage();
      y = 18;
    }
    doc.setFont("helvetica", "bold");
    doc.setFontSize(12);
    doc.setTextColor(...forest);
    doc.text("3. Alphabetical Nursery & Planting Order Sheet", 14, y);
    y += 3;

    autoTable(doc, {
      startY: y,
      head: [["Species", "Botanical Name", "Layer", "Qty", "Spacing", "Sowing Window"]],
      body: nurseryRows.map((r) => [
        r.name,
        r.latin || "—",
        r.layer,
        String(r.totalQty),
        `${r.spacingM} m`,
        r.sowWindow,
      ]),
      styles: { fontSize: 8, cellPadding: 2.2 },
      headStyles: { fillColor: ochre, textColor: [20, 20, 20] },
      margin: { left: 14, right: 14 },
    });
    y = ((doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? y + 20) + 8;
  }

  // 5. Water Storage, Soil Tests & Priority Tasks
  if (state.water.length > 0 || state.soilTests.length > 0 || openTasks.length > 0) {
    if (y > 220) {
      doc.addPage();
      y = 18;
    }
    doc.setFont("helvetica", "bold");
    doc.setFontSize(12);
    doc.setTextColor(...forest);
    doc.text("4. Water Systems, Soil Health & Action Plan", 14, y);
    y += 3;

    if (state.water.length > 0) {
      autoTable(doc, {
        startY: y,
        head: [["Water Store", "Type", "Capacity", "Current Level", "Catchment"]],
        body: state.water.map((w) => [
          w.name,
          w.kind,
          `${fmtNumber(w.capacityL)} L`,
          `${fmtNumber(w.levelL)} L (${Math.round((w.levelL / Math.max(1, w.capacityL)) * 100)}%)`,
          `${fmtNumber(w.catchmentM2)} m²`,
        ]),
        styles: { fontSize: 8, cellPadding: 2 },
        headStyles: { fillColor: [45, 127, 184], textColor: [255, 255, 255] },
        margin: { left: 14, right: 14 },
      });
      y = ((doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? y + 18) + 6;
    }

    if (openTasks.length > 0) {
      autoTable(doc, {
        startY: y,
        head: [["Priority Task", "Category", "Priority", "Due", "Recurrence"]],
        body: openTasks.slice(0, 15).map((t) => [
          t.title,
          t.category,
          t.priority.toUpperCase(),
          t.due || "Flexible",
          t.recurrence,
        ]),
        styles: { fontSize: 8, cellPadding: 2 },
        headStyles: { fillColor: forest, textColor: [251, 248, 242] },
        margin: { left: 14, right: 14 },
      });
    }
  }

  // Footer on every page
  const pageCount = doc.getNumberOfPages();
  for (let i = 1; i <= pageCount; i++) {
    doc.setPage(i);
    doc.setFontSize(7.5);
    doc.setTextColor(120, 120, 120);
    doc.text(
      `Field to Forest Farm · Canopy Permaculture Planner (fieldtoforestfarm.com.au/permaculture/app)  ·  Page ${i} of ${pageCount}`,
      14,
      290,
    );
  }

  const slug = (settings.name || "canopy-farm").toLowerCase().replace(/[^a-z0-9]+/g, "-");
  doc.save(`${slug}-permaculture-master-plan.pdf`);
}
