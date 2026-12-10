# SQUEEZ Golf Trips

> **Technical Evaluation Prototype (BRD + PRD v2.0)** — Built as a connected modular monolith. SQUEEZ **does not hold or move participant trip funds** (`BR-10`), stores **no raw bank or card credentials** (`FIN-006`), and clearly separates **demo authentication** and **simulated golf/inventory data** from production readiness.

---

## Architecture & Tech Stack

- **Frontend (`frontend/`)**: Next.js 15 (App Router), TypeScript, Tailwind CSS v4, Three.js (interactive 3D sample golf-course viewer), Lucide Icons, bespoke local editorial golf photography (`frontend/public/images/`).
- **Backend (`backend/`)**: Python FastAPI, Pydantic v2, SQLAlchemy 2.0, Alembic migrations, Pillow (image validation), bcrypt + PyJWT authentication, Pytest.
- **Database**: PostgreSQL-compatible SQLAlchemy schema (24 tables) + Alembic migrations, defaulting to local **SQLite** (`sqlite:///./squeez_golf.db`, `PRAGMA foreign_keys=ON`) because PostgreSQL is not installed on the local evaluation host. Swap `DATABASE_URL` in `backend/.env` to `postgresql+psycopg://...` and run `alembic upgrade head` for PostgreSQL.
- **Architecture Style**: Single modular monolith with explicit bounded contexts (`auth`, `groups`, `invitations`, `media`, `trips`, `decide`, `commit`, `play`, `close`, `notifications`, `operations`, `health`).

---

## Implemented vs. Simulated Scope

### Implemented End-to-End (Persisted in Database)
- **Public Landing Page (`/`)** & **Auth / Onboarding (`/login`, `/signup`, `/forgot-password`, `/reset-password`, `/onboarding`)**: Standard JWT auth + clearly separated Evaluation Demo Personas across all 7 roles (`organizer`, `co_organizer`, `treasurer`, `captain`, `golfer`, `guest`, `operations`).
- **Step 0 Foundations & Approved Access Model**: 24 SQLAlchemy tables managed via Alembic (`alembic upgrade head`), 3 group-level roles (`owner`, `admin`, `invited_golfer`) with strict owner protection and cross-group isolation, opaque SHA-256 hashed **Secure Invitation Links** (`/invite/[token]`) with expiration/revocation and identity verification, authorized **Image Uploads** (Pillow-validated, stored in `backend/storage/uploads/`), structured API error envelope, and immutable `AuditEvent` logging.
- **Step 1 Decide (`/app/groups`, `/app/trips`, `/app/decisions`)**:
  - Groups CRUD, member invites, role assignments, removals, audited activity.
  - Trips CRUD, roster copy, proposed dates, status lifecycle.
  - Sourced `DecisionOption` cards & side-by-side comparison.
  - Five voting methods (`single_choice`, `approval`, `ranked_choice`, `score_rating`, `availability`), structured reasons, conditional acceptance, budget/date constraints, blockers, vote revision history, and `option_set_version` tracking.
  - **Late-Option Workflow**: Adding a 4th destination after voting increments `option_set_version`, preserves prior votes on their original version, and requires organizer `reopen`, `extend`, or `no_revote_justified` before finalization.
  - **Strict Privacy (`BR-04` / `DEC-005` / `BR-14`)**: `organizer_only_note` is visible only to organizers/co-organizers/operations (and the author's own submission), and is stripped from ordinary golfer views, guest views, and `/export` group payloads.
  - **Finalization**: Generates an immutable `DecisionRecord` with tally breakdown and option snapshot.
- **Step 2 Financial Allocation & Tracking (`/app/financials`)**:
  - `TripCostCommitment` -> `ParticipantObligation` (all 9 audited statuses, allocation preview before commit) -> external `PaymentRecord` (`squeez_processed = False`, raw card/bank numbers rejected, confirm/reject/dispute) -> `FinancialReconciliation` ($1.00 variance check) + targeted overdue reminder preview/send.
  - RSVPs, waitlist, itinerary, rooms, and travel details (redacted for Guest role).
- **Step 3 Play Sync & Conflicts (`/app/golf`)**: Append-only idempotent `ScoreEvent` sync and audited `ScoreConflict` resolution backed by FastAPI.
- **Step 4 Close & Remember (`/app/memories`)**: Variance-gated trip closure, trip archive, audit timeline, and grounded recap draft requiring human approval.
- **Part 10 Operations Console (`/app/operations`)**: Strictly restricted to the `operations` role.

### Simulated / Demo Domains (Clearly Labeled in UI)
- **Interactive 3D Golf-Course Explorer** (`GolfCourse3DViewer.tsx` on `/`, `/app/trips`, and `/app/golf`): Uses Three.js / WebGL procedural sample 3D terrain models for Pinehurst No. 2, Pacific Dunes, and Kiawah Ocean Course — clearly labeled as demonstration data, not live licensed GPS/LiDAR course telemetry.
- Course directory, tee/hole slope/rating tables, handicap snapshots, and game leaderboard projections in `/app/golf` use sample golf data (no live GHIN/course API).
- Curated packages, access perks, loyalty credits, and partner demand signals in `/app/discover` use sample demo inventory (no live supplier/GDS integration).
- Password reset tokens (`forgot-password`) return a simulated dev reset token without sending outbound email.

### Curated Final Demo Dataset (`app/core/seed.py`)
- **Group**: *Pinehurst & Links Founders Club* — **12 golfers total** (1 Group Owner: Graham Mercer, 2 Delegated Group Admins: Claire Vance & David Sterling, 9 Invited Golfers) + 1 Guest Spectator on the trip roster, 3 group announcements, 4 authorized media gallery assets, and 1 active secure invitation link (`/invite/squeez-founders-2027-autumn-demo-invite`).
- **Trips**: *2027 Autumn Invitational* (active trip with v2 late-option decision, itinerary, rooms, travel, non-custodial obligations & open score conflict) and *2026 Scottish Highlands Cup* (completed, reconciled, and archived trip with finalized `DecisionRecord`).
- To clean obsolete dev records and re-seed idempotently with an automatic backup in `backend/backups/`: `python -m app.core.clean_demo_data`.

---

## Quick Setup & Run

### 1. Backend (FastAPI + Alembic)

```powershell
cd backend
pip install -r requirements.txt
Copy-Item .env.example .env -ErrorAction SilentlyContinue

# Apply database migrations
alembic upgrade head

# Start FastAPI (automatically seeds 13 demo users, 12-golfer group, active & archived trips in development)
uvicorn app.main:app --reload --port 8000
```

- Demo password for seeded personas (or use 1-click Demo Login on `/login`): `SqueezDemo2026!`
- Run backend tests:
  ```powershell
  cd backend
  python -m pytest -v
  ```

### 2. Frontend (Next.js)

```powershell
cd frontend
npm install
Copy-Item .env.example .env.local -ErrorAction SilentlyContinue
npm run dev
```

Open `http://localhost:3000`.

### Frontend Checks

> **Note:** Stop `npm run dev` before running `npm run build` so Next.js dev and production webpack manifests do not collide inside `.next/`. If styling or chunks ever look stale, delete `frontend/.next` and restart `npm run dev`.

```powershell
cd frontend
npx tsc --noEmit
npm run lint
npm run build
```
