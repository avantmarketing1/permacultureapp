// Cloudflare Pages Functions + D1 SQL helpers (zero external dependencies)

export interface D1PreparedStatement {
  bind(...values: unknown[]): D1PreparedStatement;
  first<T = Record<string, unknown>>(col?: string): Promise<T | null>;
  all<T = Record<string, unknown>>(): Promise<{ results: T[] }>;
  run(): Promise<unknown>;
}

export interface D1Database {
  prepare(query: string): D1PreparedStatement;
  batch(statements: D1PreparedStatement[]): Promise<unknown[]>;
  exec(query: string): Promise<unknown>;
}

export interface Env {
  DB?: D1Database;
  SITE_URL?: string;
  AWS_REGION?: string;
  AWS_ACCESS_KEY_ID?: string;
  AWS_SECRET_ACCESS_KEY?: string;
  MAIL_FROM_EMAIL?: string;
  MAIL_FROM_NAME?: string;
}

export interface PagesContext {
  request: Request;
  env: Env;
}

const CORS = {
  "Access-Control-Allow-Origin": "https://fieldtoforestfarm.com.au",
  "Access-Control-Allow-Credentials": "true",
  "Access-Control-Allow-Methods": "GET,POST,PUT,DELETE,OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type,Authorization",
  Vary: "Origin",
};

export const SHARED_LANDOWNER_COOKIE = "ftf_landowner_session";
const SESSION_MAX_AGE = 90 * 86400;

export function json(data: unknown, status = 200, extraHeaders?: Record<string, string>): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json", ...CORS, ...(extraHeaders ?? {}) },
  });
}

export function extractCookie(cookieHeader: string | null | undefined, name: string): string | null {
  if (!cookieHeader) return null;
  for (const part of cookieHeader.split(";")) {
    const idx = part.indexOf("=");
    if (idx === -1) continue;
    if (part.slice(0, idx).trim() === name) return decodeURIComponent(part.slice(idx + 1).trim());
  }
  return null;
}

export function buildLandownerSessionCookie(token: string, requestUrl: string): string {
  const isHttps = requestUrl.startsWith("https://");
  const attrs = [
    `${SHARED_LANDOWNER_COOKIE}=${encodeURIComponent(token)}`,
    "Path=/",
    `Max-Age=${SESSION_MAX_AGE}`,
    "HttpOnly",
    "SameSite=Lax",
  ];
  if (isHttps) attrs.push("Secure");
  return attrs.join("; ");
}

export function buildClearLandownerCookie(requestUrl: string): string {
  const isHttps = requestUrl.startsWith("https://");
  const attrs = [`${SHARED_LANDOWNER_COOKIE}=`, "Path=/", "Max-Age=0", "HttpOnly", "SameSite=Lax"];
  if (isHttps) attrs.push("Secure");
  return attrs.join("; ");
}

export const optionsResponse = () => new Response(null, { status: 204, headers: CORS });

const enc = new TextEncoder();

function toHex(buf: ArrayBuffer | Uint8Array): string {
  const bytes = buf instanceof Uint8Array ? buf : new Uint8Array(buf);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}

export function randomHex(bytes = 16): string {
  const arr = new Uint8Array(bytes);
  crypto.getRandomValues(arr);
  return toHex(arr);
}

export async function sha256Hex(input: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", enc.encode(input));
  return toHex(digest);
}

export async function hashPassword(password: string, saltHex: string): Promise<string> {
  const key = await crypto.subtle.importKey("raw", enc.encode(password), "PBKDF2", false, ["deriveBits"]);
  const bits = await crypto.subtle.deriveBits(
    { name: "PBKDF2", salt: enc.encode(saltHex), iterations: 100_000, hash: "SHA-256" },
    key,
    256,
  );
  return toHex(bits);
}

export function constantTimeEqualHex(a: string, b: string): boolean {
  if (!a || !b || a.length !== b.length) return false;
  const ba = enc.encode(a);
  const bb = enc.encode(b);
  let diff = 0;
  for (let i = 0; i < ba.length; i++) diff |= ba[i] ^ bb[i];
  return diff === 0;
}

export type AccessTier =
  | "big_scrub_free"
  | "grandfathered_free"
  | "admin_override"
  | "active_sub"
  | "trial"
  | "expired";

export interface UserEntitlement {
  allowed: boolean;
  tier: AccessTier;
  label: string;
  emailVerified: boolean;
  onboardingComplete: boolean;
  isBigScrubFree: boolean;
  distanceKm: number | null;
  trialDaysLeft: number | null;
  trialEndsAt: string | null;
  subscriptionStatus: string;
  currentPeriodEnd: string | null;
  canManageBilling: boolean;
}

interface LandownerProfileRow {
  user_id: string;
  first_name: string;
  email_verified_at: string | null;
  onboarding_completed_at: string | null;
  distance_big_scrub_km: number | null;
  access_tier: AccessTier;
  trial_ends_at: string | null;
  stripe_customer_id: string;
  subscription_status: string;
  current_period_end: string | null;
}

/** Auto-bootstrap schema on first request so fresh D1 databases work immediately. */
let schemaReady = false;
export async function ensureSchema(db: D1Database) {
  if (schemaReady) return;
  await db.batch([
    db.prepare(`CREATE TABLE IF NOT EXISTS users (id TEXT PRIMARY KEY, email TEXT NOT NULL UNIQUE COLLATE NOCASE, name TEXT NOT NULL DEFAULT '', password_hash TEXT NOT NULL, salt TEXT NOT NULL, created_at TEXT NOT NULL)`),
    db.prepare(`CREATE TABLE IF NOT EXISTS sessions (token_hash TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE, expires_at TEXT NOT NULL, created_at TEXT NOT NULL)`),
    db.prepare(`CREATE TABLE IF NOT EXISTS farms (user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE, name TEXT NOT NULL DEFAULT 'My Farm', owner TEXT NOT NULL DEFAULT '', lat REAL NOT NULL DEFAULT -28.6955, lng REAL NOT NULL DEFAULT 153.3352, address TEXT NOT NULL DEFAULT '', climate TEXT NOT NULL DEFAULT 'subtropical', area_ha REAL NOT NULL DEFAULT 2, currency TEXT NOT NULL DEFAULT 'AUD', elevation REAL, onboarded INTEGER NOT NULL DEFAULT 1, updated_at TEXT NOT NULL)`),
    db.prepare(`CREATE TABLE IF NOT EXISTS farm_items (user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE, collection TEXT NOT NULL, id TEXT NOT NULL, sort_idx INTEGER NOT NULL DEFAULT 0, data_json TEXT NOT NULL, updated_at TEXT NOT NULL, PRIMARY KEY (user_id, collection, id))`),
    db.prepare(`CREATE TABLE IF NOT EXISTS password_resets (token_hash TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE, expires_at TEXT NOT NULL, used_at TEXT, created_at TEXT NOT NULL)`),
    db.prepare(
      `CREATE TABLE IF NOT EXISTS landowner_profiles (
        user_id TEXT PRIMARY KEY,
        first_name TEXT NOT NULL DEFAULT '',
        email_verified_at TEXT,
        onboarding_completed_at TEXT,
        address TEXT NOT NULL DEFAULT '',
        lat REAL,
        lng REAL,
        lot_dp TEXT NOT NULL DEFAULT '',
        boundary_rings_json TEXT NOT NULL DEFAULT '[]',
        mapped_creeks_json TEXT NOT NULL DEFAULT '[]',
        area_ha REAL NOT NULL DEFAULT 0,
        distance_big_scrub_km REAL,
        access_tier TEXT NOT NULL DEFAULT 'trial',
        trial_starts_at TEXT,
        trial_ends_at TEXT,
        stripe_customer_id TEXT NOT NULL DEFAULT '',
        stripe_subscription_id TEXT NOT NULL DEFAULT '',
        subscription_status TEXT NOT NULL DEFAULT 'none',
        current_period_end TEXT,
        admin_note TEXT NOT NULL DEFAULT '',
        updated_at TEXT NOT NULL,
        created_at TEXT NOT NULL
      )`,
    ),
    db.prepare(
      `CREATE TABLE IF NOT EXISTS auth_rate_limits (
        bucket_key TEXT PRIMARY KEY,
        attempts INTEGER NOT NULL DEFAULT 0,
        reset_at INTEGER NOT NULL
      )`,
    ),
  ]);
  schemaReady = true;
}

export function clientIp(request: Request): string {
  return (
    request.headers.get("CF-Connecting-IP") ||
    request.headers.get("X-Forwarded-For")?.split(",")[0]?.trim() ||
    "unknown"
  );
}

export async function checkPersistentRateLimit(
  db: D1Database,
  bucketKey: string,
  maxAttempts: number,
  windowMs: number,
): Promise<{ allowed: boolean; retryAfterSec: number }> {
  const now = Date.now();
  const row = await db
    .prepare("SELECT attempts, reset_at FROM auth_rate_limits WHERE bucket_key = ?")
    .bind(bucketKey)
    .first<{ attempts: number; reset_at: number }>();

  if (!row || row.reset_at <= now) {
    await db
      .prepare(
        `INSERT INTO auth_rate_limits (bucket_key, attempts, reset_at) VALUES (?, 1, ?)
         ON CONFLICT(bucket_key) DO UPDATE SET attempts = 1, reset_at = excluded.reset_at`,
      )
      .bind(bucketKey, now + windowMs)
      .run();
    return { allowed: true, retryAfterSec: 0 };
  }

  if (row.attempts >= maxAttempts) {
    return { allowed: false, retryAfterSec: Math.max(1, Math.ceil((row.reset_at - now) / 1000)) };
  }

  await db.prepare("UPDATE auth_rate_limits SET attempts = attempts + 1 WHERE bucket_key = ?").bind(bucketKey).run();
  return { allowed: true, retryAfterSec: 0 };
}

export async function getUserEntitlement(db: D1Database, userId: string, _name = ""): Promise<UserEntitlement> {
  await ensureSchema(db);
  const p = await db
    .prepare(
      `SELECT user_id, first_name, email_verified_at, onboarding_completed_at, distance_big_scrub_km,
              access_tier, trial_ends_at, stripe_customer_id, subscription_status, current_period_end
       FROM landowner_profiles WHERE user_id = ?`,
    )
    .bind(userId)
    .first<LandownerProfileRow>();

  if (!p) {
    return {
      allowed: false,
      tier: "trial",
      label: "Complete Setup at fieldtoforestfarm.com.au",
      emailVerified: false,
      onboardingComplete: false,
      isBigScrubFree: false,
      distanceKm: null,
      trialDaysLeft: null,
      trialEndsAt: null,
      subscriptionStatus: "none",
      currentPeriodEnd: null,
      canManageBilling: false,
    };
  }

  const emailVerified = Boolean(p.email_verified_at);
  const onboardingComplete = Boolean(p.onboarding_completed_at);
  const distanceKm = typeof p.distance_big_scrub_km === "number" ? Number(p.distance_big_scrub_km.toFixed(1)) : null;
  const canManageBilling = Boolean(p.stripe_customer_id);

  if (p.access_tier === "big_scrub_free" || p.access_tier === "grandfathered_free" || p.access_tier === "admin_override") {
    return {
      allowed: emailVerified && onboardingComplete,
      tier: p.access_tier,
      label:
        p.access_tier === "big_scrub_free"
          ? "Northern Rivers NSW · Free Access"
          : p.access_tier === "grandfathered_free"
            ? "Founding Member · Free Access"
            : "Complimentary Access",
      emailVerified,
      onboardingComplete,
      isBigScrubFree: p.access_tier === "big_scrub_free",
      distanceKm,
      trialDaysLeft: null,
      trialEndsAt: null,
      subscriptionStatus: p.subscription_status || "none",
      currentPeriodEnd: p.current_period_end,
      canManageBilling,
    };
  }

  if (p.access_tier === "active_sub" || p.subscription_status === "active" || p.subscription_status === "trialing_paid") {
    return {
      allowed: emailVerified && onboardingComplete,
      tier: "active_sub",
      label: "Active Subscription ($20/mo)",
      emailVerified,
      onboardingComplete,
      isBigScrubFree: false,
      distanceKm,
      trialDaysLeft: null,
      trialEndsAt: p.trial_ends_at,
      subscriptionStatus: p.subscription_status || "active",
      currentPeriodEnd: p.current_period_end,
      canManageBilling: true,
    };
  }

  if (p.access_tier === "trial" && p.trial_ends_at) {
    const msLeft = new Date(p.trial_ends_at).getTime() - Date.now();
    if (msLeft > 0) {
      const daysLeft = Math.max(1, Math.ceil(msLeft / 86_400_000));
      return {
        allowed: emailVerified && onboardingComplete,
        tier: "trial",
        label: `Free Trial (${daysLeft}d left)`,
        emailVerified,
        onboardingComplete,
        isBigScrubFree: false,
        distanceKm,
        trialDaysLeft: daysLeft,
        trialEndsAt: p.trial_ends_at,
        subscriptionStatus: p.subscription_status || "trialing",
        currentPeriodEnd: p.current_period_end,
        canManageBilling,
      };
    }
  }

  return {
    allowed: false,
    tier: "expired",
    label: "Trial Ended · Subscribe ($20/mo)",
    emailVerified,
    onboardingComplete,
    isBigScrubFree: false,
    distanceKm,
    trialDaysLeft: 0,
    trialEndsAt: p.trial_ends_at,
    subscriptionStatus: p.subscription_status || "none",
    currentPeriodEnd: p.current_period_end,
    canManageBilling,
  };
}

export function extractSessionToken(request: Request): string {
  const cookieToken = extractCookie(request.headers.get("cookie"), SHARED_LANDOWNER_COOKIE);
  if (cookieToken) return cookieToken;
  const auth = request.headers.get("Authorization") ?? "";
  if (auth.startsWith("Bearer ")) {
    const t = auth.slice(7).trim();
    if (t) return t;
  }
  return "";
}

export function extractAllSessionTokens(request: Request): string[] {
  const tokens = new Set<string>();
  const cookieToken = extractCookie(request.headers.get("cookie"), SHARED_LANDOWNER_COOKIE);
  if (cookieToken) tokens.add(cookieToken);
  const auth = request.headers.get("Authorization") ?? "";
  if (auth.startsWith("Bearer ")) {
    const t = auth.slice(7).trim();
    if (t) tokens.add(t);
  }
  return Array.from(tokens);
}

export async function getAuthUser(ctx: PagesContext): Promise<{ id: string; email: string; name: string; token?: string } | null> {
  const db = ctx.env.DB;
  if (!db) return null;
  await ensureSchema(db);
  const token = extractSessionToken(ctx.request);
  if (!token) return null;
  const tokenHash = await sha256Hex(token);
  const row = await db
    .prepare(
      `SELECT u.id, u.email, u.name, s.expires_at
       FROM sessions s JOIN users u ON u.id = s.user_id
       WHERE s.token_hash = ?`,
    )
    .bind(tokenHash)
    .first<{ id: string; email: string; name: string; expires_at: string }>();
  if (!row || row.expires_at < new Date().toISOString()) return null;
  return { id: row.id, email: row.email, name: row.name, token };
}
