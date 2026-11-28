import { buildLandownerSessionCookie, ensureSchema, hashPassword, json, optionsResponse, randomHex, sha256Hex, type PagesContext } from "../_utils";

export const onRequestOptions = () => optionsResponse();

export async function onRequestPost(ctx: PagesContext): Promise<Response> {
  const db = ctx.env.DB;
  if (!db) return json({ error: "Cloud database is not configured yet." }, 503);
  await ensureSchema(db);

  const body = (await ctx.request.json().catch(() => ({}))) as {
    email?: string;
    password?: string;
    name?: string;
  };
  const email = (body.email ?? "").trim().toLowerCase();
  const password = body.password ?? "";
  const name = (body.name ?? "").trim();

  if (!email.includes("@") || password.length < 6) {
    return json({ error: "Valid email and password (6+ chars) required." }, 400);
  }

  const existing = await db.prepare("SELECT id FROM users WHERE email = ?").bind(email).first();
  if (existing) return json({ error: "An account with this email already exists." }, 409);

  const userId = crypto.randomUUID();
  const salt = randomHex(16);
  const passwordHash = await hashPassword(password, salt);
  const now = new Date().toISOString();

  const token = randomHex(32);
  const tokenHash = await sha256Hex(token);
  const expires = new Date(Date.now() + 90 * 86_400_000).toISOString();

  await db.batch([
    db.prepare("INSERT INTO users (id, email, name, password_hash, salt, created_at) VALUES (?, ?, ?, ?, ?, ?)")
      .bind(userId, email, name, passwordHash, salt, now),
    db.prepare("INSERT INTO sessions (token_hash, user_id, expires_at, created_at) VALUES (?, ?, ?, ?)")
      .bind(tokenHash, userId, expires, now),
  ]);

  return json(
    { token, user: { id: userId, email, name } },
    200,
    { "Set-Cookie": buildLandownerSessionCookie(token, ctx.request.url) },
  );
}
