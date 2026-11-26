"use client";

import * as React from "react";
import L from "leaflet";
import "@geoman-io/leaflet-geoman-free";
import { toast } from "sonner";
import {
  Compass, Crosshair, Download, Eye, EyeOff, Flame, Layers, Locate, MapPin, Pencil,
  Plus, Ruler, Search, Sparkles, Sun, Trash, TreeDeciduous, Upload, Wind,
} from "lucide-react";
import { useFarm } from "@/lib/store";
import type { FeatureCategory, MapFeature } from "@/lib/types";
import { solsticeAzimuths } from "@/lib/seasons";
import { geocode, guessClimate, type GeoResult } from "@/lib/weather";
import { cn, downloadFile, fmtNumber, uid } from "@/lib/utils";
import { Badge, Button, Card, ConfirmButton, Field, Input, Select, Textarea } from "./ui";

export interface CategoryMeta {
  id: FeatureCategory;
  label: string;
  group: "Zones" | "Growing" | "Water" | "Structures" | "Sectors";
  color: string;
  emoji: string;
  draw: "Polygon" | "Line" | "Marker";
  dash?: string;
}

export const CATEGORIES: CategoryMeta[] = [
  // Permaculture zones
  { id: "zone-0", label: "Zone 0 — Home / Hub", group: "Zones", color: "#d95f3b", emoji: "🏡", draw: "Polygon" },
  { id: "zone-1", label: "Zone 1 — Daily Visit", group: "Zones", color: "#e39b32", emoji: "🥬", draw: "Polygon", dash: "4 4" },
  { id: "zone-2", label: "Zone 2 — Food Forest / Orchard", group: "Zones", color: "#8ab846", emoji: "🌳", draw: "Polygon", dash: "4 4" },
  { id: "zone-3", label: "Zone 3 — Broadacre / Pasture", group: "Zones", color: "#4aa06c", emoji: "🌾", draw: "Polygon", dash: "6 4" },
  { id: "zone-4", label: "Zone 4 — Managed Woodland", group: "Zones", color: "#2d7362", emoji: "🌲", draw: "Polygon", dash: "6 6" },
  { id: "zone-5", label: "Zone 5 — Wild / Regen", group: "Zones", color: "#1d4e4a", emoji: "🦉", draw: "Polygon", dash: "2 6" },

  // Growing
  { id: "food-forest", label: "Food Forest", group: "Growing", color: "#2f7a44", emoji: "🌳", draw: "Polygon" },
  { id: "garden-bed", label: "Garden Beds", group: "Growing", color: "#6ea83d", emoji: "🥕", draw: "Polygon" },
  { id: "orchard", label: "Orchard", group: "Growing", color: "#8fb339", emoji: "🍋", draw: "Polygon" },
  { id: "paddock", label: "Paddock / Cell", group: "Growing", color: "#a5be5a", emoji: "🐐", draw: "Polygon" },
  { id: "windbreak", label: "Windbreak / Shelterbelt", group: "Growing", color: "#1e5b3a", emoji: "🌲", draw: "Line" },
  { id: "tree", label: "Specimen Tree", group: "Growing", color: "#2f7a44", emoji: "🌳", draw: "Marker" },

  // Water
  { id: "swale", label: "Swale / Contour", group: "Water", color: "#3b8ec2", emoji: "〰️", draw: "Line", dash: "8 4" },
  { id: "pond", label: "Pond", group: "Water", color: "#2d7fb8", emoji: "🪷", draw: "Polygon" },
  { id: "dam", label: "Dam", group: "Water", color: "#1f6294", emoji: "💧", draw: "Polygon" },
  { id: "tank", label: "Water Tank", group: "Water", color: "#3aa3cf", emoji: "🛢️", draw: "Marker" },

  // Structures
  { id: "building", label: "Building / Shed", group: "Structures", color: "#8c6244", emoji: "🏠", draw: "Polygon" },
  { id: "chicken", label: "Chicken Coop / Run", group: "Structures", color: "#d6863b", emoji: "🐓", draw: "Polygon" },
  { id: "nursery", label: "Nursery / Greenhouse", group: "Structures", color: "#5fa876", emoji: "🌱", draw: "Polygon" },
  { id: "compost", label: "Compost Bays", group: "Structures", color: "#7a4e2d", emoji: "♻️", draw: "Polygon" },
  { id: "path", label: "Path / Track", group: "Structures", color: "#b08c63", emoji: "🥾", draw: "Line", dash: "3 5" },
  { id: "fence", label: "Fence", group: "Structures", color: "#8a7f72", emoji: "🚧", draw: "Line", dash: "2 4" },
  { id: "note", label: "Observation Pin", group: "Structures", color: "#b5527a", emoji: "📌", draw: "Marker" },

  // Sectors
  { id: "sector-sun", label: "Sun Sector", group: "Sectors", color: "#e8a82e", emoji: "☀️", draw: "Marker" },
  { id: "sector-wind", label: "Wind Sector", group: "Sectors", color: "#5aa2b8", emoji: "🌬️", draw: "Marker" },
  { id: "sector-fire", label: "Fire Risk Sector", group: "Sectors", color: "#d94a38", emoji: "🔥", draw: "Marker" },
  { id: "sector-water", label: "Overland Flow", group: "Sectors", color: "#3b7ec2", emoji: "🌊", draw: "Line" },
];

export const CAT_MAP: Record<FeatureCategory, CategoryMeta> = Object.fromEntries(CATEGORIES.map((c) => [c.id, c])) as Record<FeatureCategory, CategoryMeta>;

// ─── Geometry measurements ────────────────────────────────
/** Approximate polygon area in m² on WGS84 sphere. */
export function geometryMeasure(g: GeoJSON.Geometry): { areaM2?: number; lengthM?: number } {
  const R = 6378137;
  const rad = (d: number) => (d * Math.PI) / 180;
  const dist = (a: number[], b: number[]) => {
    const dLat = rad(b[1] - a[1]), dLng = rad(b[0] - a[0]);
    const s = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a[1])) * Math.cos(rad(b[1])) * Math.sin(dLng / 2) ** 2;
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
      const p1 = ring[i], p2 = ring[i + 1];
      area += rad(p2[0] - p1[0]) * (2 + Math.sin(rad(p1[1])) + Math.sin(rad(p2[1])));
    }
    return { areaM2: Math.abs((area * R * R) / 2) };
  }
  return {};
}

const TILES = {
  satellite: {
    label: "Satellite",
    url: "https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}",
    attr: "Tiles © Esri",
  },
  topo: {
    label: "Topographic",
    url: "https://{s}.tile.opentopomap.org/{z}/{x}/{y}.png",
    attr: "© OpenTopoMap (CC-BY-SA)",
  },
  osm: {
    label: "Street",
    url: "https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png",
    attr: "© OpenStreetMap",
  },
} as const;

export default function FarmMap({ initialFeatureId }: { initialFeatureId?: string }) {
  const settings = useFarm((s) => s.settings);
  const features = useFarm((s) => s.features);
  const guilds = useFarm((s) => s.guilds);
  const add = useFarm((s) => s.add);
  const update = useFarm((s) => s.update);
  const remove = useFarm((s) => s.remove);
  const updateSettings = useFarm((s) => s.updateSettings);

  const containerRef = React.useRef<HTMLDivElement>(null);
  const mapRef = React.useRef<L.Map | null>(null);
  const tileRef = React.useRef<L.TileLayer | null>(null);
  const layersRef = React.useRef<L.LayerGroup | null>(null);
  const sunLayerRef = React.useRef<L.LayerGroup | null>(null);

  const [basemap, setBasemap] = React.useState<keyof typeof TILES>("satellite");
  const [activeCat, setActiveCat] = React.useState<FeatureCategory>("garden-bed");
  const activeCatRef = React.useRef(activeCat);
  activeCatRef.current = activeCat;
  const [selectedId, setSelectedId] = React.useState<string | null>(initialFeatureId ?? null);
  const [hiddenGroups, setHiddenGroups] = React.useState<Record<string, boolean>>({});
  const [showSunArc, setShowSunArc] = React.useState(true);
  const [drawing, setDrawing] = React.useState(false);
  const [addrQuery, setAddrQuery] = React.useState("");
  const [addrResults, setAddrResults] = React.useState<GeoResult[]>([]);
  const [addrSearching, setAddrSearching] = React.useState(false);

  const selected = features.find((f) => f.id === selectedId) ?? null;

  const selectMapAddress = (r: GeoResult) => {
    const label = r.displayName || [r.name, r.admin1, r.country].filter(Boolean).join(", ");
    const lat = Number(r.latitude.toFixed(5));
    const lng = Number(r.longitude.toFixed(5));
    updateSettings({ lat, lng, address: label, climate: guessClimate(lat) });
    mapRef.current?.flyTo([lat, lng], 17, { duration: 0.8 });
    setAddrQuery("");
    setAddrResults([]);
    toast.success(`Centered farm at ${label}`);
  };

  const runMapAddressSearch = async () => {
    const q = addrQuery.trim();
    if (!q) return;
    setAddrSearching(true);
    try {
      const list = await geocode(q);
      if (list.length > 0) {
        selectMapAddress(list[0]);
      } else {
        toast.error("No matching address found — try adding town/state or postcode");
      }
    } finally {
      setAddrSearching(false);
    }
  };

  React.useEffect(() => {
    const q = addrQuery.trim();
    if (q.length < 3) {
      setAddrResults([]);
      return;
    }
    const timer = setTimeout(async () => {
      const list = await geocode(q);
      setAddrResults(list.slice(0, 5));
    }, 320);
    return () => clearTimeout(timer);
  }, [addrQuery]);

  // ── Init map ─────────────────────────────────────────────
  React.useEffect(() => {
    if (!containerRef.current || mapRef.current) return;
    const map = L.map(containerRef.current, {
      center: [settings.lat, settings.lng],
      zoom: 17,
      zoomControl: false,
    });
    L.control.zoom({ position: "bottomright" }).addTo(map);
    L.control.scale({ metric: true, imperial: false, position: "bottomleft" }).addTo(map);

    tileRef.current = L.tileLayer(TILES.satellite.url, { attribution: TILES.satellite.attr, maxZoom: 20 }).addTo(map);
    layersRef.current = L.layerGroup().addTo(map);
    sunLayerRef.current = L.layerGroup().addTo(map);

    map.on("pm:create", (e: { layer: L.Layer }) => {
      const cat = CAT_MAP[activeCatRef.current];
      const gj = (e.layer as L.Polygon).toGeoJSON().geometry;
      e.layer.remove();
      const created = add("features", {
        name: cat.label.replace(/^Zone \d — /, ""),
        category: cat.id,
        geometry: gj,
        notes: "",
        createdAt: new Date().toISOString(),
      });
      setSelectedId(created.id);
      setDrawing(false);
      map.pm.disableDraw();
      toast.success(`Added ${created.name}`);
    });

    mapRef.current = map;
    return () => {
      map.remove();
      mapRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // ── Re-center map when farm coordinates change ───────────
  React.useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    const c = map.getCenter();
    if (Math.abs(c.lat - settings.lat) > 0.0002 || Math.abs(c.lng - settings.lng) > 0.0002) {
      map.setView([settings.lat, settings.lng], map.getZoom());
    }
  }, [settings.lat, settings.lng]);

  // ── Switch basemap ───────────────────────────────────────
  React.useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    tileRef.current?.remove();
    const t = TILES[basemap];
    tileRef.current = L.tileLayer(t.url, { attribution: t.attr, maxZoom: 20 }).addTo(map);
  }, [basemap]);

  // ── Render features ──────────────────────────────────────
  React.useEffect(() => {
    const group = layersRef.current;
    if (!group) return;
    group.clearLayers();

    for (const f of features) {
      const meta = CAT_MAP[f.category] ?? CAT_MAP.note;
      if (hiddenGroups[meta.group]) continue;
      const isSelected = f.id === selectedId;

      if (f.geometry.type === "Point") {
        const [lng, lat] = f.geometry.coordinates;
        const icon = L.divIcon({
          className: "",
          html: `<div class="emoji-marker" style="transform:translate(-50%,-50%) scale(${isSelected ? 1.3 : 1})">${meta.emoji}</div>`,
          iconSize: [28, 28],
        });
        const m = L.marker([lat, lng], { icon, draggable: isSelected })
          .bindTooltip(f.name, { permanent: false, direction: "top", className: "feature-label" })
          .on("click", () => setSelectedId(f.id))
          .on("dragend", (ev) => {
            const p = (ev.target as L.Marker).getLatLng();
            update("features", f.id, { geometry: { type: "Point", coordinates: [p.lng, p.lat] } });
          });
        m.addTo(group);
        continue;
      }

      const isZone = meta.group === "Zones";
      const layer = L.geoJSON(f.geometry as GeoJSON.GeoJsonObject, {
        style: {
          color: meta.color,
          weight: isSelected ? 3.5 : f.geometry.type === "LineString" ? 3.5 : 2,
          fillColor: meta.color,
          fillOpacity: isZone ? 0.12 : 0.32,
          dashArray: meta.dash,
        },
      });
      layer.bindTooltip(`${meta.emoji} ${f.name}`, { sticky: true, className: "feature-label" });
      layer.on("click", (e) => {
        L.DomEvent.stopPropagation(e);
        setSelectedId(f.id);
      });
      layer.addTo(group);
    }
  }, [features, selectedId, hiddenGroups, update]);

  // ── Sun sector compass overlay ───────────────────────────
  React.useEffect(() => {
    const g = sunLayerRef.current;
    if (!g) return;
    g.clearLayers();
    if (!showSunArc) return;
    const { lat, lng } = settings;
    const az = solsticeAzimuths(lat, lng);
    const rM = 190;
    const pt = (deg: number, dist = rM): [number, number] => {
      const rad = (deg * Math.PI) / 180;
      const dLat = (Math.cos(rad) * dist) / 111_320;
      const dLng = (Math.sin(rad) * dist) / (111_320 * Math.cos((lat * Math.PI) / 180));
      return [lat + dLat, lng + dLng];
    };
    const arc = (a: number, b: number, sunNorth: boolean, dist: number) => {
      // Sweep through north (southern hemisphere) or south (northern)
      const pts: [number, number][] = [[lat, lng]];
      const target = sunNorth ? 0 : 180;
      const norm = (x: number) => ((x - target + 540) % 360) - 180;
      const sa = norm(a), sb = norm(b);
      for (let i = 0; i <= 32; i++) {
        const d = target + sa + ((sb - sa) * i) / 32;
        pts.push(pt(d, dist));
      }
      pts.push([lat, lng]);
      return pts;
    };
    const north = lat < 0;
    L.polygon(arc(az.summer.rise, az.summer.set, north, rM), {
      color: "#e8a82e", weight: 1.5, dashArray: "6 6", fillColor: "#e8a82e", fillOpacity: 0.06, interactive: false,
    }).addTo(g);
    L.polygon(arc(az.winter.rise, az.winter.set, north, rM * 0.72), {
      color: "#5aa2b8", weight: 1.5, dashArray: "4 6", fillColor: "#5aa2b8", fillOpacity: 0.08, interactive: false,
    }).addTo(g);
  }, [settings, showSunArc]);

  // ── Draw trigger ─────────────────────────────────────────
  const startDraw = (cat: FeatureCategory) => {
    setActiveCat(cat);
    activeCatRef.current = cat;
    const map = mapRef.current;
    if (!map) return;
    const meta = CAT_MAP[cat];
    map.pm.disableDraw();
    setDrawing(true);
    map.pm.enableDraw(meta.draw, {
      snappable: true,
      templineStyle: { color: meta.color },
      hintlineStyle: { color: meta.color, dashArray: "5,5" },
      pathOptions: { color: meta.color, fillColor: meta.color, fillOpacity: 0.3 },
    });
  };

  const stopDraw = () => {
    mapRef.current?.pm.disableDraw();
    setDrawing(false);
  };

  const flyHome = () => mapRef.current?.flyTo([settings.lat, settings.lng], 17, { duration: 0.8 });

  const setHomeHere = () => {
    const c = mapRef.current?.getCenter();
    if (!c) return;
    updateSettings({ lat: c.lat, lng: c.lng });
    toast.success("Updated farm centre to current map view");
  };

  const exportGeoJSON = () => {
    const fc = {
      type: "FeatureCollection",
      features: features.map((f) => ({
        type: "Feature",
        id: f.id,
        properties: { name: f.name, category: f.category, notes: f.notes, guildId: f.guildId },
        geometry: f.geometry,
      })),
    };
    downloadFile(`${settings.name.toLowerCase().replace(/\s+/g, "-")}-map.geojson`, JSON.stringify(fc, null, 2), "application/geo+json");
  };

  const importGeoJSON = (file: File) => {
    file.text().then((txt) => {
      try {
        const j = JSON.parse(txt);
        const list = j.features ?? [];
        for (const item of list) {
          add("features", {
            id: uid(),
            name: item.properties?.name ?? "Imported",
            category: (item.properties?.category as FeatureCategory) ?? "garden-bed",
            notes: item.properties?.notes ?? "",
            geometry: item.geometry,
            createdAt: new Date().toISOString(),
          });
        }
        toast.success(`Imported ${list.length} map features`);
      } catch {
        toast.error("Invalid GeoJSON file");
      }
    });
  };

  const groups = ["Zones", "Growing", "Water", "Structures", "Sectors"] as const;
  const measure = selected ? geometryMeasure(selected.geometry) : {};

  return (
    <div className="relative h-[calc(100vh-4rem)] w-full overflow-hidden">
      <div ref={containerRef} className="h-full w-full" />

      {/* Left tool palette */}
      <div className="absolute left-3 top-3 bottom-3 z-[500] flex w-72 max-w-[calc(100vw-24px)] flex-col gap-2 pointer-events-none">
        <Card className="pointer-events-auto flex flex-col max-h-full overflow-hidden bg-surface/92 backdrop-blur-xl">
          <div className="border-b border-border p-3.5">
            <div className="flex items-center justify-between">
              <div className="font-display text-base font-semibold">Farm Designer</div>
              <div className="flex gap-1">
                {(Object.keys(TILES) as (keyof typeof TILES)[]).map((k) => (
                  <button
                    key={k}
                    onClick={() => setBasemap(k)}
                    className={cn("rounded-lg px-2 py-1 text-[11px] font-medium transition", basemap === k ? "bg-forest text-white dark:text-[#0d130f]" : "text-muted hover:bg-bg-2")}
                  >
                    {TILES[k].label}
                  </button>
                ))}
              </div>
            </div>
            <p className="mt-1 text-[11px] text-muted">Pick an element below, then click on the map to draw it.</p>
            <div className="mt-2 relative">
              <div className="flex gap-1">
                <input
                  value={addrQuery}
                  onChange={(e) => setAddrQuery(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.preventDefault();
                      runMapAddressSearch();
                    }
                  }}
                  placeholder={settings.address || "Search farm address…"}
                  className="h-8 flex-1 min-w-0 rounded-lg border border-border bg-surface px-2.5 text-xs text-ink placeholder:text-muted focus:border-forest focus:outline-none"
                />
                <button
                  type="button"
                  onClick={runMapAddressSearch}
                  disabled={addrSearching}
                  className="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-forest text-white dark:text-[#0d130f] hover:bg-forest-2"
                  title="Find address & set farm location"
                >
                  <Search className="h-3.5 w-3.5" />
                </button>
              </div>
              {addrResults.length > 0 && (
                <div className="mt-1 rounded-xl border border-border bg-surface p-1 shadow-float max-h-40 overflow-y-auto space-y-0.5">
                  {addrResults.map((r, i) => {
                    const label = r.displayName || [r.name, r.admin1, r.country].filter(Boolean).join(", ");
                    return (
                      <button
                        key={`${r.latitude}-${r.longitude}-${i}`}
                        type="button"
                        onClick={() => selectMapAddress(r)}
                        className="flex w-full items-center gap-1.5 rounded-lg px-2 py-1.5 text-left text-[11px] hover:bg-forest/10"
                      >
                        <MapPin className="h-3 w-3 shrink-0 text-forest" />
                        <span className="truncate">{label}</span>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
            {drawing && (
              <div className="mt-2 flex items-center justify-between rounded-xl bg-forest/15 px-2.5 py-1.5 text-xs font-medium text-forest">
                <span>Drawing {CAT_MAP[activeCat].label}…</span>
                <button onClick={stopDraw} className="underline">Cancel</button>
              </div>
            )}
          </div>

          <div className="flex-1 overflow-y-auto scrollbar-thin p-2.5 space-y-3">
            {groups.map((g) => (
              <div key={g}>
                <div className="flex items-center justify-between px-1.5 pb-1">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-muted">{g}</span>
                  <button
                    onClick={() => setHiddenGroups((h) => ({ ...h, [g]: !h[g] }))}
                    className="text-[11px] text-muted hover:text-ink flex items-center gap-1"
                  >
                    {hiddenGroups[g] ? <EyeOff className="h-3 w-3" /> : <Eye className="h-3 w-3" />}
                    {hiddenGroups[g] ? "Hidden" : "Visible"}
                  </button>
                </div>
                <div className="grid grid-cols-2 gap-1">
                  {CATEGORIES.filter((c) => c.group === g).map((c) => (
                    <button
                      key={c.id}
                      onClick={() => startDraw(c.id)}
                      className={cn(
                        "flex items-center gap-1.5 rounded-xl border px-2 py-1.5 text-left text-xs transition",
                        drawing && activeCat === c.id ? "border-forest bg-forest/12 font-semibold" : "border-border/70 bg-surface-2/60 hover:border-forest/40",
                      )}
                    >
                      <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: c.color }} />
                      <span className="truncate">{c.emoji} {c.label.replace(/^Zone \d — /, "Z" + c.id.slice(-1) + " ")}</span>
                    </button>
                  ))}
                </div>
              </div>
            ))}
          </div>

          <div className="border-t border-border p-2.5 flex flex-wrap items-center justify-between gap-1 text-xs">
            <button onClick={() => setShowSunArc((v) => !v)} className={cn("inline-flex items-center gap-1 rounded-lg px-2 py-1", showSunArc ? "bg-sun/20 text-ink font-medium" : "text-muted")}>
              <Sun className="h-3.5 w-3.5" /> Sun arcs
            </button>
            <button onClick={flyHome} className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-muted hover:text-ink">
              <Locate className="h-3.5 w-3.5" /> Centre
            </button>
            <button onClick={setHomeHere} className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-muted hover:text-ink" title="Set farm coordinates to current map centre">
              <Crosshair className="h-3.5 w-3.5" /> Set home
            </button>
            <button onClick={exportGeoJSON} className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-muted hover:text-ink" title="Export GeoJSON">
              <Download className="h-3.5 w-3.5" />
            </button>
            <label className="inline-flex cursor-pointer items-center gap-1 rounded-lg px-2 py-1 text-muted hover:text-ink" title="Import GeoJSON">
              <Upload className="h-3.5 w-3.5" />
              <input type="file" accept=".geojson,.json" className="hidden" onChange={(e) => e.target.files?.[0] && importGeoJSON(e.target.files[0])} />
            </label>
          </div>
        </Card>
      </div>

      {/* Right inspector */}
      {selected && (
        <div className="absolute right-3 top-3 z-[500] w-80 max-w-[calc(100vw-24px)]">
          <Card className="p-4 bg-surface/95 backdrop-blur-xl space-y-3">
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className="text-2xl">{CAT_MAP[selected.category]?.emoji}</span>
                <div>
                  <Badge tone="forest">{CAT_MAP[selected.category]?.label}</Badge>
                </div>
              </div>
              <button onClick={() => setSelectedId(null)} className="text-xs text-muted hover:text-ink">Close</button>
            </div>

            <Field label="Name">
              <Input value={selected.name} onChange={(e) => update("features", selected.id, { name: e.target.value })} />
            </Field>

            <Field label="Category">
              <Select value={selected.category} onChange={(e) => update("features", selected.id, { category: e.target.value as FeatureCategory })}>
                {CATEGORIES.map((c) => <option key={c.id} value={c.id}>{c.emoji} {c.label}</option>)}
              </Select>
            </Field>

            {(measure.areaM2 !== undefined || measure.lengthM !== undefined) && (
              <div className="flex items-center gap-2 rounded-xl bg-bg-2 px-3 py-2 text-xs">
                <Ruler className="h-4 w-4 text-forest" />
                {measure.areaM2 !== undefined && (
                  <span><strong>{fmtNumber(measure.areaM2, 0)} m²</strong> ({(measure.areaM2 / 10_000).toFixed(2)} ha)</span>
                )}
                {measure.lengthM !== undefined && <span><strong>{fmtNumber(measure.lengthM, 0)} m</strong> long</span>}
              </div>
            )}

            <Field label="Assigned Guild">
              <Select value={selected.guildId ?? ""} onChange={(e) => update("features", selected.id, { guildId: e.target.value || undefined })}>
                <option value="">None</option>
                {guilds.map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}
              </Select>
            </Field>

            <Field label="Notes">
              <Textarea value={selected.notes} onChange={(e) => update("features", selected.id, { notes: e.target.value })} placeholder="Soil, aspect, irrigation, species…" />
            </Field>

            <div className="flex justify-between items-center pt-1">
              <ConfirmButton
                onConfirm={() => {
                  remove("features", selected.id);
                  setSelectedId(null);
                  toast.success("Removed feature");
                }}
              >
                <Trash className="h-4 w-4 text-terra" />
              </ConfirmButton>
              <span className="text-[11px] text-muted">{features.length} features on map</span>
            </div>
          </Card>
        </div>
      )}
    </div>
  );
}
