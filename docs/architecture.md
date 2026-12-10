# Architecture — SQUEEZ Golf Trips

## Style: Modular Monolith

SQUEEZ Golf Trips runs as a single FastAPI modular monolith (`backend/`) paired with a Next.js App Router frontend (`frontend/`).

### Backend Bounded Contexts (`backend/app/modules/`)

- `auth`: Signup, bcrypt/JWT login, clearly separated demo persona login, password reset, onboarding preferences (`DEC-012`).
- `groups`: Persistent golf societies, `GroupMembership`, role assignments, group activity (`BR-01`).
- `trips`: Trip lifecycle, participant rosters, RSVPs, waitlist, itinerary, rooms, travel, and trip audit (`BR-14` spectator redaction).
- `decide`: Sourced `DecisionOption`s, 5 voting methods (`DEC-003`), versioned `Vote` revisions, late-option `reopen`/`extend`/`no_revote_justified` (`BR-05`), strict private note scoping (`DEC-005`), immutable `DecisionRecord` (`BR-06`), and group-safe `/export`.
- `commit`: Non-custodial `TripCostCommitment`, allocation preview/commit (`FIN-012`), 9-status `ParticipantObligation` (`BR-08`), external `PaymentRecord` (`BR-10`), confirm/dispute (`FIN-008`), targeted reminders (`FIN-009`), and `FinancialReconciliation` (`FIN-014`).
- `play`: Append-only idempotent `ScoreEvent` batch sync (`SCR-001`) and audited `ScoreConflict` resolution (`SCR-002`).
- `close`: Variance-gated trip closure, trip archive, and grounded recap draft requiring human approval (`MEM-002` / `BR-15`).
- `notifications`: Targeted user inbox alerts.
- `operations`: User/role management, issue tracking, metrics, and platform audit strictly restricted to the `operations` role.
- `health`: `/api/v1/health` and `/api/v1/meta`.

### Database & Migration Strategy

Managed via **Alembic** (`backend/alembic/`). All tables use PostgreSQL-compatible SQLAlchemy 2.0 column types (`String(36)` UUIDs, `DateTime(timezone=True)`, `Numeric(10, 2)`, `JSON`, `Text`, explicit foreign keys). Because PostgreSQL is not installed on the local evaluation host, `backend/.env` defaults to `sqlite:///./squeez_golf.db` with `PRAGMA foreign_keys=ON`.
