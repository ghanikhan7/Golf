"""Security & functional tests for Group Roles, Owner Protection, Secure Invitations, and Media."""

from datetime import datetime, timedelta, timezone
from io import BytesIO

from fastapi.testclient import TestClient
from PIL import Image
from sqlalchemy.orm import Session

from app.models import SecureInvitation


def _hdr(token: str) -> dict[str, str]:
    return {"Authorization": f"Bearer {token}"}


def _signup(client: TestClient, email: str, name: str, role: str = "golfer") -> tuple[str, str]:
    res = client.post(
        "/api/v1/auth/signup",
        json={"email": email, "password": "Password123!", "full_name": name, "platform_role": role},
    )
    assert res.status_code == 201
    data = res.json()
    return data["access_token"], data["user"]["id"]


def _make_png_bytes(color: tuple[int, int, int] = (11, 22, 40)) -> bytes:
    buf = BytesIO()
    img = Image.new("RGB", (32, 32), color=color)
    img.save(buf, format="PNG")
    return buf.getvalue()


def test_owner_protection_admin_delegation_cross_group_isolation_and_revocation(
    client: TestClient,
) -> None:
    owner_tok, owner_uid = _signup(client, "owner.a@example.com", "Owner A", "organizer")
    admin_tok, _ = _signup(client, "admin.a@example.com", "Admin A", "golfer")
    golfer_tok, _ = _signup(client, "golfer.a@example.com", "Golfer A", "golfer")
    outsider_tok, _ = _signup(client, "owner.b@example.com", "Owner B", "organizer")

    # Owner A creates Group A; Owner B creates Group B
    ga = client.post("/api/v1/groups", headers=_hdr(owner_tok), json={"name": "Private Group A"}).json()
    gb = client.post("/api/v1/groups", headers=_hdr(outsider_tok), json={"name": "Private Group B"}).json()
    ga_id, gb_id = ga["id"], gb["id"]
    owner_member_id = ga["members"][0]["id"]
    assert ga["members"][0]["group_role"] == "owner"

    # Owner A adds Admin A and Golfer A
    m_admin = client.post(
        f"/api/v1/groups/{ga_id}/members",
        headers=_hdr(owner_tok),
        json={"email": "admin.a@example.com", "full_name": "Admin A"},
    ).json()
    m_golfer = client.post(
        f"/api/v1/groups/{ga_id}/members",
        headers=_hdr(owner_tok),
        json={"email": "golfer.a@example.com", "full_name": "Golfer A"},
    ).json()

    # Owner promotes Admin A (without delegated admin-management yet)
    promo = client.post(
        f"/api/v1/groups/{ga_id}/members/{m_admin['id']}/promote-admin",
        headers=_hdr(owner_tok),
        json={"can_manage_admins": False},
    )
    assert promo.status_code == 200
    assert promo.json()["group_role"] == "admin"

    # Admin A CANNOT remove or demote Owner A
    assert (
        client.delete(
            f"/api/v1/groups/{ga_id}/members/{owner_member_id}",
            headers=_hdr(admin_tok),
        ).status_code
        == 403
    )
    assert (
        client.post(
            f"/api/v1/groups/{ga_id}/members/{owner_member_id}/demote-admin",
            headers=_hdr(admin_tok),
        ).status_code
        == 403
    )

    # Admin A CANNOT appoint another admin without explicit delegation
    assert (
        client.post(
            f"/api/v1/groups/{ga_id}/members/{m_golfer['id']}/promote-admin",
            headers=_hdr(admin_tok),
            json={},
        ).status_code
        == 403
    )

    # Admin A CANNOT access Group B (strict cross-group isolation)
    assert client.get(f"/api/v1/groups/{gb_id}", headers=_hdr(admin_tok)).status_code == 403
    assert (
        client.post(
            f"/api/v1/groups/{gb_id}/announcements",
            headers=_hdr(admin_tok),
            json={"title": "Intrusion", "body": "Should fail"},
        ).status_code
        == 403
    )

    # Admin A CAN post announcements in Group A
    ann = client.post(
        f"/api/v1/groups/{ga_id}/announcements",
        headers=_hdr(admin_tok),
        json={"title": "Tee Times Set", "body": "Check in by 7:30 AM", "is_pinned": True},
    )
    assert ann.status_code == 201

    # Owner grants explicit delegation -> Admin A can now promote Golfer A, but still cannot touch Owner
    assert (
        client.patch(
            f"/api/v1/groups/{ga_id}/settings",
            headers=_hdr(admin_tok),
            json={"allow_admins_manage_admins": True},
        ).status_code
        == 403
    )
    assert (
        client.patch(
            f"/api/v1/groups/{ga_id}/settings",
            headers=_hdr(owner_tok),
            json={"allow_admins_manage_admins": True},
        ).status_code
        == 200
    )
    client.post(
        f"/api/v1/groups/{ga_id}/members/{m_admin['id']}/promote-admin",
        headers=_hdr(owner_tok),
        json={"can_manage_admins": True},
    )
    assert (
        client.post(
            f"/api/v1/groups/{ga_id}/members/{m_golfer['id']}/promote-admin",
            headers=_hdr(admin_tok),
            json={},
        ).status_code
        == 200
    )

    # Demote & remove Golfer A -> Golfer A immediately loses private group access
    assert (
        client.post(
            f"/api/v1/groups/{ga_id}/members/{m_golfer['id']}/demote-admin",
            headers=_hdr(owner_tok),
        ).status_code
        == 200
    )
    rem = client.delete(
        f"/api/v1/groups/{ga_id}/members/{m_golfer['id']}",
        headers=_hdr(admin_tok),
    )
    assert rem.status_code == 200
    assert rem.json()["access_revoked"] is True
    assert client.get(f"/api/v1/groups/{ga_id}", headers=_hdr(golfer_tok)).status_code == 403
    _ = owner_uid


def test_secure_invitations_expiry_revocation_identity_verification_and_media_security(
    client: TestClient,
    db_session: Session,
) -> None:
    owner_tok, _ = _signup(client, "leader.inv@example.com", "Leader Inv", "organizer")
    outsider_tok, _ = _signup(client, "outsider.inv@example.com", "Outsider", "golfer")

    group = client.post("/api/v1/groups", headers=_hdr(owner_tok), json={"name": "Coastal Invite Club"}).json()
    gid = group["id"]
    trip = client.post(
        "/api/v1/trips",
        headers=_hdr(owner_tok),
        json={"group_id": gid, "title": "2027 Coastal Trip", "target_budget_per_player": "2200"},
    ).json()
    tid = trip["id"]

    # Invitation cannot grant admin or owner role
    bad_inv = client.post(
        f"/api/v1/groups/{gid}/invitations",
        headers=_hdr(owner_tok),
        json={"scope_type": "group", "granted_group_role": "admin"},
    )
    assert bad_inv.status_code == 400

    # Upload a valid PNG trip photo + reject bad file types & corrupt payloads
    bad_type = client.post(
        f"/api/v1/groups/{gid}/media",
        headers=_hdr(owner_tok),
        files={"file": ("notes.txt", b"hello", "text/plain")},
        data={"asset_kind": "group_photo"},
    )
    assert bad_type.status_code == 400

    corrupt = client.post(
        f"/api/v1/groups/{gid}/media",
        headers=_hdr(owner_tok),
        files={"file": ("fake.png", b"not-a-real-png", "image/png")},
        data={"asset_kind": "group_photo"},
    )
    assert corrupt.status_code == 400

    png_bytes = _make_png_bytes()
    upload = client.post(
        f"/api/v1/groups/{gid}/media",
        headers=_hdr(owner_tok),
        files={"file": ("fairway.png", png_bytes, "image/png")},
        data={"asset_kind": "trip_cover", "trip_id": tid, "caption": "Sunrise on #18"},
    )
    assert upload.status_code == 201
    asset_id = upload.json()["id"]

    # Unauthorized outsider cannot stream the private image
    assert client.get(f"/api/v1/media/{asset_id}/file").status_code == 403
    assert (
        client.get(f"/api/v1/media/{asset_id}/file", headers=_hdr(outsider_tok)).status_code == 403
    )

    # Create opaque email-locked trip share invitation
    inv_res = client.post(
        f"/api/v1/groups/{gid}/invitations",
        headers=_hdr(owner_tok),
        json={
            "scope_type": "trip",
            "trip_id": tid,
            "invited_email": "guest.golfer@example.com",
            "invited_name": "Invited Golfer",
            "label": "WhatsApp Trip Share",
            "expires_in_hours": 48,
        },
    )
    assert inv_res.status_code == 201
    inv_id = inv_res.json()["id"]
    raw_token = inv_res.json()["share_token"]
    assert gid not in raw_token and tid not in raw_token

    # Unauthenticated preview works & allows viewing shared image via invite_token
    prev = client.get(f"/api/v1/invite/{raw_token}")
    assert prev.status_code == 200
    assert prev.json()["trip"]["title"] == "2027 Coastal Trip"
    assert len(prev.json()["shared_images"]) == 1
    assert (
        client.get(f"/api/v1/media/{asset_id}/file?invite_token={raw_token}").status_code == 200
    )

    # Wrong email rejected on verification
    wrong_email = client.post(
        f"/api/v1/invite/{raw_token}/verify",
        json={"email": "wrong@example.com", "full_name": "Wrong Person"},
    )
    assert wrong_email.status_code == 403

    # Correct email verifies identity -> receives scoped invited_golfer JWT
    verify = client.post(
        f"/api/v1/invite/{raw_token}/verify",
        json={"email": "guest.golfer@example.com", "full_name": "Invited Golfer", "handicap_index": 13.2},
    )
    assert verify.status_code == 200
    invited_tok = verify.json()["auth"]["access_token"]
    assert verify.json()["group_role"] == "invited_golfer"

    # Invited golfer CAN view group & stream image, CANNOT upload/delete media or create invites
    assert client.get(f"/api/v1/groups/{gid}", headers=_hdr(invited_tok)).status_code == 200
    assert client.get(f"/api/v1/media/{asset_id}/file", headers=_hdr(invited_tok)).status_code == 200
    assert (
        client.post(
            f"/api/v1/groups/{gid}/media",
            headers=_hdr(invited_tok),
            files={"file": ("hack.png", png_bytes, "image/png")},
            data={"asset_kind": "group_photo"},
        ).status_code
        == 403
    )
    assert client.delete(f"/api/v1/media/{asset_id}", headers=_hdr(invited_tok)).status_code == 403
    assert (
        client.post(
            f"/api/v1/media/{asset_id}/set-cover",
            headers=_hdr(invited_tok),
            json={"trip_id": tid},
        ).status_code
        == 403
    )

    # Owner can promote photo to trip cover, replace, and delete image cleanly
    set_cov = client.post(
        f"/api/v1/media/{asset_id}/set-cover",
        headers=_hdr(owner_tok),
        json={"trip_id": tid},
    )
    assert set_cov.status_code == 200
    assert set_cov.json()["cover_image_url"] == f"/api/v1/media/{asset_id}/file"
    rep = client.post(
        f"/api/v1/media/{asset_id}/replace",
        headers=_hdr(owner_tok),
        files={"file": ("fairway2.png", _make_png_bytes((22, 51, 38)), "image/png")},
        data={"caption": "Updated sunset shot"},
    )
    assert rep.status_code == 200
    assert rep.json()["caption"] == "Updated sunset shot"

    # Revoking invitation immediately blocks preview & image access via invite_token
    rev = client.post(f"/api/v1/invitations/{inv_id}/revoke", headers=_hdr(owner_tok))
    assert rev.status_code == 200
    assert client.get(f"/api/v1/invite/{raw_token}").status_code == 410
    assert (
        client.get(f"/api/v1/media/{asset_id}/file?invite_token={raw_token}").status_code == 410
    )

    # Expired invitation returns 410
    inv2 = client.post(
        f"/api/v1/groups/{gid}/invitations",
        headers=_hdr(owner_tok),
        json={"scope_type": "group", "label": "Short Invite"},
    ).json()
    db_inv2 = db_session.get(SecureInvitation, inv2["id"])
    assert db_inv2 is not None
    db_inv2.expires_at = datetime.now(timezone.utc) - timedelta(minutes=5)
    db_session.commit()
    assert client.get(f"/api/v1/invite/{inv2['share_token']}").status_code == 410

    # Delete media asset cleanly
    assert client.delete(f"/api/v1/media/{asset_id}", headers=_hdr(owner_tok)).status_code == 200
