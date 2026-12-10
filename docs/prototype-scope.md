# Prototype Scope, Assumptions & Open Decisions

## Evaluation Prototype Notice

This application is a technical evaluation prototype built against **Squeez Golf Trips — BRD + PRD v2.0**. It is **not** a production deployment and makes no claim of enterprise security certification.

## Recorded Prototype Assumptions

1. **Database Engine**: Local SQLite (`squeez_golf.db`) via Alembic + SQLAlchemy 2.0 is used in place of a live PostgreSQL server because PostgreSQL is unavailable in this environment; all schemas remain PostgreSQL-compatible.
2. **Demo Authentication**: Seven seeded personas (`*.squeez.demo`) are exposed via `/api/v1/auth/demo-login` and a TopBar Demo Role switcher solely for evaluation, clearly separated from `/api/v1/auth/signup` and `/api/v1/auth/login`.
3. **Simulated Course, Scoring & Inventory Data**: Course directories, handicap snapshots, game leaderboards, and Discover packages use realistic local sample data without external GHIN, golf course, or travel supplier APIs.

## Open Decisions (`OD-01` – `OD-10`)

Per BRD/PRD Section 19 and project working rules, `OD-01` through `OD-10` (MVP voting methods, configurable reason taxonomies, organizer note anonymization rules, financial coordinator separation, reconciliation currency/tolerance defaults, external payment link policy, licensed course/handicap sources, initial 6 game math sign-off, and first SQUEEZ commercial integration) remain explicitly open and documented inside `/app/settings`.
