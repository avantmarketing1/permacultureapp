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
 * Looks up any saved property / Lot-DP / boundary from Grazing OS or Rainforest Regen in shared canopy-db.
 */
export async function onRequestSharedProperty(ctx: PagesContext): Promise<Response> {
  const user = await getAuthUser(ctx);
  if (!user || !ctx.env.DB) return json({ properties: [] });

  const properties: Array<{
    source: "grazing" | "rainforest";
    name: string;
    address: string;
    lotDp: string;
    lat: number;
    lng: number;
    areaHa?: number;
    boundaryRings?: number[][][];
  }> = [];

  try {
    const { results: grazingRows } = await ctx.env.DB.prepare(
      "SELECT data_json FROM grazing_farms WHERE user_id = ? ORDER BY updated_at DESC LIMIT 5",
    )
      .bind(user.id)
      .all<{ data_json: string }>();

    for (const row of grazingRows) {
      try {
        const f = JSON.parse(row.data_json) as {
          propertyName?: string;
          address?: string;
          lotDp?: string;
          centerLat?: number;
          centerLng?: number;
          totalAreaHa?: number;
          boundaryRings?: Array<Array<[number, number]>>;
          boundaryPolygon?: Array<[number, number]>;
        };
        if (f.centerLat && f.centerLng) {
          const ringsSrc = f.boundaryRings?.length ? f.boundaryRings : f.boundaryPolygon?.length ? [f.boundaryPolygon] : [];
          // Grazing stores [lat, lng]; convert to GeoJSON [lng, lat]
          const rings = ringsSrc
            .filter((r) => r.length >= 3)
            .map((r) => r.map(([lat, lng]) => [lng, lat]));
          properties.push({
            source: "grazing",
            name: f.propertyName || "Grazing Property",
            address: f.address || "",
            lotDp: f.lotDp || "",
            lat: f.centerLat,
            lng: f.centerLng,
            areaHa: f.totalAreaHa,
            boundaryRings: rings.length ? rings : undefined,
          });
        }
      } catch {
        /* ignore malformed row */
      }
    }
  } catch {
    /* grazing_farms table may not exist */
  }

  try {
    const { results: regenRows } = await ctx.env.DB.prepare(
      "SELECT data_json FROM regen_projects WHERE user_id = ? ORDER BY updated_at DESC LIMIT 5",
    )
      .bind(user.id)
      .all<{ data_json: string }>();

    for (const row of regenRows) {
      try {
        const p = JSON.parse(row.data_json) as {
          name?: string;
          address?: string;
          lotDp?: string;
          centerLat?: number;
          centerLng?: number;
        };
        if (p.centerLat && p.centerLng) {
          properties.push({
            source: "rainforest",
            name: p.name || "Rainforest Regen Project",
            address: p.address || "",
            lotDp: p.lotDp || "",
            lat: p.centerLat,
            lng: p.centerLng,
          });
        }
      } catch {
        /* ignore */
      }
    }
  } catch {
    /* regen_projects table may not exist */
  }

  return json({ properties });
}
