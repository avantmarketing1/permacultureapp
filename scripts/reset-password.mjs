#!/usr/bin/env node
/**
 * Owner CLI helper to immediately reset a Canopy user's password in Cloudflare D1.
 * Usage:
 *   node scripts/reset-password.mjs <email> <new-password> [--local]
 */
import crypto from "node:crypto";
import { execFileSync } from "node:child_process";

const args = process.argv.slice(2);
const isLocal = args.includes("--local");
const positional = args.filter((a) => !a.startsWith("--"));
const [emailArg, newPassword] = positional;

if (!emailArg || !newPassword) {
  console.error("Usage: node scripts/reset-password.mjs <email> <new-password> [--local]");
  process.exit(1);
}
if (newPassword.length < 6) {
  console.error("Error: password must be at least 6 characters.");
  process.exit(1);
}

const email = emailArg.trim().toLowerCase();
const salt = crypto.randomBytes(16).toString("hex");
// Must match functions/api/_utils.ts: PBKDF2-SHA256, 100,000 iterations, salt encoded as UTF-8 hex string, 256-bit key
const hash = crypto.pbkdf2Sync(newPassword, salt, 100_000, 32, "sha256").toString("hex");

const esc = (s) => s.replace(/'/g, "''");
const sql = `UPDATE users SET password_hash = '${esc(hash)}', salt = '${esc(salt)}' WHERE lower(email) = '${esc(email)}'; DELETE FROM sessions WHERE user_id IN (SELECT id FROM users WHERE lower(email) = '${esc(email)}');`;

const targetFlag = isLocal ? "--local" : "--remote";
console.log(`Resetting password for ${email} on canopy-db (${targetFlag})...`);

const cmd = process.platform === "win32" ? "npx.cmd" : "npx";
execFileSync(cmd, ["wrangler", "d1", "execute", "canopy-db", targetFlag, "--command", sql], {
  stdio: "inherit",
});
console.log("Done! You can now sign in with your new password at https://fieldtoforestfarm.com.au/permaculture/app");
