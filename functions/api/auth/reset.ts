import { ensureSchema, hashPassword, json, optionsResponse, randomHex, sha256Hex, type PagesContext } from "../_utils";

export const onRequestOptions = () => optionsResponse();

export async function onRequestPost(ctx: PagesContext): Promise<Response> {
  const db = ctx.env.DB;
  if (!db) return json({ error: "Cloud database is not configured yet." }, 503);
  await ensureSchema(db);

  const body = (await ctx.request.json().catch(() => ({}))) as { token?: string; password?: string };
  const token = (body.token ?? "").trim();
  const password = body.password ?? "";

  if (!token || token.length < 16) {
    return json({ error: "Invalid or missing reset link." }, 400);
  }
  if (password.length < 6) {
    return json({ error: "New password must be at least 6 characters." }, 400);
  }

  const tokenHash = await sha256Hex(token);
  const now = new Date().toISOString();

  const row = await db
    .prepare(
      `SELECT pr.token_hash, pr.user_id, pr.expires_at, pr.used_at, u.email, u.name
       FROM password_resets pr
       JOIN users u ON u.id = pr.user_id
       WHERE pr.token_hash = ? LIMIT 1`,
    )
    .bind(tokenHash)
    .first<{
      token_hash: string;
      user_id: string;
      expires_at: string;
      used_at: string | null;
      email: string;
      name: string;
    }>();

  if (!row || row.used_at || row.expires_at < now) {
    return json({ error: "This reset link is invalid or has expired. Please request a new one." }, 400);
  }

  const newSalt = randomHex(16);
  const newHash = await hashPassword(password, newSalt);
  const sessionToken = randomHex(32);
  const sessionTokenHash = await sha256Hex(sessionToken);
  const sessionExpires = new Date(Date.now() + 90 * 86_400_000).toISOString();

  await db.batch([
    db.prepare("UPDATE users SET password_hash = ?, salt = ? WHERE id = ?").bind(newHash, newSalt, row.user_id),
    db.prepare("UPDATE password_resets SET used_at = ? WHERE token_hash = ?").bind(now, tokenHash),
    db.prepare("DELETE FROM sessions WHERE user_id = ?").bind(row.user_id),
    db
      .prepare("INSERT INTO sessions (token_hash, user_id, expires_at, created_at) VALUES (?, ?, ?, ?)")
      .bind(sessionTokenHash, row.user_id, sessionExpires, now),
  ]);

  return json({
    ok: true,
    token: sessionToken,
    user: { id: row.user_id, email: row.email, name: row.name },
  });
}
