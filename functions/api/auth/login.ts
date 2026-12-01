import {
  buildLandownerSessionCookie,
  checkPersistentRateLimit,
  clientIp,
  constantTimeEqualHex,
  ensureSchema,
  getUserEntitlement,
  hashPassword,
  json,
  optionsResponse,
  randomHex,
  sha256Hex,
  type PagesContext,
} from "../_utils";

export const onRequestOptions = () => optionsResponse();

export async function onRequestPost(ctx: PagesContext): Promise<Response> {
  const db = ctx.env.DB;
  if (!db) return json({ error: "Cloud database is not configured yet." }, 503);
  await ensureSchema(db);

  const body = (await ctx.request.json().catch(() => ({}))) as { email?: string; password?: string };
  const email = (body.email ?? "").trim().toLowerCase();
  const password = body.password ?? "";

  const rl = await checkPersistentRateLimit(db, `canopy_login:${clientIp(ctx.request)}:${email}`, 10, 15 * 60_000);
  if (!rl.allowed) {
    return json(
      { error: `Too many sign-in attempts. Please wait ${rl.retryAfterSec}s.` },
      429,
      { "Retry-After": String(rl.retryAfterSec) },
    );
  }

  const user = await db
    .prepare("SELECT id, email, name, password_hash, salt FROM users WHERE email = ?")
    .bind(email)
    .first<{ id: string; email: string; name: string; password_hash: string; salt: string }>();

  if (!user) return json({ error: "Invalid email or password." }, 401);
  const check = await hashPassword(password, user.salt);
  if (!constantTimeEqualHex(check, user.password_hash)) return json({ error: "Invalid email or password." }, 401);

  const token = randomHex(32);
  const tokenHash = await sha256Hex(token);
  const now = new Date().toISOString();
  const expires = new Date(Date.now() + 90 * 86_400_000).toISOString();

  await db
    .prepare("INSERT INTO sessions (token_hash, user_id, expires_at, created_at) VALUES (?, ?, ?, ?)")
    .bind(tokenHash, user.id, expires, now)
    .run();

  const entitlement = await getUserEntitlement(db, user.id, user.name);

  return json(
    { token, user: { id: user.id, email: user.email, name: user.name }, entitlement },
    200,
    { "Set-Cookie": buildLandownerSessionCookie(token, ctx.request.url) },
  );
}
