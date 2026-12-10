"""Trips, participant rosters, RSVPs, planning, and trip audit routes."""

from fastapi import APIRouter, Depends
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.core.audit import record_audit_event
from app.core.database import get_db
from app.core.errors import AppError
from app.core.group_auth import require_group_admin_or_owner
from app.core.security import ORGANIZER_ROLES, get_current_user, is_guest_role
from app.models import (
    AuditEvent,
    Group,
    GroupMembership,
    ItineraryItem,
    Participant,
    ParticipantRole,
    RSVPStatus,
    RoomAssignment,
    TravelDetail,
    Trip,
    TripStatus,
    User,
)
from app.modules.trips.schemas import (
    ItineraryItemCreateRequest,
    ParticipantAddRequest,
    ParticipantOut,
    ParticipantUpdateRequest,
    RoomAssignmentCreateRequest,
    TravelDetailCreateRequest,
    TripCreateRequest,
    TripDetailOut,
    TripOut,
    TripUpdateRequest,
)

router = APIRouter(prefix="/trips", tags=["trips"])

VALID_TRIP_STATUSES = {s.value for s in TripStatus}
VALID_RSVP_STATUSES = {s.value for s in RSVPStatus}


def _serialize_participant(p: Participant, viewer: User) -> ParticipantOut:
    guest = is_guest_role(viewer.platform_role)
    return ParticipantOut(
        id=p.id,
        trip_id=p.trip_id,
        user_id=p.user_id,
        full_name=p.full_name,
        email=None if guest else p.email,
        role=p.role,
        rsvp_status=p.rsvp_status,
        handicap_index=p.handicap_index,
        room_preference=None if guest else p.room_preference,
        travel_notes=None if guest else p.travel_notes,
        is_waitlisted=p.is_waitlisted,
        financial_exempt=False if guest else p.financial_exempt,
        exemption_reason=None if guest else p.exemption_reason,
        exemption_approved_by=None if guest else p.exemption_approved_by,
    )


def _serialize_trip(db: Session, trip: Trip) -> TripOut:
    group = db.get(Group, trip.group_id)
    participant_count = db.scalar(
        select(func.count()).select_from(Participant).where(Participant.trip_id == trip.id)
    ) or 0
    confirmed_count = db.scalar(
        select(func.count())
        .select_from(Participant)
        .where(
            Participant.trip_id == trip.id,
            Participant.rsvp_status == RSVPStatus.CONFIRMED.value,
        )
    ) or 0
    return TripOut(
        id=trip.id,
        group_id=trip.group_id,
        group_name=group.name if group else "Golf Group",
        title=trip.title,
        destination=trip.destination,
        status=trip.status,
        start_date=trip.start_date,
        end_date=trip.end_date,
        proposed_dates_json=trip.proposed_dates_json,
        trip_character=trip.trip_character,
        target_budget_per_player=trip.target_budget_per_player,
        currency=trip.currency,
        preferences_json=trip.preferences_json,
        is_archived=trip.is_archived,
        closed_at=trip.closed_at,
        cover_image_url=trip.cover_image_url,
        accommodation_summary=trip.accommodation_summary,
        golf_course_summary=trip.golf_course_summary,
        notes=trip.notes,
        participant_count=participant_count,
        confirmed_count=confirmed_count,
        created_at=trip.created_at,
    )


@router.get("", response_model=list[TripOut])
def list_trips(
    group_id: str | None = None,
    status: str | None = None,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> list[TripOut]:
    """List trips optionally filtered by group or lifecycle status."""
    _ = current_user
    stmt = select(Trip).order_by(Trip.created_at.desc())
    if group_id:
        stmt = stmt.where(Trip.group_id == group_id)
    if status:
        stmt = stmt.where(Trip.status == status)
    trips = db.scalars(stmt).all()
    return [_serialize_trip(db, t) for t in trips]


@router.post("", response_model=TripDetailOut, status_code=201)
def create_trip(
    payload: TripCreateRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> TripDetailOut:
    """Create a trip under a persistent group and auto-populate group members as invited participants."""
    if is_guest_role(current_user.platform_role):
        raise AppError("FORBIDDEN", "Guest spectators cannot create trips.", 403)

    group, _, _ = require_group_admin_or_owner(db, payload.group_id, current_user)

    trip = Trip(
        group_id=group.id,
        title=payload.title.strip(),
        destination=payload.destination,
        status=TripStatus.DECIDING.value,
        start_date=payload.start_date,
        end_date=payload.end_date,
        proposed_dates_json=payload.proposed_dates_json,
        trip_character=payload.trip_character,
        target_budget_per_player=payload.target_budget_per_player,
        currency=payload.currency.upper(),
        preferences_json=payload.preferences_json,
        notes=payload.notes,
    )
    db.add(trip)
    db.flush()

    # Copy group members into trip participants
    memberships = db.execute(
        select(GroupMembership, User)
        .join(User, GroupMembership.user_id == User.id)
        .where(GroupMembership.group_id == group.id)
    ).all()

    seen_emails: set[str] = set()
    for membership, member_user in memberships:
        seen_emails.add(member_user.email.lower())
        is_creator = member_user.id == current_user.id
        db.add(
            Participant(
                trip_id=trip.id,
                user_id=member_user.id,
                full_name=member_user.full_name,
                email=member_user.email.lower(),
                role=membership.role,
                rsvp_status=(
                    RSVPStatus.CONFIRMED.value if is_creator else RSVPStatus.INVITED.value
                ),
                handicap_index=member_user.handicap_index,
            )
        )

    if current_user.email.lower() not in seen_emails:
        db.add(
            Participant(
                trip_id=trip.id,
                user_id=current_user.id,
                full_name=current_user.full_name,
                email=current_user.email.lower(),
                role=ParticipantRole.ORGANIZER.value,
                rsvp_status=RSVPStatus.CONFIRMED.value,
                handicap_index=current_user.handicap_index,
            )
        )

    record_audit_event(
        db,
        event_type="trip.created",
        entity_type="trip",
        entity_id=trip.id,
        summary=f"Created trip '{trip.title}' under '{group.name}'.",
        actor=current_user,
        group_id=group.id,
        trip_id=trip.id,
    )
    db.commit()
    db.refresh(trip)
    return get_trip(trip.id, current_user, db)


@router.get("/{trip_id}", response_model=TripDetailOut)
def get_trip(
    trip_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> TripDetailOut:
    """Return trip summary and role-filtered participant roster."""
    trip = db.get(Trip, trip_id)
    if not trip:
        raise AppError("TRIP_NOT_FOUND", "Trip not found.", 404)
    summary = _serialize_trip(db, trip)
    participants = db.scalars(
        select(Participant)
        .where(Participant.trip_id == trip.id)
        .order_by(Participant.created_at.asc())
    ).all()
    return TripDetailOut(
        **summary.model_dump(),
        participants=[_serialize_participant(p, current_user) for p in participants],
    )


@router.patch("/{trip_id}", response_model=TripDetailOut)
def update_trip(
    trip_id: str,
    payload: TripUpdateRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> TripDetailOut:
    """Update trip metadata or advance lifecycle status (organizer/co-organizer only)."""
    if current_user.platform_role not in ORGANIZER_ROLES:
        raise AppError("FORBIDDEN", "Only organizers can update trip settings.", 403)
    trip = db.get(Trip, trip_id)
    if not trip:
        raise AppError("TRIP_NOT_FOUND", "Trip not found.", 404)

    updates = payload.model_dump(exclude_unset=True)
    if "status" in updates and updates["status"] not in VALID_TRIP_STATUSES:
        raise AppError("INVALID_STATUS", f"Unsupported trip status '{updates['status']}'.", 400)

    for field, value in updates.items():
        setattr(trip, field, value)

    record_audit_event(
        db,
        event_type="trip.updated",
        entity_type="trip",
        entity_id=trip.id,
        summary=f"Updated trip '{trip.title}' (status: {trip.status}).",
        actor=current_user,
        group_id=trip.group_id,
        trip_id=trip.id,
    )
    db.commit()
    return get_trip(trip.id, current_user, db)


@router.post("/{trip_id}/participants", response_model=ParticipantOut, status_code=201)
def add_trip_participant(
    trip_id: str,
    payload: ParticipantAddRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> ParticipantOut:
    """Invite or add a participant to a trip."""
    if current_user.platform_role not in ORGANIZER_ROLES:
        raise AppError("FORBIDDEN", "Only organizers can add trip participants.", 403)
    trip = db.get(Trip, trip_id)
    if not trip:
        raise AppError("TRIP_NOT_FOUND", "Trip not found.", 404)

    email_lower = payload.email.lower()
    existing = db.scalar(
        select(Participant).where(
            Participant.trip_id == trip.id,
            Participant.email == email_lower,
        )
    )
    if existing:
        raise AppError("DUPLICATE_PARTICIPANT", "Participant email is already on this trip.", 409)

    linked_user = db.scalar(select(User).where(User.email == email_lower))
    p = Participant(
        trip_id=trip.id,
        user_id=linked_user.id if linked_user else None,
        full_name=payload.full_name.strip(),
        email=email_lower,
        role=payload.role,
        rsvp_status=payload.rsvp_status,
        handicap_index=payload.handicap_index,
        room_preference=payload.room_preference,
    )
    db.add(p)
    db.flush()

    record_audit_event(
        db,
        event_type="trip.participant_added",
        entity_type="participant",
        entity_id=p.id,
        summary=f"Invited {p.full_name} to '{trip.title}' as {p.role}.",
        actor=current_user,
        group_id=trip.group_id,
        trip_id=trip.id,
    )
    db.commit()
    db.refresh(p)
    return _serialize_participant(p, current_user)


@router.patch("/{trip_id}/participants/{participant_id}", response_model=ParticipantOut)
def update_trip_participant(
    trip_id: str,
    participant_id: str,
    payload: ParticipantUpdateRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> ParticipantOut:
    """Update RSVP, waitlist, room/travel info, or approved financial exemption."""
    trip = db.get(Trip, trip_id)
    if not trip:
        raise AppError("TRIP_NOT_FOUND", "Trip not found.", 404)
    p = db.get(Participant, participant_id)
    if not p or p.trip_id != trip.id:
        raise AppError("PARTICIPANT_NOT_FOUND", "Participant not found.", 404)

    is_self = p.user_id == current_user.id or p.email.lower() == current_user.email.lower()
    is_org = current_user.platform_role in ORGANIZER_ROLES
    if not is_self and not is_org:
        raise AppError("FORBIDDEN", "Not authorized to update this participant.", 403)

    updates = payload.model_dump(exclude_unset=True)
    if "rsvp_status" in updates and updates["rsvp_status"] not in VALID_RSVP_STATUSES:
        raise AppError("INVALID_RSVP", f"Invalid RSVP status '{updates['rsvp_status']}'.", 400)

    if any(k in updates for k in ("role", "is_waitlisted", "financial_exempt", "exemption_reason")) and not is_org:
        raise AppError("FORBIDDEN", "Only organizers can change roles, waitlist, or exemptions.", 403)

    for field, value in updates.items():
        setattr(p, field, value)
    if updates.get("financial_exempt") is True:
        p.exemption_approved_by = current_user.full_name

    record_audit_event(
        db,
        event_type="trip.participant_updated",
        entity_type="participant",
        entity_id=p.id,
        summary=f"Updated participant {p.full_name} (RSVP: {p.rsvp_status}).",
        actor=current_user,
        group_id=trip.group_id,
        trip_id=trip.id,
    )
    db.commit()
    db.refresh(p)
    return _serialize_participant(p, current_user)


@router.get("/{trip_id}/planning")
def get_trip_planning(
    trip_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> dict:
    """Return itinerary, room assignments, and permission-filtered travel details."""
    trip = db.get(Trip, trip_id)
    if not trip:
        raise AppError("TRIP_NOT_FOUND", "Trip not found.", 404)

    guest = is_guest_role(current_user.platform_role)
    itinerary = db.scalars(
        select(ItineraryItem)
        .where(ItineraryItem.trip_id == trip.id)
        .order_by(ItineraryItem.starts_at.asc())
    ).all()
    rooms = [] if guest else db.scalars(
        select(RoomAssignment).where(RoomAssignment.trip_id == trip.id)
    ).all()
    travel = [] if guest else db.scalars(
        select(TravelDetail).where(TravelDetail.trip_id == trip.id)
    ).all()

    return {
        "trip_id": trip.id,
        "privacy_redacted": guest,
        "itinerary": [
            {
                "id": item.id,
                "item_type": item.item_type,
                "title": item.title,
                "location": item.location,
                "starts_at": item.starts_at.isoformat(),
                "ends_at": item.ends_at.isoformat() if item.ends_at else None,
                "timezone": item.timezone,
                "notes": None if guest else item.notes,
            }
            for item in itinerary
        ],
        "rooms": [
            {
                "id": r.id,
                "property_name": r.property_name,
                "room_label": r.room_label,
                "room_type": r.room_type,
                "bed_capacity": r.bed_capacity,
                "occupants_json": r.occupants_json,
                "notes": r.notes,
            }
            for r in rooms
        ],
        "travel": [
            {
                "id": t.id,
                "participant_id": t.participant_id,
                "participant_name": t.participant_name,
                "arrival_airport": t.arrival_airport,
                "flight_number": t.flight_number,
                "arrives_at": t.arrives_at.isoformat() if t.arrives_at else None,
                "departs_at": t.departs_at.isoformat() if t.departs_at else None,
                "ride_group": t.ride_group,
                "notes": t.notes,
            }
            for t in travel
        ],
    }


@router.post("/{trip_id}/itinerary", status_code=201)
def add_itinerary_item(
    trip_id: str,
    payload: ItineraryItemCreateRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> dict:
    if current_user.platform_role not in ORGANIZER_ROLES:
        raise AppError("FORBIDDEN", "Only organizers can publish itinerary items.", 403)
    trip = db.get(Trip, trip_id)
    if not trip:
        raise AppError("TRIP_NOT_FOUND", "Trip not found.", 404)

    item = ItineraryItem(
        trip_id=trip.id,
        item_type=payload.item_type,
        title=payload.title.strip(),
        location=payload.location,
        starts_at=payload.starts_at,
        ends_at=payload.ends_at,
        timezone=payload.timezone,
        notes=payload.notes,
    )
    db.add(item)
    db.flush()
    record_audit_event(
        db,
        event_type="planning.itinerary_added",
        entity_type="itinerary_item",
        entity_id=item.id,
        summary=f"Added itinerary item '{item.title}'.",
        actor=current_user,
        group_id=trip.group_id,
        trip_id=trip.id,
    )
    db.commit()
    return {"id": item.id, "title": item.title, "starts_at": item.starts_at.isoformat()}


@router.post("/{trip_id}/rooms", status_code=201)
def add_room_assignment(
    trip_id: str,
    payload: RoomAssignmentCreateRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> dict:
    if current_user.platform_role not in ORGANIZER_ROLES:
        raise AppError("FORBIDDEN", "Only organizers can assign rooms.", 403)
    trip = db.get(Trip, trip_id)
    if not trip:
        raise AppError("TRIP_NOT_FOUND", "Trip not found.", 404)
    if len(payload.occupants_json) > payload.bed_capacity:
        raise AppError("ROOM_CAPACITY_EXCEEDED", "Occupants exceed room bed capacity.", 400)

    room = RoomAssignment(
        trip_id=trip.id,
        property_name=payload.property_name,
        room_label=payload.room_label,
        room_type=payload.room_type,
        bed_capacity=payload.bed_capacity,
        occupants_json=payload.occupants_json,
        notes=payload.notes,
    )
    db.add(room)
    db.commit()
    return {"id": room.id, "room_label": room.room_label}


@router.post("/{trip_id}/travel", status_code=201)
def add_travel_detail(
    trip_id: str,
    payload: TravelDetailCreateRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> dict:
    if is_guest_role(current_user.platform_role):
        raise AppError("FORBIDDEN", "Guests cannot submit travel details.", 403)
    trip = db.get(Trip, trip_id)
    if not trip:
        raise AppError("TRIP_NOT_FOUND", "Trip not found.", 404)
    p = db.get(Participant, payload.participant_id)
    if not p or p.trip_id != trip.id:
        raise AppError("PARTICIPANT_NOT_FOUND", "Participant not found.", 404)

    td = TravelDetail(
        trip_id=trip.id,
        participant_id=p.id,
        participant_name=p.full_name,
        arrival_airport=payload.arrival_airport,
        flight_number=payload.flight_number,
        arrives_at=payload.arrives_at,
        departs_at=payload.departs_at,
        ride_group=payload.ride_group,
        notes=payload.notes,
    )
    db.add(td)
    db.commit()
    return {"id": td.id, "participant_name": td.participant_name}


@router.get("/{trip_id}/audit")
def get_trip_audit(
    trip_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> list[dict]:
    """Return chronological audit log for a trip (redacted for Guest/Spectator)."""
    if is_guest_role(current_user.platform_role):
        raise AppError("FORBIDDEN", "Guests do not have access to trip audit logs.", 403)
    trip = db.get(Trip, trip_id)
    if not trip:
        raise AppError("TRIP_NOT_FOUND", "Trip not found.", 404)
    events = db.scalars(
        select(AuditEvent)
        .where(AuditEvent.trip_id == trip.id)
        .order_by(AuditEvent.created_at.desc())
        .limit(100)
    ).all()
    return [
        {
            "id": e.id,
            "event_type": e.event_type,
            "entity_type": e.entity_type,
            "entity_id": e.entity_id,
            "actor_name": e.actor_name,
            "actor_role": e.actor_role,
            "summary": e.summary,
            "reason": e.reason,
            "created_at": e.created_at.isoformat(),
        }
        for e in events
    ]
