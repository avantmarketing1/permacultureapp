# Canopy — Permaculture SaaS (Cloudflare Pages + D1 SQL)

**Canopy** is a zero-cost multi-tenant SaaS app for designing and running a permaculture farm:
- **Frontend**: Static Next.js export (`output: "export"` → `out/`) hosted for **$0** on **Cloudflare Pages** (unlimited static bandwidth).
- **Database**: **Cloudflare D1 (SQLite on the edge)** via **Cloudflare Pages Functions** (`functions/api/*`) + instant offline **IndexedDB** cache in the browser.
- **AI Advisor**: Runs 100% client-side in the user's browser with their own **Google Gemini API key** (plus a built-in offline permaculture engine when no key is set).

---

## 1. Local Development

```bash
pnpm dev
```
Open [http://localhost:3000](http://localhost:3000).

---

## 2. Deploy to Cloudflare Pages + D1 SQL ($0/month)

### Step 1 — Create the Cloudflare D1 SQL Database
```bash
npx wrangler login
npx wrangler d1 create canopy-db
```
Copy the `database_id` printed in the terminal and paste it into [`wrangler.toml`](./wrangler.toml).

### Step 2 — Apply the SQL Schema (`schema.sql`)
```bash
pnpm cf:db:remote
```
*(Note: the Pages Functions also auto-create the SQL tables on first request if they don't exist yet.)*

### Step 3 — Build & Deploy
Either connect your GitHub repo in the **Cloudflare Dashboard → Workers & Pages → Create Pages** (Build command: `pnpm build`, Output directory: `out`, and bind `DB` → `canopy-db` under **Settings → Bindings**), or deploy directly from your terminal:
```bash
pnpm cf:deploy
```
