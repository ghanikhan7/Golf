# SQUEEZ Golf Trips — Current Product Audit

> **Audit Date:** 2026-12-09  
> **Scope:** Complete inspection of the existing frontend (`frontend/`), backend (`backend/`), Alembic migrations, SQLite database (`backend/squeez_golf.db`), and demo records prior to Phase 2–5 cleanup and visual redesign.

---

## 1. What Exactly Has Been Built

SQUEEZ Golf Trips is currently a **modular monolith** web application consisting of:
- **Frontend (`frontend/`)**: Next.js 15.5 (App Router), React 19, TypeScript, Tailwind CSS v4, and Lucide icons. Includes a public landing page (`/`), authentication & onboarding pages, a 12-route authenticated workspace (`/app/*`), and a standalone secure invitation page (`/invite/[token]`).
- **Backend (`backend/`)**: Python FastAPI, Pydantic v2, SQLAlchemy 2.0, Alembic migrations (`e95210f76aa6` → `9b64d56a4893`), bcrypt + PyJWT authentication, and 12 passing Pytest tests.
- **Database (`backend/squeez_golf.db`)**: 24 SQLAlchemy tables running on local SQLite (`PRAGMA foreign_keys=ON`) using PostgreSQL-compatible column types.
- **Local Visual Assets (`frontend/public/images/`)**: 8 generated PNG golf photographs (`hero-links.png`, `dest-pinehurst.png`, `dest-bandon.png`, `dest-streamsong.png`, `dest-kiawah.png`, `resort-clubhouse.png`, `group-social.png`, `equipment-detail.png`).

---

## 2. Page-by-Page Explanation

| Route | Purpose | Current State |
| --- | --- | --- |
| `/` | Public landing page: hero, 6-stage How It Works, featured destinations, benefits, Why SQUEEZ, footer & legal modals. | Working, but visual polish can be elevated and lacks interactive 3D course preview. |
| `/login` | Standard email/password login + 1-click Evaluation Demo Personas (7 roles). | Working against `/api/v1/auth/login` and `/api/v1/auth/demo-login`. |
| `/signup` | New account registration (`organizer`, `golfer`, `captain`, `treasurer`). | Working; redirects to `/onboarding`. |
| `/forgot-password`, `/reset-password` | Simulated password reset using dev token. | Working (simulated delivery, no outbound email). |
| `/onboarding` | Golfer profile setup (avatar preset, handicap, experience, airport, budget, preferred destinations, preference-reuse consent). | Working; persists via `PATCH /api/v1/auth/me`. |
| `/app` | Workspace Overview dashboard (groups count, active decision, financial summary, recent alerts). | Working, but feels like a developer demo hub rather than a clear Group Leader vs Golfer home. |
| `/app/groups` | 7-tab Groups Hub: Overview, Updates, Trips, Members, Photos, Polls & Decisions, Settings. | Working backend + UI, but currently shows temporary test groups (`help`, `Hell king`) from manual QA and needs clearer visual hierarchy. |
| `/app/trips` | Trip list, create trip modal, status lifecycle dropdown, roster preview, Share Trip Link button. | Working, but lacks a rich visual Trip Experience page (hero banner, accommodation, itinerary timeline, photos, course exploration). |
| `/app/decisions` | Step 1 Decide workspace: destination option cards, side-by-side compare, 5 voting methods, structured reasons, constraints, group vs organizer-only private notes, late-option banner, `DecisionRecord` finalization, group-safe export. | Backend fully working & tested; user experienced unstyled rendering due to `.next` cache corruption when `next build` ran concurrently with `next dev`. |
| `/app/financials` | Step 2 Commit & Pay: non-custodial `TripCostCommitment`, allocation preview/commit, 9-status `ParticipantObligation`, external `PaymentRecord`, confirm/dispute, overdue reminders, exposure dashboard, reconciliation, RSVP/itinerary/rooms/travel. | Working against backend; Guest role is blocked (`403`); Golfer sees personal "What I Owe" view. |
| `/app/golf` | Step 3 Play: sample courses/tees/holes, handicaps, pairings, offline `localStorage` scorecard + backend `ScoreEvent` sync, deterministic leaderboard, `ScoreConflict` resolution. | Sync & conflicts persist in DB; courses/handicaps/leaderboards are static sample data; **no interactive 3D golf course explorer yet**. |
| `/app/memories` | Step 4 Close & Remember: financial closure gate (`$1.00` variance), archive selector, Hall of Champions (sample), photo gallery, audit timeline, grounded recap draft requiring human approval. | Archive, closure gate, timeline & recap draft persist in DB; champions & gallery are static sample arrays. |
| `/app/discover` | Step 5 SQUEEZ Differentiation: curated demo packages, perks, loyalty, partner demand signals. | Static demo inventory (labeled clearly). |
| `/app/notifications` | Targeted inbox alerts (late options, overdue reminders) with mark-read. | Working against `/api/v1/notifications`. |
| `/app/profile` | Edit golfer profile, handicap, airport, budget, destinations, consent. | Working against `PATCH /api/v1/auth/me`. |
| `/app/settings` | Live API health/meta diagnostics, recorded assumptions, Open Decisions `OD-01`–`OD-10`. | Working. |
| `/app/operations` | SQUEEZ Operations console (users/roles, groups/trips, reported issues, platform audit). | Strictly restricted to `operations` role (`403` for all others). |
| `/invite/[token]` | Standalone participant page for invited golfers: group/trip preview, itinerary, shared photos, announcements, identity verification gate → inline RSVP, voting, and personal obligations. | Working against `/api/v1/invite/{token}` and `/verify`; needs richer luxury presentation & cleaner flow. |
| `/groups`, `/decide`, `/commit-and-plan`, `/play`, `/close-and-remember`, `/differentiation`, `/settings` | Legacy Task 1 routes redirecting to `/app/*`. | Working redirects. |

---

## 3. Role Capabilities (Plain Language)

### Group Leader / Owner
- Creates private groups and automatically becomes `owner`.
- Appoints and removes **Group Admins** (and controls whether delegated admins can appoint other admins).
- Adds, invites (via opaque expiring/revocable links), and removes members (immediately revoking their private group access).
- Creates and updates trips, posts/deletes group announcements, uploads/replaces/deletes group & trip images, creates/reopens/finalizes decisions, views organizer-only private notes, allocates financial obligations, and closes/archives reconciled trips.
- Protected from being removed or demoted by any Group Admin (`403 OWNER_PROTECTED`).

### Delegated Group Admin
- Can invite and add members, remove ordinary members (never the Owner), upload/replace/delete group & trip images, post/delete announcements, create/update trips, share trip links, and revoke invitation links.
- Cannot remove/demote the Owner, transfer ownership, change protected Owner settings, appoint other admins unless explicitly delegated by the Owner, or access groups they do not belong to (`403 GROUP_ACCESS_DENIED`).

### Invited Golfer
- Opens a shared secure link (`/invite/[token]`) and views permitted trip/group details without needing an admin dashboard.
- Verifies identity (name + email) before sensitive actions: RSVPing, voting in decisions (including optional organizer-only private notes), and viewing their own personal financial obligations.
- Cannot see administrative controls, cannot upload/delete group images, cannot create/revoke invitations, and cannot view other golfers' organizer-only private notes or financial records.

---

## 4. Core User Journeys

1. **Golfer Joining via Secure Invitation Link**:
   - Leader/Admin clicks **Invite Members** or **Share Trip** → backend generates an opaque `secrets.token_urlsafe(32)` token stored as a SHA-256 hash (`secure_invitations`), never exposing internal DB IDs.
   - Leader sends `/invite/<token>` over WhatsApp or email.
   - Golfer opens `/invite/<token>` → sees cover photo, destination, courses, dates, accommodation, itinerary, shared photos, announcements, estimated cost, and open polls.
   - Golfer enters name + email in the Identity Verification card → `POST /api/v1/invite/{token}/verify` activates `GroupMembership(group_role="invited_golfer")` + `Participant` record and issues a scoped JWT → golfer immediately RSVPs inline and opens Voting or My Obligations.
2. **Leader Creating & Sharing a Trip**:
   - Leader goes to `/app/groups` (Trips tab) or `/app/trips` → creates trip → group roster copies automatically → leader uploads trip cover/album photos → clicks **Share Trip** to generate an expiring, revocable link.
3. **Voting & Decisions**:
   - Leader creates a decision (choose from 5 voting methods) and adds sourced destination options.
   - Golfers submit ranked/approval/rated votes with structured reasons, budget/date constraints, blockers, group notes, and optional organizer-only private notes.
   - If a late option arrives after votes exist, `option_set_version` increments, old votes stay on `v1`, and finalization is blocked until the leader chooses `reopen`, `extend`, or `no_revote_justified`.
   - Finalizing locks an immutable `DecisionRecord` with tally + option snapshot.
4. **Image Uploads & Display**:
   - Leader/Admin uploads JPEG, PNG, or WebP (≤5 MB) via `POST /api/v1/groups/{id}/media`.
   - Backend validates MIME type, Pillow image integrity, and file size; saves with a random UUID filename in `backend/storage/uploads/`.
   - Images stream through `GET /api/v1/media/{id}/file` only for active group members (JWT) or holders of a valid active `?invite_token=`.

---

## 5. What Actually Works vs. Simulated vs. Broken / Incomplete

### Working & Persisted in Database
- Auth (signup, login, demo login, profile update), 7-role RBAC, object-level group isolation, Owner protection, delegated Group Admins, member removal access revocation.
- Secure invitation links (generation, preview, email-lock, expiry, revocation, identity verification).
- Image upload, Pillow validation, caption update, replace, delete, and authorized streaming.
- Full Step 1 Decide (all 5 voting methods, revisions, late-option versioning, private note redaction across API & `/export`, immutable `DecisionRecord`).
- Full Step 2 Commit & Pay (`TripCostCommitment`, allocation preview/commit, 9-status `ParticipantObligation`, non-custodial `PaymentRecord`, raw-credential rejection, confirm/dispute, reconciliation & `$1.00` closure gate).
- Step 3 append-only `ScoreEvent` sync & `ScoreConflict` resolution; Step 4 closure/archive/timeline/recap draft; Notifications; Operations console.

### Simulated / Sample Data (Clearly Labeled)
- Evaluation Demo Personas (`*.squeez.demo`) and simulated password-reset token display.
- Step 3 course directory, tee/hole slope/rating tables, handicap snapshots, pairings, and leaderboard baselines.
- Step 4 Hall of Champions and static gallery images (alongside real uploaded photos).
- Step 5 Discover packages, loyalty perks, and partner demand signals.
- Non-custodial financial records (`squeez_processed = false`, `is_simulated = true`).

### Broken / Incomplete Issues Found in This Audit
1. **Frontend Runtime Error (`__webpack_modules__[moduleId] is not a function`) & Unstyled Pages (`/app/decisions`, plain HTML layout)**:
   - **Root Cause**: Running `next build` while `next dev` was actively serving from the same `.next/` directory corrupted the webpack chunk manifest and CSS asset hashes served to the browser. Clearing `.next/` and keeping dev/build runs cleanly separated resolves chunk mismatch, and we will verify every route against a clean Next.js server in Phase 2.
2. **Messy Development Data in `backend/squeez_golf.db`**:
   - Contains temporary test groups (`help`, `Hell king`) and a temporary trip (`The test`).
   - Current seeded `Pinehurst & Links Founders Club` has only 1 Group Admin (needs 2 delegated admins + 1 owner + 9 invited golfers = 12 total), 0 `decision_records`, 0 `media_assets`, and 0 `secure_invitations`.
3. **UX Clarity & Visual Polish Gaps**:
   - Navigation exposes all 12 routes equally instead of framing clear **Group Leader** vs **Invited Golfer** experiences.
   - `/app/trips` lacks a rich Trip Detail view (hero cover, accommodation, courses, itinerary timeline, photos, participants, updates, budget).
   - `/app/golf` lacks an actual **interactive 3D golf-course exploration experience** (planned with Three.js / WebGL in Phase 4–5).
