import { ensureSchema, json, optionsResponse, sha256Hex, type PagesContext } from "../_utils";

export const onRequestOptions = () => optionsResponse();

export async function onRequestPost(ctx: PagesContext): Promise<Response> {
  const db = ctx.env.DB;
  if (!db) return json({ ok: true });
  await ensureSchema(db);
  const auth = ctx.request.headers.get("Authorization") ?? "";
  const token = auth.startsWith("Bearer ") ? auth.slice(7).trim() : "";
  if (token) {
    const tokenHash = await sha256Hex(token);
    await db.prepare("DELETE FROM sessions WHERE token_hash = ?").bind(tokenHash).run();
  }
  return json({ ok: true });
}
