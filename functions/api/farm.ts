import { getAuthUser, json, optionsResponse, type D1PreparedStatement, type PagesContext } from "./_utils";

const COLLECTIONS = [
  "features", "guilds", "plantings", "tasks", "harvests", "animals",
  "animalLogs", "water", "soilTests", "compost", "seeds", "journal", "customPlants", "customAnimalBreeds", "chat",
] as const;

export const onRequestOptions = () => optionsResponse();

/** GET /api/farm — Load user's farm profile + all relational farm_items rows from D1 SQL. */
export async function onRequestGet(ctx: PagesContext): Promise<Response> {
  const user = await getAuthUser(ctx);
  if (!user) return json({ error: "Unauthenticated" }, 401);
  const db = ctx.env.DB!;

  const farmRow = await db
    .prepare("SELECT * FROM farms WHERE user_id = ?")
    .bind(user.id)
    .first<{
      name: string; owner: string; lat: number; lng: number; address: string;
      climate: string; area_ha: number; currency: string; elevation: number | null;
      onboarded: number; updated_at: string;
    }>();

  if (!farmRow) {
    return json({ empty: true });
  }

  const { results } = await db
    .prepare("SELECT collection, data_json FROM farm_items WHERE user_id = ? ORDER BY sort_idx ASC")
    .bind(user.id)
    .all<{ collection: string; data_json: string }>();

  const collections: Record<string, unknown[]> = Object.fromEntries(COLLECTIONS.map((c) => [c, []]));
  const scenarios: unknown[] = [];
  let meta: Record<string, unknown> = {};
  for (const r of results) {
    if (r.collection === "scenarios") {
      try {
        scenarios.push(JSON.parse(r.data_json));
      } catch {
        /* ignore */
      }
      continue;
    }
    if (r.collection === "meta") {
      try {
        meta = { ...meta, ...(JSON.parse(r.data_json) as Record<string, unknown>) };
      } catch {
        /* ignore */
      }
      continue;
    }
    if (collections[r.collection]) {
      try {
        collections[r.collection].push(JSON.parse(r.data_json));
      } catch {
        /* ignore malformed row */
      }
    }
  }

  return json({
    empty: false,
    updatedAt: farmRow.updated_at,
    settings: {
      name: farmRow.name,
      owner: farmRow.owner,
      lat: farmRow.lat,
      lng: farmRow.lng,
      address: farmRow.address,
      lotDp: typeof meta.lotDp === "string" ? meta.lotDp : undefined,
      boundaryRings: Array.isArray(meta.boundaryRings) ? meta.boundaryRings : undefined,
      mappedCreeks: Array.isArray(meta.mappedCreeks) ? meta.mappedCreeks : undefined,
      climate: farmRow.climate,
      areaHa: farmRow.area_ha,
      currency: farmRow.currency,
      elevation: farmRow.elevation ?? undefined,
      onboarded: Boolean(farmRow.onboarded),
    },
    scenarios: scenarios.length > 0 ? scenarios : undefined,
    activeScenarioId: typeof meta.activeScenarioId === "string" ? meta.activeScenarioId : undefined,
    ...collections,
  });
}

/** PUT /api/farm — Atomic D1 SQL batch upsert of farm profile + all collection items. */
export async function onRequestPut(ctx: PagesContext): Promise<Response> {
  const user = await getAuthUser(ctx);
  if (!user) return json({ error: "Unauthenticated" }, 401);
  const db = ctx.env.DB!;

  const payload = (await ctx.request.json().catch(() => ({}))) as Record<string, unknown>;
  const s = (payload.settings ?? {}) as Record<string, unknown>;
  const now = new Date().toISOString();

  const stmts: D1PreparedStatement[] = [
    db.prepare(
      `INSERT INTO farms (user_id, name, owner, lat, lng, address, climate, area_ha, currency, elevation, onboarded, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(user_id) DO UPDATE SET
         name=excluded.name, owner=excluded.owner, lat=excluded.lat, lng=excluded.lng,
         address=excluded.address, climate=excluded.climate, area_ha=excluded.area_ha,
         currency=excluded.currency, elevation=excluded.elevation, onboarded=excluded.onboarded,
         updated_at=excluded.updated_at`,
    ).bind(
      user.id,
      String(s.name ?? "My Farm"),
      String(s.owner ?? ""),
      Number(s.lat ?? -28.6955),
      Number(s.lng ?? 153.3352),
      String(s.address ?? ""),
      String(s.climate ?? "subtropical"),
      Number(s.areaHa ?? 2),
      String(s.currency ?? "AUD"),
      s.elevation != null ? Number(s.elevation) : null,
      s.onboarded ? 1 : 0,
      now,
    ),
    db.prepare("DELETE FROM farm_items WHERE user_id = ?").bind(user.id),
  ];

  const insertItem = db.prepare(
    "INSERT INTO farm_items (user_id, collection, id, sort_idx, data_json, updated_at) VALUES (?, ?, ?, ?, ?, ?)",
  );

  for (const col of COLLECTIONS) {
    const list = Array.isArray(payload[col]) ? (payload[col] as { id?: string }[]) : [];
    list.forEach((item, idx) => {
      const id = item?.id ?? `${idx}`;
      stmts.push(insertItem.bind(user.id, col, id, idx, JSON.stringify(item), now));
    });
  }

  // Persist optional multi-property/design scenarios & extra metadata (lotDp, activeScenarioId)
  if (Array.isArray(payload.scenarios)) {
    (payload.scenarios as { id?: string }[]).forEach((sc, idx) => {
      const id = sc?.id ?? `sc-${idx}`;
      stmts.push(insertItem.bind(user.id, "scenarios", id, idx, JSON.stringify(sc), now));
    });
  }
  const metaPayload: Record<string, unknown> = {};
  if (typeof s.lotDp === "string" && s.lotDp.trim()) metaPayload.lotDp = s.lotDp.trim();
  if (Array.isArray(s.boundaryRings) && s.boundaryRings.length > 0) {
    metaPayload.boundaryRings = s.boundaryRings;
  }
  if (Array.isArray(s.mappedCreeks) && s.mappedCreeks.length > 0) {
    metaPayload.mappedCreeks = s.mappedCreeks;
  }
  if (typeof payload.activeScenarioId === "string" && payload.activeScenarioId) {
    metaPayload.activeScenarioId = payload.activeScenarioId;
  }
  if (Object.keys(metaPayload).length > 0) {
    stmts.push(insertItem.bind(user.id, "meta", "farm-meta", 0, JSON.stringify(metaPayload), now));
  }

  await db.batch(stmts);
  return json({ ok: true, updatedAt: now, rowCount: stmts.length - 1 });
}
