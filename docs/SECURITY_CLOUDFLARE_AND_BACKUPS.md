# KinKeep Security Architecture: Cloudflare, Origin Protection & Disaster Recovery

This document covers the external infrastructure hardening required outside the Git repository for **KinKeep** (Next.js on Vercel + Django REST Framework on Render + Neon PostgreSQL + Cloudflare R2 / S3 object storage).

> **Important:** None of the steps below modify live DNS, paid plans, or production credentials automatically. Review and apply them intentionally.

---

## 1. Current Hosting Topology & Cloudflare Compatibility

- **Without a custom domain (`*.vercel.app` and `*.onrender.com`):**
  Vercel and Render already terminate TLS on `*.vercel.app` and `*.onrender.com`, which are managed domains owned by Vercel and Render. You **cannot** attach your own Cloudflare proxy DNS zone directly to `.vercel.app` or `.onrender.com`.
- **With a custom domain (recommended for production, e.g. `kinkeep.org` and `api.kinkeep.org`):**
  You can route both frontend and backend traffic through **Cloudflare** (Free plan includes DDoS protection, Universal SSL, basic WAF, and Custom Rate Limiting rules).

---

## 2. Cloudflare Configuration (When Using a Custom Domain)

1. **Add your domain to Cloudflare** (`kinkeep.org`) and update your registrar's nameservers (requires your explicit DNS cutover).
2. **DNS Records (Proxied / Orange Cloud ON):**
   - `A` or `CNAME` `@` -> Vercel custom domain target (`cname.vercel-dns.com`) — **Proxied** (for Next.js) OR DNS-only during initial Vercel cert issuance, then Proxied with Full (Strict).
   - `CNAME` `api` -> your Render custom domain target (`kinkeep-api.onrender.com`) — **Proxied**.
3. **SSL/TLS Mode:**
   - Set **SSL/TLS -> Overview -> Full (Strict)** so Cloudflare validates Render/Vercel certificates end-to-end.
   - Enable **Always Use HTTPS**, **Minimum TLS Version: TLS 1.2**, and **Automatic HTTPS Rewrites**.
4. **Origin Protection (Preventing Direct Render/Origin Bypass):**
   - On Render, restrict traffic or configure a shared origin verification header (e.g. Cloudflare Transform Rule adding `X-Origin-Verify` checked at reverse proxy/middleware) only after DNS cutover so attackers cannot bypass Cloudflare WAF by hitting `*.onrender.com` directly.
5. **Cloudflare WAF & Rate Limiting Rules (Free Tier):**
   - Enable **Cloudflare Managed Free Ruleset** + **Bot Fight Mode** (verify first that `checkout.chapa.co` webhooks and `accounts.google.com` callbacks are not challenged by Bot Fight Mode).
   - **Rule 1 (Auth Brute-Force):** `URI Path matches /api/v1/auth/login` or `/api/v1/auth/password/reset` -> **10 requests / 1 minute per IP** -> Managed Challenge / Block.
   - **Rule 2 (Webhook Allowlist / Bypass Bot Challenge):** `URI Path starts with /api/v1/payments/webhook` -> Skip Bot Fight Mode so Chapa server-to-server callbacks are never blocked.
   - **Rule 3 (Guest QR Upload Burst Limit):** `URI Path starts with /api/v1/guest-uploads` -> **30 requests / 1 minute per IP**.
6. **Monitoring:**
   - Review **Cloudflare -> Security -> Events** weekly for blocked SQLi/XSS probes, credential-stuffing spikes, and unexpected geographies.

---

## 3. PostgreSQL (Neon) Least Privilege, Backups & Recovery

### 3.1 Least-Privilege Role Hygiene
- Never use the Neon root/console admin credential as the app's `DATABASE_URL` in production.
- Create a dedicated PostgreSQL application role (e.g. `kinkeep_app`) with `CONNECT`, `USAGE`, and `SELECT, INSERT, UPDATE, DELETE` on application tables, running migrations under a separate CI/migration role.
- Enforce `sslmode=require` (already required when `DATABASE_URL` points to Neon; never disable SSL verification).

### 3.2 Automated Backups & Retention
- **Neon Built-in Point-in-Time Recovery (PITR):** Neon stores branch history/WAL snapshots (retention window depends on Neon tier: 24h on Free, 7–30 days on Launch/Scale).
- **Independent Encrypted Off-Site Logical Backups (Recommended):**
  Run a scheduled encrypted `pg_dump` job (e.g., daily cron in a private CI runner or admin workstation) storing `.dump.gpg` archives in an isolated private backup bucket with **30-day daily + 12-month monthly retention**:
  ```bash
  pg_dump "$DATABASE_URL" --format=custom --no-owner --no-acl -f kinkeep_$(date +%F).dump
  ```
- **Restrict Backup Access:** Encrypt backups at rest (`SSE` + client-side GPG passphrase stored offline in a password manager), and restrict IAM credentials to write-only (`PutObject`) from backup runners while keeping restore (`GetObject`) restricted to Root Super Admin break-glass credentials.

### 3.3 Database Restoration Drill (Run Quarterly — Never Run on Live DB Unchecked)
1. Provision an isolated Neon branch or local PostgreSQL database (`kinkeep_restore_test`).
2. Restore the latest backup:
   ```bash
   pg_restore --clean --if-exists --no-owner --no-acl -d "$RESTORE_TEST_DATABASE_URL" kinkeep_YYYY-MM-DD.dump
   ```
3. Verify schema & row counts (`django_migrations`, `accounts_user`, `families_family`, `genealogy_person`, `memories_memory`, `payments_paymenttransaction`).
4. Run `python manage.py check` against the restored test database and record the drill outcome.

---

## 4. Cloudflare R2 / S3 Media Storage Security & Backups

### 4.1 Bucket & Credential Isolation
- Keep the R2/S3 media bucket **completely private** (no public bucket listing, no `public-read` ACL, and no public `r2.dev` domain enabled).
- All KinKeep private family media (member portraits, family covers, event covers, memories, heritage audio, verification IDs) is served through **authenticated or HMAC-signed short-lived KinKeep API URLs** (`TimestampSigner`, 2-hour expiry).
- Use scoped R2 API tokens with **Object Read & Write** limited strictly to the single KinKeep bucket (separate buckets and tokens for `staging` vs `production`).

### 4.2 Versioning, Lifecycle & Media Restoration Test
1. Enable **Object Versioning** (or R2 bucket lifecycle / rclone sync) to a secondary private backup bucket (`kinkeep-media-backup`) daily:
   ```bash
   rclone sync r2:kinkeep-production r2:kinkeep-media-backup --transfers=8 --fast-list
   ```
2. Configure **Object Lock / Soft-Delete retention (30 days)** on `kinkeep-media-backup` to protect against ransomware or accidental bucket wipes.
3. **Media Restoration Verification:** Periodically copy a sample `family/<uuid>/...` prefix into a staging test bucket and confirm `MediaFileServeView` / `PersonPhotoServeView` renders the file after a signed request.

---

## 5. Secrets Management & Incident Response Checklist

- Never commit `.env`, API keys, database URLs, or webhook secrets to Git.
- Rotate any credential immediately if it was ever pasted in chat, logs, or screenshots:
  1. `SECRET_KEY` (Django signing key — invalidates active sessions safely)
  2. `DATABASE_URL` password in Neon
  3. `CHAPA_SECRET_KEY` and `CHAPA_WEBHOOK_SECRET` (keep `CHASECK_TEST-` strictly separated from `CHASECK_LIVE-`)
  4. `BREVO_API_KEY`
  5. `S3_ACCESS_KEY_ID` / `S3_SECRET_ACCESS_KEY`
  6. `GOOGLE_OAUTH_CLIENT_SECRET`
