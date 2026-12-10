"""End-to-end verification of the 3 group-role journeys: Owner, Admin, Golfer."""

from io import BytesIO

from fastapi.testclient import TestClient
from PIL import Image


def _hdr(token: str) -> dict[str, str]:
    return {"Authorization": f"Bearer {token}"}


def _png_bytes() -> bytes:
    buf = BytesIO()
    Image.new("RGB", (12, 12), (22, 51, 38)).save(buf, format="PNG")
    return buf.getvalue()


def test_three_role_journeys_owner_golfer_and_promoted_admin(client: TestClient) -> None:
    """
    Journey 1: Normal user signs up (no role dropdown -> golfer) & creates a group -> becomes Owner.
    Journey 2: Owner invites someone -> joins via secure link as Golfer with scoped permissions.
    Journey 3: Owner promotes Golfer to Admin -> Admin gains delegated permissions, Owner stays protected.
    """
    # --- JOURNEY 1: Normal signup (no role selection) -> Create Group -> Becomes Owner ---
    owner_signup = client.post(
        "/api/v1/auth/signup",
        json={
            "full_name": "Alex Founder",
            "email": "alex.founder@example.com",
            "password": "Password123!",
        },
    )
    assert owner_signup.status_code == 201
    assert owner_signup.json()["user"]["platform_role"] == "golfer"
    owner_tok = owner_signup.json()["access_token"]

    group_res = client.post(
        "/api/v1/groups",
        headers=_hdr(owner_tok),
        json={"name": "Founders 3-Role Club", "home_club": "Pinehurst"},
    )
    assert group_res.status_code == 201
    gid = group_res.json()["id"]
    assert group_res.json()["viewer_group_role"] == "owner"

    # Owner creates a trip, decision, option, cost commitment, and trip photo in their group
    trip_res = client.post(
        "/api/v1/trips",
        headers=_hdr(owner_tok),
        json={"group_id": gid, "title": "2027 Founders Cup", "target_budget_per_player": "2000"},
    )
    assert trip_res.status_code == 201
    tid = trip_res.json()["id"]

    dec_res = client.post(
        f"/api/v1/trips/{tid}/decisions",
        headers=_hdr(owner_tok),
        json={"title": "Destination Vote", "category": "destination", "voting_method": "single_choice"},
    )
    assert dec_res.status_code == 201
    dec_id = dec_res.json()["id"]

    opt_res = client.post(
        f"/api/v1/trips/{tid}/decision-options",
        headers=_hdr(owner_tok),
        json={"decision_id": dec_id, "label": "Pinehurst No. 2", "estimated_cost": "2200", "source": "Club"},
    )
    assert opt_res.status_code == 201
    opt_id = opt_res.json()["options"][0]["id"]

    commit_res = client.post(
        f"/api/v1/trips/{tid}/cost-commitments",
        headers=_hdr(owner_tok),
        json={"title": "Resort Deposit", "vendor_name": "Pinehurst", "category": "lodging", "total_amount": "1000"},
    )
    assert commit_res.status_code == 201

    photo_res = client.post(
        f"/api/v1/groups/{gid}/media",
        headers=_hdr(owner_tok),
        files={"file": ("course.png", _png_bytes(), "image/png")},
        data={"asset_kind": "trip_photo", "trip_id": tid, "caption": "Opening tee"},
    )
    assert photo_res.status_code == 201
    photo_id = photo_res.json()["id"]

    # --- JOURNEY 2: Owner invites someone -> joins via secure link as Golfer ---
    inv_res = client.post(
        f"/api/v1/groups/{gid}/invitations",
        headers=_hdr(owner_tok),
        json={
            "scope_type": "trip",
            "trip_id": tid,
            "invited_email": "sam.golfer@example.com",
            "invited_name": "Sam Golfer",
            "expires_in_hours": 48,
        },
    )
    assert inv_res.status_code == 201
    raw_token = inv_res.json()["share_token"]

    # Invitee verifies identity -> receives scoped invited_golfer session
    verify_res = client.post(
        f"/api/v1/invite/{raw_token}/verify",
        json={"email": "sam.golfer@example.com", "full_name": "Sam Golfer", "handicap_index": 11.4},
    )
    assert verify_res.status_code == 200
    assert verify_res.json()["group_role"] == "invited_golfer"
    golfer_tok = verify_res.json()["auth"]["access_token"]

    # Golfer CAN vote, CAN view approved photo, CAN view own personal financials only
    vote_res = client.post(
        f"/api/v1/decisions/{dec_id}/votes",
        headers=_hdr(golfer_tok),
        json={"primary_option_id": opt_id, "structured_reasons_json": ["course_quality"]},
    )
    assert vote_res.status_code == 201
    assert client.get(f"/api/v1/media/{photo_id}/file", headers=_hdr(golfer_tok)).status_code == 200
    g_fin = client.get(f"/api/v1/trips/{tid}/financials", headers=_hdr(golfer_tok)).json()
    assert g_fin["scope"] == "personal_obligations_only"
    assert g_fin["cost_commitments"] == []

    # Golfer CANNOT create trips, decisions, commitments, or upload photos (all 403)
    assert (
        client.post(
            "/api/v1/trips",
            headers=_hdr(golfer_tok),
            json={"group_id": gid, "title": "Unauthorized Trip"},
        ).status_code
        == 403
    )
    assert (
        client.post(
            f"/api/v1/trips/{tid}/decisions",
            headers=_hdr(golfer_tok),
            json={"title": "Unauthorized Poll", "category": "dates", "voting_method": "single_choice"},
        ).status_code
        == 403
    )
    assert (
        client.post(
            f"/api/v1/trips/{tid}/cost-commitments",
            headers=_hdr(golfer_tok),
            json={"title": "Unauthorized Cost", "vendor_name": "Vendor X", "category": "other", "total_amount": "500"},
        ).status_code
        == 403
    )
    assert (
        client.post(
            f"/api/v1/groups/{gid}/media",
            headers=_hdr(golfer_tok),
            files={"file": ("nope.png", _png_bytes(), "image/png")},
            data={"asset_kind": "trip_photo", "trip_id": tid},
        ).status_code
        == 403
    )

    # --- JOURNEY 3: Owner promotes Golfer to Admin -> Admin gains delegated permissions ---
    g_detail = client.get(f"/api/v1/groups/{gid}", headers=_hdr(owner_tok)).json()
    sam_member = next(m for m in g_detail["members"] if m["email"] == "sam.golfer@example.com")
    owner_member = next(m for m in g_detail["members"] if m["is_owner"])

    promote_res = client.post(
        f"/api/v1/groups/{gid}/members/{sam_member['id']}/promote-admin",
        headers=_hdr(owner_tok),
        json={"can_manage_admins": False},
    )
    assert promote_res.status_code == 200
    assert promote_res.json()["group_role"] == "admin"

    # Promoted Admin NOW CAN create announcements, upload trip photos, create decisions, and view exposure
    assert (
        client.post(
            f"/api/v1/groups/{gid}/announcements",
            headers=_hdr(golfer_tok),
            json={"title": "Admin Update", "body": "Tee times posted."},
        ).status_code
        == 201
    )
    assert (
        client.post(
            f"/api/v1/groups/{gid}/media",
            headers=_hdr(golfer_tok),
            files={"file": ("admin_shot.png", _png_bytes(), "image/png")},
            data={"asset_kind": "trip_photo", "trip_id": tid, "caption": "Uploaded by Admin"},
        ).status_code
        == 201
    )
    assert (
        client.post(
            f"/api/v1/trips/{tid}/decisions",
            headers=_hdr(golfer_tok),
            json={"title": "Admin Format Poll", "category": "format", "voting_method": "approval"},
        ).status_code
        == 201
    )
    # Admin does NOT inherit Owner-only financial exposure or vendor commitment creation
    a_fin = client.get(f"/api/v1/trips/{tid}/financials", headers=_hdr(golfer_tok)).json()
    assert a_fin["scope"] == "personal_obligations_only"
    assert (
        client.post(
            f"/api/v1/trips/{tid}/cost-commitments",
            headers=_hdr(golfer_tok),
            json={"title": "Admin Cost Attempt", "vendor_name": "Vendor X", "category": "other", "total_amount": "500"},
        ).status_code
        == 403
    )

    # Admin STILL CANNOT remove or demote the Owner (403 OWNER_PROTECTED)
    assert (
        client.delete(
            f"/api/v1/groups/{gid}/members/{owner_member['id']}",
            headers=_hdr(golfer_tok),
        ).status_code
        == 403
    )
    assert (
        client.post(
            f"/api/v1/groups/{gid}/members/{owner_member['id']}/demote-admin",
            headers=_hdr(golfer_tok),
        ).status_code
        == 403
    )


def test_step3_play_round_persistence_offline_sync_and_group_role_permissions(
    client: TestClient,
) -> None:
    """Verify persisted GolfRound, offline 18-hole batch sync, idempotency, and Owner/Admin/Golfer Play permissions."""
    owner_signup = client.post(
        "/api/v1/auth/signup",
        json={"full_name": "Play Owner", "email": "play.owner@example.com", "password": "Password123!"},
    )
    owner_tok = owner_signup.json()["access_token"]

    gid = client.post(
        "/api/v1/groups",
        headers=_hdr(owner_tok),
        json={"name": "Play Test Club"},
    ).json()["id"]
    tid = client.post(
        "/api/v1/trips",
        headers=_hdr(owner_tok),
        json={"group_id": gid, "title": "2027 Play Cup"},
    ).json()["id"]

    # Invite a golfer via secure link
    inv = client.post(
        f"/api/v1/groups/{gid}/invitations",
        headers=_hdr(owner_tok),
        json={"scope_type": "trip", "trip_id": tid, "invited_email": "play.golfer@example.com"},
    ).json()
    golfer_tok = client.post(
        f"/api/v1/invite/{inv['share_token']}/verify",
        json={"email": "play.golfer@example.com", "full_name": "Play Golfer", "handicap_index": 9.5},
    ).json()["auth"]["access_token"]

    # Golfer CANNOT create a round (403)
    assert (
        client.post(
            f"/api/v1/trips/{tid}/play/rounds",
            headers=_hdr(golfer_tok),
            json={"title": "Golfer Round", "course_name": "Pinehurst No. 2", "game_format": "Stroke Play"},
        ).status_code
        == 403
    )

    # Owner creates a round -> persisted in DB across subsequent GET
    rnd = client.post(
        f"/api/v1/trips/{tid}/play/rounds",
        headers=_hdr(owner_tok),
        json={"title": "Round 2 — Championship Singles", "course_name": "Pinehurst No. 2", "game_format": "Stroke Play"},
    )
    assert rnd.status_code == 201
    round_key = rnd.json()["round_key"]

    listed = client.get(f"/api/v1/trips/{tid}/play/rounds", headers=_hdr(golfer_tok)).json()
    assert any(r["round_key"] == round_key and r["title"] == "Round 2 — Championship Singles" for r in listed)

    # Golfer records 18 holes offline -> batch sync -> idempotent re-sync -> competing conflict
    batch18 = [
        {
            "trip_id": tid,
            "client_event_id": f"step3-h{h}",
            "player_name": "Play Golfer",
            "hole_number": h,
            "strokes": 4,
        }
        for h in range(1, 19)
    ]
    s1 = client.post(f"/api/v1/rounds/{round_key}/score-events:sync", headers=_hdr(golfer_tok), json={"events": batch18}).json()
    assert s1["accepted"] == 18 and s1["deduplicated"] == 0 and s1["conflicts_created"] == 0

    s2 = client.post(f"/api/v1/rounds/{round_key}/score-events:sync", headers=_hdr(golfer_tok), json={"events": batch18}).json()
    assert s2["accepted"] == 0 and s2["deduplicated"] == 18 and s2["conflicts_created"] == 0

    s3 = client.post(
        f"/api/v1/rounds/{round_key}/score-events:sync",
        headers=_hdr(owner_tok),
        json={"events": [{"trip_id": tid, "client_event_id": "step3-conflict-h5", "player_name": "Play Golfer", "hole_number": 5, "strokes": 6}]},
    ).json()
    assert s3["conflicts_created"] == 1

    play_data = client.get(f"/api/v1/trips/{tid}/play/score-events", headers=_hdr(golfer_tok)).json()
    conflict_id = play_data["conflicts"][0]["id"]

    # Golfer CANNOT resolve conflict (403)
    assert (
        client.post(
            f"/api/v1/score-conflicts/{conflict_id}:resolve",
            headers=_hdr(golfer_tok),
            json={"resolved_strokes": 4, "resolution_reason": "Self-approving"},
        ).status_code
        == 403
    )

    # Promote Golfer to Admin -> Admin CAN resolve conflict and create rounds
    g_detail = client.get(f"/api/v1/groups/{gid}", headers=_hdr(owner_tok)).json()
    golfer_member = next(m for m in g_detail["members"] if m["email"] == "play.golfer@example.com")
    assert (
        client.post(
            f"/api/v1/groups/{gid}/members/{golfer_member['id']}/promote-admin",
            headers=_hdr(owner_tok),
            json={"can_manage_admins": False},
        ).status_code
        == 200
    )

    res_ok = client.post(
        f"/api/v1/score-conflicts/{conflict_id}:resolve",
        headers=_hdr(golfer_tok),
        json={"resolved_strokes": 5, "resolution_reason": "Confirmed ruling with marker."},
    )
    assert res_ok.status_code == 200
    assert res_ok.json()["status"] == "resolved"
    assert res_ok.json()["resolved_strokes"] == 5

    admin_rnd = client.post(
        f"/api/v1/trips/{tid}/play/rounds",
        headers=_hdr(golfer_tok),
        json={"title": "Round 3 — Admin Created", "course_name": "Pacific Dunes", "game_format": "Stableford"},
    )
    assert admin_rnd.status_code == 201


def test_step4_close_remember_owner_closure_recap_persistence_and_trip_aware_results(
    client: TestClient,
) -> None:
    """Verify Owner-only closure, Admin/Golfer restrictions, persisted recap approval, and non-fabricated active results."""
    owner_tok = client.post(
        "/api/v1/auth/signup",
        json={"full_name": "Close Owner", "email": "close.owner@example.com", "password": "Password123!"},
    ).json()["access_token"]

    gid = client.post("/api/v1/groups", headers=_hdr(owner_tok), json={"name": "Close Club"}).json()["id"]
    tid = client.post(
        "/api/v1/trips",
        headers=_hdr(owner_tok),
        json={"group_id": gid, "title": "2027 Close Trip", "destination": "Pinehurst No. 2"},
    ).json()["id"]

    inv = client.post(
        f"/api/v1/groups/{gid}/invitations",
        headers=_hdr(owner_tok),
        json={"scope_type": "trip", "trip_id": tid, "invited_email": "close.member@example.com"},
    ).json()
    member_tok = client.post(
        f"/api/v1/invite/{inv['share_token']}/verify",
        json={"email": "close.member@example.com", "full_name": "Close Member"},
    ).json()["auth"]["access_token"]

    # Active trip archive must NOT fabricate champions or final results
    active_arch = client.get(f"/api/v1/trips/{tid}/archive", headers=_hdr(member_tok)).json()
    assert active_arch["results_summary"]["is_finalized"] is False
    assert active_arch["results_summary"]["recorded_leaders"] == []
    assert active_arch["approved_recap"] is None

    # Golfer cannot draft recap, approve recap, or close trip (all 403)
    assert client.post(f"/api/v1/trips/{tid}/recap-draft", headers=_hdr(member_tok)).status_code == 403
    assert (
        client.post(
            f"/api/v1/trips/{tid}/recap-approve",
            headers=_hdr(member_tok),
            json={"title": "Golfer Recap", "body": "Attempted by golfer.", "approved": True},
        ).status_code
        == 403
    )
    assert client.post(f"/api/v1/trips/{tid}/close", headers=_hdr(member_tok)).status_code == 403

    # Promote member to Admin -> CAN draft & approve recap, STILL CANNOT close trip (Owner only)
    g_detail = client.get(f"/api/v1/groups/{gid}", headers=_hdr(owner_tok)).json()
    m_row = next(m for m in g_detail["members"] if m["email"] == "close.member@example.com")
    assert (
        client.post(
            f"/api/v1/groups/{gid}/members/{m_row['id']}/promote-admin",
            headers=_hdr(owner_tok),
            json={"can_manage_admins": False},
        ).status_code
        == 200
    )

    draft = client.post(f"/api/v1/trips/{tid}/recap-draft", headers=_hdr(member_tok))
    assert draft.status_code == 200
    assert draft.json()["requires_human_approval"] is True

    # Approval requires approved=True
    assert (
        client.post(
            f"/api/v1/trips/{tid}/recap-approve",
            headers=_hdr(member_tok),
            json={"title": draft.json()["draft_title"], "body": draft.json()["draft_body"], "approved": False},
        ).status_code
        == 400
    )

    # Admin approves recap -> persisted in DB across subsequent GET /archive
    approved = client.post(
        f"/api/v1/trips/{tid}/recap-approve",
        headers=_hdr(member_tok),
        json={"title": draft.json()["draft_title"], "body": draft.json()["draft_body"], "approved": True},
    )
    assert approved.status_code == 200
    assert approved.json()["approved_by"] == "Close Member"

    reloaded_arch = client.get(f"/api/v1/trips/{tid}/archive", headers=_hdr(owner_tok)).json()
    assert reloaded_arch["approved_recap"] is not None
    assert reloaded_arch["approved_recap"]["title"] == draft.json()["draft_title"]
    assert reloaded_arch["approved_recap"]["approved_by"] == "Close Member"

    # Admin STILL cannot close trip (403 Owner-only)
    assert client.post(f"/api/v1/trips/{tid}/close", headers=_hdr(member_tok)).status_code == 403

    # Owner closes trip (variance = $0.00 <= $1.00) -> archived archive returns finalized=True
    closed = client.post(f"/api/v1/trips/{tid}/close", headers=_hdr(owner_tok))
    assert closed.status_code == 200
    assert closed.json()["is_archived"] is True

    final_arch = client.get(f"/api/v1/trips/{tid}/archive", headers=_hdr(owner_tok)).json()
    assert final_arch["results_summary"]["is_finalized"] is True


def test_step5_squeez_differentiation_shortlist_late_option_and_permissions(
    client: TestClient,
) -> None:
    """Verify Step 5 shortlist adds real DecisionOption (source='squeez_curated_demo'), preserves votes/versioning, blocks golfers, and protects finalized decisions."""
    owner_tok = client.post(
        "/api/v1/auth/signup",
        json={"full_name": "Diff Owner", "email": "diff.owner@example.com", "password": "Password123!"},
    ).json()["access_token"]

    gid = client.post("/api/v1/groups", headers=_hdr(owner_tok), json={"name": "Diff Club"}).json()["id"]
    tid = client.post(
        "/api/v1/trips",
        headers=_hdr(owner_tok),
        json={"group_id": gid, "title": "2027 Diff Trip", "target_budget_per_player": "2500"},
    ).json()["id"]

    inv = client.post(
        f"/api/v1/groups/{gid}/invitations",
        headers=_hdr(owner_tok),
        json={"scope_type": "trip", "trip_id": tid, "invited_email": "diff.golfer@example.com"},
    ).json()
    golfer_tok = client.post(
        f"/api/v1/invite/{inv['share_token']}/verify",
        json={"email": "diff.golfer@example.com", "full_name": "Diff Golfer"},
    ).json()["auth"]["access_token"]

    dec = client.post(
        f"/api/v1/trips/{tid}/decisions",
        headers=_hdr(owner_tok),
        json={"title": "Destination Vote", "category": "destination", "voting_method": "single_choice"},
    ).json()
    dec_id = dec["id"]

    opt1 = client.post(
        f"/api/v1/trips/{tid}/decision-options",
        headers=_hdr(owner_tok),
        json={"decision_id": dec_id, "label": "Pinehurst No. 2", "estimated_cost": "2650", "source": "Club"},
    ).json()["options"][0]["id"]

    # Golfer votes on v1
    assert (
        client.post(
            f"/api/v1/decisions/{dec_id}/votes",
            headers=_hdr(golfer_tok),
            json={"primary_option_id": opt1},
        ).status_code
        == 201
    )

    # Golfer CANNOT add a Step 5 shortlist option to the group decision (403)
    assert (
        client.post(
            f"/api/v1/trips/{tid}/decision-options",
            headers=_hdr(golfer_tok),
            json={
                "decision_id": dec_id,
                "label": "Streamsong Triad",
                "estimated_cost": "2350",
                "source": "squeez_curated_demo",
            },
        ).status_code
        == 403
    )

    # Owner adds a Step 5 curated demo option -> triggers v2 late-option & preserves v1 vote
    added = client.post(
        f"/api/v1/trips/{tid}/decision-options",
        headers=_hdr(owner_tok),
        json={
            "decision_id": dec_id,
            "label": "Streamsong Red-Blue-Black Triad",
            "estimated_cost": "2350",
            "source": "squeez_curated_demo",
        },
    )
    assert added.status_code == 201
    data = added.json()
    assert data["option_set_version"] == 2
    assert data["late_option_pending"] is True
    assert data["votes"][0]["option_set_version"] == 1
    assert any(o["source"] == "squeez_curated_demo" for o in data["options"])

    # Promote Golfer to Admin -> CAN add another option to open decision
    g_detail = client.get(f"/api/v1/groups/{gid}", headers=_hdr(owner_tok)).json()
    m_row = next(m for m in g_detail["members"] if m["email"] == "diff.golfer@example.com")
    assert (
        client.post(
            f"/api/v1/groups/{gid}/members/{m_row['id']}/promote-admin",
            headers=_hdr(owner_tok),
            json={"can_manage_admins": False},
        ).status_code
        == 200
    )
    admin_add = client.post(
        f"/api/v1/trips/{tid}/decision-options",
        headers=_hdr(golfer_tok),
        json={
            "decision_id": dec_id,
            "label": "Scottsdale Desert Public Links (External Alternative)",
            "estimated_cost": "2100",
            "source": "external_alternative_demo",
        },
    )
    assert admin_add.status_code == 201

    # Reopen & finalize decision -> subsequent shortlist add MUST be blocked (409)
    assert (
        client.post(
            f"/api/v1/decisions/{dec_id}:reopen",
            headers=_hdr(owner_tok),
            json={"action": "reopen", "justification": "Allowing revote on curated options."},
        ).status_code
        == 200
    )
    assert (
        client.post(
            f"/api/v1/decisions/{dec_id}:finalize",
            headers=_hdr(owner_tok),
            json={"winning_option_id": opt1, "organizer_rationale": "Finalized."},
        ).status_code
        == 200
    )

    blocked_after_fin = client.post(
        f"/api/v1/trips/{tid}/decision-options",
        headers=_hdr(owner_tok),
        json={
            "decision_id": dec_id,
            "label": "Late Package After Finalization",
            "estimated_cost": "2400",
            "source": "squeez_curated_demo",
        },
    )
    assert blocked_after_fin.status_code == 409


def test_signup_role_selection_security_and_invitation_enforcement(client: TestClient) -> None:
    """Verify Owner/Admin/Golfer signup selections never grant unauthorized access to existing groups."""
    # Existing private group created by Owner A
    owner_a = client.post(
        "/api/v1/auth/signup",
        json={
            "full_name": "Existing Owner",
            "email": "existing.owner@example.com",
            "password": "Password123!",
            "platform_role": "organizer",
        },
    )
    assert owner_a.status_code == 201
    owner_a_tok = owner_a.json()["access_token"]
    existing_gid = client.post(
        "/api/v1/groups",
        headers=_hdr(owner_a_tok),
        json={"name": "Private Founders Society"},
    ).json()["id"]

    # 1. User attempting to sign up as Admin / co_organizer is coerced to golfer and gets NO access
    admin_signup = client.post(
        "/api/v1/auth/signup",
        json={
            "full_name": "Hopeful Admin",
            "email": "hopeful.admin@example.com",
            "password": "Password123!",
            "platform_role": "co_organizer",
        },
    )
    assert admin_signup.status_code == 201
    assert admin_signup.json()["user"]["platform_role"] == "golfer"
    admin_signup_tok = admin_signup.json()["access_token"]
    assert client.get(f"/api/v1/groups/{existing_gid}", headers=_hdr(admin_signup_tok)).status_code == 403
    assert (
        client.post(
            f"/api/v1/groups/{existing_gid}/invitations",
            headers=_hdr(admin_signup_tok),
            json={"scope_type": "group"},
        ).status_code
        == 403
    )

    # 2. New Owner signup gets NO access to existing group, only becomes Owner of their OWN new group
    owner_b = client.post(
        "/api/v1/auth/signup",
        json={
            "full_name": "New Group Owner",
            "email": "new.owner@example.com",
            "password": "Password123!",
            "platform_role": "organizer",
        },
    )
    assert owner_b.status_code == 201
    owner_b_tok = owner_b.json()["access_token"]
    assert client.get(f"/api/v1/groups/{existing_gid}", headers=_hdr(owner_b_tok)).status_code == 403
    own_group = client.post(
        "/api/v1/groups",
        headers=_hdr(owner_b_tok),
        json={"name": "New Owner Club"},
    )
    assert own_group.status_code == 201
    own_detail = client.get(f"/api/v1/groups/{own_group.json()['id']}", headers=_hdr(owner_b_tok))
    assert own_detail.status_code == 200
    assert own_detail.json()["members"][0]["group_role"] == "owner"

    # 3. Golfer signup gets NO access to existing group until invited
    golfer = client.post(
        "/api/v1/auth/signup",
        json={
            "full_name": "New Golfer",
            "email": "new.golfer@example.com",
            "password": "Password123!",
            "platform_role": "golfer",
        },
    )
    assert golfer.status_code == 201
    assert golfer.json()["user"]["platform_role"] == "golfer"
    golfer_tok = golfer.json()["access_token"]
    assert client.get(f"/api/v1/groups/{existing_gid}", headers=_hdr(golfer_tok)).status_code == 403
