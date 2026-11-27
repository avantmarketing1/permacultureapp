import { ensureSchema, json, optionsResponse, randomHex, sha256Hex, type PagesContext } from "../_utils";
import { sendEmailViaSes } from "../_ses";

export const onRequestOptions = () => optionsResponse();

const resetRateMap = new Map<string, { count: number; resetAt: number }>();

function checkResetRate(key: string): boolean {
  const now = Date.now();
  const hit = resetRateMap.get(key);
  if (!hit || hit.resetAt <= now) {
    resetRateMap.set(key, { count: 1, resetAt: now + 15 * 60_000 });
    return true;
  }
  if (hit.count >= 5) return false;
  hit.count += 1;
  return true;
}

export async function onRequestPost(ctx: PagesContext): Promise<Response> {
  const db = ctx.env.DB;
  if (!db) return json({ error: "Cloud database is not configured yet." }, 503);
  await ensureSchema(db);

  const body = (await ctx.request.json().catch(() => ({}))) as { email?: string };
  const email = (body.email ?? "").trim().toLowerCase();
  if (!email || !email.includes("@")) {
    return json({ error: "Please enter a valid email address." }, 400);
  }

  const ip = ctx.request.headers.get("CF-Connecting-IP") || ctx.request.headers.get("X-Forwarded-For")?.split(",")[0] || "local";
  if (!checkResetRate(`reset:${ip}:${email}`)) {
    return json({ error: "Too many reset requests. Please wait a few minutes and try again." }, 429);
  }

  if (!ctx.env.AWS_ACCESS_KEY_ID || !ctx.env.AWS_SECRET_ACCESS_KEY) {
    return json(
      {
        error:
          "Password reset email is not configured on this Worker yet. Set AWS_ACCESS_KEY_ID and AWS_SECRET_ACCESS_KEY via `wrangler secret put`.",
      },
      503,
    );
  }

  const user = await db
    .prepare("SELECT id, email, name FROM users WHERE email = ? LIMIT 1")
    .bind(email)
    .first<{ id: string; email: string; name: string }>();

  // Always return generic success message to avoid leaking registered emails
  const genericOk = {
    ok: true,
    message: "If an account exists for that email, a password reset link has been sent (valid for 60 minutes).",
  };

  if (!user) return json(genericOk);

  const token = randomHex(24);
  const tokenHash = await sha256Hex(token);
  const now = new Date().toISOString();
  const expiresAt = new Date(Date.now() + 60 * 60_000).toISOString();

  await db
    .prepare("INSERT INTO password_resets (token_hash, user_id, expires_at, used_at, created_at) VALUES (?, ?, ?, NULL, ?)")
    .bind(tokenHash, user.id, expiresAt, now)
    .run();

  const origin = (ctx.env.SITE_URL || new URL(ctx.request.url).origin || "https://fieldtoforestfarm.com.au").replace(/\/+$/, "");
  const resetUrl = `${origin}/permaculture/app?reset=${encodeURIComponent(token)}`;
  const fromEmail = ctx.env.MAIL_FROM_EMAIL || "hello@fieldtoforestfarm.com.au";
  const fromName = ctx.env.MAIL_FROM_NAME || "Canopy · Field to Forest Farm";
  const greeting = user.name ? `Hi ${user.name},` : "Hi,";

  const text =
    `${greeting}\n\n` +
    `We received a request to reset your Canopy Permaculture App password.\n\n` +
    `Click the link below to choose a new password (expires in 60 minutes):\n` +
    `${resetUrl}\n\n` +
    `If you didn't request this, you can safely ignore this email.\n\n` +
    `— Field to Forest Farm`;

  const html =
    `<div style="font-family:Georgia,serif;max-width:560px;color:#2b2a26;line-height:1.6;background:#fbf8f2;padding:28px;border-radius:16px;">` +
    `<h2 style="color:#1f3a2e;margin:0 0 12px;">Reset your Canopy password</h2>` +
    `<p style="font-family:Arial,sans-serif;font-size:15px;">${greeting}</p>` +
    `<p style="font-family:Arial,sans-serif;font-size:15px;">We received a request to reset the password for your Canopy Permaculture App account (<strong>${user.email}</strong>).</p>` +
    `<p style="margin:24px 0;"><a href="${resetUrl}" style="display:inline-block;background:#1f3a2e;color:#fbf8f2;padding:13px 24px;border-radius:999px;text-decoration:none;font-family:Arial,sans-serif;font-weight:600;">Choose a New Password →</a></p>` +
    `<p style="font-family:Arial,sans-serif;font-size:13px;color:#6e6a60;">This link expires in 60 minutes. If the button doesn't work, paste this link into your browser:<br>${resetUrl}</p>` +
    `<p style="font-family:Arial,sans-serif;font-size:13px;color:#6e6a60;">If you didn't request a password reset, you can safely ignore this email.</p>` +
    `</div>`;

  try {
    await sendEmailViaSes(
      {
        accessKeyId: ctx.env.AWS_ACCESS_KEY_ID,
        secretAccessKey: ctx.env.AWS_SECRET_ACCESS_KEY,
        region: ctx.env.AWS_REGION || "ap-southeast-2",
      },
      {
        fromEmail,
        fromName,
        toEmail: user.email,
        replyTo: fromEmail,
        subject: "Reset your Canopy Permaculture App password",
        html,
        text,
      },
    );
  } catch (err) {
    return json({ error: `Could not send reset email: ${(err as Error).message}` }, 502);
  }

  return json(genericOk);
}
