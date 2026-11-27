var __defProp = Object.defineProperty;
var __name = (target, value) => __defProp(target, "name", { value, configurable: true });

// functions/api/_utils.ts
var CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET,POST,PUT,DELETE,OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type,Authorization"
};
function json(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json", ...CORS }
  });
}
__name(json, "json");
var optionsResponse = /* @__PURE__ */ __name(() => new Response(null, { status: 204, headers: CORS }), "optionsResponse");
var enc = new TextEncoder();
function toHex(buf) {
  const bytes = buf instanceof Uint8Array ? buf : new Uint8Array(buf);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}
__name(toHex, "toHex");
function randomHex(bytes = 16) {
  const arr = new Uint8Array(bytes);
  crypto.getRandomValues(arr);
  return toHex(arr);
}
__name(randomHex, "randomHex");
async function sha256Hex(input) {
  const digest = await crypto.subtle.digest("SHA-256", enc.encode(input));
  return toHex(digest);
}
__name(sha256Hex, "sha256Hex");
async function hashPassword(password, saltHex) {
  const key = await crypto.subtle.importKey("raw", enc.encode(password), "PBKDF2", false, ["deriveBits"]);
  const bits = await crypto.subtle.deriveBits(
    { name: "PBKDF2", salt: enc.encode(saltHex), iterations: 1e5, hash: "SHA-256" },
    key,
    256
  );
  return toHex(bits);
}
__name(hashPassword, "hashPassword");
var schemaReady = false;
async function ensureSchema(db) {
  if (schemaReady) return;
  await db.batch([
    db.prepare(`CREATE TABLE IF NOT EXISTS users (id TEXT PRIMARY KEY, email TEXT NOT NULL UNIQUE COLLATE NOCASE, name TEXT NOT NULL DEFAULT '', password_hash TEXT NOT NULL, salt TEXT NOT NULL, created_at TEXT NOT NULL)`),
    db.prepare(`CREATE TABLE IF NOT EXISTS sessions (token_hash TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE, expires_at TEXT NOT NULL, created_at TEXT NOT NULL)`),
    db.prepare(`CREATE TABLE IF NOT EXISTS farms (user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE, name TEXT NOT NULL DEFAULT 'My Farm', owner TEXT NOT NULL DEFAULT '', lat REAL NOT NULL DEFAULT -28.6955, lng REAL NOT NULL DEFAULT 153.3352, address TEXT NOT NULL DEFAULT '', climate TEXT NOT NULL DEFAULT 'subtropical', area_ha REAL NOT NULL DEFAULT 2, currency TEXT NOT NULL DEFAULT 'AUD', elevation REAL, onboarded INTEGER NOT NULL DEFAULT 1, updated_at TEXT NOT NULL)`),
    db.prepare(`CREATE TABLE IF NOT EXISTS farm_items (user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE, collection TEXT NOT NULL, id TEXT NOT NULL, sort_idx INTEGER NOT NULL DEFAULT 0, data_json TEXT NOT NULL, updated_at TEXT NOT NULL, PRIMARY KEY (user_id, collection, id))`),
    db.prepare(`CREATE TABLE IF NOT EXISTS password_resets (token_hash TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE, expires_at TEXT NOT NULL, used_at TEXT, created_at TEXT NOT NULL)`)
  ]);
  schemaReady = true;
}
__name(ensureSchema, "ensureSchema");
async function getAuthUser(ctx) {
  const db = ctx.env.DB;
  if (!db) return null;
  await ensureSchema(db);
  const auth = ctx.request.headers.get("Authorization") ?? "";
  const token = auth.startsWith("Bearer ") ? auth.slice(7).trim() : "";
  if (!token) return null;
  const tokenHash = await sha256Hex(token);
  const row = await db.prepare(
    `SELECT u.id, u.email, u.name, s.expires_at
       FROM sessions s JOIN users u ON u.id = s.user_id
       WHERE s.token_hash = ?`
  ).bind(tokenHash).first();
  if (!row || row.expires_at < (/* @__PURE__ */ new Date()).toISOString()) return null;
  return { id: row.id, email: row.email, name: row.name };
}
__name(getAuthUser, "getAuthUser");

// functions/api/auth/register.ts
async function onRequestPost(ctx) {
  const db = ctx.env.DB;
  if (!db) return json({ error: "Cloud database is not configured yet." }, 503);
  await ensureSchema(db);
  const body = await ctx.request.json().catch(() => ({}));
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
  const now = (/* @__PURE__ */ new Date()).toISOString();
  const token = randomHex(32);
  const tokenHash = await sha256Hex(token);
  const expires = new Date(Date.now() + 90 * 864e5).toISOString();
  await db.batch([
    db.prepare("INSERT INTO users (id, email, name, password_hash, salt, created_at) VALUES (?, ?, ?, ?, ?, ?)").bind(userId, email, name, passwordHash, salt, now),
    db.prepare("INSERT INTO sessions (token_hash, user_id, expires_at, created_at) VALUES (?, ?, ?, ?)").bind(tokenHash, userId, expires, now)
  ]);
  return json({ token, user: { id: userId, email, name } });
}
__name(onRequestPost, "onRequestPost");

// functions/api/auth/login.ts
async function onRequestPost2(ctx) {
  const db = ctx.env.DB;
  if (!db) return json({ error: "Cloud database is not configured yet." }, 503);
  await ensureSchema(db);
  const body = await ctx.request.json().catch(() => ({}));
  const email = (body.email ?? "").trim().toLowerCase();
  const password = body.password ?? "";
  const user = await db.prepare("SELECT id, email, name, password_hash, salt FROM users WHERE email = ?").bind(email).first();
  if (!user) return json({ error: "Invalid email or password." }, 401);
  const check = await hashPassword(password, user.salt);
  if (check !== user.password_hash) return json({ error: "Invalid email or password." }, 401);
  const token = randomHex(32);
  const tokenHash = await sha256Hex(token);
  const now = (/* @__PURE__ */ new Date()).toISOString();
  const expires = new Date(Date.now() + 90 * 864e5).toISOString();
  await db.prepare("INSERT INTO sessions (token_hash, user_id, expires_at, created_at) VALUES (?, ?, ?, ?)").bind(tokenHash, user.id, expires, now).run();
  return json({ token, user: { id: user.id, email: user.email, name: user.name } });
}
__name(onRequestPost2, "onRequestPost");

// functions/api/auth/logout.ts
async function onRequestPost3(ctx) {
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
__name(onRequestPost3, "onRequestPost");

// functions/api/auth/me.ts
async function onRequestGet(ctx) {
  const user = await getAuthUser(ctx);
  if (!user) return json({ error: "Unauthenticated" }, 401);
  return json({ user });
}
__name(onRequestGet, "onRequestGet");

// functions/api/_ses.ts
var enc2 = new TextEncoder();
function toHex2(buf) {
  const bytes = buf instanceof Uint8Array ? buf : new Uint8Array(buf);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}
__name(toHex2, "toHex");
async function sha256Hex2(data) {
  const digest = await crypto.subtle.digest("SHA-256", enc2.encode(data));
  return toHex2(digest);
}
__name(sha256Hex2, "sha256Hex");
async function hmacSha256(key, message) {
  const cryptoKey = await crypto.subtle.importKey(
    "raw",
    key instanceof Uint8Array ? key : key,
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"]
  );
  return crypto.subtle.sign("HMAC", cryptoKey, enc2.encode(message));
}
__name(hmacSha256, "hmacSha256");
function formatAddress(email, name) {
  const cleanName = (name ?? "").replace(/[\r\n"]/g, "").trim();
  if (!cleanName) return email;
  return `${cleanName} <${email}>`;
}
__name(formatAddress, "formatAddress");
function toBase64Utf8(str) {
  const bytes = enc2.encode(str);
  let binary = "";
  for (let i = 0; i < bytes.length; i += 32768) {
    binary += String.fromCharCode(...bytes.subarray(i, i + 32768));
  }
  return btoa(binary);
}
__name(toBase64Utf8, "toBase64Utf8");
function wrapBase64(str) {
  return toBase64Utf8(str).replace(/(.{76})/g, "$1\r\n");
}
__name(wrapBase64, "wrapBase64");
function buildRawMime(opts) {
  const boundary = `canopy_${crypto.randomUUID().replace(/-/g, "")}`;
  const domain = opts.fromEmail.split("@")[1] || "fieldtoforestfarm.com.au";
  const headers = {
    Date: (/* @__PURE__ */ new Date()).toUTCString(),
    From: formatAddress(opts.fromEmail, opts.fromName),
    To: opts.toEmail,
    "Reply-To": opts.replyTo || opts.fromEmail,
    Subject: opts.subject.replace(/[\r\n]/g, ""),
    "Message-ID": `<${crypto.randomUUID().replace(/-/g, "")}@${domain}>`,
    "MIME-Version": "1.0",
    "Content-Type": `multipart/alternative; boundary="${boundary}"`
  };
  const head = Object.entries(headers).map(([k, v]) => `${k}: ${v}`).join("\r\n");
  return `${head}\r
\r
--${boundary}\r
Content-Type: text/plain; charset=UTF-8\r
Content-Transfer-Encoding: base64\r
\r
${wrapBase64(opts.text)}\r
\r
--${boundary}\r
Content-Type: text/html; charset=UTF-8\r
Content-Transfer-Encoding: base64\r
\r
${wrapBase64(opts.html)}\r
\r
--${boundary}--\r
`;
}
__name(buildRawMime, "buildRawMime");
async function sendEmailViaSes(creds, opts) {
  const rawBase64 = toBase64Utf8(buildRawMime(opts));
  const payload = JSON.stringify({
    FromEmailAddress: formatAddress(opts.fromEmail, opts.fromName),
    Destination: { ToAddresses: [opts.toEmail] },
    Content: { Raw: { Data: rawBase64 } }
  });
  const region = creds.region || "ap-southeast-2";
  const host = `email.${region}.amazonaws.com`;
  const path = "/v2/email/outbound-emails";
  const now = /* @__PURE__ */ new Date();
  const amzDate = now.toISOString().replace(/[:-]|\.\d{3}/g, "");
  const dateStamp = amzDate.slice(0, 8);
  const payloadHash = await sha256Hex2(payload);
  const canonicalHeaders = `content-type:application/json
host:${host}
x-amz-content-sha256:${payloadHash}
x-amz-date:${amzDate}
`;
  const signedHeaders = "content-type;host;x-amz-content-sha256;x-amz-date";
  const canonicalRequest = ["POST", path, "", canonicalHeaders, signedHeaders, payloadHash].join("\n");
  const credentialScope = `${dateStamp}/${region}/ses/aws4_request`;
  const stringToSign = ["AWS4-HMAC-SHA256", amzDate, credentialScope, await sha256Hex2(canonicalRequest)].join("\n");
  const kDate = await hmacSha256(enc2.encode(`AWS4${creds.secretAccessKey}`), dateStamp);
  const kRegion = await hmacSha256(kDate, region);
  const kService = await hmacSha256(kRegion, "ses");
  const kSigning = await hmacSha256(kService, "aws4_request");
  const signature = toHex2(await hmacSha256(kSigning, stringToSign));
  const res = await fetch(`https://${host}${path}`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "X-Amz-Date": amzDate,
      "X-Amz-Content-Sha256": payloadHash,
      Authorization: `AWS4-HMAC-SHA256 Credential=${creds.accessKeyId}/${credentialScope}, SignedHeaders=${signedHeaders}, Signature=${signature}`
    },
    body: payload
  });
  if (!res.ok) {
    const errText = await res.text().catch(() => "");
    throw new Error(`AWS SES HTTP ${res.status}: ${errText.slice(0, 220)}`);
  }
  const data = await res.json().catch(() => ({}));
  return { messageId: data.MessageId ?? "" };
}
__name(sendEmailViaSes, "sendEmailViaSes");

// functions/api/auth/forgot.ts
var resetRateMap = /* @__PURE__ */ new Map();
function checkResetRate(key) {
  const now = Date.now();
  const hit = resetRateMap.get(key);
  if (!hit || hit.resetAt <= now) {
    resetRateMap.set(key, { count: 1, resetAt: now + 15 * 6e4 });
    return true;
  }
  if (hit.count >= 5) return false;
  hit.count += 1;
  return true;
}
__name(checkResetRate, "checkResetRate");
async function onRequestPost4(ctx) {
  const db = ctx.env.DB;
  if (!db) return json({ error: "Cloud database is not configured yet." }, 503);
  await ensureSchema(db);
  const body = await ctx.request.json().catch(() => ({}));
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
        error: "Password reset email is not configured on this Worker yet. Set AWS_ACCESS_KEY_ID and AWS_SECRET_ACCESS_KEY via `wrangler secret put`."
      },
      503
    );
  }
  const user = await db.prepare("SELECT id, email, name FROM users WHERE email = ? LIMIT 1").bind(email).first();
  const genericOk = {
    ok: true,
    message: "If an account exists for that email, a password reset link has been sent (valid for 60 minutes)."
  };
  if (!user) return json(genericOk);
  const token = randomHex(24);
  const tokenHash = await sha256Hex(token);
  const now = (/* @__PURE__ */ new Date()).toISOString();
  const expiresAt = new Date(Date.now() + 60 * 6e4).toISOString();
  await db.prepare("INSERT INTO password_resets (token_hash, user_id, expires_at, used_at, created_at) VALUES (?, ?, ?, NULL, ?)").bind(tokenHash, user.id, expiresAt, now).run();
  const origin = (ctx.env.SITE_URL || new URL(ctx.request.url).origin || "https://fieldtoforestfarm.com.au").replace(/\/+$/, "");
  const resetUrl = `${origin}/app?reset=${encodeURIComponent(token)}`;
  const fromEmail = ctx.env.MAIL_FROM_EMAIL || "hello@fieldtoforestfarm.com.au";
  const fromName = ctx.env.MAIL_FROM_NAME || "Canopy \xB7 Field to Forest Farm";
  const greeting = user.name ? `Hi ${user.name},` : "Hi,";
  const text = `${greeting}

We received a request to reset your Canopy Permaculture App password.

Click the link below to choose a new password (expires in 60 minutes):
${resetUrl}

If you didn't request this, you can safely ignore this email.

\u2014 Field to Forest Farm`;
  const html = `<div style="font-family:Georgia,serif;max-width:560px;color:#2b2a26;line-height:1.6;background:#fbf8f2;padding:28px;border-radius:16px;"><h2 style="color:#1f3a2e;margin:0 0 12px;">Reset your Canopy password</h2><p style="font-family:Arial,sans-serif;font-size:15px;">${greeting}</p><p style="font-family:Arial,sans-serif;font-size:15px;">We received a request to reset the password for your Canopy Permaculture App account (<strong>${user.email}</strong>).</p><p style="margin:24px 0;"><a href="${resetUrl}" style="display:inline-block;background:#1f3a2e;color:#fbf8f2;padding:13px 24px;border-radius:999px;text-decoration:none;font-family:Arial,sans-serif;font-weight:600;">Choose a New Password \u2192</a></p><p style="font-family:Arial,sans-serif;font-size:13px;color:#6e6a60;">This link expires in 60 minutes. If the button doesn't work, paste this link into your browser:<br>${resetUrl}</p><p style="font-family:Arial,sans-serif;font-size:13px;color:#6e6a60;">If you didn't request a password reset, you can safely ignore this email.</p></div>`;
  try {
    await sendEmailViaSes(
      {
        accessKeyId: ctx.env.AWS_ACCESS_KEY_ID,
        secretAccessKey: ctx.env.AWS_SECRET_ACCESS_KEY,
        region: ctx.env.AWS_REGION || "ap-southeast-2"
      },
      {
        fromEmail,
        fromName,
        toEmail: user.email,
        replyTo: fromEmail,
        subject: "Reset your Canopy Permaculture App password",
        html,
        text
      }
    );
  } catch (err) {
    return json({ error: `Could not send reset email: ${err.message}` }, 502);
  }
  return json(genericOk);
}
__name(onRequestPost4, "onRequestPost");

// functions/api/auth/reset.ts
async function onRequestPost5(ctx) {
  const db = ctx.env.DB;
  if (!db) return json({ error: "Cloud database is not configured yet." }, 503);
  await ensureSchema(db);
  const body = await ctx.request.json().catch(() => ({}));
  const token = (body.token ?? "").trim();
  const password = body.password ?? "";
  if (!token || token.length < 16) {
    return json({ error: "Invalid or missing reset link." }, 400);
  }
  if (password.length < 6) {
    return json({ error: "New password must be at least 6 characters." }, 400);
  }
  const tokenHash = await sha256Hex(token);
  const now = (/* @__PURE__ */ new Date()).toISOString();
  const row = await db.prepare(
    `SELECT pr.token_hash, pr.user_id, pr.expires_at, pr.used_at, u.email, u.name
       FROM password_resets pr
       JOIN users u ON u.id = pr.user_id
       WHERE pr.token_hash = ? LIMIT 1`
  ).bind(tokenHash).first();
  if (!row || row.used_at || row.expires_at < now) {
    return json({ error: "This reset link is invalid or has expired. Please request a new one." }, 400);
  }
  const newSalt = randomHex(16);
  const newHash = await hashPassword(password, newSalt);
  const sessionToken = randomHex(32);
  const sessionTokenHash = await sha256Hex(sessionToken);
  const sessionExpires = new Date(Date.now() + 90 * 864e5).toISOString();
  await db.batch([
    db.prepare("UPDATE users SET password_hash = ?, salt = ? WHERE id = ?").bind(newHash, newSalt, row.user_id),
    db.prepare("UPDATE password_resets SET used_at = ? WHERE token_hash = ?").bind(now, tokenHash),
    db.prepare("DELETE FROM sessions WHERE user_id = ?").bind(row.user_id),
    db.prepare("INSERT INTO sessions (token_hash, user_id, expires_at, created_at) VALUES (?, ?, ?, ?)").bind(sessionTokenHash, row.user_id, sessionExpires, now)
  ]);
  return json({
    ok: true,
    token: sessionToken,
    user: { id: row.user_id, email: row.email, name: row.name }
  });
}
__name(onRequestPost5, "onRequestPost");

// functions/api/auth/change-password.ts
async function onRequestPost6(ctx) {
  const db = ctx.env.DB;
  if (!db) return json({ error: "Cloud database is not configured yet." }, 503);
  await ensureSchema(db);
  const authUser = await getAuthUser(ctx);
  if (!authUser) return json({ error: "Please sign in to change your password." }, 401);
  const body = await ctx.request.json().catch(() => ({}));
  const currentPassword = body.currentPassword ?? "";
  const newPassword = body.newPassword ?? "";
  if (newPassword.length < 6) {
    return json({ error: "New password must be at least 6 characters." }, 400);
  }
  const row = await db.prepare("SELECT password_hash, salt FROM users WHERE id = ? LIMIT 1").bind(authUser.id).first();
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
__name(onRequestPost6, "onRequestPost");

// functions/api/farm.ts
var COLLECTIONS = [
  "features",
  "guilds",
  "plantings",
  "tasks",
  "harvests",
  "animals",
  "animalLogs",
  "water",
  "soilTests",
  "compost",
  "seeds",
  "journal",
  "customPlants",
  "customAnimalBreeds",
  "chat"
];
async function onRequestGet2(ctx) {
  const user = await getAuthUser(ctx);
  if (!user) return json({ error: "Unauthenticated" }, 401);
  const db = ctx.env.DB;
  const farmRow = await db.prepare("SELECT * FROM farms WHERE user_id = ?").bind(user.id).first();
  if (!farmRow) {
    return json({ empty: true });
  }
  const { results } = await db.prepare("SELECT collection, data_json FROM farm_items WHERE user_id = ? ORDER BY sort_idx ASC").bind(user.id).all();
  const collections = Object.fromEntries(COLLECTIONS.map((c) => [c, []]));
  for (const r of results) {
    if (collections[r.collection]) {
      try {
        collections[r.collection].push(JSON.parse(r.data_json));
      } catch {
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
      climate: farmRow.climate,
      areaHa: farmRow.area_ha,
      currency: farmRow.currency,
      elevation: farmRow.elevation ?? void 0,
      onboarded: Boolean(farmRow.onboarded)
    },
    ...collections
  });
}
__name(onRequestGet2, "onRequestGet");
async function onRequestPut(ctx) {
  const user = await getAuthUser(ctx);
  if (!user) return json({ error: "Unauthenticated" }, 401);
  const db = ctx.env.DB;
  const payload = await ctx.request.json().catch(() => ({}));
  const s = payload.settings ?? {};
  const now = (/* @__PURE__ */ new Date()).toISOString();
  const stmts = [
    db.prepare(
      `INSERT INTO farms (user_id, name, owner, lat, lng, address, climate, area_ha, currency, elevation, onboarded, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(user_id) DO UPDATE SET
         name=excluded.name, owner=excluded.owner, lat=excluded.lat, lng=excluded.lng,
         address=excluded.address, climate=excluded.climate, area_ha=excluded.area_ha,
         currency=excluded.currency, elevation=excluded.elevation, onboarded=excluded.onboarded,
         updated_at=excluded.updated_at`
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
      now
    ),
    db.prepare("DELETE FROM farm_items WHERE user_id = ?").bind(user.id)
  ];
  const insertItem = db.prepare(
    "INSERT INTO farm_items (user_id, collection, id, sort_idx, data_json, updated_at) VALUES (?, ?, ?, ?, ?, ?)"
  );
  for (const col of COLLECTIONS) {
    const list = Array.isArray(payload[col]) ? payload[col] : [];
    list.forEach((item, idx) => {
      const id = item?.id ?? `${idx}`;
      stmts.push(insertItem.bind(user.id, col, id, idx, JSON.stringify(item), now));
    });
  }
  await db.batch(stmts);
  return json({ ok: true, updatedAt: now, rowCount: stmts.length - 1 });
}
__name(onRequestPut, "onRequestPut");

// worker.ts
var worker_default = {
  async fetch(request, env) {
    const url = new URL(request.url);
    const method = request.method.toUpperCase();
    if (url.pathname.startsWith("/app/api/") || url.pathname.startsWith("/api/")) {
      if (method === "OPTIONS") return optionsResponse();
      const apiPath = url.pathname.replace(/^\/app\/api\//, "/api/").replace(/\/+$/, "");
      const ctx = { request, env };
      if (apiPath === "/api/auth/register" && method === "POST") return onRequestPost(ctx);
      if (apiPath === "/api/auth/login" && method === "POST") return onRequestPost2(ctx);
      if (apiPath === "/api/auth/logout" && method === "POST") return onRequestPost3(ctx);
      if (apiPath === "/api/auth/me" && method === "GET") return onRequestGet(ctx);
      if (apiPath === "/api/auth/forgot" && method === "POST") return onRequestPost4(ctx);
      if (apiPath === "/api/auth/reset" && method === "POST") return onRequestPost5(ctx);
      if (apiPath === "/api/auth/change-password" && method === "POST") return onRequestPost6(ctx);
      if (apiPath === "/api/farm" && method === "GET") return onRequestGet2(ctx);
      if (apiPath === "/api/farm" && method === "PUT") return onRequestPut(ctx);
      return json({ error: `Not found: ${method} ${apiPath}` }, 404);
    }
    if (url.pathname === "/") {
      return Response.redirect(new URL("/app", url.origin).toString(), 302);
    }
    let assetPath = url.pathname;
    if (assetPath === "/app") {
      assetPath = "/";
    } else if (assetPath.startsWith("/app/")) {
      assetPath = assetPath.slice(4) || "/";
    }
    const assetUrl = new URL(assetPath + url.search, url.origin);
    let res = await env.ASSETS.fetch(new Request(assetUrl.toString(), request));
    if (res.status === 404 && !assetPath.includes(".")) {
      const htmlUrl = new URL(assetPath.replace(/\/+$/, "") + ".html" + url.search, url.origin);
      const htmlRes = await env.ASSETS.fetch(new Request(htmlUrl.toString(), request));
      if (htmlRes.status !== 404) res = htmlRes;
    }
    return res;
  }
};
export {
  worker_default as default
};
//# sourceMappingURL=worker.js.map
