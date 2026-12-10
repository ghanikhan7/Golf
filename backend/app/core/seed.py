"""Idempotent final evaluation demo seed data matching BRD/PRD v2.0 + Approved Access Model."""

from datetime import date, datetime, timedelta, timezone
from decimal import Decimal
from pathlib import Path
import shutil

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.core.group_auth import hash_invite_token
from app.core.security import hash_password
from app.models import (
    AllocationMethod,
    AuditEvent,
    Decision,
    DecisionCategory,
    DecisionOption,
    DecisionRecord,
    DecisionStatus,
    FinancialReconciliation,
    Group,
    GroupAnnouncement,
    GroupMembership,
    GroupRole,
    ItineraryItem,
    MediaAsset,
    NotificationItem,
    ObligationStatus,
    Participant,
    ParticipantObligation,
    ParticipantRole,
    PaymentConfirmationStatus,
    PaymentRecord,
    PlatformRole,
    RSVPStatus,
    RoomAssignment,
    ScoreConflict,
    ScoreEvent,
    SecureInvitation,
    SupportIssue,
    TravelDetail,
    Trip,
    TripCostCommitment,
    TripStatus,
    User,
    Vote,
    VotingMethod,
)

DEMO_PASSWORD_PLAIN = "SqueezDemo2026!"
FRONTEND_IMAGES_DIR = Path(__file__).resolve().parents[3] / "frontend" / "public" / "images"
UPLOAD_DIR = Path(__file__).resolve().parents[2] / "storage" / "uploads"

AVATAR_CYCLE = [
    "/images/group-social.png",
    "/images/equipment-detail.png",
    "/images/dest-pinehurst.png",
    "/images/resort-clubhouse.png",
]


def _seed_media_file(
    db: Session,
    *,
    source_name: str,
    storage_name: str,
    group_id: str,
    trip_id: str | None,
    asset_kind: str,
    caption: str,
    uploaded_by_user_id: str,
    uploaded_by_name: str,
) -> MediaAsset | None:
    """Copy a local curated golf PNG into backend/storage/uploads and register MediaAsset."""
    src = FRONTEND_IMAGES_DIR / source_name
    if not src.exists():
        return None
    UPLOAD_DIR.mkdir(parents=True, exist_ok=True)
    dst = UPLOAD_DIR / storage_name
    if not dst.exists():
        shutil.copy2(src, dst)
    asset = MediaAsset(
        group_id=group_id,
        trip_id=trip_id,
        asset_kind=asset_kind,
        storage_filename=storage_name,
        original_filename=source_name,
        content_type="image/png",
        file_size_bytes=dst.stat().st_size,
        caption=caption,
        uploaded_by_user_id=uploaded_by_user_id,
        uploaded_by_name=uploaded_by_name,
    )
    db.add(asset)
    db.flush()
    return asset


def seed_demo_data(db: Session) -> None:
    """Idempotently populate the single consistent final SQUEEZ demo dataset."""
    existing_group = db.scalar(
        select(Group).where(Group.slug == "pinehurst-links-founders")
    )
    if existing_group is not None:
        return

    now = datetime.now(timezone.utc)
    pw_hash = hash_password(DEMO_PASSWORD_PLAIN)

    # 1. Demo personas: 7 core roles + 6 golfers (12 golfers in flagship group + 1 guest spectator)
    demo_specs = [
        ("graham@squeez.demo", "Graham Mercer", PlatformRole.ORGANIZER.value, Decimal("6.8"), "Scratch / Low Single", "ORD", "$2,500 - $4,000"),
        ("claire@squeez.demo", "Claire Vance", PlatformRole.CO_ORGANIZER.value, Decimal("9.4"), "Single Digit", "JFK", "$2,500 - $4,000"),
        ("david@squeez.demo", "David Sterling", PlatformRole.TREASURER.value, Decimal("11.2"), "Mid Handicap", "BOS", "$2,000 - $3,200"),
        ("marcus@squeez.demo", "Marcus Vance", PlatformRole.CAPTAIN.value, Decimal("5.1"), "Low Single", "ATL", "$2,500 - $4,500"),
        ("jordan@squeez.demo", "Jordan Brooks", PlatformRole.GOLFER.value, Decimal("14.3"), "Mid Handicap", "DFW", "$1,800 - $2,800"),
        ("elena@squeez.demo", "Elena Rostova", PlatformRole.GUEST.value, None, "Spectator", "LGA", "N/A"),
        ("ops@squeez.demo", "Nadia Thorne (Ops)", PlatformRole.OPERATIONS.value, Decimal("10.0"), "Mid Handicap", "RDU", "Internal"),
        ("liam@squeez.demo", "Liam O'Connor", PlatformRole.GOLFER.value, Decimal("8.2"), "Single Digit", "EWR", "$2,200 - $3,400"),
        ("noah@squeez.demo", "Noah Whitaker", PlatformRole.GOLFER.value, Decimal("13.7"), "Mid Handicap", "CLT", "$1,800 - $2,600"),
        ("ethan@squeez.demo", "Ethan Caldwell", PlatformRole.GOLFER.value, Decimal("16.4"), "Recreational", "DEN", "$1,600 - $2,500"),
        ("caleb@squeez.demo", "Caleb Mercer", PlatformRole.GOLFER.value, Decimal("7.9"), "Single Digit", "ORD", "$2,400 - $3,800"),
        ("owen@squeez.demo", "Owen Takahashi", PlatformRole.GOLFER.value, Decimal("10.8"), "Mid Handicap", "SFO", "$2,500 - $4,000"),
        ("miles@squeez.demo", "Miles Kensington", PlatformRole.GOLFER.value, Decimal("12.5"), "Mid Handicap", "SEA", "$2,000 - $3,200"),
    ]

    users: dict[str, User] = {}
    for idx, (email, name, role, hcp, exp, airport, budget) in enumerate(demo_specs):
        existing = db.scalar(select(User).where(User.email == email))
        if existing:
            existing.avatar_url = AVATAR_CYCLE[idx % len(AVATAR_CYCLE)]
            users[email] = existing
            continue
        u = User(
            email=email,
            password_hash=pw_hash,
            full_name=name,
            avatar_url=AVATAR_CYCLE[idx % len(AVATAR_CYCLE)],
            platform_role=role,
            handicap_index=hcp,
            golf_experience=exp,
            home_airport=airport,
            budget_range=budget,
            preferred_destinations_json=["Pinehurst, NC", "Bandon Dunes, OR", "Kiawah Island, SC"],
            travel_preferences_json={
                "direct_flight_preferred": True,
                "room_preference": "Single King" if idx in (0, 2, 3) else "Shared Suite",
            },
            golf_preferences_json={
                "caddie_preferred": idx % 2 == 0,
                "walking_preferred": True,
                "rounds_per_day": 1 if idx > 6 else 2,
            },
            preference_reuse_consent=True,
            is_demo_account=True,
            bio=f"Demo persona ({role}) for SQUEEZ Golf Trips evaluation.",
        )
        db.add(u)
        users[email] = u
    db.flush()

    organizer = users["graham@squeez.demo"]
    co_org = users["claire@squeez.demo"]
    treasurer = users["david@squeez.demo"]
    captain = users["marcus@squeez.demo"]
    golfer = users["jordan@squeez.demo"]
    guest = users["elena@squeez.demo"]

    # 2. Flagship Group: 1 Owner + 2 Delegated Admins + 9 Invited Golfers = 12 Golfers Total
    group = Group(
        name="Pinehurst & Links Founders Club",
        slug="pinehurst-links-founders",
        description=(
            "Private 12-golfer championship travel society established in 2021. "
            "Dedicated to classic walking architecture, transparent group decisions, and annual match-play traditions."
        ),
        home_club="Chicago Golf Club",
        captain_name=captain.full_name,
        owner_user_id=organizer.id,
        default_currency="USD",
        profile_image_url="/images/resort-clubhouse.png",
        cover_image_url="/images/dest-pinehurst.png",
        allow_admins_manage_admins=False,
        house_rules_json={
            "max_handicap_cap": 24,
            "gimme_circle_inches": 18,
            "format_tradition": "Ryder Cup Match Play + Net Stableford",
        },
    )
    db.add(group)
    db.flush()

    golfer_roster = [
        ("graham@squeez.demo", ParticipantRole.ORGANIZER.value, GroupRole.OWNER.value, True),
        ("claire@squeez.demo", ParticipantRole.CO_ORGANIZER.value, GroupRole.ADMIN.value, True),
        ("david@squeez.demo", ParticipantRole.TREASURER.value, GroupRole.ADMIN.value, False),
        ("marcus@squeez.demo", ParticipantRole.CAPTAIN.value, GroupRole.INVITED_GOLFER.value, False),
        ("jordan@squeez.demo", ParticipantRole.GOLFER.value, GroupRole.INVITED_GOLFER.value, False),
        ("liam@squeez.demo", ParticipantRole.GOLFER.value, GroupRole.INVITED_GOLFER.value, False),
        ("noah@squeez.demo", ParticipantRole.GOLFER.value, GroupRole.INVITED_GOLFER.value, False),
        ("ethan@squeez.demo", ParticipantRole.GOLFER.value, GroupRole.INVITED_GOLFER.value, False),
        ("caleb@squeez.demo", ParticipantRole.GOLFER.value, GroupRole.INVITED_GOLFER.value, False),
        ("owen@squeez.demo", ParticipantRole.GOLFER.value, GroupRole.INVITED_GOLFER.value, False),
        ("miles@squeez.demo", ParticipantRole.GOLFER.value, GroupRole.INVITED_GOLFER.value, False),
        ("ops@squeez.demo", ParticipantRole.GOLFER.value, GroupRole.INVITED_GOLFER.value, False),
    ]
    for email, p_role, g_role, can_adm in golfer_roster:
        u = users[email]
        db.add(
            GroupMembership(
                group_id=group.id,
                user_id=u.id,
                role=p_role,
                group_role=g_role,
                can_manage_admins=can_adm,
                status="active",
            )
        )

    # 3. Upcoming Active Trip: 2027 Autumn Invitational
    active_trip = Trip(
        group_id=group.id,
        title="2027 Autumn Invitational",
        destination="Sandhills / Coastal Shortlist (Voting Open)",
        status=TripStatus.DECIDING.value,
        start_date=date(2027, 10, 14),
        end_date=date(2027, 10, 18),
        proposed_dates_json=["2027-10-14 to 2027-10-18", "2027-10-21 to 2027-10-25"],
        trip_character="Walking championship courses, single-malt fireside evenings, competitive net cup",
        target_budget_per_player=Decimal("2650.00"),
        currency="USD",
        preferences_json={"min_rounds": 4, "caddie_program": True},
        cover_image_url="/images/hero-links.png",
        accommodation_summary="The Carolina Hotel Manor Suites / Oceanfront Villas (4 nights)",
        golf_course_summary="4–5 Championship Walking Rounds (Pinehurst No. 2/4/10, Bandon, Streamsong, or Kiawah Ocean)",
        notes="Flagship 12-golfer upcoming trip with live destination voting and non-custodial deposit tracking.",
    )
    db.add(active_trip)
    db.flush()

    participants_by_email: dict[str, Participant] = {}
    for idx, (email, p_role, _, _) in enumerate(golfer_roster):
        u = users[email]
        rsvp = RSVPStatus.CONFIRMED.value if idx < 10 else RSVPStatus.INTERESTED.value
        p = Participant(
            trip_id=active_trip.id,
            user_id=u.id,
            full_name=u.full_name,
            email=u.email,
            role=p_role,
            rsvp_status=rsvp,
            handicap_index=u.handicap_index,
            room_preference="Single King" if idx in (0, 2, 3) else "Double Queen",
            travel_notes=f"Arriving from {u.home_airport or 'ORD'}",
        )
        db.add(p)
        participants_by_email[email] = p

    # Guest spectator for BR-14 privacy demonstration
    db.add(
        Participant(
            trip_id=active_trip.id,
            user_id=guest.id,
            full_name=guest.full_name,
            email=guest.email,
            role=ParticipantRole.GUEST.value,
            rsvp_status=RSVPStatus.CONFIRMED.value,
            financial_exempt=True,
            exemption_reason="Non-playing spectator",
            exemption_approved_by=organizer.full_name,
        )
    )
    db.flush()

    # 4. Archived Completed Trip: 2026 Scottish Highlands Cup
    past_trip = Trip(
        group_id=group.id,
        title="2026 Scottish Highlands Cup",
        destination="Royal Dornoch & Nairn, Scotland",
        status=TripStatus.CLOSED.value,
        start_date=date(2026, 7, 9),
        end_date=date(2026, 7, 13),
        target_budget_per_player=Decimal("3200.00"),
        currency="USD",
        cover_image_url="/images/dest-bandon.png",
        accommodation_summary="Links House at Royal Dornoch (4 nights)",
        golf_course_summary="Royal Dornoch Championship, Nairn GC, Castle Stuart, Brora GC",
        is_archived=True,
        closed_at=datetime(2026, 7, 20, 16, 0, tzinfo=timezone.utc),
        notes="Completed & archived championship trip; Team Atlantic won 14.5 – 9.5; reconciled within $0.00 variance.",
    )
    db.add(past_trip)
    db.flush()

    # 5. Group Announcements
    db.add_all(
        [
            GroupAnnouncement(
                group_id=group.id,
                trip_id=active_trip.id,
                author_user_id=organizer.id,
                author_name=organizer.full_name,
                title="Late Option Added: Kiawah Island Ocean Course Quote Received",
                body=(
                    "Kiawah Group Sales sent a $2,450/golfer oceanfront villa package after initial v1 voting opened. "
                    "Voting is reopened on Option Set v2 so everyone can review before we lock the final destination."
                ),
                is_pinned=True,
            ),
            GroupAnnouncement(
                group_id=group.id,
                trip_id=active_trip.id,
                author_user_id=co_org.id,
                author_name=co_org.full_name,
                title="Rooming & Flight Window Reminder",
                body="Confirm single-room requests and Thursday arrival windows in Commit & Pay before May 1.",
                is_pinned=False,
            ),
            GroupAnnouncement(
                group_id=group.id,
                trip_id=past_trip.id,
                author_user_id=treasurer.id,
                author_name=treasurer.full_name,
                title="2026 Scottish Highlands Cup Archive & Reconciliation Complete",
                body="All $25,600.00 in vendor costs and player payments reconciled to $0.00 variance. Photos archived.",
                is_pinned=False,
            ),
        ]
    )

    # 6. Seeded Media Assets (real files in backend/storage/uploads)
    _seed_media_file(
        db,
        source_name="dest-pinehurst.png",
        storage_name="demo_group_cover_pinehurst.png",
        group_id=group.id,
        trip_id=None,
        asset_kind="group_cover",
        caption="Pinehurst & Links Founders Club — Championship Sandhills",
        uploaded_by_user_id=organizer.id,
        uploaded_by_name=organizer.full_name,
    )
    _seed_media_file(
        db,
        source_name="group-social.png",
        storage_name="demo_trip2027_foursome.png",
        group_id=group.id,
        trip_id=active_trip.id,
        asset_kind="trip_photo",
        caption="Morning foursome walk — 2027 Autumn Invitational preview",
        uploaded_by_user_id=co_org.id,
        uploaded_by_name=co_org.full_name,
    )
    _seed_media_file(
        db,
        source_name="resort-clubhouse.png",
        storage_name="demo_trip2027_clubhouse.png",
        group_id=group.id,
        trip_id=active_trip.id,
        asset_kind="trip_photo",
        caption="Clubhouse terrace overlooking the 18th green at dusk",
        uploaded_by_user_id=organizer.id,
        uploaded_by_name=organizer.full_name,
    )
    _seed_media_file(
        db,
        source_name="dest-bandon.png",
        storage_name="demo_trip2026_highlands.png",
        group_id=group.id,
        trip_id=past_trip.id,
        asset_kind="trip_photo",
        caption="2026 Scottish Highlands Cup — Coastal links finale",
        uploaded_by_user_id=organizer.id,
        uploaded_by_name=organizer.full_name,
    )

    # 7. Decisions (Ranked Choice with late-arriving v2 option + revision history, Approval poll, and Finalized DecisionRecord)
    dec_dest = Decision(
        trip_id=active_trip.id,
        category=DecisionCategory.DESTINATION.value,
        title="2027 Championship Destination & Resort Package",
        description=(
            "Compare curated 4-night, 4–5 round packages. Kiawah Island arrived as a v2 late option; "
            "reopened for group review before final lock."
        ),
        status=DecisionStatus.REOPENED.value,
        voting_method=VotingMethod.RANKED_CHOICE.value,
        option_set_version=2,
        deadline_at=now + timedelta(days=10),
        timezone="America/New_York",
        late_option_pending=False,
        late_option_action="reopen",
        late_option_justification="Kiawah Ocean Course quote meets the $2,500 budget cap; reopened so v1 voters can compare.",
        created_by_user_id=organizer.id,
    )
    db.add(dec_dest)
    db.flush()

    opt_pinehurst = DecisionOption(
        decision_id=dec_dest.id,
        label="Pinehurst Resort (Sandhills, NC)",
        destination_region="North Carolina, USA",
        summary="Historic Donald Ross championship golf featuring No. 2, No. 4, No. 8, and No. 10.",
        courses_json=["Pinehurst No. 2", "Pinehurst No. 4", "Pinehurst No. 8", "No. 10"],
        resort_details_json={"property": "The Carolina Hotel", "room_config": "6 Double Queens + 2 Manor Suites"},
        estimated_cost=Decimal("2650.00"),
        travel_info_json={"nearest_airport": "RDU (70 min transfer)", "direct_flights": "High"},
        inclusions_json=["4 nights lodging", "5 rounds + forecaddie", "Daily breakfast"],
        exclusions_json=["Airfare", "Caddie gratuities"],
        source="Pinehurst Group Sales Quote #PH-2027-88",
        added_by_name=organizer.full_name,
        added_by_user_id=organizer.id,
        last_verified_at=now - timedelta(days=2),
        expires_at=now + timedelta(days=14),
        option_version=1,
        image_url="/images/dest-pinehurst.png",
    )
    opt_bandon = DecisionOption(
        decision_id=dec_dest.id,
        label="Bandon Dunes Golf Resort (Bandon, OR)",
        destination_region="Oregon Coast, USA",
        summary="Pure walking links golf on Pacific cliffs across Pacific Dunes, Bandon Dunes, and Sheep Ranch.",
        courses_json=["Pacific Dunes", "Bandon Dunes", "Bandon Trails", "Sheep Ranch"],
        resort_details_json={"property": "Chrome Lake Cottages", "room_config": "3 Four-Bedroom Cottages"},
        estimated_cost=Decimal("2950.00"),
        travel_info_json={"nearest_airport": "OTH / EUG (2.5 hr drive)", "direct_flights": "Moderate"},
        inclusions_json=["4 nights cottage stay", "4 walking rounds", "Shorty's warm-up"],
        exclusions_json=["Walking caddies", "Rental cars"],
        source="Bandon Group Reservations Desk",
        added_by_name=co_org.full_name,
        added_by_user_id=co_org.id,
        last_verified_at=now - timedelta(days=4),
        expires_at=now + timedelta(days=9),
        option_version=1,
        image_url="/images/dest-bandon.png",
    )
    opt_streamsong = DecisionOption(
        decision_id=dec_dest.id,
        label="Streamsong Resort (Bowling Green, FL)",
        destination_region="Central Florida, USA",
        summary="Sculpted sand-dune golf by Coore & Crenshaw, Tom Doak, and Gil Hanse with lakeside suites.",
        courses_json=["Streamsong Red", "Streamsong Blue", "Streamsong Black"],
        resort_details_json={"property": "The Lodge at Streamsong", "room_config": "12 Private King Rooms"},
        estimated_cost=Decimal("2350.00"),
        travel_info_json={"nearest_airport": "TPA / MCO (75 min)", "direct_flights": "Very High"},
        inclusions_json=["4 nights private rooms", "4 rounds", "Airport shuttle"],
        exclusions_json=["Airfare", "Caddie fees"],
        source="Streamsong Tournament Coordinator",
        added_by_name=captain.full_name,
        added_by_user_id=captain.id,
        last_verified_at=now - timedelta(days=1),
        expires_at=now + timedelta(days=18),
        option_version=1,
        image_url="/images/dest-streamsong.png",
    )
    opt_kiawah = DecisionOption(
        decision_id=dec_dest.id,
        label="Kiawah Island Golf Resort (Ocean Course, SC)",
        destination_region="South Carolina, USA",
        summary="Late-arriving coastal quote: Atlantic Ocean Course + Osprey Point with 45-min Charleston transfer.",
        courses_json=["The Ocean Course", "Osprey Point", "Oak Point", "Turtle Point"],
        resort_details_json={"property": "Oceanfront Villas & The Sanctuary", "room_config": "3 Four-Bedroom Villas"},
        estimated_cost=Decimal("2450.00"),
        travel_info_json={"nearest_airport": "CHS (45 min transfer)", "direct_flights": "High"},
        inclusions_json=["4 nights oceanfront villa", "4 championship rounds", "Welcome dinner"],
        exclusions_json=["Airfare", "Caddie gratuities"],
        source="Kiawah Group Sales Quote #KI-2027-19",
        added_by_name=organizer.full_name,
        added_by_user_id=organizer.id,
        last_verified_at=now - timedelta(hours=6),
        expires_at=now + timedelta(days=12),
        option_version=2,
        is_late_addition=True,
        image_url="/images/dest-kiawah.png",
    )
    db.add_all([opt_pinehurst, opt_bandon, opt_streamsong, opt_kiawah])
    db.flush()

    # Superseded v1 vote for Jordan + revised v2 vote (demonstrating revision history)
    jordan_p = participants_by_email["jordan@squeez.demo"]
    db.add(
        Vote(
            decision_id=dec_dest.id,
            participant_id=jordan_p.id,
            user_id=jordan_p.user_id,
            voting_method=VotingMethod.RANKED_CHOICE.value,
            option_set_version=1,
            primary_option_id=opt_streamsong.id,
            response_payload_json={"ranked_option_ids": [opt_streamsong.id, opt_pinehurst.id, opt_bandon.id]},
            structured_reasons_json=["price", "direct_flight"],
            max_budget=Decimal("2750.00"),
            group_note="Initial v1 ballot before Kiawah quote arrived.",
            organizer_only_note="CONFIDENTIAL ORGANIZER NOTE: Recovering from knee surgery, need cart exemption.",
            revision_number=1,
            is_current=False,
            superseded_at=now - timedelta(hours=3),
        )
    )

    seed_current_votes = [
        ("graham@squeez.demo", 2, 1, opt_pinehurst.id, [opt_pinehurst.id, opt_kiawah.id, opt_streamsong.id, opt_bandon.id], ["course_quality", "direct_flight", "lodging"], None, Decimal("3000.00"), [], False, "Pinehurst No. 2 + No. 10 gives the deepest championship rotation.", "Organizer note: Hold 2 single manor rooms quietly if Noah drops."),
        ("claire@squeez.demo", 2, 1, opt_kiawah.id, [opt_kiawah.id, opt_pinehurst.id, opt_bandon.id, opt_streamsong.id], ["course_quality", "amenities", "dining"], None, Decimal("3100.00"), [], False, "Kiawah Ocean Course + Charleston airport access is hard to beat.", None),
        ("marcus@squeez.demo", 1, 1, opt_bandon.id, [opt_bandon.id, opt_pinehurst.id, opt_streamsong.id], ["course_quality", "difficulty"], "Acceptable if caddies are confirmed for all morning rounds.", Decimal("3200.00"), [], False, "Pacific Dunes + Sheep Ranch is unbeatable for match play.", "Private to organizer: Prefer paired with low-handicaps in Flight A."),
        ("jordan@squeez.demo", 2, 2, opt_kiawah.id, [opt_kiawah.id, opt_streamsong.id, opt_pinehurst.id, opt_bandon.id], ["price", "direct_flight", "room"], "Kiawah works great under $2,500 with CHS direct flights.", Decimal("2600.00"), ["Cannot depart before Thursday 4pm CT"], False, "Updated to v2: Kiawah hits the sweet spot of cost and travel.", "CONFIDENTIAL ORGANIZER NOTE: Recovering from knee surgery, need cart exemption."),
        ("ethan@squeez.demo", 1, 1, opt_streamsong.id, [opt_streamsong.id, opt_pinehurst.id, opt_bandon.id], ["price", "travel_time"], "Cannot exceed $2,500 budget cap.", Decimal("2500.00"), ["Hard budget cap $2,500"], True, "Bandon travel + cost pushes beyond my October budget.", "Organizer-only: Bonus payout isn't until November so need split deposit."),
        ("david@squeez.demo", 2, 1, opt_pinehurst.id, [opt_pinehurst.id, opt_kiawah.id, opt_streamsong.id, opt_bandon.id], ["lodging", "course_quality"], None, Decimal("2800.00"), [], False, "Both Pinehurst and Kiawah keep group deposit exposure manageable.", None),
    ]
    for email, opt_ver, rev_num, primary_id, ranked_ids, reasons, cond, max_b, hard_c, blocked, g_note, o_note in seed_current_votes:
        p = participants_by_email[email]
        db.add(
            Vote(
                decision_id=dec_dest.id,
                participant_id=p.id,
                user_id=p.user_id,
                voting_method=VotingMethod.RANKED_CHOICE.value,
                option_set_version=opt_ver,
                primary_option_id=primary_id,
                response_payload_json={"ranked_option_ids": ranked_ids},
                structured_reasons_json=reasons,
                conditional_acceptance=cond,
                max_budget=max_b,
                hard_constraints_json=hard_c,
                is_blocked=blocked,
                group_note=g_note,
                organizer_only_note=o_note,
                revision_number=rev_num,
                is_current=True,
            )
        )

    # Second decision (Approval voting method) on 2027 trip
    dec_format = Decision(
        trip_id=active_trip.id,
        category=DecisionCategory.FORMAT.value,
        title="2027 Competition Format & Side Games",
        description="Approve all competition formats you would enjoy playing across the 4 rounds.",
        status=DecisionStatus.OPEN.value,
        voting_method=VotingMethod.APPROVAL.value,
        option_set_version=1,
        deadline_at=now + timedelta(days=14),
        created_by_user_id=captain.id,
    )
    db.add(dec_format)
    db.flush()
    fmt_ryder = DecisionOption(decision_id=dec_format.id, label="Ryder Cup Two-Team Match Play", summary="Fourball, Foursomes & Sunday Singles.", source="Captain Proposal", added_by_name=captain.full_name, option_version=1)
    fmt_stab = DecisionOption(decision_id=dec_format.id, label="Cumulative Net Stableford Cup", summary="Individual net points across all 4 rounds.", source="Captain Proposal", added_by_name=captain.full_name, option_version=1)
    db.add_all([fmt_ryder, fmt_stab])
    db.flush()

    # Finalized Decision + Immutable DecisionRecord on 2026 Scottish Highlands Cup
    dec_2026 = Decision(
        trip_id=past_trip.id,
        category=DecisionCategory.DESTINATION.value,
        title="2026 Summer Overseas Host Region",
        description="Finalized selection for the 2026 championship links trip.",
        status=DecisionStatus.FINALIZED.value,
        voting_method=VotingMethod.SINGLE_CHOICE.value,
        option_set_version=1,
        finalized_at=datetime(2026, 2, 10, 18, 0, tzinfo=timezone.utc),
        created_by_user_id=organizer.id,
    )
    db.add(dec_2026)
    db.flush()
    opt_dornoch = DecisionOption(
        decision_id=dec_2026.id,
        label="Royal Dornoch & Nairn (Highlands)",
        destination_region="Scotland, UK",
        estimated_cost=Decimal("3200.00"),
        courses_json=["Royal Dornoch", "Nairn GC", "Castle Stuart"],
        source="Highlands Golf Concierge",
        added_by_name=organizer.full_name,
        option_version=1,
        image_url="/images/dest-bandon.png",
    )
    db.add(opt_dornoch)
    db.flush()
    dec_2026.winning_option_id = opt_dornoch.id
    db.add(
        DecisionRecord(
            decision_id=dec_2026.id,
            trip_id=past_trip.id,
            winning_option_id=opt_dornoch.id,
            option_set_version=1,
            finalized_by_user_id=organizer.id,
            finalized_by_name=organizer.full_name,
            participation_summary_json={"eligible_count": 12, "responded_count": 12, "blocked_count": 0},
            tally_breakdown_json={"method": "single_choice", "rows": [{"option_id": opt_dornoch.id, "label": opt_dornoch.label, "score": 10, "first_choice_votes": 10}]},
            reasons_summary_json={"top_reasons": [{"reason": "course_quality", "count": 11}, {"reason": "lodging", "count": 8}]},
            constraints_and_blockers_json=[],
            unresolved_objections_json=[],
            organizer_rationale="Unanimous enthusiasm for Royal Dornoch with Inverness direct connections and Links House lodging.",
            option_snapshot_json=[{"id": opt_dornoch.id, "label": opt_dornoch.label, "estimated_cost": 3200.0, "option_version": 1}],
            finalized_at=datetime(2026, 2, 10, 18, 0, tzinfo=timezone.utc),
        )
    )

    # 8. Step 2 Financial Demo Data on Active Trip
    c_deposit = TripCostCommitment(
        trip_id=active_trip.id,
        title="Resort Hold & Tee Time Deposit",
        vendor_name="Resort Group Sales Office",
        category="deposit",
        total_amount=Decimal("6000.00"),
        deposit_amount=Decimal("6000.00"),
        currency="USD",
        due_date=date(2027, 4, 15),
        non_refundable_after=date(2027, 5, 1),
        cancellation_terms="50% refundable up to 90 days prior; non-refundable inside 90 days.",
        responsible_organizer=organizer.full_name,
        organizer_fronted_amount=Decimal("1000.00"),
        sponsorship_amount=Decimal("0.00"),
        approved_unallocated_amount=Decimal("0.00"),
        allocation_method=AllocationMethod.EQUAL.value,
        is_allocated=True,
        is_at_risk=True,
        notes="Initial $500/golfer hold across 10 confirmed players + $1,000 organizer float.",
    )
    db.add(c_deposit)
    db.flush()

    confirmed_emails = [e for e, _, _, _ in golfer_roster[:10]]
    for idx, email in enumerate(confirmed_emails):
        p = participants_by_email[email]
        if idx < 5:
            status, paid = ObligationStatus.PAID.value, Decimal("500.00")
        elif idx == 5:
            status, paid = ObligationStatus.PARTIALLY_PAID.value, Decimal("250.00")
        elif idx == 6:
            status, paid = ObligationStatus.OVERDUE.value, Decimal("0.00")
        elif idx == 7:
            status, paid = ObligationStatus.DISPUTED.value, Decimal("0.00")
        else:
            status, paid = ObligationStatus.DUE.value, Decimal("0.00")

        ob = ParticipantObligation(
            trip_id=active_trip.id,
            cost_commitment_id=c_deposit.id,
            participant_id=p.id,
            title="Initial Resort & Tee-Time Deposit",
            category="deposit",
            recipient_label=f"{treasurer.full_name} (Trip Treasurer)",
            amount_due=Decimal("500.00"),
            amount_paid=paid,
            currency="USD",
            status=status,
            due_date=date(2027, 4, 15),
            is_deposit=True,
            allocation_basis="equal_10_confirmed",
            explanation="$500 equal share of $5,000 confirmed player deposit pool ($1,000 fronted by organizer).",
            is_simulated=True,
        )
        db.add(ob)
        db.flush()

        if status == ObligationStatus.PAID.value:
            db.add(PaymentRecord(trip_id=active_trip.id, obligation_id=ob.id, participant_id=p.id, payer_name=p.full_name, recipient_name=treasurer.full_name, amount=Decimal("500.00"), payment_date=date(2027, 3, 20), method_label="Zelle (External)", external_reference=f"ZL-2027-{100 + idx}", evidence_note="External transfer confirmed; SQUEEZ did not process funds.", confirmation_status=PaymentConfirmationStatus.CONFIRMED.value, confirmed_by=treasurer.full_name, confirmed_at=now - timedelta(days=5), squeez_processed=False))
        elif status == ObligationStatus.PARTIALLY_PAID.value:
            db.add(PaymentRecord(trip_id=active_trip.id, obligation_id=ob.id, participant_id=p.id, payer_name=p.full_name, recipient_name=treasurer.full_name, amount=Decimal("250.00"), payment_date=date(2027, 3, 25), method_label="Venmo (External)", external_reference="VM-2027-412", evidence_note="First installment of two; SQUEEZ did not process funds.", confirmation_status=PaymentConfirmationStatus.CONFIRMED.value, confirmed_by=treasurer.full_name, confirmed_at=now - timedelta(days=2), squeez_processed=False))
        elif status == ObligationStatus.DISPUTED.value:
            db.add(PaymentRecord(trip_id=active_trip.id, obligation_id=ob.id, participant_id=p.id, payer_name=p.full_name, recipient_name=treasurer.full_name, amount=Decimal("500.00"), payment_date=date(2027, 3, 28), method_label="Bank Wire (External)", external_reference="WR-9981", evidence_note="Payer submitted reference; awaiting clearing confirmation.", confirmation_status=PaymentConfirmationStatus.DISPUTED.value, dispute_reason="Reference WR-9981 not yet matched on treasurer statement.", squeez_processed=False))

    # 9. Active Secure Invitation Link (predictable demo token for QA preview only)
    demo_invite_token = "squeez-founders-2027-autumn-demo-invite"
    db.add(
        SecureInvitation(
            token_hash=hash_invite_token(demo_invite_token),
            token_preview=f"{demo_invite_token[:8]}…",
            scope_type="trip",
            group_id=group.id,
            trip_id=active_trip.id,
            label="2027 Autumn Invitational — WhatsApp Golfer Link",
            granted_group_role=GroupRole.INVITED_GOLFER.value,
            expires_at=now + timedelta(days=30),
            created_by_user_id=organizer.id,
            created_by_name=organizer.full_name,
        )
    )

    # 10. Planning Data (Itinerary, Rooms, Travel)
    db.add_all(
        [
            ItineraryItem(trip_id=active_trip.id, item_type="lodging", title="Resort Check-In & Welcome Putting Contest", location="Main Clubhouse Verandah", starts_at=datetime(2027, 10, 14, 15, 0, tzinfo=timezone.utc), ends_at=datetime(2027, 10, 14, 18, 30, tzinfo=timezone.utc), notes="Calcutta draw & pairings announced at 7:00 PM."),
            ItineraryItem(trip_id=active_trip.id, item_type="round", title="Round 1 — Morning Fourball Championship", location="First Tee (08:00, 08:10, 08:20)", starts_at=datetime(2027, 10, 15, 8, 0, tzinfo=timezone.utc), ends_at=datetime(2027, 10, 15, 13, 0, tzinfo=timezone.utc), notes="Ryder Cup Fourball Best-Ball Format."),
            ItineraryItem(trip_id=active_trip.id, item_type="meal", title="Founders Private Dinner & Fireside Awards", location="Manor Oak Room", starts_at=datetime(2027, 10, 16, 19, 30, tzinfo=timezone.utc), notes="Jacket optional; Day 2 standings revealed."),
            ItineraryItem(trip_id=active_trip.id, item_type="round", title="Final Round — Championship Singles", location="Championship Course (08:15 Shotgun)", starts_at=datetime(2027, 10, 17, 8, 15, tzinfo=timezone.utc), notes="Final cup presentation at 14:30."),
            RoomAssignment(trip_id=active_trip.id, property_name="Main Manor Lodge", room_label="Suite 201", room_type="Double Queen", bed_capacity=2, occupants_json=["Graham Mercer", "Claire Vance"]),
            RoomAssignment(trip_id=active_trip.id, property_name="Main Manor Lodge", room_label="Room 204", room_type="Double Queen", bed_capacity=2, occupants_json=["Jordan Brooks", "Liam O'Connor"]),
            TravelDetail(trip_id=active_trip.id, participant_id=jordan_p.id, participant_name="Jordan Brooks", arrival_airport="RDU", flight_number="AA 2184", arrives_at=datetime(2027, 10, 14, 13, 45, tzinfo=timezone.utc), departs_at=datetime(2027, 10, 18, 17, 20, tzinfo=timezone.utc), ride_group="Shuttle Van A (14:00 departure)", notes="Bringing travel bag + wedge set."),
        ]
    )

    # 11. Play Demo ScoreEvent + Open ScoreConflict
    db.add(ScoreEvent(trip_id=active_trip.id, round_key="round-1-demo", client_event_id="evt-demo-101", player_name="Marcus Vance", hole_number=7, strokes=4, scorer_name="Graham Mercer", device_id="ios-graham", is_simulated=True))
    db.add(ScoreConflict(trip_id=active_trip.id, round_key="round-1-demo", player_name="Marcus Vance", hole_number=7, existing_strokes=4, competing_strokes=5, existing_scorer="Graham Mercer", competing_scorer="Liam O'Connor", status="open", payload_json={"note": "Discrepancy on green-side bunker penalty stroke"}))

    # 12. Archived Trip Reconciliation
    db.add(
        FinancialReconciliation(
            trip_id=past_trip.id,
            total_committed_cost=Decimal("25600.00"),
            total_allocated_obligations=Decimal("25600.00"),
            total_organizer_funded=Decimal("0.00"),
            total_sponsorship=Decimal("0.00"),
            total_approved_unallocated=Decimal("0.00"),
            total_confirmed_paid=Decimal("25600.00"),
            total_refunded_or_waived=Decimal("0.00"),
            variance_amount=Decimal("0.00"),
            within_tolerance=True,
            summary_json={"status": "Closed within $0.00 variance"},
            reconciled_by=treasurer.full_name,
            reconciled_at=datetime(2026, 7, 20, 15, 30, tzinfo=timezone.utc),
        )
    )

    # 13. Notifications, Operations Issues & Audit Events
    db.add_all(
        [
            NotificationItem(user_id=organizer.id, trip_id=active_trip.id, category="decision", title="6 of 12 golfers have voted on 2027 Destination (v2)", body="Kiawah Ocean Course was added as v2; 6 golfers still need to confirm their v2 ballot.", action_href="/app/decisions"),
            NotificationItem(user_id=golfer.id, trip_id=active_trip.id, category="decision", title="Vote Reopened (v2): Kiawah Ocean Course Added", body="Review the 4 curated packages and verify your ranked choice.", action_href="/app/decisions"),
            NotificationItem(user_id=treasurer.id, trip_id=active_trip.id, category="financial", title="1 Disputed External Payment Requires Review", body="Ethan Caldwell submitted Wire Reference WR-9981 ($500.00) pending confirmation.", action_href="/app/financials"),
            SupportIssue(trip_id=active_trip.id, reported_by_name="Ethan Caldwell", category="payment_verification", severity="medium", title="External wire reference WR-9981 awaiting treasurer confirmation", description="Golfer uploaded wire reference for initial $500 deposit; treasurer requested statement match.", status="open"),
            SupportIssue(trip_id=active_trip.id, reported_by_name="Marcus Vance", category="scoring_conflict", severity="low", title="Hole 7 bunker stroke discrepancy in Round 1 demo card", description="Two devices recorded 4 vs 5 on Hole 7; flagged for captain review.", status="open"),
            AuditEvent(group_id=group.id, trip_id=active_trip.id, actor_user_id=organizer.id, actor_name=organizer.full_name, actor_role=PlatformRole.ORGANIZER.value, event_type="decision.late_option_handled", entity_type="decision", entity_id=dec_dest.id, summary="Added Kiawah Island Ocean Course (v2) and reopened ranked-choice voting."),
            AuditEvent(group_id=group.id, trip_id=past_trip.id, actor_user_id=treasurer.id, actor_name=treasurer.full_name, actor_role=PlatformRole.TREASURER.value, event_type="trip.closed", entity_type="trip", entity_id=past_trip.id, summary="Reconciled $25,600.00 within $0.00 variance and archived 2026 Scottish Highlands Cup."),
        ]
    )
    db.commit()
