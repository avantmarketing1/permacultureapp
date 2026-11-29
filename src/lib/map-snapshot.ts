"use client";

import type L from "leaflet";
import type { FarmSettings, FeatureCategory, Guild, MapFeature, Plant } from "./types";
import type { SharedPropertyRecord } from "./spatial";
import { solsticeAzimuths } from "./seasons";

export interface MapLegendItem {
  label: string;
  color: string;
  kind: "polygon" | "line" | "dashed-line" | "point";
  fillOpacity?: number;
  count?: number;
}

export interface MapSnapshotResult {
  dataUrl: string;
  aspectRatio: number;
  basemapLabel: string;
  legend: MapLegendItem[];
}

export interface SnapshotCategoryMeta {
  label: string;
  group: string;
  color: string;
  dash?: string;
  draw: "Polygon" | "Line" | "Marker";
}

const TILE_TEMPLATES: Record<"satellite" | "topo" | "osm", { label: string; attr: string; url: (z: number, x: number, y: number) => string }> = {
  satellite: {
    label: "Satellite Imagery",
    attr: "Tiles © Esri",
    url: (z, x, y) => `https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/${z}/${y}/${x}`,
  },
  topo: {
    label: "Topographic Map",
    attr: "© OpenTopoMap",
    url: (z, x, y) => `https://a.tile.opentopomap.org/${z}/${x}/${y}.png`,
  },
  osm: {
    label: "Street Map",
    attr: "© OpenStreetMap",
    url: (z, x, y) => `https://tile.openstreetmap.org/${z}/${x}/${y}.png`,
  },
};

const WEDGE_SECTOR_CATS = new Set<FeatureCategory>(["sector-sun", "sector-wind", "sector-fire"]);

function canopyGrowthFactor(year: number): number {
  if (year <= 1) return 0.22;
  if (year >= 15) return 1;
  return 0.22 + ((year - 1) / 14) * 0.78;
}

function destinationPoint(lat: number, lng: number, bearingDeg: number, distM: number): [number, number] {
  const rad = (bearingDeg * Math.PI) / 180;
  const dLat = (Math.cos(rad) * distM) / 111_320;
  const dLng = (Math.sin(rad) * distM) / (111_320 * Math.cos((lat * Math.PI) / 180));
  return [lat + dLat, lng + dLng];
}

function buildWedgeCoords(lat: number, lng: number, azimuthDeg: number, spreadDeg: number, radiusM = 155): [number, number][] {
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

/** Standard Web Mercator projection matching Leaflet EPSG:3857 at zoom z (256px tiles). */
function latLngToWorldPx(lat: number, lng: number, zoom: number): [number, number] {
  const scale = 256 * Math.pow(2, zoom);
  const clampedLat = Math.max(-85.05112878, Math.min(85.05112878, lat));
  const sinLat = Math.sin((clampedLat * Math.PI) / 180);
  const x = ((lng + 180) / 360) * scale;
  const y = (0.5 - Math.log((1 + sinLat) / (1 - sinLat)) / (4 * Math.PI)) * scale;
  return [x, y];
}

function parseDash(dash?: string): number[] {
  if (!dash) return [];
  return dash
    .split(/[\s,]+/)
    .map((n) => Number(n))
    .filter((n) => Number.isFinite(n) && n > 0)
    .map((n) => n * 1.5);
}

function hexToRgba(hex: string, alpha: number): string {
  const clean = hex.replace("#", "").trim();
  const full = clean.length === 3 ? clean.split("").map((c) => c + c).join("") : clean;
  const num = parseInt(full, 16);
  if (Number.isNaN(num)) return `rgba(47, 122, 68, ${alpha})`;
  const r = (num >> 16) & 255;
  const g = (num >> 8) & 255;
  const b = num & 255;
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

function loadTileImage(url: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    const timer = setTimeout(() => resolve(null), 5500);
    img.onload = () => {
      clearTimeout(timer);
      resolve(img);
    };
    img.onerror = () => {
      clearTimeout(timer);
      resolve(null);
    };
    img.src = url;
  });
}

function drawLabelPill(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  text: string,
  borderColor = "rgba(255,255,255,0.28)",
  textColor = "#f8fafc",
) {
  if (!text.trim()) return;
  ctx.save();
  ctx.font = "600 18px Inter, system-ui, -apple-system, sans-serif";
  const metrics = ctx.measureText(text);
  const padX = 10;
  const w = metrics.width + padX * 2;
  const h = 28;
  const rx = x - w / 2;
  const ry = y - h / 2;
  const r = 14;

  ctx.beginPath();
  ctx.moveTo(rx + r, ry);
  ctx.lineTo(rx + w - r, ry);
  ctx.quadraticCurveTo(rx + w, ry, rx + w, ry + r);
  ctx.lineTo(rx + w, ry + h - r);
  ctx.quadraticCurveTo(rx + w, ry + h, rx + w - r, ry + h);
  ctx.lineTo(rx + r, ry + h);
  ctx.quadraticCurveTo(rx, ry + h, rx, ry + h - r);
  ctx.lineTo(rx, ry + r);
  ctx.quadraticCurveTo(rx, ry, rx + r, ry);
  ctx.closePath();

  ctx.fillStyle = "rgba(13, 20, 16, 0.82)";
  ctx.fill();
  ctx.lineWidth = 1.5;
  ctx.strokeStyle = borderColor;
  ctx.stroke();

  ctx.fillStyle = textColor;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(text, x, y + 0.5);
  ctx.restore();
}

function polygonCentroidPx(pts: Array<[number, number]>): [number, number] {
  if (pts.length === 0) return [0, 0];
  let sx = 0;
  let sy = 0;
  for (const [x, y] of pts) {
    sx += x;
    sy += y;
  }
  return [sx / pts.length, sy / pts.length];
}

function pickNiceScaleMeters(maxMeters: number): number {
  const steps = [5, 10, 20, 25, 50, 100, 200, 250, 500, 1000, 2000, 5000, 10000];
  let best = steps[0];
  for (const s of steps) {
    if (s <= maxMeters) best = s;
  }
  return best;
}

/**
 * Renders a high-DPI (1600×1000) snapshot of the live Leaflet map in its exact current state:
 * basemap tiles, property boundary, active Grazing/Regen overlays, visible zones/swales/trees/canopies,
 * optional solstice sun arcs, North arrow, scale bar, and a dynamic legend of visible layers.
 */
export async function captureFarmMapSnapshot(opts: {
  map: L.Map;
  basemap: "satellite" | "topo" | "osm";
  settings: FarmSettings;
  features: MapFeature[];
  guilds: Guild[];
  byId: (id?: string) => Plant | undefined;
  hiddenGroups: Record<string, boolean>;
  showBoundary: boolean;
  showCreeks: boolean;
  showSunArc: boolean;
  showCanopies: boolean;
  canopyYear: number;
  activeOverlays: SharedPropertyRecord[];
  categories: Record<FeatureCategory, SnapshotCategoryMeta>;
}): Promise<MapSnapshotResult> {
  const W = 1600;
  const H = 1000;
  const canvas = document.createElement("canvas");
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas rendering unavailable.");

  // Dark forest terrain fallback behind tiles
  ctx.fillStyle = "#121f18";
  ctx.fillRect(0, 0, W, H);

  const center = opts.map.getCenter();
  const mapZoom = opts.map.getZoom();
  const mapSize = opts.map.getSize();
  // Match the current visible geographic span proportionally to the 1600×1000 export frame
  const scaleBoost = Math.min(W / Math.max(320, mapSize.x), H / Math.max(260, mapSize.y));
  const effectiveZoom = mapZoom + Math.log2(Math.max(0.5, scaleBoost));
  const tileZoom = Math.min(opts.basemap === "topo" ? 17 : 18, Math.max(2, Math.round(effectiveZoom)));
  const tilePixelScale = Math.pow(2, effectiveZoom - tileZoom);

  const [centerWx, centerWy] = latLngToWorldPx(center.lat, center.lng, effectiveZoom);
  const topLeftWx = centerWx - W / 2;
  const topLeftWy = centerWy - H / 2;

  const toCanvas = (lat: number, lng: number): [number, number] => {
    const [wx, wy] = latLngToWorldPx(lat, lng, effectiveZoom);
    return [wx - topLeftWx, wy - topLeftWy];
  };

  // 1. Load and composite basemap tiles
  const tileInfo = TILE_TEMPLATES[opts.basemap] ?? TILE_TEMPLATES.satellite;
  const maxTileIdx = Math.pow(2, tileZoom) - 1;
  const tileSpanPx = 256 * tilePixelScale;
  const minTx = Math.max(0, Math.floor(topLeftWx / tileSpanPx));
  const maxTx = Math.min(maxTileIdx, Math.floor((topLeftWx + W) / tileSpanPx));
  const minTy = Math.max(0, Math.floor(topLeftWy / tileSpanPx));
  const maxTy = Math.min(maxTileIdx, Math.floor((topLeftWy + H) / tileSpanPx));

  const tileTasks: Array<Promise<{ img: HTMLImageElement | null; dx: number; dy: number }>> = [];
  for (let tx = minTx; tx <= maxTx; tx++) {
    for (let ty = minTy; ty <= maxTy; ty++) {
      const dx = tx * tileSpanPx - topLeftWx;
      const dy = ty * tileSpanPx - topLeftWy;
      const url = tileInfo.url(tileZoom, tx, ty);
      tileTasks.push(loadTileImage(url).then((img) => ({ img, dx, dy })));
    }
  }
  const tiles = await Promise.all(tileTasks);
  for (const t of tiles) {
    if (t.img) {
      ctx.drawImage(t.img, t.dx, t.dy, tileSpanPx + 0.6, tileSpanPx + 0.6);
    }
  }

  const legend: MapLegendItem[] = [];
  const legendSeen = new Set<string>();
  const pushLegend = (key: string, item: MapLegendItem) => {
    if (legendSeen.has(key)) return;
    legendSeen.add(key);
    legend.push(item);
  };

  // 2. Property Boundary lines (if visible)
  const boundaryRings = opts.settings.boundaryRings ?? [];
  if (opts.showBoundary && boundaryRings.length > 0) {
    ctx.save();
    ctx.strokeStyle = "#f59e0b";
    ctx.lineWidth = 4.5;
    ctx.setLineDash([12, 9]);
    for (const ring of boundaryRings) {
      if (ring.length < 3) continue;
      ctx.beginPath();
      ring.forEach(([lng, lat], i) => {
        const [x, y] = toCanvas(lat, lng);
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      });
      ctx.closePath();
      ctx.stroke();
    }
    ctx.restore();
    pushLegend("boundary", {
      label: opts.settings.lotDp ? `Property Boundary (${opts.settings.lotDp})` : "Property Boundary",
      color: "#f59e0b",
      kind: "dashed-line",
    });
  }

  // 2b. NSW Hydrography Mapped Creeks (if toggled ON)
  const creeksList = opts.settings.mappedCreeks ?? [];
  if (opts.showCreeks && creeksList.length > 0) {
    for (const c of creeksList) {
      if (!c.coordinates || c.coordinates.length < 2) continue;
      const pts = c.coordinates.map(([lng, lat]) => toCanvas(lat, lng));
      // Soft riparian halo
      ctx.save();
      ctx.beginPath();
      pts.forEach(([x, y], i) => (i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y)));
      ctx.strokeStyle = "rgba(56, 189, 248, 0.28)";
      ctx.lineWidth = 11;
      ctx.lineCap = "round";
      ctx.lineJoin = "round";
      ctx.stroke();
      // Crisp perennial / intermittent centre line
      ctx.strokeStyle = c.perenniality === "Perennial" ? "#0284c7" : "#38bdf8";
      ctx.lineWidth = c.perenniality === "Perennial" ? 4 : 3;
      if (c.perenniality !== "Perennial") ctx.setLineDash([8, 6]);
      ctx.stroke();
      ctx.restore();
    }
    pushLegend("nsw-creeks", {
      label: "NSW Mapped Creeks",
      color: "#0284c7",
      kind: "line",
      count: creeksList.length,
    });
  }

  // 3. Active Linked Farm Overlays (Grazing OS & Rainforest Regen)
  for (const sp of opts.activeOverlays) {
    const isGrazing = sp.source === "grazing";
    let drawnOverlayZones = 0;
    for (const z of sp.zones ?? []) {
      if (!z.coordinates || z.coordinates.length < 4) continue;
      const pts = z.coordinates.map(([lng, lat]) => toCanvas(lat, lng));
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

      ctx.save();
      ctx.beginPath();
      pts.forEach(([x, y], i) => (i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y)));
      ctx.closePath();
      ctx.fillStyle = hexToRgba(color, isGrazing ? 0.2 : 0.24);
      ctx.fill();
      ctx.strokeStyle = color;
      ctx.lineWidth = 3;
      ctx.setLineDash(isGrazing ? [9, 6] : [8, 5]);
      ctx.stroke();
      ctx.restore();

      const [cx, cy] = polygonCentroidPx(pts);
      if (cx > 40 && cx < W - 40 && cy > 40 && cy < H - 40) {
        drawLabelPill(ctx, cx, cy, z.name, color);
      }
      drawnOverlayZones++;
    }
    if (drawnOverlayZones > 0) {
      pushLegend(`overlay:${sp.source}:${sp.name}`, {
        label: `${sp.name} (${isGrazing ? "Grazing" : "Rainforest Regen"})`,
        color: isGrazing ? "#84cc16" : "#10b981",
        kind: "polygon",
        fillOpacity: 0.24,
        count: drawnOverlayZones,
      });
    }
  }

  // 4. Visible Permaculture Features
  const growth = canopyGrowthFactor(opts.canopyYear);
  const metersPerPx = (156543.03392 * Math.cos((center.lat * Math.PI) / 180)) / Math.pow(2, effectiveZoom);
  const catCounts = new Map<FeatureCategory, number>();
  let anyCanopyDrawn = false;

  // Draw polygons first, then lines, then points on top
  const visibleFeatures = opts.features.filter((f) => {
    if (f.category === "property-boundary") return false;
    const meta = opts.categories[f.category];
    if (!meta) return false;
    return !opts.hiddenGroups[meta.group];
  });

  const polygons = visibleFeatures.filter((f) => f.geometry.type === "Polygon");
  const lines = visibleFeatures.filter((f) => f.geometry.type === "LineString");
  const points = visibleFeatures.filter((f) => f.geometry.type === "Point");

  for (const f of polygons) {
    const meta = opts.categories[f.category];
    catCounts.set(f.category, (catCounts.get(f.category) ?? 0) + 1);
    const ring = (f.geometry as GeoJSON.Polygon).coordinates[0] ?? [];
    if (ring.length < 3) continue;
    const pts = ring.map(([lng, lat]) => toCanvas(lat, lng));
    const isZone = meta.group === "Zones";

    ctx.save();
    ctx.beginPath();
    pts.forEach(([x, y], i) => (i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y)));
    ctx.closePath();
    ctx.fillStyle = hexToRgba(meta.color, isZone ? 0.18 : 0.34);
    ctx.fill();
    ctx.strokeStyle = meta.color;
    ctx.lineWidth = 3;
    ctx.setLineDash(parseDash(meta.dash));
    ctx.stroke();
    ctx.restore();

    const [cx, cy] = polygonCentroidPx(pts);
    if (cx > 40 && cx < W - 40 && cy > 40 && cy < H - 40) {
      drawLabelPill(ctx, cx, cy, f.name, meta.color);
    }
  }

  for (const f of lines) {
    const meta = opts.categories[f.category];
    catCounts.set(f.category, (catCounts.get(f.category) ?? 0) + 1);
    const coords = (f.geometry as GeoJSON.LineString).coordinates ?? [];
    if (coords.length < 2) continue;
    const pts = coords.map(([lng, lat]) => toCanvas(lat, lng));

    ctx.save();
    ctx.beginPath();
    pts.forEach(([x, y], i) => (i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y)));
    ctx.strokeStyle = meta.color;
    ctx.lineWidth = 4.5;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.setLineDash(parseDash(meta.dash));
    ctx.stroke();
    ctx.restore();
  }

  for (const f of points) {
    const meta = opts.categories[f.category];
    catCounts.set(f.category, (catCounts.get(f.category) ?? 0) + 1);
    const [lng, lat] = (f.geometry as GeoJSON.Point).coordinates;
    const [x, y] = toCanvas(lat, lng);

    // Directional Sector Wedges
    if (WEDGE_SECTOR_CATS.has(f.category)) {
      const az = f.azimuth ?? (f.category === "sector-wind" ? 270 : f.category === "sector-fire" ? 315 : 0);
      const spread = f.spread ?? 55;
      const wedgePts = buildWedgeCoords(lat, lng, az, spread, 155).map(([wLat, wLng]) => toCanvas(wLat, wLng));
      ctx.save();
      ctx.beginPath();
      wedgePts.forEach(([wx, wy], i) => (i === 0 ? ctx.moveTo(wx, wy) : ctx.lineTo(wx, wy)));
      ctx.closePath();
      ctx.fillStyle = hexToRgba(meta.color, 0.18);
      ctx.fill();
      ctx.strokeStyle = meta.color;
      ctx.lineWidth = 2.5;
      ctx.setLineDash([9, 7]);
      ctx.stroke();
      ctx.restore();
    }

    // True-Scale Tree Canopies
    if (opts.showCanopies && (f.category === "tree" || f.plantId || f.guildId)) {
      const linkedPlant = f.plantId
        ? opts.byId(f.plantId)
        : f.guildId
          ? opts.byId(opts.guilds.find((g) => g.id === f.guildId)?.centerPlantId)
          : undefined;
      const matureRadiusM = f.canopyRadiusM ?? (linkedPlant ? Math.max(1.2, linkedPlant.spacing / 2) : 3.5);
      const currentRadiusM = Math.max(0.6, matureRadiusM * growth);
      const radiusPx = Math.max(6, currentRadiusM / metersPerPx);
      ctx.save();
      ctx.beginPath();
      ctx.arc(x, y, radiusPx, 0, Math.PI * 2);
      ctx.fillStyle = hexToRgba("#4f8a3c", 0.3);
      ctx.fill();
      ctx.strokeStyle = "#2f7a44";
      ctx.lineWidth = 2;
      if (opts.canopyYear < 15) ctx.setLineDash([6, 4]);
      ctx.stroke();
      ctx.restore();
      anyCanopyDrawn = true;
    }

    // Crisp pin dot + label
    ctx.save();
    ctx.beginPath();
    ctx.arc(x, y, 8, 0, Math.PI * 2);
    ctx.fillStyle = meta.color;
    ctx.fill();
    ctx.lineWidth = 2.5;
    ctx.strokeStyle = "#ffffff";
    ctx.stroke();
    ctx.restore();

    if (x > 40 && x < W - 40 && y > 35 && y < H - 35) {
      drawLabelPill(ctx, x, y - 22, f.name, meta.color);
    }
  }

  for (const [catId, count] of catCounts.entries()) {
    const meta = opts.categories[catId];
    if (!meta) continue;
    pushLegend(`cat:${catId}`, {
      label: meta.label,
      color: meta.color,
      kind:
        meta.draw === "Polygon"
          ? "polygon"
          : meta.draw === "Line"
            ? meta.dash
              ? "dashed-line"
              : "line"
            : "point",
      fillOpacity: meta.group === "Zones" ? 0.2 : 0.35,
      count,
    });
  }

  if (anyCanopyDrawn) {
    pushLegend("canopies", {
      label: `Tree Canopies (Year ${opts.canopyYear} · ${Math.round(growth * 100)}%)`,
      color: "#4f8a3c",
      kind: "polygon",
      fillOpacity: 0.3,
    });
  }

  // 5. Solstice Sun Arcs (only if currently enabled on map)
  if (opts.showSunArc) {
    const { lat, lng } = opts.settings;
    const az = solsticeAzimuths(lat, lng);
    const rM = 190;
    const drawSunSweep = (rise: number, set: number, noon: number, dist: number, color: string, prefix: string, noonAlt: number) => {
      const norm = (v: number) => ((v - noon + 540) % 360) - 180;
      const sa = norm(rise);
      const sb = norm(set);
      const [cx, cy] = toCanvas(lat, lng);
      const curvePts: Array<[number, number]> = [];
      for (let i = 0; i <= 48; i++) {
        const d = noon + sa + ((sb - sa) * i) / 48;
        const [pLat, pLng] = destinationPoint(lat, lng, d, dist);
        curvePts.push(toCanvas(pLat, pLng));
      }

      ctx.save();
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      for (const [px, py] of curvePts) ctx.lineTo(px, py);
      ctx.closePath();
      ctx.fillStyle = hexToRgba(color, 0.09);
      ctx.fill();
      ctx.strokeStyle = color;
      ctx.lineWidth = 3;
      ctx.setLineDash([9, 7]);
      ctx.stroke();

      // Solid sunrise & sunset rays
      ctx.setLineDash([]);
      const [rLat, rLng] = destinationPoint(lat, lng, rise, dist);
      const [sLat, sLng] = destinationPoint(lat, lng, set, dist);
      const [rx, ry] = toCanvas(rLat, rLng);
      const [sx, sy] = toCanvas(sLat, sLng);
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.lineTo(rx, ry);
      ctx.moveTo(cx, cy);
      ctx.lineTo(sx, sy);
      ctx.stroke();
      ctx.restore();

      const [nLat, nLng] = destinationPoint(lat, lng, noon, dist + 16);
      const [nx, ny] = toCanvas(nLat, nLng);
      drawLabelPill(ctx, rx, ry, `${prefix} Rise ${Math.round(rise)}°`, color, color);
      drawLabelPill(ctx, sx, sy, `${prefix} Set ${Math.round(set)}°`, color, color);
      drawLabelPill(ctx, nx, ny, `${prefix} Noon ${noonAlt}°`, color, color);
    };

    drawSunSweep(az.summer.rise, az.summer.set, az.summer.noonAzimuth, rM, "#f59e0b", "Sum", az.summer.noonAltitude);
    drawSunSweep(az.winter.rise, az.winter.set, az.winter.noonAzimuth, rM * 0.72, "#38bdf8", "Win", az.winter.noonAltitude);

    pushLegend("sun-summer", {
      label: `Summer Solstice (${Math.round(az.summer.rise)}° → ${Math.round(az.summer.set)}°, Noon ${az.summer.noonAltitude}°)`,
      color: "#f59e0b",
      kind: "dashed-line",
    });
    pushLegend("sun-winter", {
      label: `Winter Solstice (${Math.round(az.winter.rise)}° → ${Math.round(az.winter.set)}°, Noon ${az.winter.noonAltitude}°)`,
      color: "#38bdf8",
      kind: "dashed-line",
    });
  }

  // 6. Cartographic North Arrow (top-right)
  ctx.save();
  const ncx = W - 56;
  const ncy = 58;
  ctx.beginPath();
  ctx.arc(ncx, ncy, 30, 0, Math.PI * 2);
  ctx.fillStyle = "rgba(13, 20, 16, 0.84)";
  ctx.fill();
  ctx.lineWidth = 2;
  ctx.strokeStyle = "rgba(255, 255, 255, 0.35)";
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(ncx, ncy - 18);
  ctx.lineTo(ncx - 9, ncy + 4);
  ctx.lineTo(ncx, ncy - 1);
  ctx.lineTo(ncx + 9, ncy + 4);
  ctx.closePath();
  ctx.fillStyle = "#f59e0b";
  ctx.fill();
  ctx.fillStyle = "#ffffff";
  ctx.font = "700 14px Inter, system-ui, sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText("N", ncx, ncy + 16);
  ctx.restore();

  // 7. Metric Scale Bar (bottom-left)
  const scaleMeters = pickNiceScaleMeters(220 * metersPerPx);
  const scalePx = Math.max(60, Math.round(scaleMeters / metersPerPx));
  const scaleLabel = scaleMeters >= 1000 ? `${scaleMeters / 1000} km` : `${scaleMeters} m`;
  ctx.save();
  const sx0 = 26;
  const sy0 = H - 34;
  ctx.fillStyle = "rgba(13, 20, 16, 0.82)";
  ctx.fillRect(sx0 - 10, sy0 - 28, scalePx + 20, 42);
  ctx.strokeStyle = "#ffffff";
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(sx0, sy0 - 6);
  ctx.lineTo(sx0, sy0 + 4);
  ctx.lineTo(sx0 + scalePx, sy0 + 4);
  ctx.lineTo(sx0 + scalePx, sy0 - 6);
  ctx.stroke();
  ctx.fillStyle = "#ffffff";
  ctx.font = "600 15px Inter, system-ui, sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "bottom";
  ctx.fillText(scaleLabel, sx0 + scalePx / 2, sy0 - 5);
  ctx.restore();

  // 8. Attribution badge (bottom-right)
  ctx.save();
  const attrText = `${tileInfo.attr} · Canopy Farm Map`;
  ctx.font = "500 14px Inter, system-ui, sans-serif";
  const aw = ctx.measureText(attrText).width + 20;
  ctx.fillStyle = "rgba(13, 20, 16, 0.78)";
  ctx.fillRect(W - aw - 16, H - 36, aw, 24);
  ctx.fillStyle = "rgba(255, 255, 255, 0.85)";
  ctx.textAlign = "right";
  ctx.textBaseline = "middle";
  ctx.fillText(attrText, W - 26, H - 24);
  ctx.restore();

  return {
    dataUrl: canvas.toDataURL("image/jpeg", 0.92),
    aspectRatio: W / H,
    basemapLabel: tileInfo.label,
    legend,
  };
}
