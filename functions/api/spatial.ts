import { getAuthUser, json, type PagesContext } from "./_utils";

const NSW_CADASTRE_URL =
  "https://portal.spatial.nsw.gov.au/server/rest/services/NSW_Land_Parcel_Property_Theme/FeatureServer/8/query";
const NSW_HYDRO_URL =
  "https://portal.spatial.nsw.gov.au/server/rest/services/NSW_Water_Theme/MapServer/5/query";

/**
 * GET /api/spatial/lot?lot=12&dp=755684 (or ?q=Lot+12+DP755684)
 * Fetches exact NSW Spatial Services cadastre boundary rings (all sections) + nearby mapped creeks.
 */
export async function onRequestSpatialLot(ctx: PagesContext): Promise<Response> {
  const url = new URL(ctx.request.url);
  let lot = (url.searchParams.get("lot") || "").trim().toUpperCase().replace(/^LOT\s+/i, "");
  let sec = (url.searchParams.get("sec") || "").trim().toUpperCase().replace(/^SEC(?:TION)?\s+/i, "");
  let plan = (url.searchParams.get("dp") || url.searchParams.get("plan") || "").trim().toUpperCase();

  const q = (url.searchParams.get("q") || "").trim().toUpperCase();
  if ((!lot || !plan) && q) {
    const m = q.match(/(?:LOT\s*)?([A-Z0-9]+)(?:\s*\/\s*(?:SEC\s*)?([A-Z0-9]+))?\s*(?:\/|\s+)?(DP|SP|CP)\s*(\d+)/i);
    if (m) {
      lot = m[1].toUpperCase();
      sec = (m[2] || "").toUpperCase();
      plan = `${m[3].toUpperCase()}${m[4]}`;
    } else {
      const m2 = q.match(/^([A-Z0-9]+)\s*\/\s*(\d+)$/);
      if (m2) {
        lot = m2[1].toUpperCase();
        plan = `DP${m2[2]}`;
      }
    }
  }

  if (plan && /^\d+$/.test(plan)) plan = `DP${plan}`;
  plan = plan.replace(/\s+/g, "");

  if (!/^[A-Z0-9]+$/i.test(lot) || !/^(DP|SP|CP)[0-9]+$/i.test(plan)) {
    return json({ error: "Enter a NSW Lot & DP (e.g. Lot 12 DP 755684)." }, 400);
  }

  let where = `planlabel='${plan}' AND lotnumber='${lot}'`;
  if (sec && /^[A-Z0-9]+$/i.test(sec)) {
    where += ` AND sectionnumber='${sec}'`;
  }

  const cadUrl =
    `${NSW_CADASTRE_URL}?` +
    new URLSearchParams({
      where,
      outFields: "lotnumber,planlabel,lotidstring,sectionnumber",
      outSR: "4326",
      f: "geojson",
    }).toString();

  const cadRes = await fetch(cadUrl, { headers: { Accept: "application/json" } });
  if (!cadRes.ok) return json({ error: "NSW Spatial Cadastre service temporarily unavailable." }, 502);

  const cadData = (await cadRes.json()) as {
    features?: Array<{
      properties?: { lotidstring?: string; lotnumber?: string; planlabel?: string };
      geometry?: { type: string; coordinates: unknown };
    }>;
  };
  const features = (cadData.features || []).filter((f) => Boolean(f?.geometry));
  if (features.length === 0) {
    return json({ error: `Parcel Lot ${lot} ${plan} was not found in NSW Spatial Cadastre.` }, 404);
  }

  const rawRings: number[][][] = [];
  for (const feat of features) {
    if (!feat.geometry) continue;
    if (feat.geometry.type === "Polygon") {
      const outer = (feat.geometry.coordinates as number[][][])[0];
      if (outer && outer.length >= 3) rawRings.push(outer);
    } else if (feat.geometry.type === "MultiPolygon") {
      for (const poly of feat.geometry.coordinates as number[][][][]) {
        if (poly?.[0] && poly[0].length >= 3) rawRings.push(poly[0]);
      }
    }
  }

  if (!rawRings.length) {
    return json({ error: `No valid boundary geometry found for Lot ${lot} ${plan}.` }, 404);
  }

  // GeoJSON coordinate order [lng, lat] for Leaflet GeoJSON + [lat, lng] center
  const boundaryRingsGeoJson: number[][][] = rawRings.map((ring) =>
    ring.map(([lng, lat]) => [Number(lng.toFixed(6)), Number(lat.toFixed(6))]),
  );

  let minLat = Infinity,
    maxLat = -Infinity,
    minLng = Infinity,
    maxLng = -Infinity,
    sumLat = 0,
    sumLng = 0,
    ptCount = 0;

  for (const ring of boundaryRingsGeoJson) {
    for (const [lng, lat] of ring) {
      if (lat < minLat) minLat = lat;
      if (lat > maxLat) maxLat = lat;
      if (lng < minLng) minLng = lng;
      if (lng > maxLng) maxLng = lng;
      sumLat += lat;
      sumLng += lng;
      ptCount++;
    }
  }
  const centerLat = Number((sumLat / Math.max(1, ptCount)).toFixed(6));
  const centerLng = Number((sumLng / Math.max(1, ptCount)).toFixed(6));

  const pad = 0.0025;
  const envelope = JSON.stringify({
    xmin: minLng - pad,
    ymin: minLat - pad,
    xmax: maxLng + pad,
    ymax: maxLat + pad,
    spatialReference: { wkid: 4326 },
  });

  const creeks: Array<{ name: string; perenniality: string; coordinates: number[][] }> = [];
  try {
    const hydroUrl =
      `${NSW_HYDRO_URL}?` +
      new URLSearchParams({
        geometry: envelope,
        geometryType: "esriGeometryEnvelope",
        inSR: "4326",
        spatialRel: "esriSpatialRelIntersects",
        outFields: "hydroname,perenniality,classsubtype",
        outSR: "4326",
        f: "geojson",
      }).toString();

    const hydroRes = await fetch(hydroUrl, { headers: { Accept: "application/json" } });
    if (hydroRes.ok) {
      const hydroData = (await hydroRes.json()) as {
        features?: Array<{
          properties?: { hydroname?: string | null; perenniality?: number | string | null };
          geometry?: { type: string; coordinates: unknown };
        }>;
      };
      for (const hf of (hydroData.features || []).slice(0, 60)) {
        if (!hf.geometry) continue;
        const lines: number[][][] =
          hf.geometry.type === "LineString"
            ? [hf.geometry.coordinates as number[][]]
            : hf.geometry.type === "MultiLineString"
              ? (hf.geometry.coordinates as number[][][])
              : [];
        const pVal = hf.properties?.perenniality;
        const perLabel =
          pVal === 1 || String(pVal).toLowerCase() === "perennial"
            ? "Perennial"
            : pVal === 2 || String(pVal).toLowerCase().includes("intermittent")
              ? "Intermittent"
              : "Watercourse";
        const name = (hf.properties?.hydroname || "").trim() || `${perLabel} Creek / Gully`;
        for (const ln of lines) {
          if (ln.length < 2) continue;
          creeks.push({
            name,
            perenniality: perLabel,
            coordinates: ln.map(([lng, lat]) => [Number(lng.toFixed(6)), Number(lat.toFixed(6))]),
          });
        }
      }
    }
  } catch {
    /* keep boundary even if hydrography times out */
  }

  return json({
    ok: true,
    lotDp: `Lot ${lot}${sec ? ` Sec ${sec}` : ""} ${plan}`,
    center: [centerLat, centerLng] as [number, number],
    boundaryRings: boundaryRingsGeoJson,
    sectionCount: boundaryRingsGeoJson.length,
    creeks,
  });
}

/**
 * GET /api/shared-property
 * Looks up any saved property / Lot-DP / boundary / paddocks / regen zones / creeks
 * from Grazing OS or Rainforest Regen in shared canopy-db.
 */
export async function onRequestSharedProperty(ctx: PagesContext): Promise<Response> {
  const user = await getAuthUser(ctx);
  if (!user || !ctx.env.DB) return json({ properties: [] });

  const toGeoRing = (ring: Array<[number, number]>): number[][] => {
    const pts = ring
      .filter((pt) => Array.isArray(pt) && Number.isFinite(pt[0]) && Number.isFinite(pt[1]))
      .map(([lat, lng]) => [Number(lng.toFixed(6)), Number(lat.toFixed(6))]);
    if (pts.length >= 3 && (pts[0][0] !== pts[pts.length - 1][0] || pts[0][1] !== pts[pts.length - 1][1])) {
      pts.push(pts[0]);
    }
    return pts;
  };

  const toGeoLine = (coords: Array<[number, number]>): number[][] =>
    coords
      .filter((pt) => Array.isArray(pt) && Number.isFinite(pt[0]) && Number.isFinite(pt[1]))
      .map(([lat, lng]) => [Number(lng.toFixed(6)), Number(lat.toFixed(6))]);

  const properties: Array<{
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
  }> = [];

  try {
    const { results: grazingRows } = await ctx.env.DB.prepare(
      "SELECT name, lot_dp, address, center_lat, center_lng, data_json FROM grazing_farms WHERE user_id = ? ORDER BY updated_at DESC LIMIT 5",
    )
      .bind(user.id)
      .all<{
        name: string;
        lot_dp: string;
        address: string;
        center_lat: number;
        center_lng: number;
        data_json: string;
      }>();

    for (const row of grazingRows) {
      try {
        const f = JSON.parse(row.data_json) as {
          name?: string;
          propertyName?: string;
          address?: string;
          lotDp?: string;
          centerLat?: number;
          centerLng?: number;
          totalAreaHa?: number;
          propertyBoundaryRings?: Array<Array<[number, number]>>;
          boundaryRings?: Array<Array<[number, number]>>;
          boundaryPolygon?: Array<[number, number]>;
          mappedCreeks?: Array<{ name?: string; perenniality?: string; coords?: Array<[number, number]> }>;
          paddocks?: Array<{
            name?: string;
            zoneType?: string;
            coords?: Array<[number, number]>;
            areaM2?: number;
            pastureType?: string;
            notes?: string;
          }>;
        };
        const lat = f.centerLat ?? row.center_lat;
        const lng = f.centerLng ?? row.center_lng;
        if (!Number.isFinite(lat) || !Number.isFinite(lng)) continue;

        const ringsSrc = f.propertyBoundaryRings?.length
          ? f.propertyBoundaryRings
          : f.boundaryRings?.length
            ? f.boundaryRings
            : f.boundaryPolygon?.length
              ? [f.boundaryPolygon]
              : [];
        const boundaryRings = ringsSrc.map(toGeoRing).filter((r) => r.length >= 4);

        const creeks = (f.mappedCreeks ?? [])
          .map((c) => ({
            name: (c.name || "").trim() || "Mapped Creek",
            perenniality: c.perenniality || "Watercourse",
            coordinates: toGeoLine(c.coords ?? []),
          }))
          .filter((c) => c.coordinates.length >= 2);

        const zones = (f.paddocks ?? [])
          .map((p) => {
            const coordinates = toGeoRing(p.coords ?? []);
            const zt = p.zoneType || "paddock";
            const category =
              zt === "riparian_buffer"
                ? "zone-5"
                : zt === "yards_water"
                  ? "building"
                  : zt === "risk_hazard"
                    ? "zone-4"
                    : "paddock";
            const haStr = p.areaM2 ? `${(p.areaM2 / 10_000).toFixed(2)} ha` : "";
            const detail = [zt.replace(/_/g, " "), p.pastureType, haStr, p.notes].filter(Boolean).join(" · ");
            return {
              name: zt === "risk_hazard" ? `⚠️ ${p.name || "LPA Risk Zone"}` : p.name || "Paddock",
              category,
              coordinates,
              notes: `Synced from Grazing & LPA OS${detail ? ` — ${detail}` : ""}`,
            };
          })
          .filter((z) => z.coordinates.length >= 4);

        const paddockAreaHa = (f.paddocks ?? []).reduce((s, p) => s + (p.areaM2 || 0), 0) / 10_000;
        properties.push({
          source: "grazing",
          name: f.name || f.propertyName || row.name || "Grazing Property",
          address: f.address || row.address || "",
          lotDp: f.lotDp || row.lot_dp || "",
          lat,
          lng,
          areaHa: f.totalAreaHa ?? (paddockAreaHa > 0 ? Math.round(paddockAreaHa * 100) / 100 : undefined),
          boundaryRings: boundaryRings.length ? boundaryRings : undefined,
          creeks: creeks.length ? creeks : undefined,
          zones: zones.length ? zones : undefined,
        });
      } catch {
        /* ignore malformed row */
      }
    }
  } catch {
    /* grazing_farms table may not exist */
  }

  try {
    const { results: regenRows } = await ctx.env.DB.prepare(
      "SELECT name, lot_dp, address, center_lat, center_lng, data_json FROM regen_projects WHERE user_id = ? ORDER BY updated_at DESC LIMIT 5",
    )
      .bind(user.id)
      .all<{
        name: string;
        lot_dp: string;
        address: string;
        center_lat: number;
        center_lng: number;
        data_json: string;
      }>();

    for (const row of regenRows) {
      try {
        const p = JSON.parse(row.data_json) as {
          name?: string;
          address?: string;
          lotDp?: string;
          centerLat?: number;
          centerLng?: number;
          propertyBoundaryRings?: Array<Array<[number, number]>>;
          mappedCreeks?: Array<{ name?: string; perenniality?: string; coords?: Array<[number, number]> }>;
          zones?: Array<{
            name?: string;
            coords?: Array<[number, number]>;
            areaM2?: number;
            landform?: string;
            soil?: string;
            goal?: string;
            notes?: string;
          }>;
        };
        const lat = p.centerLat ?? row.center_lat;
        const lng = p.centerLng ?? row.center_lng;
        if (!Number.isFinite(lat) || !Number.isFinite(lng)) continue;

        const boundaryRings = (p.propertyBoundaryRings ?? []).map(toGeoRing).filter((r) => r.length >= 4);
        const creeks = (p.mappedCreeks ?? [])
          .map((c) => ({
            name: (c.name || "").trim() || "Mapped Creek",
            perenniality: c.perenniality || "Watercourse",
            coordinates: toGeoLine(c.coords ?? []),
          }))
          .filter((c) => c.coordinates.length >= 2);

        const zones = (p.zones ?? [])
          .map((z) => {
            const coordinates = toGeoRing(z.coords ?? []);
            const haStr = z.areaM2 ? `${(z.areaM2 / 10_000).toFixed(2)} ha` : "";
            const detail = [
              z.goal?.replace(/_/g, " "),
              z.landform?.replace(/_/g, " "),
              z.soil?.replace(/_/g, " "),
              haStr,
              z.notes,
            ]
              .filter(Boolean)
              .join(" · ");
            return {
              name: z.name || "Rainforest Regen Zone",
              category: z.goal === "bush_food_agroforestry" ? "food-forest" : "zone-5",
              coordinates,
              notes: `Synced from Rainforest Regen${detail ? ` — ${detail}` : ""}`,
            };
          })
          .filter((z) => z.coordinates.length >= 4);

        const totalRegenHa = (p.zones ?? []).reduce((s, z) => s + (z.areaM2 || 0), 0) / 10_000;
        properties.push({
          source: "rainforest",
          name: p.name || row.name || "Rainforest Regen Project",
          address: p.address || row.address || "",
          lotDp: p.lotDp || row.lot_dp || "",
          lat,
          lng,
          areaHa: totalRegenHa > 0 ? Math.round(totalRegenHa * 100) / 100 : undefined,
          boundaryRings: boundaryRings.length ? boundaryRings : undefined,
          creeks: creeks.length ? creeks : undefined,
          zones: zones.length ? zones : undefined,
        });
      } catch {
        /* ignore */
      }
    }
  } catch {
    /* regen_projects table may not exist */
  }

  return json({ properties });
}
