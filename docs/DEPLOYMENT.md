# KinKeep Continuous Development, Staging & Production Deployment Guide

This guide documents how **KinKeep** is developed locally, tested collaboratively on **Staging**, and promoted safely to **Production** without interrupting ongoing feature development or risking family data.

---

## 1. Three Isolated Environments

| Environment | Git Branch | Frontend Host | Backend Host | Database | Object Storage | Payment Mode |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **Local Development** | `feature/*` | `http://localhost:3000` | `http://localhost:8000` | Local PostgreSQL (`kinkeep_db`) or SQLite fallback | Local disk (`backend/media/`) | Sandbox (`PAYMENT_SANDBOX_MODE=True`) |
| **Shared Staging** | `staging` | Vercel Preview / Branch URL (`staging`) | Render Web Service (`kinkeep-api-staging`) | Neon Postgres Project #1 (`kinkeep_staging`) | Cloudflare R2 / S3 (`kinkeep-staging`) | Chapa Sandbox (`PAYMENT_SANDBOX_MODE=True`) |
| **Live Production** | `main` | Vercel Production URL | Render Web Service (`kinkeep-api-production`) | Neon Postgres Project #2 (`kinkeep_production`) | Cloudflare R2 / S3 (`kinkeep-production`) | Live Gateways (`PAYMENT_SANDBOX_MODE=False`) |

**Strict Isolation Rule**: Never share `DATABASE_URL`, `SECRET_KEY`, storage buckets, OAuth callback secrets, or payment secrets between Staging and Production. Never run tests or destructive resets against Production.

---

## 2. System Architecture & Hosting Stack

```
Browser (HTTPS)
   │
   ▼
Vercel (Next.js App Router)
   │  All browser /api/* requests route same-origin via:
   │  frontend/src/app/api/[...path]/route.ts  ──▶ INTERNAL_BACKEND_URL
   ▼
Render (Gunicorn + Django REST Framework + WhiteNoise)
   ├──▶ Neon Managed PostgreSQL (sslmode=require, separate Staging & Prod DBs)
   └──▶ S3-Compatible Object Storage (Cloudflare R2 / Supabase S3 via boto3)
```

### Hosting Cost Breakdown (University Project Tier)
- **Vercel Hobby (`$0/mo`)**: Automatic `staging` preview deployments & `main` production deployments, 100 GB bandwidth/mo, HTTPS.
- **Neon PostgreSQL Free (`$0/mo`)**: 2 separate non-expiring projects (Staging + Production), 1 GB storage each, 100 CU-hours/mo, scales to zero when idle.
- **Cloudflare R2 Free (`$0/mo`)**: 10 GB/mo free storage, zero egress bandwidth fees (`$0/GB`), S3 API compatible (`boto3`). *(Alternative without card verification: Supabase Storage Free at 1 GB / 50 MB max upload).*
- **Render Free Web Services (`$0/mo`)**: 512 MB RAM, auto HTTPS, `/api/v1/health/` check. Sleeps after 15 minutes of inactivity (~30–50s wakeup). Upgrade Production only to **Render Starter (`$7/mo`)** when eliminating cold starts for live users.
- **Resend Free (`$0/mo`)**: 3,000 transactional emails/month over HTTPS (`RESEND_API_KEY`).

---

## 3. Git Collaboration & Continuous Deployment Workflow

### Branch Structure
- `main`: Protected production-ready branch.
- `staging`: Shared integration & QA testing branch.
- `feature/<developer>-<topic>`: Individual work (e.g., `feature/kal-superadmin-metrics`, `feature/friend-heritage-timeline`).

### Day-to-Day Workflow for Both Developers
1. **Start new work locally**:
   ```bash
   git checkout staging
   git pull origin staging
   git checkout -b feature/your-feature-name
   ```
2. **Develop & test locally** against your local database (see Section 5).
3. **Push your feature branch & open a Pull Request to `staging`**:
   ```bash
   git push -u origin feature/your-feature-name
   ```
   GitHub Actions ([ci.yml](file:///H:/KInKeep/Family-System/.github/workflows/ci.yml)) automatically runs:
   - Django `check`, `makemigrations --check --dry-run`, `migrate`, and `python manage.py test apps`
   - Frontend `npx tsc --noEmit` and `npm run build`
   If any check fails, merging is blocked.
4. **Test together on Staging**:
   Merging into `staging` runs [deploy-staging.yml](file:///H:/KInKeep/Family-System/.github/workflows/deploy-staging.yml), deploys to Vercel Staging + Render Staging, runs `python manage.py migrate --noinput`, and verifies `/api/v1/health/`. Both developers test on the live staging URL.
5. **Promote approved releases to Production**:
   Once both developers verify Staging, open a Pull Request from `staging` -> `main`. Merging to `main` requires CI checks + optional GitHub `production` environment approval ([deploy-production.yml](file:///H:/KInKeep/Family-System/.github/workflows/deploy-production.yml)).

---

## 4. Environment Variables Reference

Copy [backend/.env](file:///H:/KInKeep/Family-System/.env.example) and [frontend/.env.example](file:///H:/KInKeep/Family-System/frontend/.env.example). **Never commit real credentials.**

### Backend Variables (Render Environment Groups)
| Variable | Local | Staging (`kinkeep-api-staging`) | Production (`kinkeep-api-production`) |
| :--- | :--- | :--- | :--- |
| `ENVIRONMENT` | `development` | `staging` | `production` |
| `DJANGO_SETTINGS_MODULE` | `config.settings.local` | `config.settings.production` | `config.settings.production` |
| `DEBUG` | `True` | `False` | `False` |
| `SECRET_KEY` | dev key | unique 64-char random key | different 64-char random key |
| `DATABASE_URL` | optional (`DB_*` locally) | Neon Staging URL (`?sslmode=require`) | Neon Production URL (`?sslmode=require`) |
| `DB_SSL_REQUIRE` | `False` | `True` | `True` |
| `ALLOWED_HOSTS` | `localhost,127.0.0.1` | `kinkeep-api-staging.onrender.com` | `api.your-domain.com,kinkeep-api-production.onrender.com` |
| `FRONTEND_URL` | `http://localhost:3000` | `https://your-staging-vercel-url.vercel.app` | `https://your-prod-domain.vercel.app` |
| `BACKEND_URL` | `http://localhost:8000` | `https://kinkeep-api-staging.onrender.com` | `https://kinkeep-api-production.onrender.com` |
| `CORS_ALLOWED_ORIGINS` | `http://localhost:3000` | `https://your-staging-vercel-url.vercel.app` | `https://your-prod-domain.vercel.app` |
| `CSRF_TRUSTED_ORIGINS` | `http://localhost:3000` | `https://your-staging-vercel-url.vercel.app` | `https://your-prod-domain.vercel.app` |
| `STORAGE_BACKEND` | `local` | `s3` | `s3` |
| `S3_ENDPOINT_URL` | blank | Cloudflare R2 / S3 endpoint | Cloudflare R2 / S3 endpoint |
| `S3_BUCKET_NAME` | `kinkeep-private-media` | `kinkeep-staging` | `kinkeep-production` |
| `S3_ACCESS_KEY_ID` | blank | Staging bucket key | Production bucket key |
| `S3_SECRET_ACCESS_KEY` | blank | Staging bucket secret | Production bucket secret |
| `S3_REGION_NAME` | `auto` | `auto` | `auto` |
| `PAYMENT_SANDBOX_MODE` | `True` | `True` | `False` |
| `CHAPA_SECRET_KEY` | `CHASECK_TEST-...` | `CHASECK_TEST-...` | `CHASECK-...` (Live) |
| `CHAPA_WEBHOOK_SECRET` | dev secret | Staging webhook secret | Live webhook secret |
| `RESEND_API_KEY` | optional | Resend Staging/Dev key | Resend Production key |
| `GOOGLE_OAUTH_CLIENT_ID` | dev OAuth client | Staging OAuth client | Production OAuth client |
| `GOOGLE_OAUTH_CLIENT_SECRET` | dev OAuth secret | Staging OAuth secret | Production OAuth secret |
| `GOOGLE_OAUTH_REDIRECT_URI` | `http://localhost:3000/auth/google/callback` | `https://<staging>/auth/google/callback` | `https://<prod>/auth/google/callback` |

### Frontend Variables (Vercel Project Settings -> Environment Variables)
Set **Scoped to `Preview` (`staging`)** and **Scoped to `Production` (`main`)**:
- `INTERNAL_BACKEND_URL`: `https://<your-staging-or-prod-render-service>.onrender.com`
- `NEXT_PUBLIC_BACKEND_URL`: `https://<your-staging-or-prod-render-service>.onrender.com`

---

## 5. Local Development Setup

```powershell
# 1. Start PostgreSQL locally (or docker-compose up -d postgres)
# 2. Configure .env from .env.example
cd H:\KInKeep\Family-System\backend
pip install -r requirements.txt
python manage.py migrate
python manage.py runserver 0.0.0.0:8000

# 3. Frontend (in a second terminal)
cd H:\KInKeep\Family-System\frontend
npm install
npm run dev
```

---

## 6. Persistent Cloud Storage Setup (Cloudflare R2 / Supabase S3)

All 5 file upload flows (Family Media Vault, Memories & Event QR Uploads, Event Covers, Person Tree Photos, User Profile Avatars) store objects through `apps/media_storage/object_store.py`.
1. Create **two separate buckets**: `kinkeep-staging` and `kinkeep-production` (keep both buckets **private** — KinKeep serves files through authenticated/token-scoped Django `/api/v1/...` routes so tenant isolation stays enforced).
2. Generate separate API keys (Read & Write) for each bucket and set `STORAGE_BACKEND=s3`, `S3_ENDPOINT_URL`, `S3_BUCKET_NAME`, `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY`, `S3_REGION_NAME=auto`.
3. **Migrating existing local files** (if needed before switching a server from local disk to S3):
   ```bash
   cd backend
   python manage.py migrate_local_media_to_s3           # Preview (dry run)
   python manage.py migrate_local_media_to_s3 --apply   # Upload & update storage_bucket
   ```

---

## 7. Staging Deployment Steps (One-Time Setup)

1. **Neon Database**: Create a Neon project named `kinkeep-staging` -> copy its pooled `DATABASE_URL` (`?sslmode=require`).
2. **Cloudflare R2 Bucket**: Create private bucket `kinkeep-staging` + API token.
3. **Render Web Service**: Connect GitHub repo (`kalkidan1919/Family-System`), branch `staging`, Root Directory `backend`, Build Command `./build.sh`, Start Command `gunicorn config.wsgi:application --bind 0.0.0.0:$PORT --workers 2 --threads 2 --timeout 120`, Health Check Path `/api/v1/health/`. Paste Staging env vars.
4. **Vercel Project**: Import GitHub repo, Root Directory `frontend`, set `INTERNAL_BACKEND_URL` & `NEXT_PUBLIC_BACKEND_URL` for Preview (`staging`) pointing to the Render Staging URL.
5. **GitHub Actions**: Add `RENDER_STAGING_DEPLOY_HOOK_URL` (Secret) and `STAGING_BACKEND_HEALTH_URL` (`https://<render-staging>/api/v1/health/`, Variable) in GitHub Repository Settings -> Environments -> `staging`.
6. **Seed Initial Staging Super Admin & Plans**: Run once in Render Staging Shell:
   ```bash
   python manage.py createsuperuser
   ```
   *(Never seed fake data into Production.)*

---

## 8. Database Migration, Backup & Restoration Procedure

### Safe Migrations
- `backend/build.sh` runs `python manage.py migrate --noinput` automatically during deploy (never `flush`, `reset_db`, or `makemigrations` on a server).
- Always generate and commit migrations locally, verify them on **Staging** first, and avoid destructive column drops in a single deploy (deprecate first, remove in a later release).

### Manual & Automated Backups
- **Neon Backups**: Enable Neon's built-in point-in-time restore history on the Production project.
- **Pre-Migration Logical Backup (`pg_dump`)**:
  ```bash
  pg_dump "$PRODUCTION_DATABASE_URL" -Fc -f kinkeep_prod_backup_$(date +%Y%m%d_%H%M).dump
  ```
- **Restoration**:
  1. Never overwrite live tables directly while traffic is active — restore into a fresh database or Neon branch first:
     ```bash
     pg_restore --no-owner --no-acl -d "$NEW_DATABASE_URL" kinkeep_prod_backup_YYYYMMDD_HHMM.dump
     ```
  2. Verify row counts and health (`/api/v1/health/`), then swap `DATABASE_URL` in Render.

---

## 9. Production Promotion Checklist & Rollback Procedure

### Pre-Production Checklist
1. All Staging tests pass (Family Workspace + Super Admin + Migrations + File Uploads + Payment Sandbox).
2. GitHub CI ([ci.yml](file:///H:/KInKeep/Family-System/.github/workflows/ci.yml)) passes cleanly on the `staging -> main` PR.
3. Database backup taken (`pg_dump` or Neon branch snapshot) if migrations change schema.
4. Production secrets double-checked (`DEBUG=False`, `PAYMENT_SANDBOX_MODE=False`, live keys, separate R2 bucket & Neon DB).
5. Post-deploy verify: frontend loads (`/`), `/api/v1/health/` returns `{"status": "healthy"}`, auth login works, upload/download works, Super Admin dashboard works.

### Safe Rollback Procedure
- **Frontend (Vercel)**: In Vercel Dashboard -> Deployments -> select the previous healthy Production deployment -> **Promote to Production** (instantaneous, zero data loss).
- **Backend (Render)**: In Render Dashboard -> `kinkeep-api-production` -> Events/Deploys -> **Rollback to previous deploy**.
- **Important Database Rule**: Code rollbacks do **not** reverse applied Django migrations. If an incompatible migration was applied, either deploy a forward-compatible fix or restore the pre-migration database snapshot into a new Neon branch/database without deleting user data.

---

## 10. Deploying Future Features

To add any new UI page, Super Admin view, API endpoint, translation, or DB model later:
1. Branch from `staging`: `git checkout -b feature/<name>`.
2. Add code + any Django migration (`python manage.py makemigrations`) + unit tests.
3. Open PR to `staging` -> CI validates -> auto-deploys to Staging -> both developers test online.
4. Open PR from `staging` to `main` -> CI validates -> Production deploys with zero infrastructure reconfiguration.
