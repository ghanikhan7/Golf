# Domain Model — SQUEEZ Golf Trips (BRD + PRD v2.0)

## Registered Tables (21 Entities)

- **Identity & Groups**: `users`, `groups`, `group_memberships`
- **Trips & Planning**: `trips`, `participants`, `itinerary_items`, `room_assignments`, `travel_details`, `notifications`, `support_issues`
- **Step 1 Decide**: `decisions`, `decision_options`, `votes`, `decision_records`
- **Step 2 Commit & Pay**: `trip_cost_commitments`, `participant_obligations`, `payment_records`, `financial_reconciliations`
- **Step 3 Play**: `score_events`, `score_conflicts`
- **Audit Spine**: `audit_events`

## Key Domain Invariants

1. **Votes Preserve History & Option Version (`BR-03`, `DEC-008`)**: Revising a vote marks the prior row `is_current = False` (`superseded_at` set) and creates a new row with `revision_number + 1` and the current `option_set_version`.
2. **Late Options Never Reuse Stale Votes (`BR-05`, `DEC-009`)**: Adding an option after votes exist increments `decision.option_set_version` and sets `late_option_pending = True`. Prior votes keep their original `option_set_version` and cannot be finalized until an organizer applies `reopen`, `extend`, or `no_revote_justified`.
3. **Structured Non-Custodial Ledger (`BR-08`, `BR-10`, `FIN-006`)**: No boolean payment column; `ParticipantObligation.status` tracks all 9 audited states; `PaymentRecord.squeez_processed` is always `False`; raw card/bank numbers are rejected.
4. **Append-Only Scoring (`BR-12`, `SCR-001`, `SCR-002`)**: `ScoreEvent` uses unique `client_event_id` for idempotency; competing values create a `ScoreConflict` rather than overwriting.
