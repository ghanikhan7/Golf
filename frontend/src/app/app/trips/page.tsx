"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import Link from "next/link";
import {
  ArrowRight,
  BedDouble,
  Calendar,
  Clock,
  Compass,
  Copy,
  Flag,
  Image as ImageIcon,
  MapPin,
  Megaphone,
  Plane,
  Plus,
  Share2,
  Users,
  Wallet,
} from "lucide-react";
import {
  API_BASE_URL,
  api,
  ApiClientError,
  type GroupAnnouncement,
  type GroupSummary,
  type MediaAssetItem,
  type TripDetail,
  type TripSummary,
} from "@/lib/api";
import { useAuth } from "@/lib/auth-context";
import { useSelectedTrip } from "@/lib/trip-context";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/Card";
import { EmptyState } from "@/components/ui/EmptyState";
import { Modal } from "@/components/ui/Modal";
import { Tabs } from "@/components/ui/Tabs";
import { useToast } from "@/components/ui/ToastProvider";
import { GolfCourse3DViewer } from "@/components/golf/GolfCourse3DViewer";

const TRIP_STATUSES = [
  "drafting",
  "deciding",
  "committing",
  "planning",
  "playing",
  "reconciling",
  "closed",
];

function resolveAssetUrl(url: string | null | undefined, fallback: string): string {
  if (!url) return fallback;
  if (url.startsWith("http://") || url.startsWith("https://") || url.startsWith("/images/")) {
    return url;
  }
  if (url.startsWith("/api/")) {
    return `${API_BASE_URL}${url}`;
  }
  return url;
}

type PlanningData = Awaited<ReturnType<typeof api.getTripPlanning>>;

export default function MyTripsPage() {
  const { user, isOrganizer, isGuest } = useAuth();
  const {
    trips: sharedTrips,
    selectedTripId: sharedTripId,
    setSelectedTripId: setSharedTripId,
    refreshTrips,
  } = useSelectedTrip();
  const { pushToast } = useToast();

  const [trips, setTrips] = useState<TripSummary[]>([]);
  const [groups, setGroups] = useState<GroupSummary[]>([]);
  const selectedId = sharedTripId || trips[0]?.id || null;
  const setSelectedId = (id: string | null) => {
    if (id) setSharedTripId(id);
  };
  const [detail, setDetail] = useState<TripDetail | null>(null);
  const [planning, setPlanning] = useState<PlanningData | null>(null);
  const [announcements, setAnnouncements] = useState<GroupAnnouncement[]>([]);
  const [photos, setPhotos] = useState<MediaAssetItem[]>([]);
  const [activeTab, setActiveTab] = useState("overview");
  const [statusFilter, setStatusFilter] = useState<string>("all");
  const [loading, setLoading] = useState(true);

  const [createOpen, setCreateOpen] = useState(false);
  const [shareLink, setShareLink] = useState<string | null>(null);
  const [sharing, setSharing] = useState(false);
  const [title, setTitle] = useState("");
  const [groupId, setGroupId] = useState("");
  const [proposedDates, setProposedDates] = useState("2027-10-14 to 2027-10-18");
  const [budget, setBudget] = useState("2500");
  const [character, setCharacter] = useState("Championship walking courses + team match play");
  const [submitting, setSubmitting] = useState(false);

  const loadAll = useCallback(
    async (keepId?: string) => {
      setLoading(true);
      try {
        const [tList, gList] = await Promise.all([api.listTrips(), api.listGroups()]);
        setTrips(tList);
        setGroups(gList);
        if (gList[0] && !groupId) setGroupId(gList[0].id);
        if (keepId) {
          setSharedTripId(keepId);
          await refreshTrips();
        }
      } catch {
        pushToast("error", "Failed to load trips");
      } finally {
        setLoading(false);
      }
    },
    [groupId, pushToast, refreshTrips, setSharedTripId],
  );

  useEffect(() => {
    if (sharedTrips.length > 0 && trips.length === 0) {
      setTrips(sharedTrips);
    }
  }, [sharedTrips, trips.length]);

  useEffect(() => {
    if (user) loadAll();
  }, [user, loadAll]);

  useEffect(() => {
    if (!selectedId) return;
    setShareLink(null);
    let cancelled = false;
    (async () => {
      try {
        const [tripRes, planRes] = await Promise.all([
          api.getTrip(selectedId),
          api.getTripPlanning(selectedId).catch(() => null),
        ]);
        if (cancelled) return;
        setDetail(tripRes);
        setPlanning(planRes);

        const [annRes, mediaRes] = await Promise.all([
          api.listGroupAnnouncements(tripRes.group_id).catch(() => []),
          api.listGroupMedia(tripRes.group_id).catch(() => []),
        ]);
        if (cancelled) return;
        setAnnouncements(annRes);
        setPhotos(mediaRes);
      } catch {
        if (!cancelled) setDetail(null);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [selectedId]);

  const handleCreateTrip = async (e: FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      const created = await api.createTrip({
        group_id: groupId,
        title,
        proposed_dates_json: proposedDates
          .split(",")
          .map((s) => s.trim())
          .filter(Boolean),
        target_budget_per_player: budget ? Number(budget) : null,
        trip_character: character,
      });
      pushToast("success", "Trip created", `'${created.title}' copied group roster.`);
      setCreateOpen(false);
      setTitle("");
      await loadAll(created.id);
    } catch (err) {
      pushToast("error", "Create trip failed", err instanceof ApiClientError ? err.message : undefined);
    } finally {
      setSubmitting(false);
    }
  };

  const handleStatusChange = async (nextStatus: string) => {
    if (!detail) return;
    try {
      const updated = await api.updateTrip(detail.id, { status: nextStatus });
      setDetail(updated);
      pushToast("success", "Trip status updated", `Now '${nextStatus}'.`);
      await loadAll(detail.id);
    } catch (err) {
      pushToast("error", "Status update failed", err instanceof ApiClientError ? err.message : undefined);
    }
  };

  const handleShareTrip = async () => {
    if (!detail) return;
    setSharing(true);
    try {
      const res = await api.createGroupInvitation(detail.group_id, {
        scope_type: "trip",
        trip_id: detail.id,
        label: `Share Trip: ${detail.title}`,
        expires_in_hours: 168,
      });
      const origin = typeof window !== "undefined" ? window.location.origin : "http://localhost:3000";
      setShareLink(`${origin}${res.invite_path}`);
      pushToast("success", "Secure trip share link created");
    } catch (err) {
      pushToast("error", "Share failed", err instanceof ApiClientError ? err.message : undefined);
    } finally {
      setSharing(false);
    }
  };

  const visibleTrips = trips.filter(
    (t) => statusFilter === "all" || t.status === statusFilter,
  );

  const heroFallback =
    detail?.title.toLowerCase().includes("scottish")
      ? "/images/hero-links.png"
      : "/images/dest-pinehurst.png";

  const tripPhotos = detail
    ? photos.filter(
        (m) =>
          m.trip_id === detail.id ||
          m.asset_kind === "trip_photo" ||
          m.asset_kind === "trip_cover" ||
          m.asset_kind === "group_photo",
      )
    : [];

  return (
    <div className="space-y-6">
      {/* Page Header */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <p className="text-[11px] font-semibold tracking-[0.18em] text-[#8A7344] uppercase">
            Trip Experience · Destinations, Itinerary &amp; Courses
          </p>
          <h1 className="font-editorial text-3xl font-semibold text-[#132033]">
            My Golf Trips
          </h1>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <select
            aria-label="Filter trips by status"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="rounded-lg border border-[#D8CEBE] bg-[#FDFCF9] px-3 py-2 text-xs font-medium text-[#132033]"
          >
            <option value="all">All Statuses</option>
            {TRIP_STATUSES.map((s) => (
              <option key={s} value={s}>
                {s.toUpperCase()}
              </option>
            ))}
          </select>
          {!isGuest ? (
            <Button variant="primary" onClick={() => setCreateOpen(true)}>
              <Plus className="h-4 w-4 text-[#B89652]" />
              Create Trip
            </Button>
          ) : null}
        </div>
      </div>

      {/* Trip Selector Strip */}
      {loading ? (
        <div className="h-48 animate-pulse rounded-2xl border border-[#E6DFD3] bg-[#FDFCF9]" />
      ) : visibleTrips.length === 0 ? (
        <EmptyState
          title="No trips matching filter"
          description="Create a trip under one of your persistent golf groups to start collecting options and votes."
        />
      ) : (
        <div className="space-y-6">
          <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-3">
            {visibleTrips.map((t) => {
              const active = t.id === selectedId;
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setSelectedId(t.id)}
                  className={`flex items-center gap-3.5 rounded-xl border p-3.5 text-left transition-all ${
                    active
                      ? "border-[#B89652] bg-[#0B1628] text-[#FDFCF9] shadow-lg"
                      : "border-[#E6DFD3] bg-[#FDFCF9] text-[#132033] hover:border-[#B89652]"
                  }`}
                >
                  <img
                    src={resolveAssetUrl(
                      t.cover_image_url,
                      t.title.toLowerCase().includes("scottish")
                        ? "/images/hero-links.png"
                        : "/images/dest-pinehurst.png",
                    )}
                    alt={t.title}
                    className="h-14 w-16 shrink-0 rounded-lg object-cover"
                  />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="truncate font-editorial text-lg font-semibold">
                        {t.title}
                      </span>
                      <Badge variant={active ? "gold" : "neutral"}>{t.status}</Badge>
                    </div>
                    <p
                      className={`truncate text-xs ${
                        active ? "text-[#CBD5E1]" : "text-[#526072]"
                      }`}
                    >
                      {t.destination || "Destination Open Vote"}
                    </p>
                    <p
                      className={`mt-1 text-[11px] ${
                        active ? "text-[#E5C98B]" : "text-[#8A7344]"
                      }`}
                    >
                      {t.confirmed_count}/{t.participant_count} confirmed · $
                      {t.target_budget_per_player?.toLocaleString() || "TBD"}
                    </p>
                  </div>
                </button>
              );
            })}
          </div>

          {/* Rich Editorial Trip Experience */}
          {detail ? (
            <div className="space-y-6">
              {/* Full-Width Hero Cover */}
              <div className="relative overflow-hidden rounded-2xl border border-[#1E334B] bg-[#0B1628] text-[#FDFCF9] shadow-xl">
                <img
                  src={resolveAssetUrl(detail.cover_image_url, heroFallback)}
                  alt={detail.title}
                  className="h-72 w-full object-cover opacity-55 sm:h-80"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-[#0B1628] via-[#0B1628]/60 to-transparent" />

                <div className="absolute inset-x-0 bottom-0 p-6 sm:p-8">
                  <div className="flex flex-wrap items-end justify-between gap-4">
                    <div className="max-w-2xl">
                      <div className="flex flex-wrap items-center gap-2">
                        <Badge variant="gold">{detail.group_name}</Badge>
                        <Badge variant="pine">{detail.status.toUpperCase()}</Badge>
                        {detail.is_archived ? <Badge variant="neutral">Archived</Badge> : null}
                      </div>
                      <h2 className="mt-2 font-editorial text-3xl font-semibold text-white sm:text-4xl">
                        {detail.title}
                      </h2>
                      <p className="mt-1.5 text-sm text-[#E2E8F0]">
                        {detail.trip_character || "Curated private group golf championship."}
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      {isOrganizer ? (
                        <select
                          aria-label="Update trip lifecycle status"
                          value={detail.status}
                          onChange={(e) => handleStatusChange(e.target.value)}
                          className="rounded-lg border border-white/25 bg-[#0B1628]/80 px-3 py-2 text-xs font-semibold text-white backdrop-blur-md"
                        >
                          {TRIP_STATUSES.map((s) => (
                            <option key={s} value={s} className="text-[#132033]">
                              Status: {s.toUpperCase()}
                            </option>
                          ))}
                        </select>
                      ) : null}
                      {isOrganizer ? (
                        <Button size="sm" variant="gold" loading={sharing} onClick={handleShareTrip}>
                          <Share2 className="h-3.5 w-3.5" />
                          Share Trip Link
                        </Button>
                      ) : null}
                    </div>
                  </div>
                </div>
              </div>

              {shareLink ? (
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#C5DAD0] bg-[#E8F0EC] px-4 py-3 text-xs text-[#234B3A]">
                  <div>
                    <span className="font-semibold">Secure Participant Trip Link:</span>{" "}
                    <code className="break-all font-medium text-[#0B1628]">{shareLink}</code>
                  </div>
                  <Button
                    size="sm"
                    variant="secondary"
                    onClick={() => {
                      navigator.clipboard?.writeText(shareLink);
                      pushToast("success", "Trip share link copied");
                    }}
                  >
                    <Copy className="h-3 w-3" />
                    Copy Link
                  </Button>
                </div>
              ) : null}

              {/* Key Trip Strip */}
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                <Card>
                  <CardContent className="flex items-start gap-3 p-4">
                    <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-[#B89652]" />
                    <div>
                      <p className="text-[11px] font-semibold text-[#8A7344] uppercase">Destination</p>
                      <p className="mt-0.5 text-sm font-semibold text-[#132033]">
                        {detail.destination || "Open Group Vote"}
                      </p>
                    </div>
                  </CardContent>
                </Card>
                <Card>
                  <CardContent className="flex items-start gap-3 p-4">
                    <Calendar className="mt-0.5 h-4 w-4 shrink-0 text-[#B89652]" />
                    <div>
                      <p className="text-[11px] font-semibold text-[#8A7344] uppercase">Travel Dates</p>
                      <p className="mt-0.5 text-sm font-semibold text-[#132033]">
                        {detail.start_date
                          ? `${detail.start_date} → ${detail.end_date}`
                          : detail.proposed_dates_json?.[0] || "Flexible"}
                      </p>
                    </div>
                  </CardContent>
                </Card>
                <Card>
                  <CardContent className="flex items-start gap-3 p-4">
                    <Wallet className="mt-0.5 h-4 w-4 shrink-0 text-[#B89652]" />
                    <div>
                      <p className="text-[11px] font-semibold text-[#8A7344] uppercase">Est. Budget</p>
                      <p className="mt-0.5 text-sm font-semibold text-[#132033]">
                        ${detail.target_budget_per_player?.toLocaleString() || "TBD"} / player
                      </p>
                    </div>
                  </CardContent>
                </Card>
                <Card>
                  <CardContent className="flex items-start gap-3 p-4">
                    <Users className="mt-0.5 h-4 w-4 shrink-0 text-[#B89652]" />
                    <div>
                      <p className="text-[11px] font-semibold text-[#8A7344] uppercase">Roster</p>
                      <p className="mt-0.5 text-sm font-semibold text-[#132033]">
                        {detail.confirmed_count} / {detail.participant_count} Confirmed
                      </p>
                    </div>
                  </CardContent>
                </Card>
              </div>

              {/* Action Navigation Strip */}
              <div className="flex flex-wrap gap-2.5">
                <Link
                  href={`/app/decisions?trip=${detail.id}`}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#0B1628] px-4 py-2 text-xs font-semibold text-[#FDFCF9] hover:bg-[#142540]"
                >
                  Decisions &amp; Voting
                  <ArrowRight className="h-3.5 w-3.5 text-[#B89652]" />
                </Link>
                {!isGuest ? (
                  <Link
                    href="/app/commit-and-plan"
                    className="inline-flex items-center gap-1.5 rounded-lg border border-[#D8CEBE] bg-[#FDFCF9] px-4 py-2 text-xs font-semibold text-[#132033] hover:border-[#B89652]"
                  >
                    Commit &amp; Plan
                  </Link>
                ) : null}
                <Link
                  href="/app/golf"
                  className="inline-flex items-center gap-1.5 rounded-lg border border-[#1B4332]/30 bg-[#E8F0EC] px-4 py-2 text-xs font-semibold text-[#1B4332] hover:bg-[#d8e8df]"
                >
                  <Compass className="h-3.5 w-3.5" />
                  3D Course &amp; Scoring
                </Link>
                <Link
                  href={`/app/memories?trip=${detail.id}`}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-[#D8CEBE] bg-[#FDFCF9] px-4 py-2 text-xs font-semibold text-[#132033] hover:border-[#B89652]"
                >
                  Archive &amp; Memories
                </Link>
              </div>

              {/* Trip Experience Tabs */}
              <Tabs
                activeTab={activeTab}
                onChange={setActiveTab}
                tabs={[
                  { id: "overview", label: "Itinerary & Stay", badge: planning?.itinerary.length || 0 },
                  { id: "course3d", label: "3D Course Explorer" },
                  { id: "participants", label: "Participants", badge: detail.participants.length },
                  { id: "media", label: "Updates & Photos", badge: tripPhotos.length },
                ]}
              />

              {/* TAB 1: Overview, Accommodation & Itinerary Timeline */}
              {activeTab === "overview" ? (
                <div className="grid gap-6 lg:grid-cols-12">
                  <div className="space-y-4 lg:col-span-7">
                    <Card>
                      <CardHeader>
                        <CardTitle className="flex items-center gap-2">
                          <Clock className="h-4 w-4 text-[#B89652]" />
                          Itinerary Timeline
                        </CardTitle>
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
                                <p className="mt-0.5 text-xs text-[#526072]">
                                  {new Date(item.starts_at).toLocaleString([], {
                                    month: "short",
                                    day: "numeric",
                                    hour: "2-digit",
                                    minute: "2-digit",
                                  })}{" "}
                                  ({item.timezone}) {item.location ? `· ${item.location}` : ""}
                                </p>
                                {item.notes ? (
                                  <p className="mt-1 text-xs text-[#64748B]">{item.notes}</p>
                                ) : null}
                              </li>
                            ))}
                          </ol>
                        ) : (
                          <p className="text-xs text-[#526072]">
                            No itinerary milestones published yet. Add tee times and dinners in Commit &amp; Pay.
                          </p>
                        )}
                      </CardContent>
                    </Card>
                  </div>

                  <div className="space-y-4 lg:col-span-5">
                    <Card>
                      <CardHeader>
                        <CardTitle className="flex items-center gap-2">
                          <Flag className="h-4 w-4 text-[#B89652]" />
                          Golf Courses &amp; Accommodation
                        </CardTitle>
                      </CardHeader>
                      <CardContent className="space-y-4 text-xs">
                        <div className="rounded-xl border border-[#E6DFD3] bg-[#F7F4EE] p-3.5">
                          <p className="font-semibold text-[#8A7344] uppercase">Golf Courses</p>
                          <p className="mt-1 text-sm font-medium text-[#132033]">
                            {detail.golf_course_summary ||
                              "Championship courses selected via group destination vote."}
                          </p>
                        </div>
                        <div className="rounded-xl border border-[#E6DFD3] bg-[#F7F4EE] p-3.5">
                          <p className="flex items-center gap-1.5 font-semibold text-[#8A7344] uppercase">
                            <BedDouble className="h-3.5 w-3.5" />
                            Accommodation
                          </p>
                          <p className="mt-1 text-sm font-medium text-[#132033]">
                            {detail.accommodation_summary ||
                              "On-property resort cottages and clubhouse suites."}
                          </p>
                        </div>

                        {planning && planning.rooms.length > 0 ? (
                          <div>
                            <p className="mb-2 font-semibold text-[#132033]">Room Assignments</p>
                            <div className="space-y-2">
                              {planning.rooms.map((r) => (
                                <div
                                  key={r.id}
                                  className="rounded-lg border border-[#E6DFD3] bg-[#FDFCF9] p-2.5"
                                >
                                  <div className="flex items-center justify-between">
                                    <span className="font-semibold text-[#132033]">
                                      {r.room_label}
                                    </span>
                                    <Badge variant="neutral">{r.room_type}</Badge>
                                  </div>
                                  <p className="mt-0.5 text-[#526072]">
                                    {r.property_name} · {r.occupants_json.join(", ") || "Open"}
                                  </p>
                                </div>
                              ))}
                            </div>
                          </div>
                        ) : null}

                        {planning && planning.travel.length > 0 ? (
                          <div>
                            <p className="mb-2 flex items-center gap-1.5 font-semibold text-[#132033]">
                              <Plane className="h-3.5 w-3.5 text-[#8A7344]" />
                              Travel &amp; Rides
                            </p>
                            <div className="space-y-1.5">
                              {planning.travel.slice(0, 4).map((tr) => (
                                <div
                                  key={tr.id}
                                  className="flex items-center justify-between rounded-lg border border-[#E6DFD3] bg-[#FDFCF9] px-3 py-2"
                                >
                                  <span className="font-medium text-[#132033]">
                                    {tr.participant_name}
                                  </span>
                                  <span className="text-[#526072]">
                                    {tr.arrival_airport || "TBD"} · {tr.ride_group || "Unassigned"}
                                  </span>
                                </div>
                              ))}
                            </div>
                          </div>
                        ) : null}
                      </CardContent>
                    </Card>
                  </div>
                </div>
              ) : null}

              {/* TAB 2: Interactive 3D Course Explorer */}
              {activeTab === "course3d" ? (
                <GolfCourse3DViewer
                  initialHoleId={
                    detail.destination?.toLowerCase().includes("bandon")
                      ? "pacific-dunes-h13"
                      : detail.destination?.toLowerCase().includes("kiawah")
                        ? "kiawah-ocean-h17"
                        : "pinehurst-2-h5"
                  }
                />
              ) : null}

              {/* TAB 3: Trip Participants */}
              {activeTab === "participants" ? (
                <Card>
                  <CardHeader>
                    <CardTitle className="flex items-center gap-2">
                      <Users className="h-4 w-4 text-[#B89652]" />
                      Trip Roster ({detail.participants.length})
                    </CardTitle>
                  </CardHeader>
                  <CardContent>
                    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                      {detail.participants.map((p) => (
                        <div
                          key={p.id}
                          className="flex items-center justify-between rounded-xl border border-[#E6DFD3] bg-[#FDFCF9] p-3.5 text-xs"
                        >
                          <div>
                            <p className="font-semibold text-[#132033]">{p.full_name}</p>
                            <p className="mt-0.5 text-[#526072]">
                              {p.role.replace("_", " ")} · HCP {p.handicap_index ?? "N/A"}
                            </p>
                          </div>
                          <Badge
                            variant={
                              p.rsvp_status === "confirmed"
                                ? "pine"
                                : p.rsvp_status === "declined"
                                  ? "neutral"
                                  : "gold"
                            }
                          >
                            {p.rsvp_status}
                          </Badge>
                        </div>
                      ))}
                    </div>
                  </CardContent>
                </Card>
              ) : null}

              {/* TAB 4: Shared Updates & Photo Gallery */}
              {activeTab === "media" ? (
                <div className="grid gap-6 lg:grid-cols-12">
                  <Card className="lg:col-span-5">
                    <CardHeader>
                      <CardTitle className="flex items-center gap-2">
                        <Megaphone className="h-4 w-4 text-[#B89652]" />
                        Shared Group Updates
                      </CardTitle>
                    </CardHeader>
                    <CardContent className="space-y-3">
                      {announcements.length === 0 ? (
                        <p className="text-xs text-[#526072]">No group announcements yet.</p>
                      ) : (
                        announcements.map((a) => (
                          <div
                            key={a.id}
                            className="rounded-xl border border-[#E6DFD3] bg-[#F7F4EE] p-3.5 text-xs"
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="font-semibold text-[#132033]">{a.title}</span>
                              {a.is_pinned ? <Badge variant="gold">Pinned</Badge> : null}
                            </div>
                            <p className="mt-1 text-[#526072]">{a.body}</p>
                            <p className="mt-1.5 text-[10px] text-[#8A7344]">
                              Posted by {a.author_name}
                            </p>
                          </div>
                        ))
                      )}
                    </CardContent>
                  </Card>

                  <Card className="lg:col-span-7">
                    <CardHeader>
                      <div className="flex items-center justify-between">
                        <CardTitle className="flex items-center gap-2">
                          <ImageIcon className="h-4 w-4 text-[#B89652]" />
                          Trip &amp; Group Gallery
                        </CardTitle>
                        <Link
                          href="/app/groups"
                          className="text-xs font-semibold text-[#8A7344] hover:underline"
                        >
                          Manage Photos →
                        </Link>
                      </div>
                    </CardHeader>
                    <CardContent>
                      {tripPhotos.length === 0 ? (
                        <p className="text-xs text-[#526072]">
                          No photos uploaded yet. Group Leaders and Admins can upload albums in My Groups.
                        </p>
                      ) : (
                        <div className="grid gap-3 sm:grid-cols-2">
                          {tripPhotos.map((m) => (
                            <figure
                              key={m.id}
                              className="overflow-hidden rounded-xl border border-[#E6DFD3] bg-[#FDFCF9]"
                            >
                              <img
                                src={resolveAssetUrl(m.url, "/images/dest-pinehurst.png")}
                                alt={m.caption || m.original_filename}
                                className="h-40 w-full object-cover"
                              />
                              <figcaption className="p-2.5 text-xs">
                                <p className="font-medium text-[#132033]">
                                  {m.caption || m.original_filename}
                                </p>
                                <p className="text-[10px] text-[#8A7344]">
                                  Uploaded by {m.uploaded_by_name}
                                </p>
                              </figcaption>
                            </figure>
                          ))}
                        </div>
                      )}
                    </CardContent>
                  </Card>
                </div>
              ) : null}
            </div>
          ) : null}
        </div>
      )}

      <Modal open={createOpen} onClose={() => setCreateOpen(false)} title="Create Golf Trip">
        <form onSubmit={handleCreateTrip} className="space-y-4">
          <div>
            <label className="block text-xs font-semibold">Parent Group *</label>
            <select
              required
              value={groupId}
              onChange={(e) => setGroupId(e.target.value)}
              className="mt-1 w-full rounded-lg border border-[#D8CEBE] bg-[#FDFCF9] px-3 py-2 text-sm"
            >
              {groups.map((g) => (
                <option key={g.id} value={g.id}>
                  {g.name} ({g.member_count} members)
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-semibold">Trip Name *</label>
            <input
              type="text"
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g., 2027 Coastal Championship"
              className="mt-1 w-full rounded-lg border border-[#D8CEBE] bg-[#FDFCF9] px-3 py-2 text-sm"
            />
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="block text-xs font-semibold">Proposed Dates</label>
              <input
                type="text"
                value={proposedDates}
                onChange={(e) => setProposedDates(e.target.value)}
                className="mt-1 w-full rounded-lg border border-[#D8CEBE] bg-[#FDFCF9] px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold">Target Budget / Player ($)</label>
              <input
                type="number"
                value={budget}
                onChange={(e) => setBudget(e.target.value)}
                className="mt-1 w-full rounded-lg border border-[#D8CEBE] bg-[#FDFCF9] px-3 py-2 text-sm"
              />
            </div>
          </div>
          <div>
            <label className="block text-xs font-semibold">Trip Character &amp; Preferences</label>
            <textarea
              rows={2}
              value={character}
              onChange={(e) => setCharacter(e.target.value)}
              className="mt-1 w-full rounded-lg border border-[#D8CEBE] bg-[#FDFCF9] px-3 py-2 text-sm"
            />
          </div>
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setCreateOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" variant="primary" loading={submitting}>
              Create Trip &amp; Copy Roster
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
