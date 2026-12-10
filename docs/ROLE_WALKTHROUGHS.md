# SQUEEZ Golf Trips — Role Walkthroughs & Launch Verification Guide

This guide walks through the aligned **six-stage product lifecycle** (**1. Decide → 2. Plan → 3. Commit → 4. Play → 5. Pay → 6. Remember**) for each of the three approved group roles, plus the **four launch acceptance tests (A–D)** and **Memories photo management**.

> **Live Local URLs:**
> - Frontend: `http://localhost:3000`
> - Backend API: `http://localhost:8000`
> - Demo password for all seeded personas (or 1-click Demo Login on `/login`): `SqueezDemo2026!`

---

## Walkthrough 1 — Group Leader / Owner (`graham@squeez.demo`)

1. **Sign In**: Open `/login` and click **Graham Mercer (Organizer / Owner)**.
2. **Create & Manage Private Group (`/app/groups`)**:
   - Inspect **Pinehurst & Links Founders Club** (1 Owner, 2 Delegated Admins, 9 Invited Golfers = 12 golfers).
   - Under **Members**, promote/demote a Delegated Admin or remove a member (Owner cannot be removed or demoted).
   - Under **Invitations**, generate an opaque **Secure Invitation Link** (with expiration & optional email lock) to share via WhatsApp/email, or revoke an active link.
3. **Stage 1 · Decide (`/app/decisions`)**:
   - Inspect the active **2027 Autumn Invitational** destination decision (4 options including late-arriving v2 Kiawah Ocean Course).
   - View **organizer-only private notes**, member constraints/blockers, and vote revision history (v1 → v2).
   - Add a destination option, reopen/extend voting if needed, and finalize an immutable `DecisionRecord`.
4. **Stage 2 · Plan (`/app/plan`)**:
   - Manage participant RSVPs & waitlist, generate a secure trip share link, publish tee times/dinners to the chronological itinerary, assign lodging rooms, and log flights/ride groups.
5. **Stage 3 · Commit (`/app/commit`)**:
   - Create a `TripCostCommitment`, preview exact per-player shares, and commit itemized `ParticipantObligation` rows across the confirmed roster.
   - Verify your own **My Itemized Bill** card at the top.
6. **Stage 4 · Play (`/app/golf`)**:
   - Use the **18-Hole Offline Scorecard** (primary tab): toggle **Offline Mode**, enter/queue all 18 holes, reload the page to verify durable `localStorage` persistence, switch Online, batch-sync idempotently, and resolve any competing score conflicts under **History & Conflicts**.
   - Switch to the **3D Course Explorer** tab to inspect sample 3D terrain models.
7. **Stage 5 · Pay (`/app/pay`)**:
   - Inspect **Organizer Financial Exposure**, **Confirmed Collected**, **Overdue & Disputed Totals**, and **Variance Check**.
   - Click **Preview Overdue Reminders** to verify paid golfers are excluded, then send targeted reminders.
   - Confirm, dispute, or reject external payment assertions (`squeez_processed = false`) and run Financial Reconciliation (`$1.00` variance check).
8. **Stage 6 · Remember (`/app/memories`)**:
   - Click **Add Photos** to select multiple JPEG/PNG/WebP images, preview thumbnails, edit captions, optionally set the first photo as Trip Cover, and upload with progress bar.
   - On existing album photos: click **Set Cover**, **Caption**, **Replace**, or **Delete**.
   - Generate a grounded **Recap Draft** (requires human approval) and click **Close & Archive Trip** once reconciled within `$1.00`.

---

## Walkthrough 2 — Delegated Group Admin (`claire@squeez.demo` / `david@squeez.demo`)

1. **Sign In**: Open `/login` and click **Claire Vance (Co-Organizer / Delegated Admin)** or **David Sterling (Treasurer / Delegated Admin)**.
2. **What Delegated Admins Can Do**:
   - Invite/add members and generate secure group/trip invitation links (`/app/groups`, `/app/plan`).
   - Upload, caption, replace, set cover, and delete trip album photographs on **6. Remember (`/app/memories`)**.
   - Create/update trip plans, itinerary milestones, rooms, and travel (`/app/plan`).
   - Manage cost commitments, confirm external payments, preview/send overdue reminders, and run reconciliation (`/app/commit`, `/app/pay`).
3. **What Delegated Admins Cannot Do (Enforced by Backend)**:
   - Cannot remove or demote the Group Owner (`403 OWNER_PROTECTED`).
   - Cannot transfer group ownership.
   - Cannot access groups they do not belong to (`403 GROUP_ACCESS_DENIED`).

---

## Walkthrough 3 — Invited Golfer (`jordan@squeez.demo` & Standalone Secure Link)

### Path A: Mobile-First Secure Invitation Link (No Admin Dashboard Required)
1. Open `/invite/squeez-founders-2027-autumn-demo-invite` (works without signing in first).
2. Preview the group, trip hero, dates, destination, courses, accommodation, estimated cost (`$2,650`), itinerary, announcements, and shared photos.
3. Complete **Verify Your Golfer Identity** (name, email, handicap) to receive a scoped `invited_golfer` session and unlock **RSVP**, **Voting**, and **My Itemized Bill**.

### Path B: Authenticated Invited Golfer Workspace (`jordan@squeez.demo`)
1. **1. Decide (`/app/decisions`)**: Compare destination options, submit or revise ranked votes with reasons/constraints/blockers. Confirm **other players' organizer-only private notes are completely hidden**.
2. **2. Plan (`/app/plan`)**: Update own RSVP, view itinerary, rooms, and rides.
3. **3. Commit (`/app/commit`)**: View **My Itemized Bill** showing exact line items, due dates, confirmed payments, and remaining balance (cannot see other golfers' private balances).
4. **4. Play (`/app/golf`)**: Record and sync scores on the 18-hole offline scorecard and inspect leaderboard.
5. **5. Pay (`/app/pay`)**: Log an external payment (`Zelle`, `Venmo`, `Wire`) with reference (raw card/bank numbers blocked by `FIN-006`).
6. **6. Remember (`/app/memories`)**: Browse approved trip album photographs and hall of champions in read-only mode (**Add Photos**, **Set Cover**, **Replace**, and **Delete** are hidden and blocked with `403` on the backend).

---

## Four Launch Acceptance Tests (A–D)

- **Requirement A (Explainable Destination Decision)**: On `/app/decisions` as Graham, inspect v2 late-option decision, cast/revise a vote with reasons & private note, finalize `DecisionRecord`, then switch to Jordan (`golfer`) and verify organizer-only notes are absent in both UI and `/export`.
- **Requirement B (Accurate Itemized Bill per Confirmed Player)**: On `/app/commit` as Jordan (`golfer`), verify **My Itemized Bill** displays exact allocated line items, confirmed paid amount, and remaining balance matching `amount_due - amount_paid`.
- **Requirement C (Organizer Overdue Obligations & Exposure)**: On `/app/pay` as Graham (`organizer`) or David (`treasurer`), verify **Organizer Exposure**, **Overdue & Disputed** cards, overdue obligation list, and **Preview Overdue Reminders** (excludes paid players).
- **Requirement D (Full 18-Hole Offline Round Sync Without Data Loss/Overwrite)**: On `/app/golf`, toggle **Offline Mode Active**, click **Queue Full 18 Holes Offline**, refresh the browser (`F5`) to confirm all 18 queued holes survive in `localStorage`, switch to **Online Sync Active**, click **Batch Sync 18 Event(s)**, then click **Test Competing Score Conflict** and verify an audited `ScoreConflict` is created under **History & Conflicts** without silently overwriting the original score.
