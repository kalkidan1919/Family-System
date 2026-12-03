# KinKeep — Collaborator & AI Assistant Handoff Guide

Welcome to the **KinKeep** (`Family-System`) repository. Read this entire guide before making code changes, setting up the database, or pushing to GitHub.

---

## 1. Git & GitHub Workflow (Prevent Merge Conflicts)

Both collaborators and their AI assistants must follow this workflow on every task:

1. **Always start from the latest GitHub `main` branch**:
   ```bash
   git fetch origin
   git checkout main
   git pull --rebase origin main
   ```
2. **Work cleanly**:
   - Create a short-lived feature branch if working in parallel (`git checkout -b feat/<short-topic>`), or keep `main` pulled right before starting and right before pushing.
   - Before pushing any commit:
     ```bash
     git fetch origin
     git pull --rebase origin main
     ```
3. **Never commit secrets or local state**:
   - `.env`, `db.sqlite3`, `*.dump`, `*.sql`, `node_modules/`, `.next/`, and `media/` are ignored by `.gitignore`.
   - Never hardcode SMTP passwords, Google OAuth secrets, Django `SECRET_KEY`, or database credentials in code or documentation.

---

## 2. Current Verified System State (`main`)

The following flows are implemented and verified with backend unit/API tests (`python manage.py test apps` — 77 tests) and frontend Next.js build (`npm run build`):

- **Authentication (`apps/accounts`)**:
  - Real SMTP email verification (10-minute code + resend) during registration (`/register`, `/verify-email`).
  - Real SMTP password reset email (`/forgot-password`, `/reset-password`).
  - Google OAuth 2.0 login and registration (`/api/v1/auth/google/url`, `/api/v1/auth/google/callback`, frontend `/auth/google/callback`).
  - `JWTAuthentication` sets `authenticate_header` (`Bearer realm="api"`) so unauthenticated API requests return `401 UNAUTHORIZED` instead of `403 FORBIDDEN`.
  - Legal pages available at `/terms` and `/privacy`.
- **Families & Invitations (`apps/families`)**:
  - Dynamic family spaces (`/families`, `/families/new`, `/families/join`), profile (`/profile`), and member management (`/[familySlug]/members`, `/[familySlug]/members/invite`).
  - Family member invitation accepts both `FAMILY_*` roles and frontend aliases (`ADMIN`, `EDITOR`, `CONTRIBUTOR`, `MEMBER`, `VIEWER`), sends real SMTP invitation emails with links to `${FRONTEND_URL}/invitations/<token>`, rolls back atomically on SMTP failure (`503 EMAIL_DELIVERY_FAILED`), and supports listing pending invitations, resending, and revoking.
  - Public invitation preview and authenticated accept/decline routes are mounted cleanly at `/api/v1/invitations/<token>`, `/api/v1/invitations/<token>/accept`, and `/api/v1/invitations/<token>/decline`.
  - Login page (`/login?next=...`) preserves safe internal `?next=` redirects (such as `/invitations/<token>`).

### Important Constraints for AI Assistants
- Preserve existing UI layout, colors, typography, spacing, buttons, forms, and navigation unless explicitly asked to redesign them.
- Keep all authentication and email delivery real (SMTP + PostgreSQL + Google OAuth); do not reintroduce mock data, fake `"Selam Bekele"` placeholders, or simulated email-sending fallbacks.

---

## 3. Environment Configuration (`.env`)

Copy `.env.example` to `.env` in the repository root (`Family-System/.env`):

```bash
cp .env.example .env
```

Configure the required values inside `.env` (get shared dev credentials securely outside Git):

- **Core URLs**:
  - `FRONTEND_URL=http://localhost:3000`
  - `BACKEND_URL=http://localhost:8000`
  - `CORS_ALLOWED_ORIGINS=http://localhost:3000,http://127.0.0.1:3000`
  - `ALLOWED_HOSTS=localhost,127.0.0.1,web,api`
- **PostgreSQL 16**:
  - `USE_POSTGRES=True`
  - `DB_NAME=kinkeep_db`
  - `DB_USER=postgres` (or your configured PostgreSQL role, e.g. `kinkeep_admin`)
  - `DB_PASSWORD=<your-postgres-password>`
  - `DB_HOST=localhost`
  - `DB_PORT=5432`
- **Gmail SMTP (Real Email Delivery)**:
  - `EMAIL_BACKEND=django.core.mail.backends.smtp.EmailBackend`
  - `EMAIL_HOST=smtp.gmail.com`
  - `EMAIL_PORT=587`
  - `EMAIL_USE_TLS=True`
  - `EMAIL_USE_SSL=False`
  - `EMAIL_HOST_USER=<gmail-address>`
  - `EMAIL_HOST_PASSWORD=<16-char-gmail-app-password>`
  - `DEFAULT_FROM_EMAIL=KinKeep <<gmail-address>>`
- **Google OAuth 2.0**:
  - `GOOGLE_OAUTH_CLIENT_ID=<client-id>`
  - `GOOGLE_OAUTH_CLIENT_SECRET=<client-secret>`
  - `GOOGLE_OAUTH_REDIRECT_URI=http://localhost:3000/auth/google/callback`

> Also ensure the Next.js frontend knows the backend URL if not using default `http://localhost:8000` via `NEXT_PUBLIC_BACKEND_URL=http://localhost:8000`.

---

## 4. Database Setup Guide (PostgreSQL 16 on Collaborator PC)

Instructions for the collaborator's AI assistant to set up and match the PostgreSQL database (`kinkeep_db`):

### Step 1: Ensure PostgreSQL 16 Is Running
Choose **one** of these options:
- **Option 1 (Native Windows PostgreSQL 16)**: Install PostgreSQL 16 with `psql` / `pg_restore` on port `5432`, and verify the Windows PostgreSQL service is running.
- **Option 2 (Docker Compose)**: From `Family-System/`, run:
  ```bash
  docker compose up -d
  ```

### Step 2: Create the Database `kinkeep_db`
Ensure a database named `kinkeep_db` exists and the user in `.env` (`DB_USER` / `DB_PASSWORD`) owns or has privileges on it:
```sql
CREATE DATABASE kinkeep_db;
```

### Step 3: Install Backend Dependencies & Verify Driver
From `Family-System/backend`:
```bash
python -m venv venv
# Windows PowerShell:
.\venv\Scripts\Activate.ps1
pip install -r requirements.txt
```
Confirm `psycopg[binary]` is installed so `backend/config/settings/local.py` selects `django.db.backends.postgresql` (not `sqlite3`). You can verify with:
```bash
python -c "import os, django; os.environ.setdefault('DJANGO_SETTINGS_MODULE', 'config.settings.local'); django.setup(); from django.conf import settings; print(settings.DATABASES['default']['ENGINE'], settings.DATABASES['default']['NAME'])"
```

### Step 4: Initialize Schema OR Restore Data Copy
- **Path A — Fresh Database Schema (Recommended for clean dev/testing)**:
  ```bash
  cd backend
  python manage.py migrate
  python manage.py check
  ```
- **Path B — Exact Copy of Existing Data from First PC**:
  *(Database dump files contain real user emails/tokens and must be shared privately, never committed to GitHub.)*
  1. **On PC 1 (export)**:
     ```bash
     pg_dump -U <DB_USER> -h localhost -p 5432 -Fc -f kinkeep_db.dump kinkeep_db
     ```
  2. **Transfer `kinkeep_db.dump` privately to PC 2**, create a fresh empty `kinkeep_db`, and **restore on PC 2**:
     ```bash
     pg_restore -U <DB_USER> -h localhost -p 5432 --no-owner --no-acl -d kinkeep_db kinkeep_db.dump
     ```
  3. **Verify migrations are in sync**:
     ```bash
     cd backend
     python manage.py migrate
     python manage.py showmigrations
     ```

---

## 5. Running the Full Stack Locally (Windows Notes)

### Backend (Django on port 8000)
```powershell
cd backend
python manage.py runserver 0.0.0.0:8000 --noreload
```
*(Using `--noreload` avoids orphaned child processes holding port `8000` on Windows when stopping the server.)*

### Frontend (Next.js on port 3000)
```powershell
cd frontend
npm install
npm run dev -- -H 0.0.0.0 -p 3000
```
- **Important Windows/Next.js Cache Note**: Passing `-H 0.0.0.0` ensures both `http://localhost:3000` and `http://127.0.0.1:3000` respond cleanly in Chrome/Brave. If you run `npm run build` while developing, **stop `next dev` first** and delete `frontend/.next` before restarting `next dev`, otherwise dev asset URLs may 404.

### Cross-PC Invitation Testing (Why `localhost:3000` Only Works on One PC)
`http://localhost:3000` always points to whichever computer clicks the link, so an invitation token created in PC 1's local database does not exist in PC 2's local database.

`frontend/next.config.mjs` already proxies `/api/:path*` to `http://127.0.0.1:8000/api/:path*` and `frontend/src/services/api.ts` defaults to same-origin requests in the browser. To let a friend on a separate PC accept invitations created on your PC:
- **Option 1 — Expose Port 3000 via a Tunnel (Fastest for testing)**:
  1. Run a tunnel on PC 1 (e.g. Cloudflare Tunnel `cloudflared tunnel --url http://localhost:3000`, ngrok `ngrok http 3000`, or VS Code Dev Tunnels).
  2. Set `FRONTEND_URL=<tunnel-https-url>`, add the tunnel domain to `ALLOWED_HOSTS`, and add `<tunnel-https-url>` to `CORS_ALLOWED_ORIGINS` in `.env`, then restart Django.
  3. Because Next.js proxies `/api/:path*` to Django, only **one** tunnel on port `3000` is needed for your friend to open the email link, register/sign in, and join your family.
- **Option 2 — Same Wi-Fi / LAN**:
  - Set `FRONTEND_URL=http://<PC1-LAN-IP>:3000` and allow `<PC1-LAN-IP>` in `ALLOWED_HOSTS` / `CORS_ALLOWED_ORIGINS` so both PCs share PC 1's server on the same network.
- **Option 3 — Shared Cloud PostgreSQL + Staging Host**:
  - Connect both environments (or a deployed staging instance) to a shared managed PostgreSQL database (such as Neon, Supabase, or Render PostgreSQL) and set `FRONTEND_URL` to the deployed frontend URL.

---

## 6. Verification Checklist Before Every Push

```powershell
# 1. Backend tests (must pass 100%)
cd backend
python manage.py test apps

# 2. Frontend production build (catches TypeScript & route errors)
cd ..\frontend
npm run build

# 3. Clean .next before restarting next dev
Remove-Item -Recurse -Force .next

# 4. Sync with GitHub and push
cd ..
git status
git pull --rebase origin main
git push origin main
```
