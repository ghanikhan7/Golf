"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import Link from "next/link";
import {
  ArrowRight,
  BedDouble,
  Calendar,
  Clock,
  Copy,
  Lock,
  Plane,
  Plus,
  Share2,
  Users,
} from "lucide-react";
import {
  api,
  ApiClientError,
  type TripDetail,
  type TripSummary,
} from "@/lib/api";
import { useAuth } from "@/lib/auth-context";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/Card";
import { Modal } from "@/components/ui/Modal";
import { Tabs } from "@/components/ui/Tabs";
import { useToast } from "@/components/ui/ToastProvider";

const RSVP_STATES = ["invited", "viewed", "interested", "confirmed", "declined", "waitlisted"];

export default function PlanStagePage() {
  const { user, isOrganizer, isGuest } = useAuth();
  const { pushToast } = useToast();

  const [trips, setTrips] = useState<TripSummary[]>([]);
  const [selectedTripId, setSelectedTripId] = useState("");
  const [tripDetail, setTripDetail] = useState<TripDetail | null>(null);
  const [planning, setPlanning] = useState<Awaited<ReturnType<typeof api.getTripPlanning>> | null>(
    null,
  );
  const [activeTab, setActiveTab] = useState("roster");
  const [loading, setLoading] = useState(true);
  const [shareLink, setShareLink] = useState<string | null>(null);
  const [sharing, setSharing] = useState(false);

  // Modals
  const [itinOpen, setItinOpen] = useState(false);
  const [roomOpen, setRoomOpen] = useState(false);
  const [travelOpen, setTravelOpen] = useState(false);

  // Forms
  const [itinType, setItinType] = useState("tee_time");
  const [itinTitle, setItinTitle] = useState("");
  const [itinLocation, setItinLocation] = useState("");
  const [itinStart, setItinStart] = useState("2027-10-16T08:30");

  const [roomProp, setRoomProp] = useState("The Carolina Hotel");
  const [roomLabel, setRoomLabel] = useState("Suite 302");
  const [roomType, setRoomType] = useState("Double Queen");
  const [roomCap, setRoomCap] = useState("2");
  const [roomOccupants, setRoomOccupants] = useState("Marcus Vance, Owen Takahashi");

  const [travelPid, setTravelPid] = useState("");
  const [travelAirport, setTravelAirport] = useState("RDU");
  const [travelFlight, setTravelFlight] = useState("DL 1420");
  const [travelRide, setTravelRide] = useState("Shuttle Van B");

  const loadPlanBundle = useCallback(
    async (tripId: string) => {
      if (!tripId) return;
      const [td, pln] = await Promise.all([
        api.getTrip(tripId),
        api.getTripPlanning(tripId).catch(() => null),
      ]);
      setTripDetail(td);
      setPlanning(pln);
      if (td.participants[0] && !travelPid) setTravelPid(td.participants[0].id);
    },
    [travelPid],
  );

  useEffect(() => {
    if (!user) return;
    let active = true;
    setLoading(true);
    api
      .listTrips()
      .then(async (list) => {
        if (!active) return;
        setTrips(list);
        const primary = list.find((t) => !t.is_archived) || list[0];
        if (primary) {
          setSelectedTripId(primary.id);
          await loadPlanBundle(primary.id);
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [user, loadPlanBundle]);

  const handleRsvpChange = async (participantId: string, nextRsvp: string) => {
    try {
      await api.updateTripParticipant(selectedTripId, participantId, {
        rsvp_status: nextRsvp,
        is_waitlisted: nextRsvp === "waitlisted",
      });
      pushToast("success", "RSVP updated", `Status set to ${nextRsvp}.`);
      await loadPlanBundle(selectedTripId);
    } catch (err) {
      pushToast("error", "RSVP update failed", err instanceof ApiClientError ? err.message : undefined);
    }
  };

  const handleShareTripLink = async () => {
    if (!tripDetail) return;
    setSharing(true);
    try {
      const res = await api.createGroupInvitation(tripDetail.group_id, {
        scope_type: "trip",
        trip_id: tripDetail.id,
        label: `Trip Invite: ${tripDetail.title}`,
        expires_in_hours: 168,
      });
      const origin = typeof window !== "undefined" ? window.location.origin : "http://localhost:3000";
      setShareLink(`${origin}${res.invite_path}`);
      pushToast("success", "Secure trip invitation link created");
    } catch (err) {
      pushToast("error", "Invite link failed", err instanceof ApiClientError ? err.message : undefined);
    } finally {
      setSharing(false);
    }
  };

  const handleAddItinerary = async (e: FormEvent) => {
    e.preventDefault();
    try {
      await api.addItineraryItem(selectedTripId, {
        item_type: itinType,
        title: itinTitle,
        location: itinLocation || null,
        starts_at: new Date(itinStart).toISOString(),
      });
      setItinOpen(false);
      setItinTitle("");
      setItinLocation("");
      pushToast("success", "Itinerary item added");
      await loadPlanBundle(selectedTripId);
    } catch (err) {
      pushToast("error", "Failed to add itinerary item", err instanceof ApiClientError ? err.message : undefined);
    }
  };

  const handleAddRoom = async (e: FormEvent) => {
    e.preventDefault();
    try {
      await api.addRoomAssignment(selectedTripId, {
        property_name: roomProp,
        room_label: roomLabel,
        room_type: roomType,
        bed_capacity: Number(roomCap),
        occupants_json: roomOccupants
          .split(",")
          .map((s) => s.trim())
          .filter(Boolean),
      });
      setRoomOpen(false);
      pushToast("success", "Room assignment saved");
      await loadPlanBundle(selectedTripId);
    } catch (err) {
      pushToast("error", "Room save failed", err instanceof ApiClientError ? err.message : undefined);
    }
  };

  const handleAddTravel = async (e: FormEvent) => {
    e.preventDefault();
    try {
      await api.addTravelDetail(selectedTripId, {
        participant_id: travelPid,
        arrival_airport: travelAirport,
        flight_number: travelFlight,
        ride_group: travelRide,
      });
      setTravelOpen(false);
      pushToast("success", "Travel details saved");
      await loadPlanBundle(selectedTripId);
    } catch (err) {
      pushToast("error", "Travel save failed", err instanceof ApiClientError ? err.message : undefined);
    }
  };

  const confirmedCount =
    tripDetail?.participants.filter((p) => p.rsvp_status === "confirmed").length ?? 0;
  const waitlistCount =
    tripDetail?.participants.filter((p) => p.is_waitlisted || p.rsvp_status === "waitlisted")
      .length ?? 0;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <p className="text-[11px] font-semibold tracking-[0.18em] text-[#8A7344] uppercase">
            Stage 2 · Plan (Invitations, RSVP, Roster, Itinerary, Rooms &amp; Rides)
          </p>
          <h1 className="font-editorial text-3xl font-semibold text-[#132033]">
            Trip Plan &amp; Logistics
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <select
            aria-label="Select Trip"
            value={selectedTripId}
            onChange={async (e) => {
              setSelectedTripId(e.target.value);
              setShareLink(null);
              await loadPlanBundle(e.target.value);
            }}
            className="rounded-lg border border-[#D8CEBE] bg-[#FDFCF9] px-3 py-2 text-xs font-semibold text-[#132033]"
          >
            {trips.map((t) => (
              <option key={t.id} value={t.id}>
                {t.title}
              </option>
            ))}
          </select>

          {isOrganizer ? (
            <Button variant="gold" size="sm" loading={sharing} onClick={handleShareTripLink}>
              <Share2 className="h-3.5 w-3.5" />
              Share Invite Link
            </Button>
          ) : null}

          {!isGuest ? (
            <Link
              href="/app/commit"
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#0B1628] px-3.5 py-2 text-xs font-semibold text-[#FDFCF9] hover:bg-[#142540]"
            >
              Next: 3. Commit
              <ArrowRight className="h-3.5 w-3.5 text-[#B89652]" />
            </Link>
          ) : null}
        </div>
      </div>

      {shareLink ? (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#C5DAD0] bg-[#E8F0EC] px-4 py-3 text-xs text-[#234B3A]">
          <div>
            <span className="font-semibold">Secure Invitation Link:</span>{" "}
            <code className="break-all font-medium text-[#0B1628]">{shareLink}</code>
          </div>
          <Button
            size="sm"
            variant="secondary"
            onClick={() => {
              navigator.clipboard?.writeText(shareLink);
              pushToast("success", "Invite link copied");
            }}
          >
            <Copy className="h-3 w-3" />
            Copy
          </Button>
        </div>
      ) : null}

      {/* Stage 2 KPI Strip */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Card className="p-4">
          <p className="text-[11px] font-semibold text-[#8A7344] uppercase">Confirmed Roster</p>
          <p className="font-editorial mt-1 text-2xl font-semibold text-[#132033]">
            {confirmedCount} / {tripDetail?.participants.length ?? 0}
          </p>
          <p className="text-xs text-[#526072]">{waitlistCount} waitlisted</p>
        </Card>
        <Card className="p-4">
          <p className="text-[11px] font-semibold text-[#8A7344] uppercase">Itinerary &amp; Tee Times</p>
          <p className="font-editorial mt-1 text-2xl font-semibold text-[#132033]">
            {planning?.itinerary.length ?? 0}
          </p>
          <p className="text-xs text-[#526072]">Scheduled trip milestones</p>
        </Card>
        <Card className="p-4">
          <p className="text-[11px] font-semibold text-[#8A7344] uppercase">Rooms Assigned</p>
          <p className="font-editorial mt-1 text-2xl font-semibold text-[#132033]">
            {isGuest ? "Redacted" : planning?.rooms.length ?? 0}
          </p>
          <p className="text-xs text-[#526072]">
            {isGuest ? "Hidden for Spectator (BR-14)" : "Capacity-checked lodging"}
          </p>
        </Card>
        <Card className="p-4">
          <p className="text-[11px] font-semibold text-[#8A7344] uppercase">Travel &amp; Rides</p>
          <p className="font-editorial mt-1 text-2xl font-semibold text-[#132033]">
            {isGuest ? "Redacted" : planning?.travel.length ?? 0}
          </p>
          <p className="text-xs text-[#526072]">
            {isGuest ? "Hidden for Spectator (BR-14)" : "Flights & airport transfers"}
          </p>
        </Card>
      </div>

      {loading ? (
        <div className="h-56 animate-pulse rounded-2xl border border-[#E6DFD3] bg-[#FDFCF9]" />
      ) : (
        <>
          <Tabs
            activeTab={activeTab}
            onChange={setActiveTab}
            tabs={[
              {
                id: "roster",
                label: "Invitations, RSVP & Roster",
                badge: tripDetail?.participants.length ?? 0,
              },
              {
                id: "itinerary",
                label: "Itinerary & Tee Times",
                badge: planning?.itinerary.length ?? 0,
              },
              {
                id: "rooms",
                label: "Rooms & Travel",
                badge: isGuest ? 0 : (planning?.rooms.length ?? 0) + (planning?.travel.length ?? 0),
              },
            ]}
          />

          {/* TAB 1: Roster & RSVP */}
          {activeTab === "roster" ? (
            <Card>
              <CardHeader>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <CardTitle className="flex items-center gap-2">
                      <Users className="h-4 w-4 text-[#B89652]" />
                      Confirmed Roster, RSVP &amp; Waitlist
                    </CardTitle>
                    <CardDescription>
                      Track every invited golfer from invitation to confirmed attendance. Confirmed
                      players automatically feed Stage 3 (Commit) obligations.
                    </CardDescription>
                  </div>
                </div>
              </CardHeader>
              <CardContent className="space-y-2.5">
                {(tripDetail?.participants || []).map((p) => {
                  const canEditOwnRsvp = p.user_id === user?.id;
                  return (
                    <div
                      key={p.id}
                      className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#E6DFD3] bg-[#FDFCF9] p-3.5 text-xs"
                    >
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-semibold text-[#132033]">{p.full_name}</span>
                          <Badge variant="neutral">{p.role.replace("_", " ")}</Badge>
                          {p.is_waitlisted ? <Badge variant="gold">Waitlist</Badge> : null}
                        </div>
                        <p className="mt-0.5 text-[#526072]">
                          HCP {p.handicap_index ?? "N/A"} · Room pref: {p.room_preference || "Standard"}
                        </p>
                      </div>

                      <div className="flex items-center gap-2">
                        {isOrganizer || canEditOwnRsvp ? (
                          <select
                            aria-label={`RSVP for ${p.full_name}`}
                            value={p.rsvp_status}
                            onChange={(e) => handleRsvpChange(p.id, e.target.value)}
                            className="rounded-lg border border-[#D8CEBE] bg-[#F7F4EE] px-2.5 py-1.5 text-xs font-semibold text-[#0B1628]"
                          >
                            {RSVP_STATES.map((st) => (
                              <option key={st} value={st}>
                                {st.toUpperCase()}
                              </option>
                            ))}
                          </select>
                        ) : (
                          <Badge variant={p.rsvp_status === "confirmed" ? "pine" : "gold"}>
                            {p.rsvp_status.toUpperCase()}
                          </Badge>
                        )}
                      </div>
                    </div>
                  );
                })}
              </CardContent>
            </Card>
          ) : null}

          {/* TAB 2: Itinerary & Tee Times */}
          {activeTab === "itinerary" ? (
            <Card>
              <CardHeader>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <CardTitle className="flex items-center gap-2">
                      <Calendar className="h-4 w-4 text-[#B89652]" />
                      Chronological Itinerary &amp; Tee Times
                    </CardTitle>
                    <CardDescription>
                      Single source of truth for tee times, lodging check-ins, dinners, and transfers.
                    </CardDescription>
                  </div>
                  {isOrganizer ? (
                    <Button size="sm" variant="primary" onClick={() => setItinOpen(true)}>
                      <Plus className="h-3.5 w-3.5 text-[#B89652]" />
                      Add Milestone / Tee Time
                    </Button>
                  ) : null}
                </div>
              </CardHeader>
              <CardContent>
                {planning && planning.itinerary.length > 0 ? (
                  <ol className="relative space-y-5 border-l-2 border-[#E6DFD3] pl-5">
                    {planning.itinerary.map((item) => (
                      <li key={item.id} className="relative">
                        <span className="absolute -left-[27px] top-1 h-3 w-3 rounded-full border-2 border-[#B89652] bg-[#0B1628]" />
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="font-semibold text-[#132033]">{item.title}</span>
                          <Badge variant="gold">{item.item_type.replace("_", " ")}</Badge>
                        </div>
                        <p className="mt-0.5 flex items-center gap-1.5 text-xs text-[#526072]">
                          <Clock className="h-3.5 w-3.5 text-[#8A7344]" />
                          {new Date(item.starts_at).toLocaleString([], {
                            month: "short",
                            day: "numeric",
                            hour: "2-digit",
                            minute: "2-digit",
                          })}{" "}
                          ({item.timezone}) {item.location ? `· ${item.location}` : ""}
                        </p>
                        {item.notes ? <p className="mt-1 text-xs text-[#64748B]">{item.notes}</p> : null}
                      </li>
                    ))}
                  </ol>
                ) : (
                  <p className="text-xs text-[#526072]">No itinerary milestones added yet.</p>
                )}
              </CardContent>
            </Card>
          ) : null}

          {/* TAB 3: Rooms & Travel */}
          {activeTab === "rooms" ? (
            isGuest ? (
              <Card className="p-8 text-center">
                <Lock className="mx-auto h-8 w-8 text-[#991B1B]" />
                <p className="mt-3 font-editorial text-xl font-semibold text-[#132033]">
                  Private Rooming &amp; Travel Redacted (BR-14)
                </p>
                <p className="mt-1 text-xs text-[#526072]">
                  Spectator sessions cannot view private lodging assignments or flight details.
                </p>
              </Card>
            ) : (
              <div className="grid gap-6 lg:grid-cols-2">
                <Card>
                  <CardHeader>
                    <div className="flex items-center justify-between">
                      <CardTitle className="flex items-center gap-2">
                        <BedDouble className="h-4 w-4 text-[#B89652]" />
                        Rooms &amp; Lodging
                      </CardTitle>
                      {isOrganizer ? (
                        <Button size="sm" variant="secondary" onClick={() => setRoomOpen(true)}>
                          <Plus className="h-3.5 w-3.5" />
                          Add Room
                        </Button>
                      ) : null}
                    </div>
                  </CardHeader>
                  <CardContent className="space-y-3 text-xs">
                    {(planning?.rooms || []).length === 0 ? (
                      <p className="text-[#526072]">No rooms assigned yet.</p>
                    ) : (
                      planning?.rooms.map((r) => (
                        <div
                          key={r.id}
                          className="rounded-xl border border-[#E6DFD3] bg-[#F7F4EE] p-3.5"
                        >
                          <div className="flex items-center justify-between">
                            <span className="font-semibold text-[#132033]">
                              {r.property_name} — {r.room_label}
                            </span>
                            <Badge variant="neutral">
                              {r.room_type} (Cap {r.bed_capacity})
                            </Badge>
                          </div>
                          <p className="mt-1 text-[#526072]">
                            Occupants: {r.occupants_json.join(", ") || "Open"}
                          </p>
                        </div>
                      ))
                    )}
                  </CardContent>
                </Card>

                <Card>
                  <CardHeader>
                    <div className="flex items-center justify-between">
                      <CardTitle className="flex items-center gap-2">
                        <Plane className="h-4 w-4 text-[#B89652]" />
                        Travel &amp; Rides
                      </CardTitle>
                      {isOrganizer ? (
                        <Button size="sm" variant="secondary" onClick={() => setTravelOpen(true)}>
                          <Plus className="h-3.5 w-3.5" />
                          Add Travel
                        </Button>
                      ) : null}
                    </div>
                  </CardHeader>
                  <CardContent className="space-y-2.5 text-xs">
                    {(planning?.travel || []).length === 0 ? (
                      <p className="text-[#526072]">No flights or ride groups logged yet.</p>
                    ) : (
                      planning?.travel.map((tr) => (
                        <div
                          key={tr.id}
                          className="flex items-center justify-between rounded-xl border border-[#E6DFD3] bg-[#F7F4EE] p-3"
                        >
                          <div>
                            <p className="font-semibold text-[#132033]">{tr.participant_name}</p>
                            <p className="text-[#526072]">
                              Airport: {tr.arrival_airport || "TBD"} · Flight:{" "}
                              {tr.flight_number || "TBD"}
                            </p>
                          </div>
                          <Badge variant="pine">{tr.ride_group || "Unassigned"}</Badge>
                        </div>
                      ))
                    )}
                  </CardContent>
                </Card>
              </div>
            )
          ) : null}
        </>
      )}

      {/* Modals */}
      <Modal open={itinOpen} onClose={() => setItinOpen(false)} title="Add Itinerary Item / Tee Time">
        <form onSubmit={handleAddItinerary} className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="block text-xs font-semibold">Item Type</label>
              <select
                value={itinType}
                onChange={(e) => setItinType(e.target.value)}
                className="mt-1 w-full rounded-lg border border-[#D8CEBE] bg-[#FDFCF9] px-3 py-2 text-sm"
              >
                <option value="tee_time">Tee Time</option>
                <option value="lodging">Lodging</option>
                <option value="dining">Dining</option>
                <option value="transport">Transport</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold">Date &amp; Time *</label>
              <input
                type="datetime-local"
                required
                value={itinStart}
                onChange={(e) => setItinStart(e.target.value)}
                className="mt-1 w-full rounded-lg border border-[#D8CEBE] bg-[#FDFCF9] px-3 py-2 text-sm"
              />
            </div>
          </div>
          <div>
            <label className="block text-xs font-semibold">Title *</label>
            <input
              type="text"
              required
              value={itinTitle}
              onChange={(e) => setItinTitle(e.target.value)}
              placeholder="e.g., Round 2 — Pinehurst No. 4 (First Tee 08:30)"
              className="mt-1 w-full rounded-lg border border-[#D8CEBE] bg-[#FDFCF9] px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold">Location</label>
            <input
              type="text"
              value={itinLocation}
              onChange={(e) => setItinLocation(e.target.value)}
              placeholder="Pinehurst Resort Main Clubhouse"
              className="mt-1 w-full rounded-lg border border-[#D8CEBE] bg-[#FDFCF9] px-3 py-2 text-sm"
            />
          </div>
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setItinOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" variant="primary">
              Publish to Itinerary
            </Button>
          </div>
        </form>
      </Modal>

      <Modal open={roomOpen} onClose={() => setRoomOpen(false)} title="Assign Lodging Room">
        <form onSubmit={handleAddRoom} className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="block text-xs font-semibold">Property *</label>
              <input
                type="text"
                required
                value={roomProp}
                onChange={(e) => setRoomProp(e.target.value)}
                className="mt-1 w-full rounded-lg border border-[#D8CEBE] bg-[#FDFCF9] px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold">Room Label *</label>
              <input
                type="text"
                required
                value={roomLabel}
                onChange={(e) => setRoomLabel(e.target.value)}
                className="mt-1 w-full rounded-lg border border-[#D8CEBE] bg-[#FDFCF9] px-3 py-2 text-sm"
              />
            </div>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="block text-xs font-semibold">Room Type</label>
              <input
                type="text"
                value={roomType}
                onChange={(e) => setRoomType(e.target.value)}
                className="mt-1 w-full rounded-lg border border-[#D8CEBE] bg-[#FDFCF9] px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold">Bed Capacity</label>
              <input
                type="number"
                min={1}
                value={roomCap}
                onChange={(e) => setRoomCap(e.target.value)}
                className="mt-1 w-full rounded-lg border border-[#D8CEBE] bg-[#FDFCF9] px-3 py-2 text-sm"
              />
            </div>
          </div>
          <div>
            <label className="block text-xs font-semibold">Occupants (comma-separated)</label>
            <input
              type="text"
              value={roomOccupants}
              onChange={(e) => setRoomOccupants(e.target.value)}
              className="mt-1 w-full rounded-lg border border-[#D8CEBE] bg-[#FDFCF9] px-3 py-2 text-sm"
            />
          </div>
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setRoomOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" variant="primary">
              Save Room
            </Button>
          </div>
        </form>
      </Modal>

      <Modal open={travelOpen} onClose={() => setTravelOpen(false)} title="Add Travel & Ride Group">
        <form onSubmit={handleAddTravel} className="space-y-4">
          <div>
            <label className="block text-xs font-semibold">Participant *</label>
            <select
              required
              value={travelPid}
              onChange={(e) => setTravelPid(e.target.value)}
              className="mt-1 w-full rounded-lg border border-[#D8CEBE] bg-[#FDFCF9] px-3 py-2 text-sm"
            >
              {(tripDetail?.participants || []).map((p) => (
                <option key={p.id} value={p.id}>
                  {p.full_name}
                </option>
              ))}
            </select>
          </div>
          <div className="grid gap-3 sm:grid-cols-3">
            <div>
              <label className="block text-xs font-semibold">Airport</label>
              <input
                type="text"
                value={travelAirport}
                onChange={(e) => setTravelAirport(e.target.value)}
                className="mt-1 w-full rounded-lg border border-[#D8CEBE] bg-[#FDFCF9] px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold">Flight #</label>
              <input
                type="text"
                value={travelFlight}
                onChange={(e) => setTravelFlight(e.target.value)}
                className="mt-1 w-full rounded-lg border border-[#D8CEBE] bg-[#FDFCF9] px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold">Ride Group</label>
              <input
                type="text"
                value={travelRide}
                onChange={(e) => setTravelRide(e.target.value)}
                className="mt-1 w-full rounded-lg border border-[#D8CEBE] bg-[#FDFCF9] px-3 py-2 text-sm"
              />
            </div>
          </div>
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setTravelOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" variant="primary">
              Save Travel
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
