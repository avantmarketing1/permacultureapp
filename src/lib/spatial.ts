// NSW Spatial Lot/DP lookup, Open-Meteo Elevation profile (Swale contour check), and cross-app shared property lookup

export interface SpatialLotResult {
  ok: boolean;
  lotDp: string;
  center: [number, number]; // [lat, lng]
  boundaryRings: number[][][]; // GeoJSON [lng, lat][] rings
  sectionCount: number;
  creeks: Array<{
    name: string;
    perenniality: string;
    coordinates: number[][]; // GeoJSON [lng, lat][]
  }>;
  error?: string;
}

export interface SharedPropertyRecord {
  source: "grazing" | "rainforest";
  name: string;
  address: string;
  lotDp: string;
  lat: number;
  lng: number;
  areaHa?: number;
  boundaryRings?: number[][][];
  creeks?: Array<{ name: string; perenniality: string; coordinates: number[][] }>;
  zones?: Array<{ name: string; category: string; coordinates: number[][]; notes: string }>;
}

export interface LineElevationProfile {
  startElevM: number;
  endElevM: number;
  minElevM: number;
  maxElevM: number;
  netDropM: number;
  totalLengthM: number;
  avgSlopePct: number;
  maxSegmentSlopePct: number;
  onContour: boolean;
  points: Array<{ distM: number; elevM: number }>;
}

const API_BASE = "/permaculture/app/api";

export async function lookupNswLotDp(
  input: string | { lot: string; dp: string; sec?: string },
): Promise<SpatialLotResult> {
  const params = new URLSearchParams();
  if (typeof input === "string") {
    params.set("q", input.trim());
  } else {
    if (input.lot.trim()) params.set("lot", input.lot.trim());
    if (input.dp.trim()) params.set("dp", input.dp.trim());
    if (input.sec?.trim()) params.set("sec", input.sec.trim());
  }
  const res = await fetch(`${API_BASE}/spatial/lot?${params.toString()}`);
  const data = (await res.json().catch(() => ({}))) as SpatialLotResult;
  if (!res.ok || !data.ok) {
    throw new Error(data.error || "Could not locate that NSW Lot/DP parcel.");
  }
  return data;
}

export async function fetchSharedPlatformProperties(token?: string | null): Promise<SharedPropertyRecord[]> {
  try {
    const headers: Record<string, string> = {};
    if (token) headers.Authorization = `Bearer ${token}`;
    const res = await fetch(`${API_BASE}/shared-property`, { headers, credentials: "include" });
    if (!res.ok) return [];
    const data = (await res.json().catch(() => ({}))) as { properties?: SharedPropertyRecord[] };
    return Array.isArray(data.properties) ? data.properties : [];
  } catch {
    return [];
  }
}

function haversineM(a: number[], b: number[]): number {
  const R = 6378137;
  const rad = (d: number) => (d * Math.PI) / 180;
  const dLat = rad(b[1] - a[1]);
  const dLng = rad(b[0] - a[0]);
  const s =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(rad(a[1])) * Math.cos(rad(b[1])) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(s));
}

/** Sample up to 12 evenly spaced points along a GeoJSON LineString and query Open-Meteo Elevation API. */
export async function analyzeLineElevation(coords: number[][]): Promise<LineElevationProfile> {
  if (coords.length < 2) {
    throw new Error("Line needs at least 2 points.");
  }

  // Build cumulative distances along line
  const cum: number[] = [0];
  for (let i = 1; i < coords.length; i++) {
    cum.push(cum[i - 1] + haversineM(coords[i - 1], coords[i]));
  }
  const totalLengthM = cum[cum.length - 1];
  if (totalLengthM < 1) throw new Error("Line is too short for elevation sampling.");

  const sampleCount = Math.min(12, Math.max(4, Math.ceil(totalLengthM / 25)));
  const sampled: Array<{ lat: number; lng: number; distM: number }> = [];

  for (let s = 0; s < sampleCount; s++) {
    const targetDist = (totalLengthM * s) / (sampleCount - 1);
    let idx = 0;
    while (idx < cum.length - 2 && cum[idx + 1] < targetDist) idx++;
    const segLen = Math.max(0.001, cum[idx + 1] - cum[idx]);
    const t = Math.min(1, Math.max(0, (targetDist - cum[idx]) / segLen));
    const lng = coords[idx][0] + (coords[idx + 1][0] - coords[idx][0]) * t;
    const lat = coords[idx][1] + (coords[idx + 1][1] - coords[idx][1]) * t;
    sampled.push({ lat: Number(lat.toFixed(6)), lng: Number(lng.toFixed(6)), distM: Math.round(targetDist) });
  }

  const lats = sampled.map((p) => p.lat).join(",");
  const lngs = sampled.map((p) => p.lng).join(",");
  const res = await fetch(`https://api.open-meteo.com/v1/elevation?latitude=${lats}&longitude=${lngs}`);
  if (!res.ok) throw new Error("Elevation service unavailable right now.");
  const data = (await res.json()) as { elevation?: number[] };
  const elevs = data.elevation;
  if (!Array.isArray(elevs) || elevs.length !== sampled.length) {
    throw new Error("Unexpected elevation response.");
  }

  const points = sampled.map((p, i) => ({ distM: p.distM, elevM: Math.round(elevs[i] * 10) / 10 }));
  const startElevM = points[0].elevM;
  const endElevM = points[points.length - 1].elevM;
  const minElevM = Math.min(...points.map((p) => p.elevM));
  const maxElevM = Math.max(...points.map((p) => p.elevM));
  const netDropM = Math.round(Math.abs(endElevM - startElevM) * 10) / 10;
  const avgSlopePct = Math.round(((netDropM / totalLengthM) * 100) * 10) / 10;

  let maxSegmentSlopePct = avgSlopePct;
  for (let i = 1; i < points.length; i++) {
    const d = Math.max(1, points[i].distM - points[i - 1].distM);
    const segSlope = (Math.abs(points[i].elevM - points[i - 1].elevM) / d) * 100;
    if (segSlope > maxSegmentSlopePct) maxSegmentSlopePct = Math.round(segSlope * 10) / 10;
  }

  return {
    startElevM,
    endElevM,
    minElevM,
    maxElevM,
    netDropM,
    totalLengthM: Math.round(totalLengthM),
    avgSlopePct,
    maxSegmentSlopePct,
    onContour: avgSlopePct <= 1.5 && maxSegmentSlopePct <= 3.0,
    points,
  };
}
