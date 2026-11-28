import { buildClearLandownerCookie, ensureSchema, extractSessionToken, json, optionsResponse, sha256Hex, type PagesContext } from "../_utils";

export const onRequestOptions = () => optionsResponse();

export async function onRequestPost(ctx: PagesContext): Promise<Response> {
  const db = ctx.env.DB;
  if (db) {
    await ensureSchema(db);
    const token = extractSessionToken(ctx.request);
    if (token) {
      const tokenHash = await sha256Hex(token);
      await db.prepare("DELETE FROM sessions WHERE token_hash = ?").bind(tokenHash).run();
    }
  }
  return json({ ok: true }, 200, { "Set-Cookie": buildClearLandownerCookie(ctx.request.url) });
}
