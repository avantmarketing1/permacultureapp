import { ensureSchema, getAuthUser, hashPassword, json, optionsResponse, randomHex, type PagesContext } from "../_utils";

export const onRequestOptions = () => optionsResponse();

export async function onRequestPost(ctx: PagesContext): Promise<Response> {
  const db = ctx.env.DB;
  if (!db) return json({ error: "Cloud database is not configured yet." }, 503);
  await ensureSchema(db);

  const authUser = await getAuthUser(ctx);
  if (!authUser) return json({ error: "Please sign in to change your password." }, 401);

  const body = (await ctx.request.json().catch(() => ({}))) as {
    currentPassword?: string;
    newPassword?: string;
  };
  const currentPassword = body.currentPassword ?? "";
  const newPassword = body.newPassword ?? "";

  if (newPassword.length < 6) {
    return json({ error: "New password must be at least 6 characters." }, 400);
  }

  const row = await db
    .prepare("SELECT password_hash, salt FROM users WHERE id = ? LIMIT 1")
    .bind(authUser.id)
    .first<{ password_hash: string; salt: string }>();
  if (!row) return json({ error: "Account not found." }, 404);

  const check = await hashPassword(currentPassword, row.salt);
  if (check !== row.password_hash) {
    return json({ error: "Current password is incorrect." }, 401);
  }

  const newSalt = randomHex(16);
  const newHash = await hashPassword(newPassword, newSalt);
  await db.prepare("UPDATE users SET password_hash = ?, salt = ? WHERE id = ?").bind(newHash, newSalt, authUser.id).run();

  return json({ ok: true, message: "Password updated successfully." });
}
