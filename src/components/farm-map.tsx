"use client";

import * as React from "react";
import L from "leaflet";
import "@geoman-io/leaflet-geoman-free";
import { toast } from "sonner";
import {
  AlertTriangle, Check, CheckCircle2, Compass, Crosshair, Download, Eye, EyeOff, FileSpreadsheet,
  FileText, LandPlot, Locate, Loader2, Mountain, Navigation, PanelLeftClose, PanelLeftOpen, Pencil,
  Ruler, Sun, Trash, TreeDeciduous, Undo2, Upload, Waves, X,
} from "lucide-react";
import { useAllPlants, useFarm, usePlantLookup } from "@/lib/store";
import { useCloud } from "@/lib/cloud";
import type { FeatureCategory } from "@/lib/types";
import { solsticeAzimuths } from "@/lib/seasons";
import { guessClimate } from "@/lib/weather";
import {
  analyzeLineElevation,
  fetchSharedPlatformProperties,
  lookupNswLotDp,
  type LineElevationProfile,
  type SharedPropertyRecord,
} from "@/lib/spatial";
import { exportNurseryOrderCsv, exportPermacultureMasterPlanPdf } from "@/lib/export";
import { captureFarmMapSnapshot } from "@/lib/map-snapshot";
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
  { id: "sector-water", label: "Overland Flow / Creek", group: "Sectors", color: "#3b7ec2", emoji: "🌊", draw: "Line" },
];

export const CAT_MAP: Record<FeatureCategory, CategoryMeta> = Object.fromEntries(CATEGORIES.map((c) => [c.id, c])) as Record<FeatureCategory, CategoryMeta>;

const WEDGE_SECTOR_CATS = new Set<FeatureCategory>(["sector-sun", "sector-wind", "sector-fire"]);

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

function destinationPoint(lat: number, lng: number, bearingDeg: number, distM: number): [number, number] {
  const rad = (bearingDeg * Math.PI) / 180;
  const dLat = (Math.cos(rad) * distM) / 111_320;
  const dLng = (Math.sin(rad) * distM) / (111_320 * Math.cos((lat * Math.PI) / 180));
  return [lat + dLat, lng + dLng];
}

function buildWedgeCoords(lat: number, lng: number, azimuthDeg: number, spreadDeg: number, radiusM = 160): [number, number][] {
  const pts: [number, number][] = [[lat, lng]];
  const half = spreadDeg / 2;
  const steps = 20;
  for (let i = 0; i <= steps; i++) {
    const deg = azimuthDeg - half + (spreadDeg * i) / steps;
    pts.push(destinationPoint(lat, lng, deg, radiusM));
  }
  pts.push([lat, lng]);
  return pts;
}

function compassLabel(deg: number): string {
  const dirs = ["N", "NE", "E", "SE", "S", "SW", "W", "NW"];
  return dirs[Math.round((((deg % 360) + 360) % 360) / 45) % 8];
}

/** Growth multiplier for canopy radius at Year 1..15 */
function canopyGrowthFactor(year: number): number {
  if (year <= 1) return 0.22;
  if (year >= 15) return 1;
  return 0.22 + ((year - 1) / 14) * 0.78;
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
  const store = useFarm();
  const { settings, features, guilds, add, update, remove, updateSettings } = store;
  const allPlants = useAllPlants();
  const byId = usePlantLookup();
  const cloudToken = useCloud((s) => s.token);

  const containerRef = React.useRef<HTMLDivElement>(null);
  const mapRef = React.useRef<L.Map | null>(null);
  const tileRef = React.useRef<L.TileLayer | null>(null);
  const parcelLayerRef = React.useRef<L.LayerGroup | null>(null);
  const overlayLayerRef = React.useRef<L.LayerGroup | null>(null);
  const layersRef = React.useRef<L.LayerGroup | null>(null);
  const sunLayerRef = React.useRef<L.LayerGroup | null>(null);

  const [basemap, setBasemap] = React.useState<keyof typeof TILES>("satellite");
  const [activeCat, setActiveCat] = React.useState<FeatureCategory>("garden-bed");
  const activeCatRef = React.useRef(activeCat);
  activeCatRef.current = activeCat;
  const [selectedId, setSelectedId] = React.useState<string | null>(initialFeatureId ?? null);
  const [hiddenGroups, setHiddenGroups] = React.useState<Record<string, boolean>>({});
  const [showBoundary, setShowBoundary] = React.useState(true);
  const [showCreeks, setShowCreeks] = React.useState<boolean>(() => {
    if (typeof window === "undefined") return true;
    try {
      return window.localStorage.getItem("canopy:showCreeks") !== "0";
    } catch {
      return true;
    }
  });
  React.useEffect(() => {
    try {
      window.localStorage.setItem("canopy:showCreeks", showCreeks ? "1" : "0");
    } catch {
      /* ignore */
    }
  }, [showCreeks]);
  const [showSunArc, setShowSunArc] = React.useState<boolean>(() => {
    if (typeof window === "undefined") return false;
    try {
      return window.localStorage.getItem("canopy:showSunArc") === "1";
    } catch {
      return false;
    }
  });
  React.useEffect(() => {
    try {
      window.localStorage.setItem("canopy:showSunArc", showSunArc ? "1" : "0");
    } catch {
      /* ignore */
    }
  }, [showSunArc]);
  const [showCanopies, setShowCanopies] = React.useState(true);
  const [canopyYear, setCanopyYear] = React.useState<number>(10);
  const [drawing, setDrawing] = React.useState(false);
  const drawingRef = React.useRef(false);
  drawingRef.current = drawing;
  const [drawVertexCount, setDrawVertexCount] = React.useState(0);
  const [editingShapes, setEditingShapes] = React.useState(false);
  const [designerOpen, setDesignerOpen] = React.useState(false);
  const [pdfExporting, setPdfExporting] = React.useState(false);

  // Open Farm Designer automatically on desktop, keep collapsed on mobile so the full map is visible
  React.useEffect(() => {
    if (typeof window !== "undefined" && window.innerWidth >= 1024) {
      setDesignerOpen(true);
    }
  }, []);

  const closeDesignerOnMobile = React.useCallback(() => {
    if (typeof window !== "undefined" && window.innerWidth < 1024) {
      setDesignerOpen(false);
    }
  }, []);

  // NSW Lot/DP + Cross-app Shared Property lookup
  const initialLotDp = React.useMemo(() => {
    const raw = (settings.lotDp ?? "").trim().toUpperCase();
    const m = raw.match(/(?:LOT\s*)?([A-Z0-9]+)(?:\s*\/\s*(?:SEC\s*)?[A-Z0-9]+)?\s*(?:\/|\s+)?(?:DP|SP|CP)\s*(\d+)/i);
    return m ? { lot: m[1], dp: m[2] } : { lot: "", dp: "" };
  }, [settings.lotDp]);
  const [lotInput, setLotInput] = React.useState(initialLotDp.lot);
  const [dpInput, setDpInput] = React.useState(initialLotDp.dp);
  const didInitialBoundaryFitRef = React.useRef(false);

  // Sync Lot/DP input boxes when settings.lotDp hydrates from IndexedDB / cloud sync
  React.useEffect(() => {
    if (!lotInput && !dpInput && (initialLotDp.lot || initialLotDp.dp)) {
      setLotInput(initialLotDp.lot);
      setDpInput(initialLotDp.dp);
    }
  }, [initialLotDp.lot, initialLotDp.dp, lotInput, dpInput]);
  const [lotLoading, setLotLoading] = React.useState(false);
  const [sharedProps, setSharedProps] = React.useState<SharedPropertyRecord[]>([]);
  const [activeSharedKeys, setActiveSharedKeys] = React.useState<Record<string, boolean>>(() => {
    if (typeof window === "undefined") return {};
    try {
      const raw = window.localStorage.getItem("canopy:sharedOverlays");
      return raw ? (JSON.parse(raw) as Record<string, boolean>) : {};
    } catch {
      return {};
    }
  });
  const [gpsBusy, setGpsBusy] = React.useState(false);
  const skipNextCenterSyncRef = React.useRef(false);

  // Elevation profile for selected LineString (swales / paths / creeks)
  const [elevProfile, setElevProfile] = React.useState<LineElevationProfile | null>(null);
  const [elevLoading, setElevLoading] = React.useState(false);

  const selected = features.find((f) => f.id === selectedId) ?? null;
  const canopyTrees = React.useMemo(
    () => allPlants.filter((p) => p.layer === "canopy" || p.layer === "sub-canopy" || p.layer === "shrub").sort((a, b) => a.name.localeCompare(b.name)),
    [allPlants],
  );
  const sunSummary = React.useMemo(() => solsticeAzimuths(settings.lat, settings.lng), [settings.lat, settings.lng]);
  const parcelStats = React.useMemo(() => {
    const rings = settings.boundaryRings ?? [];
    if (rings.length > 0) {
      let totalM2 = 0;
      for (const ring of rings) {
        if (ring.length < 3) continue;
        const closed =
          ring[0][0] === ring[ring.length - 1][0] && ring[0][1] === ring[ring.length - 1][1]
            ? ring
            : [...ring, ring[0]];
        totalM2 += geometryMeasure({ type: "Polygon", coordinates: [closed] }).areaM2 ?? 0;
      }
      const ha = totalM2 / 10_000;
      return {
        hasBoundary: true,
        sections: rings.length,
        areaM2: totalM2,
        areaHa: ha,
        areaAcres: ha * 2.47105,
      };
    }
    const ha = settings.areaHa || 0;
    return {
      hasBoundary: false,
      sections: 0,
      areaM2: ha * 10_000,
      areaHa: ha,
      areaAcres: ha * 2.47105,
    };
  }, [settings.boundaryRings, settings.areaHa]);

  // Reset elevation profile when selection changes & collapse mobile designer so inspector has full room
  React.useEffect(() => {
    setElevProfile(null);
    if (selectedId) closeDesignerOnMobile();
  }, [selectedId, closeDesignerOnMobile]);

  // Load any shared Grazing / Rainforest properties saved under this account
  React.useEffect(() => {
    fetchSharedPlatformProperties(cloudToken).then(setSharedProps).catch(() => {});
  }, [cloudToken]);

  // Migrate any legacy cadastre boundary polygons & NSW Hydrography creeks out of editable features into settings
  React.useEffect(() => {
    const legacyBounds = features.filter(
      (f) =>
        f.geometry.type === "Polygon" &&
        (f.category === "property-boundary" || f.notes?.startsWith("Imported from NSW Spatial Cadastre")),
    );
    const legacyCreeks = features.filter(
      (f) =>
        f.geometry.type === "LineString" &&
        f.category === "sector-water" &&
        f.notes?.startsWith("NSW Hydrography ("),
    );
    if (legacyBounds.length === 0 && legacyCreeks.length === 0) return;

    const patch: Partial<typeof settings> = {};
    if (legacyBounds.length > 0) {
      const rings: number[][][] = [];
      for (const f of legacyBounds) {
        if (f.geometry.type === "Polygon" && f.geometry.coordinates[0]?.length >= 3) {
          rings.push(f.geometry.coordinates[0]);
        }
        remove("features", f.id);
      }
      if (rings.length > 0 && !(settings.boundaryRings && settings.boundaryRings.length > 0)) {
        patch.boundaryRings = rings;
      }
    }
    if (legacyCreeks.length > 0) {
      const creeks: Array<{ name: string; perenniality: string; coordinates: number[][] }> = [];
      for (const f of legacyCreeks) {
        if (f.geometry.type === "LineString" && f.geometry.coordinates.length >= 2) {
          const m = f.notes?.match(/NSW Hydrography \(([^)]+)\)/);
          creeks.push({
            name: f.name,
            perenniality: m?.[1] || "Watercourse",
            coordinates: f.geometry.coordinates,
          });
        }
        remove("features", f.id);
      }
      if (creeks.length > 0 && !(settings.mappedCreeks && settings.mappedCreeks.length > 0)) {
        patch.mappedCreeks = creeks;
      }
    }
    if (Object.keys(patch).length > 0) {
      updateSettings(patch);
    }
  }, [features, remove, settings.boundaryRings, settings.mappedCreeks, updateSettings]);

  const fitRingsOnMap = (rings: number[][][], fallbackCenter?: [number, number]) => {
    const map = mapRef.current;
    if (!map) return;
    const pts: [number, number][] = [];
    for (const ring of rings) {
      for (const [lng, lat] of ring) {
        if (Number.isFinite(lat) && Number.isFinite(lng)) pts.push([lat, lng]);
      }
    }
    if (pts.length >= 2) {
      skipNextCenterSyncRef.current = true;
      map.fitBounds(L.latLngBounds(pts), { padding: [56, 56], maxZoom: 17 });
    } else if (fallbackCenter) {
      skipNextCenterSyncRef.current = true;
      map.flyTo(fallbackCenter, 16, { duration: 0.9 });
    }
  };

  const runNswLotDpImport = async () => {
    const rawLot = lotInput.trim();
    const rawDp = dpInput.trim();
    const combined = `${rawLot} ${rawDp}`.trim();
    if (!combined) return toast.info("Enter a NSW Lot number and DP number (e.g. Lot 12, DP 755684)");
    setLotLoading(true);
    try {
      const data =
        rawLot && rawDp
          ? await lookupNswLotDp({ lot: rawLot, dp: rawDp })
          : await lookupNswLotDp(combined);
      const [centerLat, centerLng] = data.center;
      let totalAreaM2 = 0;

      // Remove any previously auto-imported NSW cadastre boundaries or creeks so re-imports stay clean
      for (const existing of features) {
        if (
          existing.category === "property-boundary" ||
          existing.notes?.startsWith("Imported from NSW Spatial Cadastre") ||
          existing.notes?.startsWith("NSW Hydrography (")
        ) {
          remove("features", existing.id);
        }
      }

      // Compute exact parcel area from all cadastre rings (handles Crown road splits)
      const normalizedRings = data.boundaryRings.map((ring) => {
        const closed =
          ring[0][0] === ring[ring.length - 1][0] && ring[0][1] === ring[ring.length - 1][1]
            ? ring
            : [...ring, ring[0]];
        const m = geometryMeasure({ type: "Polygon", coordinates: [closed] });
        totalAreaM2 += m.areaM2 ?? 0;
        return closed;
      });

      // Store mapped NSW Hydrography creeks on settings (toggleable on/off like Grazing OS)
      const mappedCreeks = data.creeks.slice(0, 20);
      const creekCount = mappedCreeks.length;

      const areaHa = totalAreaM2 > 0 ? Math.round((totalAreaM2 / 10_000) * 100) / 100 : settings.areaHa;
      skipNextCenterSyncRef.current = true;
      setShowBoundary(true);
      updateSettings({
        lat: centerLat,
        lng: centerLng,
        lotDp: data.lotDp,
        boundaryRings: normalizedRings,
        mappedCreeks,
        areaHa,
        climate: guessClimate(centerLat),
      });
      fitRingsOnMap(normalizedRings, [centerLat, centerLng]);
      closeDesignerOnMobile();
      toast.success(
        `Mapped ${data.lotDp} boundary lines (${data.sectionCount} section${data.sectionCount === 1 ? "" : "s"}, ${areaHa} ha${creekCount ? ` + ${creekCount} creek${creekCount === 1 ? "" : "s"}` : ""})`,
      );
    } catch (err) {
      toast.error((err as Error).message || "NSW Lot/DP lookup failed");
    } finally {
      setLotLoading(false);
    }
  };

  const sharedOverlayKey = (prop: SharedPropertyRecord) => `${prop.source}:${prop.name}:${prop.lotDp}`;

  // Clean up any legacy duplicated Grazing/Regen copies that were previously added into features
  React.useEffect(() => {
    const legacySynced = features.filter(
      (f) =>
        f.notes?.startsWith("Synced from Grazing & LPA OS") ||
        f.notes?.startsWith("Synced from Rainforest Regen"),
    );
    if (legacySynced.length === 0) return;
    for (const f of legacySynced) {
      remove("features", f.id);
    }
  }, [features, remove]);

  const toggleSharedOverlay = (prop: SharedPropertyRecord) => {
    const key = sharedOverlayKey(prop);
    const nextOn = !activeSharedKeys[key];
    const nextState = { ...activeSharedKeys, [key]: nextOn };
    setActiveSharedKeys(nextState);
    try {
      window.localStorage.setItem("canopy:sharedOverlays", JSON.stringify(nextState));
    } catch {
      /* ignore */
    }

    const sourceLabel = prop.source === "grazing" ? "Grazing OS" : "Rainforest Regen";
    if (!nextOn) {
      toast.info(`Hidden ${prop.name} (${sourceLabel}) overlay`);
      return;
    }

    // If farm doesn't have a boundary yet and this shared property has one, adopt it automatically
    const incomingBoundaryRings =
      !(settings.boundaryRings && settings.boundaryRings.length > 0) && prop.boundaryRings?.length
        ? prop.boundaryRings.map((ring) =>
            ring[0][0] === ring[ring.length - 1][0] && ring[0][1] === ring[ring.length - 1][1] ? ring : [...ring, ring[0]],
          )
        : undefined;

    if (incomingBoundaryRings?.length) {
      let m2 = 0;
      for (const r of incomingBoundaryRings) {
        m2 += geometryMeasure({ type: "Polygon", coordinates: [r] }).areaM2 ?? 0;
      }
      const ha = m2 > 0 ? Math.round((m2 / 10_000) * 100) / 100 : prop.areaHa ?? settings.areaHa;
      skipNextCenterSyncRef.current = true;
      setShowBoundary(true);
      updateSettings({
        lat: prop.lat,
        lng: prop.lng,
        lotDp: prop.lotDp || settings.lotDp,
        boundaryRings: incomingBoundaryRings,
        areaHa: ha,
        climate: guessClimate(prop.lat),
      });
    }

    const fitRings: number[][][] = [
      ...(prop.boundaryRings ?? []),
      ...(prop.zones ?? []).map((z) => z.coordinates).filter((c) => c.length >= 4),
    ];
    if (fitRings.length > 0) {
      fitRingsOnMap(fitRings, [prop.lat, prop.lng]);
    } else {
      mapRef.current?.flyTo([prop.lat, prop.lng], 16, { duration: 0.8 });
    }

    const zCount = prop.zones?.length ?? 0;
    const itemDesc = zCount
      ? `${zCount} ${prop.source === "grazing" ? "paddock" : "regen zone"}${zCount === 1 ? "" : "s"}`
      : prop.boundaryRings?.length
        ? "property boundary"
        : "location";
    toast.success(`Showing ${prop.name} (${sourceLabel} · ${itemDesc})`);
  };

  const dropPinAtGps = () => {
    if (typeof navigator === "undefined" || !navigator.geolocation) {
      return toast.error("GPS geolocation is not available on this device.");
    }
    setGpsBusy(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setGpsBusy(false);
        const lat = Number(pos.coords.latitude.toFixed(6));
        const lng = Number(pos.coords.longitude.toFixed(6));
        const cat: FeatureCategory =
          CAT_MAP[activeCat]?.draw === "Marker" ? activeCat : "note";
        const created = add("features", {
          name: cat === "tree" ? "GPS Specimen Tree" : `Paddock GPS Pin`,
          category: cat,
          geometry: { type: "Point", coordinates: [lng, lat] },
          notes: `Dropped via live GPS (±${Math.round(pos.coords.accuracy)} m) on ${new Date().toLocaleDateString()}`,
          createdAt: new Date().toISOString(),
        });
        setSelectedId(created.id);
        mapRef.current?.flyTo([lat, lng], 18, { duration: 0.8 });
        toast.success(`Dropped ${created.name} at your GPS location!`);
      },
      (err) => {
        setGpsBusy(false);
        toast.error(err.message || "Could not get GPS fix — check browser location permissions.");
      },
      { enableHighAccuracy: true, timeout: 12000 },
    );
  };

  const runElevationCheck = async () => {
    if (!selected || selected.geometry.type !== "LineString") return;
    setElevLoading(true);
    try {
      const profile = await analyzeLineElevation(selected.geometry.coordinates);
      setElevProfile(profile);
    } catch (err) {
      toast.error((err as Error).message || "Elevation check failed.");
    } finally {
      setElevLoading(false);
    }
  };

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
    parcelLayerRef.current = L.layerGroup().addTo(map);
    overlayLayerRef.current = L.layerGroup().addTo(map);
    layersRef.current = L.layerGroup().addTo(map);
    sunLayerRef.current = L.layerGroup().addTo(map);

    const syncVertexCount = (layer: L.Layer) => {
      try {
        const poly = layer as L.Polyline;
        const latlngs = poly.getLatLngs();
        const flat = Array.isArray(latlngs[0]) ? (latlngs[0] as L.LatLng[]) : (latlngs as L.LatLng[]);
        setDrawVertexCount(Array.isArray(flat) ? flat.length : 0);
      } catch {
        setDrawVertexCount(0);
      }
    };

    map.on("pm:drawstart", (e: { workingLayer?: L.Layer }) => {
      setDrawing(true);
      setDrawVertexCount(0);
      const wl = e.workingLayer;
      if (wl) {
        wl.on("pm:vertexadded", () => syncVertexCount(wl));
        wl.on("pm:vertexremoved", () => syncVertexCount(wl));
      }
    });

    map.on("pm:drawend", () => {
      setDrawing(false);
      setDrawVertexCount(0);
    });

    map.on("pm:globaleditmodetoggled", (e: { enabled?: boolean }) => {
      setEditingShapes(Boolean(e.enabled));
    });

    map.on("pm:create", (e: { layer: L.Layer }) => {
      const cat = CAT_MAP[activeCatRef.current];
      const gj = (e.layer as L.Polygon).toGeoJSON().geometry;
      e.layer.remove();
      const defaultAzimuth =
        cat.id === "sector-wind" ? 270 : cat.id === "sector-fire" ? 315 : cat.id === "sector-sun" ? 0 : undefined;
      const created = add("features", {
        name: cat.label.replace(/^Zone \d — /, ""),
        category: cat.id,
        geometry: gj,
        notes: "",
        azimuth: defaultAzimuth,
        spread: defaultAzimuth !== undefined ? 55 : undefined,
        createdAt: new Date().toISOString(),
      });
      setSelectedId(created.id);
      setDrawing(false);
      setDrawVertexCount(0);
      map.pm.disableDraw();
      toast.success(`Added ${created.name}`);
    });

    mapRef.current = map;
    const onResize = () => map.invalidateSize();
    window.addEventListener("resize", onResize);
    return () => {
      window.removeEventListener("resize", onResize);
      map.remove();
      mapRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // ── Re-center map when farm coordinates change ───────────
  React.useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    if (skipNextCenterSyncRef.current) {
      skipNextCenterSyncRef.current = false;
      return;
    }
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

  // ── Render Property Boundary lines (pure non-interactive outline normally; vertex-editable in Edit mode) ──
  React.useEffect(() => {
    const group = parcelLayerRef.current;
    if (!group) return;
    group.clearLayers();
    const rings = settings.boundaryRings ?? [];
    if (showBoundary) {
      rings.forEach((ring, idx) => {
        if (ring.length < 3) return;
        const latlngs: [number, number][] = ring.map(([lng, lat]) => [lat, lng]);
        const first = latlngs[0];
        const last = latlngs[latlngs.length - 1];
        const isClosed = first[0] === last[0] && first[1] === last[1];

        if (editingShapes) {
          // Editable polygon with NO fill so interior zones remain unobstructed; dragging corners updates ground-truth area live
          const openLatLngs = isClosed ? latlngs.slice(0, -1) : latlngs;
          if (openLatLngs.length < 3) return;
          const poly = L.polygon(openLatLngs, {
            color: "#f59e0b",
            weight: 3.5,
            dashArray: "8 6",
            opacity: 1,
            fill: false,
            pmIgnore: false,
          } as L.PolylineOptions);

          poly.on("pm:edit", (ev) => {
            const edited = ev.target as L.Polygon;
            const raw = (edited.getLatLngs()[0] as L.LatLng[]) || [];
            if (raw.length < 3) return;
            const updatedRing: number[][] = raw.map((ll) => [
              Number(ll.lng.toFixed(6)),
              Number(ll.lat.toFixed(6)),
            ]);
            updatedRing.push(updatedRing[0]);
            const nextRings = rings.map((r, i) => (i === idx ? updatedRing : r));
            let totalM2 = 0;
            for (const r of nextRings) {
              if (r.length < 3) continue;
              const c =
                r[0][0] === r[r.length - 1][0] && r[0][1] === r[r.length - 1][1] ? r : [...r, r[0]];
              totalM2 += geometryMeasure({ type: "Polygon", coordinates: [c] }).areaM2 ?? 0;
            }
            const nextHa = totalM2 > 0 ? Math.round((totalM2 / 10_000) * 100) / 100 : settings.areaHa;
            updateSettings({ boundaryRings: nextRings, areaHa: nextHa });
          });

          poly.addTo(group);
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          (poly as any).pm?.enable({ allowSelfIntersection: false });
        } else {
          const closed = isClosed ? latlngs : [...latlngs, first];
          // Pure boundary line (no polygon fill, non-interactive) so zones draw freely inside
          L.polyline(closed, {
            color: "#f59e0b",
            weight: 3,
            dashArray: "8 6",
            opacity: 0.95,
            interactive: false,
            pmIgnore: true,
          } as L.PolylineOptions).addTo(group);
        }
      });
    }

    // Render toggleable NSW Hydrography mapped creeks (Grazing-style riparian halo + perennial/intermittent lines)
    if (showCreeks) {
      const allowTip = !drawing;
      for (const creek of settings.mappedCreeks ?? []) {
        if (!creek.coordinates || creek.coordinates.length < 2) continue;
        const latlngs: [number, number][] = creek.coordinates.map(([lng, lat]) => [lat, lng]);
        L.polyline(latlngs, {
          color: "#38bdf8",
          weight: 9,
          opacity: 0.24,
          interactive: false,
          pmIgnore: true,
        } as L.PolylineOptions).addTo(group);
        const line = L.polyline(latlngs, {
          color: creek.perenniality === "Perennial" ? "#0284c7" : "#38bdf8",
          weight: creek.perenniality === "Perennial" ? 3 : 2.2,
          dashArray: creek.perenniality === "Perennial" ? undefined : "5 4",
          interactive: allowTip,
          pmIgnore: true,
        } as L.PolylineOptions);
        if (allowTip) {
          line.bindTooltip(`🌊 ${creek.name} (${creek.perenniality})`, { sticky: true, className: "feature-label" });
        }
        line.addTo(group);
      }
    }

    if (!didInitialBoundaryFitRef.current && rings.length > 0 && mapRef.current) {
      didInitialBoundaryFitRef.current = true;
      fitRingsOnMap(rings, [settings.lat, settings.lng]);
    }
  }, [settings.boundaryRings, settings.mappedCreeks, showBoundary, showCreeks, editingShapes, drawing, settings.lat, settings.lng, settings.areaHa, updateSettings]);

  // ── Render toggleable Grazing OS & Rainforest Regen overlay layers ──
  React.useEffect(() => {
    const group = overlayLayerRef.current;
    if (!group) return;
    group.clearLayers();
    const allowInteract = !drawing;

    for (const sp of sharedProps) {
      if (!activeSharedKeys[sharedOverlayKey(sp)]) continue;
      const isGrazing = sp.source === "grazing";

      // Draw overlay zones/paddocks (read-only visual overlay, ignored by Geoman edit, click-through while drawing)
      for (const z of sp.zones ?? []) {
        if (!z.coordinates || z.coordinates.length < 4) continue;
        const latlngs: [number, number][] = z.coordinates.map(([lng, lat]) => [lat, lng]);
        const areaHa = ((geometryMeasure({ type: "Polygon", coordinates: [z.coordinates] }).areaM2 ?? 0) / 10_000).toFixed(2);
        const color = isGrazing
          ? z.category === "zone-5"
            ? "#0ea5e9"
            : z.category === "zone-4"
              ? "#ef4444"
              : z.category === "building"
                ? "#a16207"
                : "#84cc16"
          : z.category === "food-forest"
            ? "#22c55e"
            : "#10b981";

        const poly = L.polygon(latlngs, {
          color,
          weight: 2.2,
          dashArray: isGrazing ? "6 4" : "5 3",
          fillColor: color,
          fillOpacity: isGrazing ? 0.16 : 0.22,
          interactive: allowInteract,
          pmIgnore: true,
        } as L.PolylineOptions);

        if (allowInteract) {
          poly.bindTooltip(
            `${isGrazing ? "🐐" : "🌿"} ${z.name} · ${areaHa} ha (${isGrazing ? "Grazing" : "Rainforest Regen"})`,
            { sticky: true, className: "feature-label" },
          );
        }
        poly.addTo(group);
      }

      // Draw overlay creeks if showCreeks is ON and not already rendered from settings.mappedCreeks
      const hasHydro = (settings.mappedCreeks?.length ?? 0) > 0;
      if (showCreeks && !hasHydro) {
        for (const c of (sp.creeks ?? []).slice(0, 15)) {
          if (!c.coordinates || c.coordinates.length < 2) continue;
          const latlngs: [number, number][] = c.coordinates.map(([lng, lat]) => [lat, lng]);
          L.polyline(latlngs, {
            color: "#38bdf8",
            weight: 2.2,
            opacity: 0.85,
            interactive: false,
            pmIgnore: true,
          } as L.PolylineOptions).addTo(group);
        }
      }
    }
  }, [sharedProps, activeSharedKeys, drawing, showCreeks, settings.mappedCreeks]);

  // ── Render features (including True-Scale Canopies & Directional Sector Wedges) ──
  React.useEffect(() => {
    const group = layersRef.current;
    if (!group) return;
    group.clearLayers();
    const growth = canopyGrowthFactor(canopyYear);
    const allowInteract = !drawing;

    for (const f of features) {
      if (f.category === "property-boundary") continue;
      const meta = CAT_MAP[f.category] ?? CAT_MAP.note;
      if (hiddenGroups[meta.group]) continue;
      const isSelected = f.id === selectedId;

      if (f.geometry.type === "Point") {
        const [lng, lat] = f.geometry.coordinates;

        // 1. Directional Sector Wedge for Wind / Fire / Sun markers
        if (WEDGE_SECTOR_CATS.has(f.category)) {
          const az = f.azimuth ?? (f.category === "sector-wind" ? 270 : f.category === "sector-fire" ? 315 : 0);
          const spread = f.spread ?? 55;
          const wedge = L.polygon(buildWedgeCoords(lat, lng, az, spread, 155), {
            color: meta.color,
            weight: isSelected ? 2.5 : 1.5,
            dashArray: "6 5",
            fillColor: meta.color,
            fillOpacity: isSelected ? 0.24 : 0.14,
            interactive: allowInteract,
            pmIgnore: true,
          } as L.PolylineOptions);
          if (allowInteract) {
            wedge
              .bindTooltip(`${meta.emoji} ${f.name} (${compassLabel(az)} · ${az}°)`, { sticky: true, className: "feature-label" })
              .on("click", (ev) => {
                if (drawingRef.current) return;
                L.DomEvent.stopPropagation(ev);
                setSelectedId(f.id);
              });
          }
          wedge.addTo(group);
        }

        // 2. True-Scale Mature Tree / Guild Canopy Circle scaled by growth timeline slider
        if (showCanopies && (f.category === "tree" || f.plantId || f.guildId)) {
          const linkedPlant = f.plantId
            ? byId(f.plantId)
            : f.guildId
              ? byId(guilds.find((g) => g.id === f.guildId)?.centerPlantId)
              : undefined;
          const matureRadiusM = f.canopyRadiusM ?? (linkedPlant ? Math.max(1.2, linkedPlant.spacing / 2) : 3.5);
          const currentRadiusM = Math.max(0.6, matureRadiusM * growth);
          const circle = L.circle([lat, lng], {
            radius: currentRadiusM,
            color: isSelected ? "#dda552" : "#2f7a44",
            weight: isSelected ? 2.5 : 1.4,
            fillColor: "#4f8a3c",
            fillOpacity: isSelected ? 0.36 : 0.24,
            dashArray: canopyYear < 15 ? "4 3" : undefined,
            interactive: allowInteract,
            pmIgnore: true,
          } as L.CircleOptions);
          if (allowInteract) {
            circle
              .bindTooltip(
                `${linkedPlant ? `${linkedPlant.emoji} ${linkedPlant.name}` : f.name} · Yr ${canopyYear} canopy (Ø ${(currentRadiusM * 2).toFixed(1)} m)`,
                { sticky: true, className: "feature-label" },
              )
              .on("click", (ev) => {
                if (drawingRef.current) return;
                L.DomEvent.stopPropagation(ev);
                setSelectedId(f.id);
              });
          }
          circle.addTo(group);
        }

        const icon = L.divIcon({
          className: "",
          html: `<div class="emoji-marker" style="transform:translate(-50%,-50%) scale(${isSelected ? 1.3 : 1})">${meta.emoji}</div>`,
          iconSize: [28, 28],
        });
        const m = L.marker([lat, lng], {
          icon,
          draggable: allowInteract && isSelected,
          interactive: allowInteract,
          pmIgnore: true,
        } as L.MarkerOptions);
        if (allowInteract) {
          m.bindTooltip(f.name, { permanent: false, direction: "top", className: "feature-label" })
            .on("click", () => {
              if (!drawingRef.current) setSelectedId(f.id);
            })
            .on("dragend", (ev) => {
              const p = (ev.target as L.Marker).getLatLng();
              update("features", f.id, { geometry: { type: "Point", coordinates: [p.lng, p.lat] } });
            });
        }
        m.addTo(group);
        continue;
      }

      const isZone = meta.group === "Zones";
      const layer = L.geoJSON(f.geometry as GeoJSON.GeoJsonObject, {
        interactive: allowInteract,
        style: {
          color: meta.color,
          weight: isSelected ? 3.5 : f.geometry.type === "LineString" ? 3.5 : 2,
          fillColor: meta.color,
          fillOpacity: isZone ? 0.14 : 0.32,
          dashArray: meta.dash,
        },
      });
      layer.eachLayer((sub) => {
        // Save vertex edits made via Edit Shapes mode
        sub.on("pm:edit", (ev) => {
          const edited = ev.target as L.Polygon | L.Polyline;
          const gj = edited.toGeoJSON().geometry;
          update("features", f.id, { geometry: gj });
        });
      });
      if (allowInteract) {
        layer.bindTooltip(`${meta.emoji} ${f.name}`, { sticky: true, className: "feature-label" });
        layer.on("click", (e) => {
          if (drawingRef.current) return;
          L.DomEvent.stopPropagation(e);
          setSelectedId(f.id);
        });
      }
      layer.addTo(group);
      if (editingShapes) {
        layer.eachLayer((sub) => {
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          (sub as any).pm?.enable({ allowSelfIntersection: false });
        });
      }
    }
  }, [features, selectedId, hiddenGroups, update, showCanopies, canopyYear, guilds, byId, drawing, editingShapes]);

  // ── Sun sector compass overlay (True-North solstice azimuths) ──
  React.useEffect(() => {
    const g = sunLayerRef.current;
    if (!g) return;
    g.clearLayers();
    if (!showSunArc) return;
    const { lat, lng } = settings;
    const az = sunSummary;
    const rM = 190;
    const arcPoints = (riseDeg: number, setDeg: number, noonDeg: number, dist: number) => {
      const pts: [number, number][] = [];
      const norm = (x: number) => ((x - noonDeg + 540) % 360) - 180;
      const sa = norm(riseDeg);
      const sb = norm(setDeg);
      for (let i = 0; i <= 48; i++) {
        const d = noonDeg + sa + ((sb - sa) * i) / 48;
        pts.push(destinationPoint(lat, lng, d, dist));
      }
      return pts;
    };
    const addSunLabel = (bearingDeg: number, dist: number, text: string, color: string) => {
      const pt = destinationPoint(lat, lng, bearingDeg, dist);
      L.marker(pt, {
        interactive: false,
        pmIgnore: true,
        icon: L.divIcon({
          className: "",
          html: `<div style="transform:translate(-50%,-50%);white-space:nowrap;padding:2px 6px;border-radius:999px;background:rgba(13,19,15,0.86);border:1px solid ${color};color:${color};font-size:10px;font-weight:700;box-shadow:0 2px 6px rgba(0,0,0,0.45);">${text}</div>`,
        }),
      } as L.MarkerOptions).addTo(g);
    };

    const sumCurve = arcPoints(az.summer.rise, az.summer.set, az.summer.noonAzimuth, rM);
    const winCurve = arcPoints(az.winter.rise, az.winter.set, az.winter.noonAzimuth, rM * 0.72);

    // Shaded solstice sweeps
    L.polygon([[lat, lng], ...sumCurve, [lat, lng]], {
      color: "#f59e0b",
      weight: 2,
      dashArray: "6 5",
      fillColor: "#f59e0b",
      fillOpacity: 0.06,
      interactive: false,
      pmIgnore: true,
    } as L.PolylineOptions).addTo(g);
    L.polygon([[lat, lng], ...winCurve, [lat, lng]], {
      color: "#38bdf8",
      weight: 2,
      dashArray: "5 5",
      fillColor: "#38bdf8",
      fillOpacity: 0.08,
      interactive: false,
      pmIgnore: true,
    } as L.PolylineOptions).addTo(g);

    // Solid sunrise / sunset bearing rays
    L.polyline([[lat, lng], destinationPoint(lat, lng, az.summer.rise, rM)], { color: "#f59e0b", weight: 2, opacity: 0.9, interactive: false, pmIgnore: true } as L.PolylineOptions).addTo(g);
    L.polyline([[lat, lng], destinationPoint(lat, lng, az.summer.set, rM)], { color: "#f59e0b", weight: 2, opacity: 0.9, interactive: false, pmIgnore: true } as L.PolylineOptions).addTo(g);
    L.polyline([[lat, lng], destinationPoint(lat, lng, az.winter.rise, rM * 0.72)], { color: "#38bdf8", weight: 2, opacity: 0.9, interactive: false, pmIgnore: true } as L.PolylineOptions).addTo(g);
    L.polyline([[lat, lng], destinationPoint(lat, lng, az.winter.set, rM * 0.72)], { color: "#38bdf8", weight: 2, opacity: 0.9, interactive: false, pmIgnore: true } as L.PolylineOptions).addTo(g);

    // Compact degree & compass labels
    addSunLabel(az.summer.rise, rM + 18, `☀ Sum Rise ${Math.round(az.summer.rise)}°`, "#fbbf24");
    addSunLabel(az.summer.set, rM + 18, `☀ Sum Set ${Math.round(az.summer.set)}°`, "#fbbf24");
    addSunLabel(az.summer.noonAzimuth, rM + 16, `☀ Noon ${az.summer.noonAltitude}°`, "#fbbf24");
    addSunLabel(az.winter.rise, rM * 0.72 + 16, `❄ Win Rise ${Math.round(az.winter.rise)}°`, "#7dd3fc");
    addSunLabel(az.winter.set, rM * 0.72 + 16, `❄ Win Set ${Math.round(az.winter.set)}°`, "#7dd3fc");
    addSunLabel(az.winter.noonAzimuth, rM * 0.72 + 14, `❄ Noon ${az.winter.noonAltitude}°`, "#7dd3fc");
  }, [settings, showSunArc, sunSummary]);

  // ── Draw trigger & Grazing-style vertex controls ─────────
  const startDraw = (cat: FeatureCategory) => {
    setActiveCat(cat);
    activeCatRef.current = cat;
    const map = mapRef.current;
    if (!map) return;
    const meta = CAT_MAP[cat];
    if (map.pm.globalEditModeEnabled()) {
      map.pm.disableGlobalEditMode();
      setEditingShapes(false);
    }
    map.pm.disableDraw();
    setSelectedId(null);
    closeDesignerOnMobile();
    setDrawing(true);
    setDrawVertexCount(0);
    map.pm.enableDraw(meta.draw, {
      snappable: true,
      snapDistance: 15,
      templineStyle: { color: meta.color },
      hintlineStyle: { color: meta.color, dashArray: "5,5" },
      pathOptions: { color: meta.color, fillColor: meta.color, fillOpacity: 0.3 },
    });
  };

  const stopDraw = React.useCallback(() => {
    mapRef.current?.pm.disableDraw();
    setDrawing(false);
    setDrawVertexCount(0);
  }, []);

  const undoLastVertex = React.useCallback(() => {
    const map = mapRef.current;
    if (!map) return;
    const shape = CAT_MAP[activeCatRef.current]?.draw;
    if (!shape || shape === "Marker") return;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const drawInstance = (map.pm.Draw as any)?.[shape];
    if (typeof drawInstance?._removeLastVertex === "function") {
      drawInstance._removeLastVertex();
    }
  }, []);

  const finishDrawing = React.useCallback(() => {
    const map = mapRef.current;
    if (!map) return;
    const shape = CAT_MAP[activeCatRef.current]?.draw;
    if (!shape || shape === "Marker") return;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const drawInstance = (map.pm.Draw as any)?.[shape];
    if (typeof drawInstance?._finishShape === "function") {
      drawInstance._finishShape();
    }
  }, []);

  const toggleEditMode = () => {
    const map = mapRef.current;
    if (!map) return;
    if (drawing) stopDraw();
    map.pm.toggleGlobalEditMode();
    const enabled = map.pm.globalEditModeEnabled();
    setEditingShapes(enabled);
    if (enabled) {
      closeDesignerOnMobile();
      toast.info("Drag any boundary, zone, or line vertex to adjust — tap Edit again to finish.");
    }
  };

  // Keyboard shortcuts while drawing (Esc = Cancel, Backspace/Ctrl+Z = Remove last vertex, Enter = Finish)
  React.useEffect(() => {
    if (!drawing) return;
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
      if (e.key === "Escape") {
        e.preventDefault();
        stopDraw();
      } else if (e.key === "Backspace" || ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z")) {
        e.preventDefault();
        undoLastVertex();
      } else if (e.key === "Enter") {
        const shape = CAT_MAP[activeCatRef.current]?.draw;
        const minPts = shape === "Polygon" ? 3 : 2;
        if (shape !== "Marker" && drawVertexCount >= minPts) {
          e.preventDefault();
          finishDrawing();
        }
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [drawing, drawVertexCount, stopDraw, undoLastVertex, finishDrawing]);

  const flyHome = () => {
    if (settings.boundaryRings?.length) {
      fitRingsOnMap(settings.boundaryRings, [settings.lat, settings.lng]);
    } else {
      mapRef.current?.flyTo([settings.lat, settings.lng], 17, { duration: 0.8 });
    }
  };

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
        properties: { name: f.name, category: f.category, notes: f.notes, guildId: f.guildId, plantId: f.plantId, azimuth: f.azimuth, spread: f.spread },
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
            guildId: item.properties?.guildId,
            plantId: item.properties?.plantId,
            azimuth: item.properties?.azimuth,
            spread: item.properties?.spread,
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

  const exportMapPdf = async () => {
    if (pdfExporting) return;
    setPdfExporting(true);
    try {
      const map = mapRef.current;
      let snapshot;
      if (map) {
        const activeOverlays = sharedProps.filter((sp) => Boolean(activeSharedKeys[sharedOverlayKey(sp)]));
        snapshot = await captureFarmMapSnapshot({
          map,
          basemap,
          settings,
          features,
          guilds,
          byId,
          hiddenGroups,
          showBoundary,
          showCreeks,
          showSunArc,
          showCanopies,
          canopyYear,
          activeOverlays,
          categories: CAT_MAP,
        });
      }
      exportPermacultureMasterPlanPdf(store, settings, allPlants, snapshot);
      toast.success("Downloaded Permaculture Master Plan PDF with map & legend");
    } catch (err) {
      toast.error((err as Error).message || "Could not export map PDF");
    } finally {
      setPdfExporting(false);
    }
  };

  const groups = ["Zones", "Growing", "Water", "Structures", "Sectors"] as const;
  const measure = selected ? geometryMeasure(selected.geometry) : {};
  const isWedgeSector = selected ? WEDGE_SECTOR_CATS.has(selected.category) : false;

  return (
    <div className="relative isolate z-0 h-[calc(100dvh-4rem-3.75rem)] lg:h-[calc(100dvh-4rem)] w-full overflow-hidden">
      <div ref={containerRef} className="h-full w-full" />

      {/* Compact floating quick-bar when Farm Designer is collapsed (default on mobile phones) */}
      {!designerOpen && !drawing && (
        <div className="absolute left-2.5 top-2.5 right-2.5 sm:right-auto z-[1050] flex flex-wrap items-center gap-1.5 pointer-events-none">
          <button
            type="button"
            onClick={() => {
              setSelectedId(null);
              setDesignerOpen(true);
            }}
            className="pointer-events-auto inline-flex items-center gap-1.5 rounded-xl border border-border bg-surface/95 px-3 py-2 text-xs font-semibold text-ink shadow-float backdrop-blur-xl hover:border-forest/50"
          >
            <PanelLeftOpen className="h-3.5 w-3.5 text-forest" />
            <span>Farm Designer</span>
            {parcelStats.hasBoundary && (
              <span className="rounded-full bg-amber-500/20 px-1.5 py-0.5 text-[10px] font-semibold text-amber-400">
                {parcelStats.areaHa.toFixed(1)} ha
              </span>
            )}
          </button>
          <button
            type="button"
            onClick={toggleEditMode}
            className={cn(
              "pointer-events-auto inline-flex items-center gap-1 rounded-xl border px-2.5 py-2 text-xs font-semibold shadow-float backdrop-blur-xl transition",
              editingShapes
                ? "border-forest bg-forest text-white dark:text-[#0d130f]"
                : "border-border bg-surface/95 text-ink hover:border-forest/50",
            )}
            title="Toggle vertex editing on boundary & zones"
          >
            <Pencil className="h-3.5 w-3.5" />
            <span>{editingShapes ? "Done Editing" : "Edit"}</span>
          </button>
          <button
            type="button"
            onClick={dropPinAtGps}
            disabled={gpsBusy}
            className="pointer-events-auto inline-flex items-center gap-1 rounded-xl border border-border bg-surface/95 px-2.5 py-2 text-xs font-semibold text-forest shadow-float backdrop-blur-xl hover:border-forest/50"
            title="Drop GPS pin at your current location"
          >
            {gpsBusy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Navigation className="h-3.5 w-3.5" />}
            <span>GPS</span>
          </button>
        </div>
      )}

      {/* Farm Designer panel — collapsible bottom sheet on mobile, left sidebar on desktop */}
      {designerOpen && (
      <div className="absolute inset-x-2 bottom-10 top-auto max-h-[68%] lg:inset-x-auto lg:left-3 lg:top-3 lg:bottom-10 lg:max-h-none z-[1050] flex lg:w-76 flex-col gap-2 pointer-events-none">
        <Card className="pointer-events-auto max-h-full overflow-y-auto scrollbar-thin bg-surface/96 backdrop-blur-xl shadow-float">
          <div className="lg:hidden flex justify-center pt-2 pb-0.5">
            <span className="h-1 w-10 rounded-full bg-border" />
          </div>
          <div className="border-b border-border p-3.5 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <div className="font-display text-base font-semibold">Farm Designer</div>
              <button
                type="button"
                onClick={() => setDesignerOpen(false)}
                className="inline-flex items-center gap-1 rounded-lg border border-border bg-bg-2/70 px-2 py-1 text-[11px] font-medium text-muted hover:border-forest/40 hover:text-ink transition"
                aria-label="Minimise Farm Designer"
                title="Minimise Farm Designer to view full map"
              >
                <PanelLeftClose className="h-3.5 w-3.5" />
                <span>Minimise</span>
              </button>
            </div>
            <div className="grid grid-cols-3 gap-1 rounded-xl bg-bg-2 p-1">
              {(Object.keys(TILES) as (keyof typeof TILES)[]).map((k) => (
                <button
                  key={k}
                  onClick={() => setBasemap(k)}
                  className={cn(
                    "rounded-lg py-1 text-[11px] font-medium transition",
                    basemap === k ? "bg-forest text-white dark:text-[#0d130f] shadow-sm" : "text-muted hover:text-ink",
                  )}
                >
                  {TILES[k].label}
                </button>
              ))}
            </div>

            {/* Dedicated NSW Lot / DP Cadastre & Creeks Lookup */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-[11px] font-semibold text-ink-2">
                <span className="inline-flex items-center gap-1">
                  <LandPlot className="h-3.5 w-3.5 text-forest" /> NSW Lot / DP Lookup
                </span>
                {settings.lotDp && (
                  <span className="text-[10px] font-normal text-muted truncate max-w-[115px]">{settings.lotDp}</span>
                )}
              </div>
              <div className="flex gap-1">
                <input
                  value={lotInput}
                  onChange={(e) => setLotInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.preventDefault();
                      runNswLotDpImport();
                    }
                  }}
                  placeholder="Lot (e.g. 12)"
                  aria-label="NSW Lot Number"
                  className="h-8 w-[76px] shrink-0 rounded-lg border border-border bg-surface px-2 text-xs text-ink placeholder:text-muted focus:border-forest focus:outline-none"
                />
                <input
                  value={dpInput}
                  onChange={(e) => setDpInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.preventDefault();
                      runNswLotDpImport();
                    }
                  }}
                  placeholder="DP (e.g. 755684)"
                  aria-label="NSW DP Number"
                  className="h-8 flex-1 min-w-0 rounded-lg border border-border bg-surface px-2 text-xs text-ink placeholder:text-muted focus:border-forest focus:outline-none"
                />
                <button
                  type="button"
                  onClick={runNswLotDpImport}
                  disabled={lotLoading}
                  className="inline-flex h-8 shrink-0 items-center gap-1 rounded-lg bg-forest px-2.5 text-[11px] font-semibold text-white dark:text-[#0d130f] hover:bg-forest-2 disabled:opacity-60"
                  title="Fetch exact NSW Spatial property boundary & mapped creeks"
                >
                  {lotLoading ? <Loader2 className="h-3 w-3 animate-spin" /> : <Waves className="h-3 w-3" />}
                  Map
                </button>
              </div>
              {parcelStats.hasBoundary ? (
                <div className="flex items-center justify-between gap-2 rounded-xl border border-amber-500/35 bg-amber-500/10 px-2.5 py-2 text-[11px]">
                  <div className="min-w-0">
                    <div className="text-[10px] font-medium uppercase tracking-wide text-amber-400">
                      {settings.lotDp || "Property Boundary"}
                      {parcelStats.sections > 1 ? ` · ${parcelStats.sections} sections` : ""}
                    </div>
                    <div className="font-semibold text-ink">
                      {parcelStats.areaHa.toFixed(2)} ha{" "}
                      <span className="font-normal text-muted">({parcelStats.areaAcres.toFixed(1)} ac)</span>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      fitRingsOnMap(settings.boundaryRings ?? [], [settings.lat, settings.lng]);
                      closeDesignerOnMobile();
                    }}
                    className="shrink-0 rounded-lg border border-amber-500/40 bg-surface/80 px-2 py-1 text-[10px] font-semibold text-amber-400 hover:bg-amber-500/20"
                    title="Zoom map to full property boundary"
                  >
                    Fit parcel
                  </button>
                </div>
              ) : (
                <p className="text-[10px] text-muted leading-snug">
                  Draws exact NSW property boundary + mapped creeks and calculates total farm area.
                </p>
              )}
              {sharedProps.length > 0 && (
                <div className="space-y-1 pt-0.5">
                  <div className="text-[10px] font-semibold uppercase tracking-wider text-muted">
                    Linked Farm Overlays
                  </div>
                  <div className="flex flex-wrap gap-1">
                    {sharedProps.slice(0, 4).map((sp, i) => {
                      const key = sharedOverlayKey(sp);
                      const isOn = Boolean(activeSharedKeys[key]);
                      const zCount = sp.zones?.length ?? 0;
                      const countLabel = zCount
                        ? ` · ${zCount} ${sp.source === "grazing" ? "paddock" : "zone"}${zCount === 1 ? "" : "s"}`
                        : sp.boundaryRings?.length
                          ? " · boundary"
                          : "";
                      return (
                        <button
                          key={`${key}-${i}`}
                          type="button"
                          onClick={() => toggleSharedOverlay(sp)}
                          className={cn(
                            "inline-flex items-center gap-1 rounded-md border px-2 py-1 text-[10px] font-medium transition",
                            isOn
                              ? sp.source === "grazing"
                                ? "border-lime-500/60 bg-lime-500/20 text-lime-300"
                                : "border-emerald-500/60 bg-emerald-500/20 text-emerald-300"
                              : "border-border bg-surface-2/70 text-muted hover:border-forest/40 hover:text-ink",
                          )}
                          title={`Toggle ${sp.name} (${sp.source === "grazing" ? "Grazing OS" : "Rainforest Regen"}) overlay on/off`}
                        >
                          {isOn ? <Eye className="h-3 w-3 shrink-0" /> : <EyeOff className="h-3 w-3 shrink-0" />}
                          <span>
                            {sp.source === "grazing" ? "🐐" : "🌿"} {sp.name}
                            {countLabel}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>

            {/* Canopy Growth Time-Slider */}
            <div className="rounded-xl border border-border/80 bg-bg-2/70 px-2.5 py-2 space-y-1">
              <div className="flex items-center justify-between text-[11px]">
                <button
                  type="button"
                  onClick={() => setShowCanopies((v) => !v)}
                  className={cn("inline-flex items-center gap-1 font-medium", showCanopies ? "text-forest" : "text-muted")}
                >
                  <TreeDeciduous className="h-3.5 w-3.5" />
                  Tree Canopies: <strong>Yr {canopyYear}</strong>
                </button>
                <span className="text-[10px] text-muted">{Math.round(canopyGrowthFactor(canopyYear) * 100)}%</span>
              </div>
              {showCanopies && (
                <input
                  type="range"
                  min={1}
                  max={15}
                  value={canopyYear}
                  onChange={(e) => setCanopyYear(Number(e.target.value))}
                  className="w-full h-1.5 accent-forest cursor-pointer"
                  aria-label="Canopy growth year"
                />
              )}
            </div>

            {drawing && (
              <div className="rounded-xl bg-forest/15 px-2.5 py-2 space-y-1.5 text-xs font-medium text-forest">
                <div className="flex items-center justify-between gap-2">
                  <span className="truncate">Drawing {CAT_MAP[activeCat].emoji} {CAT_MAP[activeCat].label}</span>
                  {CAT_MAP[activeCat].draw !== "Marker" && (
                    <span className="shrink-0 rounded-full bg-surface/80 px-1.5 py-0.5 text-[10px] font-semibold">
                      {drawVertexCount} pt{drawVertexCount === 1 ? "" : "s"}
                    </span>
                  )}
                </div>
                <div className="flex flex-wrap gap-1">
                  {CAT_MAP[activeCat].draw !== "Marker" && (
                    <>
                      <button
                        type="button"
                        onClick={undoLastVertex}
                        disabled={drawVertexCount < 1}
                        className="inline-flex items-center gap-1 rounded-lg border border-forest/30 bg-surface px-2 py-1 text-[11px] font-medium text-ink hover:bg-bg-2 disabled:opacity-40"
                      >
                        <Undo2 className="h-3 w-3" /> Undo vertex
                      </button>
                      <button
                        type="button"
                        onClick={finishDrawing}
                        disabled={drawVertexCount < (CAT_MAP[activeCat].draw === "Polygon" ? 3 : 2)}
                        className="inline-flex items-center gap-1 rounded-lg bg-forest px-2 py-1 text-[11px] font-semibold text-white dark:text-[#0d130f] hover:bg-forest-2 disabled:opacity-40"
                      >
                        <Check className="h-3 w-3" /> Finish
                      </button>
                    </>
                  )}
                  <button
                    type="button"
                    onClick={stopDraw}
                    className="inline-flex items-center gap-1 rounded-lg border border-border bg-surface px-2 py-1 text-[11px] font-medium text-muted hover:text-ink"
                  >
                    <X className="h-3 w-3" /> Cancel
                  </button>
                </div>
              </div>
            )}
          </div>

          <div className="p-2.5 space-y-3">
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
            <button onClick={() => setShowSunArc((v) => !v)} className={cn("inline-flex items-center gap-1 rounded-lg px-2 py-1", showSunArc ? "bg-sun/20 text-ink font-medium" : "text-muted")} title="Toggle Solstice Sun Arcs">
              <Sun className="h-3.5 w-3.5" /> Sun
            </button>
            {(settings.boundaryRings?.length ?? 0) > 0 && (
              <button
                onClick={() => setShowBoundary((v) => !v)}
                className={cn("inline-flex items-center gap-1 rounded-lg px-2 py-1", showBoundary ? "bg-amber-500/20 text-amber-400 font-medium" : "text-muted")}
                title="Toggle NSW Property Boundary Lines"
              >
                <LandPlot className="h-3.5 w-3.5" /> Boundary
              </button>
            )}
            <button
              onClick={() => setShowCreeks((v) => !v)}
              className={cn("inline-flex items-center gap-1 rounded-lg px-2 py-1", showCreeks ? "bg-sky-500/20 text-sky-400 font-medium" : "text-muted")}
              title="Toggle NSW Mapped Creeks & Watercourses"
            >
              <Waves className="h-3.5 w-3.5" /> NSW Creeks
            </button>
            <button
              onClick={toggleEditMode}
              className={cn("inline-flex items-center gap-1 rounded-lg px-2 py-1", editingShapes ? "bg-forest text-white dark:text-[#0d130f] font-medium" : "text-muted hover:text-ink")}
              title="Edit zone & line vertices on map"
            >
              <Pencil className="h-3.5 w-3.5" /> Edit
            </button>
            <button onClick={dropPinAtGps} disabled={gpsBusy} className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-forest hover:bg-forest/10 font-medium" title="Drop a pin at your current paddock GPS">
              {gpsBusy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Navigation className="h-3.5 w-3.5" />} GPS Pin
            </button>
            <button onClick={flyHome} className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-muted hover:text-ink" title="Center on farm">
              <Locate className="h-3.5 w-3.5" />
            </button>
            <button onClick={setHomeHere} className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-muted hover:text-ink" title="Set farm centre to current view">
              <Crosshair className="h-3.5 w-3.5" />
            </button>
            <button
              onClick={exportMapPdf}
              disabled={pdfExporting}
              className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-muted hover:text-ink disabled:opacity-50"
              title="Export Permaculture Master Plan PDF with current map & legend"
            >
              {pdfExporting ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <FileText className="h-3.5 w-3.5" />} PDF
            </button>
            <button
              onClick={() => {
                const n = exportNurseryOrderCsv(store, settings, allPlants);
                toast.success(n ? `Exported ${n} species to Nursery CSV` : "Exported empty nursery list (add guilds/plantings first)");
              }}
              className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-muted hover:text-ink"
              title="Export Nursery Order CSV"
            >
              <FileSpreadsheet className="h-3.5 w-3.5" /> CSV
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
      )}

      {/* Floating Grazing-style Drawing Action Bar */}
      {drawing && (
        <div className="absolute top-2.5 inset-x-2 lg:inset-x-auto lg:left-1/2 lg:-translate-x-1/2 z-[1060] flex flex-wrap items-center justify-between gap-1.5 sm:gap-2 rounded-2xl border border-forest/40 bg-surface/96 px-3 py-2 text-xs shadow-float backdrop-blur-xl">
          <div className="flex items-center gap-1.5 min-w-0">
            <span className="font-semibold text-ink inline-flex items-center gap-1 truncate">
              <span>{CAT_MAP[activeCat].emoji}</span>
              <span className="truncate">{CAT_MAP[activeCat].label}</span>
            </span>
            {CAT_MAP[activeCat].draw !== "Marker" && (
              <span className="shrink-0 rounded-full bg-bg-2 px-2 py-0.5 text-[11px] text-muted font-medium">
                {drawVertexCount} pt{drawVertexCount === 1 ? "" : "s"}
              </span>
            )}
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            {CAT_MAP[activeCat].draw !== "Marker" ? (
              <>
                <button
                  type="button"
                  onClick={undoLastVertex}
                  disabled={drawVertexCount < 1}
                  className="inline-flex items-center gap-1 rounded-lg border border-border bg-bg-2 px-2.5 py-1.5 sm:py-1 font-medium text-ink hover:bg-surface-2 disabled:opacity-40"
                  title="Remove last placed vertex (Backspace)"
                >
                  <Undo2 className="h-3.5 w-3.5" />
                  <span className="sm:hidden">Undo</span>
                  <span className="hidden sm:inline">Remove Last Vertex</span>
                </button>
                <button
                  type="button"
                  onClick={finishDrawing}
                  disabled={drawVertexCount < (CAT_MAP[activeCat].draw === "Polygon" ? 3 : 2)}
                  className="inline-flex items-center gap-1 rounded-lg bg-forest px-2.5 py-1.5 sm:py-1 font-semibold text-white dark:text-[#0d130f] hover:bg-forest-2 disabled:opacity-40"
                  title="Finish drawing shape (Enter)"
                >
                  <Check className="h-3.5 w-3.5" /> Finish
                </button>
              </>
            ) : (
              <span className="text-muted">Tap map to drop pin</span>
            )}
            <button
              type="button"
              onClick={stopDraw}
              className="inline-flex items-center gap-1 rounded-lg border border-border bg-surface px-2.5 py-1.5 sm:py-1 font-medium text-muted hover:text-ink"
              title="Cancel drawing (Esc)"
            >
              <X className="h-3.5 w-3.5" /> Cancel
            </button>
          </div>
        </div>
      )}

      {/* Sun arc compass legend */}
      {showSunArc && (
        <div className="pointer-events-none absolute bottom-3 left-1/2 -translate-x-1/2 z-[450] hidden sm:flex items-center gap-3 rounded-full border border-border bg-surface/90 px-3.5 py-1.5 text-[11px] backdrop-blur-md shadow-sm">
          <span className="inline-flex items-center gap-1.5 text-amber-400 font-medium">
            <span className="h-2 w-2 rounded-full bg-amber-400" />
            Summer: {Math.round(sunSummary.summer.rise)}° → {Math.round(sunSummary.summer.set)}° (Noon {sunSummary.summer.noonAltitude}°)
          </span>
          <span className="text-border">|</span>
          <span className="inline-flex items-center gap-1.5 text-sky-400 font-medium">
            <span className="h-2 w-2 rounded-full bg-sky-400" />
            Winter: {Math.round(sunSummary.winter.rise)}° → {Math.round(sunSummary.winter.set)}° (Noon {sunSummary.winter.noonAltitude}°)
          </span>
        </div>
      )}

      {/* Feature inspector — bottom sheet on mobile, right sidebar on desktop */}
      {selected && (
        <div className="absolute inset-x-2 bottom-10 top-auto max-h-[56%] lg:inset-x-auto lg:right-3 lg:top-3 lg:bottom-10 lg:max-h-none lg:w-80 z-[1050] pointer-events-none flex flex-col">
          <Card className="pointer-events-auto max-h-full overflow-y-auto scrollbar-thin p-4 bg-surface/96 backdrop-blur-xl shadow-float space-y-3">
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
                <Ruler className="h-4 w-4 text-forest shrink-0" />
                {measure.areaM2 !== undefined && (
                  <span><strong>{fmtNumber(measure.areaM2, 0)} m²</strong> ({(measure.areaM2 / 10_000).toFixed(2)} ha)</span>
                )}
                {measure.lengthM !== undefined && <span><strong>{fmtNumber(measure.lengthM, 0)} m</strong> long</span>}
              </div>
            )}

            {/* Elevation Profile & Swale Contour Check for any LineString */}
            {selected.geometry.type === "LineString" && (
              <div className="rounded-xl border border-border bg-bg-2/70 p-3 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold inline-flex items-center gap-1.5">
                    <Mountain className="h-3.5 w-3.5 text-forest" /> Elevation &amp; Contour Check
                  </span>
                  <Button size="sm" variant="secondary" onClick={runElevationCheck} disabled={elevLoading} className="h-7 px-2 text-[11px]">
                    {elevLoading ? <Loader2 className="h-3 w-3 animate-spin" /> : "Sample Slope"}
                  </Button>
                </div>
                {elevProfile ? (
                  <div className="space-y-2 text-[11px]">
                    <div className={cn("rounded-lg px-2.5 py-1.5 font-medium flex items-center gap-1.5", elevProfile.onContour ? "bg-forest/15 text-forest" : "bg-terra/15 text-terra")}>
                      {elevProfile.onContour ? <CheckCircle2 className="h-3.5 w-3.5 shrink-0" /> : <AlertTriangle className="h-3.5 w-3.5 shrink-0" />}
                      {elevProfile.onContour
                        ? `On-contour (${elevProfile.avgSlopePct}% avg grade)`
                        : `Off-contour (${elevProfile.avgSlopePct}% avg · ${elevProfile.maxSegmentSlopePct}% max)`}
                    </div>
                    <div className="grid grid-cols-3 gap-1.5 text-center">
                      <div className="rounded-lg bg-surface p-1.5">
                        <div className="text-[10px] text-muted">Start</div>
                        <strong>{elevProfile.startElevM} m</strong>
                      </div>
                      <div className="rounded-lg bg-surface p-1.5">
                        <div className="text-[10px] text-muted">End</div>
                        <strong>{elevProfile.endElevM} m</strong>
                      </div>
                      <div className="rounded-lg bg-surface p-1.5">
                        <div className="text-[10px] text-muted">Drop</div>
                        <strong>{elevProfile.netDropM} m</strong>
                      </div>
                    </div>
                    <div className="flex items-end gap-1 h-12 pt-1">
                      {elevProfile.points.map((pt, i) => {
                        const span = Math.max(1, elevProfile.maxElevM - elevProfile.minElevM);
                        const hPct = 20 + ((pt.elevM - elevProfile.minElevM) / span) * 80;
                        return (
                          <div key={i} className="flex-1 flex flex-col items-center justify-end h-full">
                            <div
                              className="w-full rounded-t bg-water/80"
                              style={{ height: `${hPct}%` }}
                              title={`${pt.distM}m: ${pt.elevM}m ASL`}
                            />
                          </div>
                        );
                      })}
                    </div>
                  </div>
                ) : (
                  <p className="text-[11px] text-muted">
                    Checks elevation along this line (free Open-Meteo DEM) to verify swales stay ≤1.5% grade.
                  </p>
                )}
              </div>
            )}

            {/* Directional Sector Wedge Controls (Wind / Fire / Sun) */}
            {isWedgeSector && selected.geometry.type === "Point" && (
              <div className="rounded-xl border border-border bg-bg-2/70 p-3 space-y-2.5">
                <div className="text-xs font-semibold inline-flex items-center gap-1.5">
                  <Compass className="h-3.5 w-3.5 text-forest" /> Sector Wedge Bearing
                </div>
                <Field label={`Direction — ${selected.azimuth ?? 270}° (${compassLabel(selected.azimuth ?? 270)})`}>
                  <input
                    type="range"
                    min={0}
                    max={355}
                    step={5}
                    value={selected.azimuth ?? 270}
                    onChange={(e) => update("features", selected.id, { azimuth: Number(e.target.value) })}
                    className="w-full accent-forest"
                  />
                </Field>
                <Field label={`Wedge spread — ${selected.spread ?? 55}°`}>
                  <input
                    type="range"
                    min={20}
                    max={150}
                    step={5}
                    value={selected.spread ?? 55}
                    onChange={(e) => update("features", selected.id, { spread: Number(e.target.value) })}
                    className="w-full accent-forest"
                  />
                </Field>
              </div>
            )}

            {/* Specimen Tree Species + Mature Canopy Radius */}
            {selected.geometry.type === "Point" && !isWedgeSector && (
              <div className="space-y-2">
                <Field label="Specimen Tree / Canopy Species">
                  <Select
                    value={selected.plantId ?? ""}
                    onChange={(e) => {
                      const pid = e.target.value || undefined;
                      const pl = byId(pid);
                      update("features", selected.id, {
                        plantId: pid,
                        name: pl && (selected.name === "Specimen Tree" || selected.name === "GPS Specimen Tree") ? pl.name : selected.name,
                        canopyRadiusM: pl ? Math.max(1.2, Number((pl.spacing / 2).toFixed(1))) : selected.canopyRadiusM,
                      });
                    }}
                  >
                    <option value="">None (custom pin)</option>
                    {canopyTrees.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.emoji} {p.name} (Ø {p.spacing}m)
                      </option>
                    ))}
                  </Select>
                </Field>
                {(selected.category === "tree" || selected.plantId) && (
                  <Field label={`Mature Canopy Radius — ${selected.canopyRadiusM ?? 3.5} m (Ø ${((selected.canopyRadiusM ?? 3.5) * 2).toFixed(1)} m)`}>
                    <input
                      type="range"
                      min={1}
                      max={15}
                      step={0.5}
                      value={selected.canopyRadiusM ?? 3.5}
                      onChange={(e) => update("features", selected.id, { canopyRadiusM: Number(e.target.value) })}
                      className="w-full accent-forest"
                    />
                  </Field>
                )}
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
