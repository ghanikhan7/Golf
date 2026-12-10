"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  ArrowRight,
  Bell,
  Calendar,
  Camera,
  CheckCircle2,
  Clock,
  Crown,
  Flag,
  Image as ImageIcon,
  Megaphone,
  Receipt,
  ShieldCheck,
  Users,
  Vote,
} from "lucide-react";
import {
  api,
  ApiClientError,
  getAuthorizedMediaUrl,
  type DecisionWorkspace,
  type FinancialsPayload,
  type MediaAssetItem,
  type NotificationItem,
  type TripDetail,
} from "@/lib/api";
import { useAuth } from "@/lib/auth-context";
import { useSelectedTrip } from "@/lib/trip-context";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/Card";
import { useToast } from "@/components/ui/ToastProvider";

type PlanningPayload = Awaited<ReturnType<typeof api.getTripPlanning>>;

export default function RoleSpecificDashboardPage() {
  const { user, isGuest } = useAuth();
  const { groups, selectedTrip, selectedTripId, activeGroupRole } = useSelectedTrip();
  const { pushToast } = useToast();

  const [tripDetail, setTripDetail] = useState<TripDetail | null>(null);
  const [planning, setPlanning] = useState<PlanningPayload | null>(null);
  const [decisions, setDecisions] = useState<DecisionWorkspace[]>([]);
  const [financials, setFinancials] = useState<FinancialsPayload | null>(null);
  const [photos, setPhotos] = useState<MediaAssetItem[]>([]);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [updatingRsvp, setUpdatingRsvp] = useState(false);

  const effectiveRole: "owner" | "admin" | "golfer" =
    activeGroupRole === "owner"
      ? "owner"
      : activeGroupRole === "admin"
        ? "admin"
        : activeGroupRole === "invited_golfer"
          ? "golfer"
          : user?.platform_role === "organizer"
            ? "owner"
            : user?.platform_role === "co_organizer"
              ? "admin"
              : "golfer";

  const loadDashboard = useCallback(async () => {
    if (!user || !selectedTripId) {
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const [td, pln, decs, notifs, fin] = await Promise.all([
        api.getTrip(selectedTripId).catch(() => null),
        api.getTripPlanning(selectedTripId).catch(() => null),
        api.listTripDecisions(selectedTripId).catch(() => []),
        api.listNotifications().catch(() => []),
        !isGuest ? api.getTripFinancials(selectedTripId).catch(() => null) : Promise.resolve(null),
      ]);
      setTripDetail(td);
      setPlanning(pln);
      setDecisions(decs);
      setNotifications(notifs);
      setFinancials(fin);
      if (td) {
        const media = await api.listGroupMedia(td.group_id, td.id).catch(() => []);
        setPhotos(media);
      }
    } finally {
      setLoading(false);
    }
  }, [user, selectedTripId, isGuest]);

  useEffect(() => {
    loadDashboard();
  }, [loadDashboard]);

  const activeDecision = decisions[0] || null;
  const unreadCount = notifications.filter((n) => !n.is_read).length;
  const myParticipant = tripDetail?.participants.find(
    (p) => p.user_id === user?.id || (p.email && p.email.toLowerCase() === user?.email.toLowerCase()),
  );

  const handleMyRsvp = async (nextStatus: "confirmed" | "interested" | "declined") => {
    if (!selectedTripId || !myParticipant) return;
    setUpdatingRsvp(true);
    try {
      await api.updateTripParticipant(selectedTripId, myParticipant.id, {
        rsvp_status: nextStatus,
      });
      pushToast("success", "RSVP Updated", `Your status is now ${nextStatus.toUpperCase()}.`);
      await loadDashboard();
    } catch (err) {
      pushToast("error", "RSVP failed", err instanceof ApiClientError ? err.message : undefined);
    } finally {
      setUpdatingRsvp(false);
    }
  };

  if (loading) {
    return (
      <div className="space-y-4">
        <div className="h-40 animate-pulse rounded-2xl border border-[#E6DFD3] bg-[#FDFCF9]" />
        <div className="grid gap-4 sm:grid-cols-3">
          {[1, 2, 3].map((i) => (
            <div key={i} className="h-28 animate-pulse rounded-xl border border-[#E6DFD3] bg-[#FDFCF9]" />
          ))}
        </div>
      </div>
    );
  }

  // =========================================================================
  // 1. OWNER DASHBOARD — Full Group Administration, Financial Exposure & Trips
  // =========================================================================
  if (effectiveRole === "owner") {
    const rec = financials?.reconciliation;
    const unallocated =
      rec?.unallocated_amount ??
      (rec ? Math.max(0, rec.total_committed_cost - rec.total_allocated_obligations) : 0);

    return (
      <div className="space-y-6">
        <section className="relative overflow-hidden rounded-2xl border border-[#1B3154] bg-[#0B1628] px-6 py-7 text-[#F7F4EE] sm:px-8">
          <img
            src="/images/hero-links.png"
            alt="Championship golf links"
            className="pointer-events-none absolute inset-0 h-full w-full object-cover opacity-20"
          />
          <div className="relative flex flex-wrap items-start justify-between gap-4">
            <div className="max-w-2xl">
              <div className="flex flex-wrap items-center gap-2">
                <Badge variant="gold">
                  <Crown className="mr-1 inline h-3 w-3" />
                  Group Owner Command Center
                </Badge>
                {selectedTrip ? (
                  <Badge variant="pine">{selectedTrip.status.toUpperCase()}</Badge>
                ) : null}
              </div>
              <h1 className="font-editorial mt-3 text-3xl font-semibold text-[#FDFCF9] sm:text-4xl">
                {groups[0]?.name || "Your Golf Group"} — {selectedTrip?.title || "Active Trip"}
              </h1>
              <p className="mt-2 text-sm text-[#CBD5E1]">
                Full Owner authority: manage group settings, appoint or remove delegated Admins,
                issue or revoke secure invite links, finalize decisions, monitor group-wide
                financial exposure, and curate trip memories.
              </p>
            </div>
            <div className="flex flex-wrap gap-2.5">
              <Link
                href="/app/groups"
                className="inline-flex items-center gap-2 rounded-lg bg-[#B89652] px-4 py-2 text-xs font-semibold text-[#0B1628] hover:bg-[#C6A562]"
              >
                Group Administration
                <ArrowRight className="h-3.5 w-3.5" />
              </Link>
              <Link
                href="/app/commit-and-plan"
                className="inline-flex items-center gap-2 rounded-lg border border-[#2C4770] bg-[#11223D]/90 px-4 py-2 text-xs font-medium text-[#FDFCF9] hover:border-[#B89652]"
              >
                Financial Exposure
              </Link>
            </div>
          </div>
        </section>

        {/* Owner 4-Column Executive KPI Strip */}
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <Card className="p-5">
            <div className="flex items-center justify-between text-xs text-[#8A7344]">
              <span className="font-semibold uppercase">Group Members</span>
              <Users className="h-4 w-4" />
            </div>
            <p className="font-editorial mt-2 text-3xl font-semibold text-[#132033]">
              {groups[0]?.member_count ?? 0}
            </p>
            <p className="mt-1 text-xs text-[#526072]">Owner, delegated Admins &amp; Golfers</p>
          </Card>

          <Card className="p-5">
            <div className="flex items-center justify-between text-xs text-[#8A7344]">
              <span className="font-semibold uppercase">Committed vs. Collected</span>
              <Receipt className="h-4 w-4" />
            </div>
            <p className="font-editorial mt-2 text-3xl font-semibold text-[#132033]">
              ${rec ? rec.total_committed_cost.toLocaleString() : "0"}
            </p>
            <p className="mt-1 text-xs text-[#234B3A]">
              ${rec ? rec.total_confirmed_paid.toLocaleString() : "0"} collected · $
              {unallocated.toLocaleString()} unallocated
            </p>
          </Card>

          <Card className="p-5">
            <div className="flex items-center justify-between text-xs text-[#991B1B]">
              <span className="font-semibold uppercase">Overdue &amp; Disputed</span>
              <Bell className="h-4 w-4" />
            </div>
            <p className="font-editorial mt-2 text-3xl font-semibold text-[#991B1B]">
              ${rec ? rec.total_overdue.toLocaleString() : "0"}
            </p>
            <p className="mt-1 text-xs text-[#526072]">
              Disputed: ${rec ? rec.total_disputed.toLocaleString() : "0"} · {unreadCount} inbox alerts
            </p>
          </Card>

          <Card className="p-5">
            <div className="flex items-center justify-between text-xs text-[#8A7344]">
              <span className="font-semibold uppercase">Active Decision</span>
              <Vote className="h-4 w-4" />
            </div>
            <p className="font-editorial mt-2 text-3xl font-semibold text-[#132033]">
              {activeDecision ? `v${activeDecision.option_set_version}` : "—"}
            </p>
            <p className="mt-1 text-xs text-[#526072]">
              {activeDecision
                ? `${activeDecision.analysis.participation.responded_count}/${activeDecision.analysis.participation.eligible_count} voted · ${activeDecision.options.length} options`
                : "No open decisions"}
            </p>
          </Card>
        </div>

        {/* Owner Management Matrix */}
        <div className="grid gap-6 lg:grid-cols-3">
          <Card className="lg:col-span-2">
            <CardHeader>
              <CardTitle>Owner Controls &amp; Trip Governance</CardTitle>
              <CardDescription>
                Direct access to every Owner-level workflow across Steps 1–5.
              </CardDescription>
            </CardHeader>
            <CardContent className="grid gap-3 sm:grid-cols-2">
              <Link
                href="/app/groups"
                className="flex items-center justify-between rounded-xl border border-[#E6DFD3] bg-[#F7F4EE] p-4 hover:border-[#B89652]"
              >
                <div>
                  <p className="text-sm font-semibold text-[#132033]">
                    Members, Invites &amp; Admin Delegation
                  </p>
                  <p className="mt-0.5 text-xs text-[#526072]">
                    Promote/demote Admins, revoke links, edit settings
                  </p>
                </div>
                <ArrowRight className="h-4 w-4 text-[#8A7344]" />
              </Link>
              <Link
                href="/app/decisions"
                className="flex items-center justify-between rounded-xl border border-[#E6DFD3] bg-[#F7F4EE] p-4 hover:border-[#B89652]"
              >
                <div>
                  <p className="text-sm font-semibold text-[#132033]">Step 1: Decide &amp; Finalize</p>
                  <p className="mt-0.5 text-xs text-[#526072]">
                    Private organizer notes, updated options & final summary
                  </p>
                </div>
                <ArrowRight className="h-4 w-4 text-[#8A7344]" />
              </Link>
              <Link
                href="/app/commit-and-plan"
                className="flex items-center justify-between rounded-xl border border-[#E6DFD3] bg-[#F7F4EE] p-4 hover:border-[#B89652]"
              >
                <div>
                  <p className="text-sm font-semibold text-[#132033]">
                    Step 2: Financial Exposure &amp; Plan
                  </p>
                  <p className="mt-0.5 text-xs text-[#526072]">
                    $6,000 commitment, $1,000 unallocated, overdue reminders
                  </p>
                </div>
                <ArrowRight className="h-4 w-4 text-[#8A7344]" />
              </Link>
              <Link
                href="/app/memories"
                className="flex items-center justify-between rounded-xl border border-[#E6DFD3] bg-[#F7F4EE] p-4 hover:border-[#B89652]"
              >
                <div>
                  <p className="text-sm font-semibold text-[#132033]">
                    Step 4: Trip Photos &amp; Closure
                  </p>
                  <p className="mt-0.5 text-xs text-[#526072]">
                    Upload/replace photos, set cover, close &amp; archive trip
                  </p>
                </div>
                <ArrowRight className="h-4 w-4 text-[#8A7344]" />
              </Link>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Owner Alerts ({unreadCount})</CardTitle>
            </CardHeader>
            <CardContent className="space-y-2.5 text-xs">
              {notifications.slice(0, 4).map((n) => (
                <Link
                  key={n.id}
                  href={n.action_href || "/app/notifications"}
                  className="block rounded-lg border border-[#E6DFD3] bg-[#F7F4EE] p-3 hover:border-[#B89652]"
                >
                  <p className="font-semibold text-[#132033]">{n.title}</p>
                  <p className="mt-0.5 text-[#526072]">{n.body}</p>
                </Link>
              ))}
            </CardContent>
          </Card>
        </div>
      </div>
    );
  }

  // =========================================================================
  // 2. ADMIN DASHBOARD — Delegated Management (NO Owner-Only Exposure/Settings)
  // =========================================================================
  if (effectiveRole === "admin") {
    const myDue = (financials?.obligations || []).reduce((s, o) => s + o.amount_due, 0);
    const myBal = (financials?.obligations || []).reduce((s, o) => s + o.remaining_balance, 0);

    return (
      <div className="space-y-6">
        <section className="relative overflow-hidden rounded-2xl border border-[#1B4332] bg-[#163326] px-6 py-7 text-[#F7F4EE] sm:px-8">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="max-w-2xl">
              <div className="flex flex-wrap items-center gap-2">
                <Badge variant="gold">
                  <ShieldCheck className="mr-1 inline h-3 w-3" />
                  Delegated Group Admin
                </Badge>
                {selectedTrip ? (
                  <Badge variant="navy">{selectedTrip.title}</Badge>
                ) : null}
              </div>
              <h1 className="font-editorial mt-3 text-3xl font-semibold text-[#FDFCF9] sm:text-4xl">
                Delegated Coordination — {groups[0]?.name || "Golf Club"}
              </h1>
              <p className="mt-2 text-sm text-[#D2DDD7]">
                You can invite members, post group announcements, coordinate trip itinerary and
                rooms, participate in decisions, and manage trip photos. Owner-only settings,
                ownership transfer, and group-wide financial exposure remain restricted to the
                Group Owner.
              </p>
            </div>
            <div className="flex flex-wrap gap-2.5">
              <Link
                href="/app/groups"
                className="inline-flex items-center gap-2 rounded-lg bg-[#B89652] px-4 py-2 text-xs font-semibold text-[#0B1628] hover:bg-[#C6A562]"
              >
                Members &amp; Updates
                <ArrowRight className="h-3.5 w-3.5" />
              </Link>
              <Link
                href="/app/memories"
                className="inline-flex items-center gap-2 rounded-lg border border-white/25 bg-white/10 px-4 py-2 text-xs font-medium text-[#FDFCF9] hover:border-[#B89652]"
              >
                <Camera className="h-3.5 w-3.5" />
                Manage Trip Photos
              </Link>
            </div>
          </div>
        </section>

        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <Card className="p-5">
            <p className="text-[11px] font-semibold text-[#8A7344] uppercase">Group Roster</p>
            <p className="font-editorial mt-1 text-3xl font-semibold text-[#132033]">
              {groups[0]?.member_count ?? 0}
            </p>
            <p className="mt-1 text-xs text-[#526072]">Can invite &amp; assist members</p>
          </Card>
          <Card className="p-5">
            <p className="text-[11px] font-semibold text-[#8A7344] uppercase">Itinerary Items</p>
            <p className="font-editorial mt-1 text-3xl font-semibold text-[#132033]">
              {planning?.itinerary.length ?? 0}
            </p>
            <p className="mt-1 text-xs text-[#526072]">
              {planning?.rooms.length ?? 0} rooms · {planning?.travel.length ?? 0} travel logs
            </p>
          </Card>
          <Card className="p-5">
            <p className="text-[11px] font-semibold text-[#8A7344] uppercase">Trip Album</p>
            <p className="font-editorial mt-1 text-3xl font-semibold text-[#132033]">
              {photos.length}
            </p>
            <p className="mt-1 text-xs text-[#526072]">Upload, caption, replace &amp; set cover</p>
          </Card>
          <Card className="p-5">
            <p className="text-[11px] font-semibold text-[#8A7344] uppercase">My Personal Bill</p>
            <p className="font-editorial mt-1 text-3xl font-semibold text-[#234B3A]">
              ${myBal.toFixed(2)}
            </p>
            <p className="mt-1 text-xs text-[#526072]">
              Remaining of ${myDue.toFixed(2)} (Owner-only exposure hidden)
            </p>
          </Card>
        </div>

        <Card>
          <CardHeader>
            <CardTitle>Delegated Admin Workflows</CardTitle>
            <CardDescription>
              Actions authorized for your Delegated Admin role on this group.
            </CardDescription>
          </CardHeader>
          <CardContent className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            <Link
              href="/app/groups"
              className="flex items-center justify-between rounded-xl border border-[#E6DFD3] bg-[#F7F4EE] p-4 hover:border-[#B89652]"
            >
              <div>
                <p className="flex items-center gap-1.5 text-sm font-semibold text-[#132033]">
                  <Megaphone className="h-4 w-4 text-[#8A7344]" />
                  Announcements &amp; Invites
                </p>
                <p className="mt-0.5 text-xs text-[#526072]">Post updates &amp; share invite links</p>
              </div>
              <ArrowRight className="h-4 w-4 text-[#8A7344]" />
            </Link>
            <Link
              href="/app/commit-and-plan"
              className="flex items-center justify-between rounded-xl border border-[#E6DFD3] bg-[#F7F4EE] p-4 hover:border-[#B89652]"
            >
              <div>
                <p className="flex items-center gap-1.5 text-sm font-semibold text-[#132033]">
                  <Calendar className="h-4 w-4 text-[#8A7344]" />
                  Trip Planning &amp; Rooms
                </p>
                <p className="mt-0.5 text-xs text-[#526072]">Coordinate RSVPs, tee times &amp; rooms</p>
              </div>
              <ArrowRight className="h-4 w-4 text-[#8A7344]" />
            </Link>
            <Link
              href="/app/memories"
              className="flex items-center justify-between rounded-xl border border-[#E6DFD3] bg-[#F7F4EE] p-4 hover:border-[#B89652]"
            >
              <div>
                <p className="flex items-center gap-1.5 text-sm font-semibold text-[#132033]">
                  <Camera className="h-4 w-4 text-[#8A7344]" />
                  Trip Photo Management
                </p>
                <p className="mt-0.5 text-xs text-[#526072]">Add photos, captions &amp; trip cover</p>
              </div>
              <ArrowRight className="h-4 w-4 text-[#8A7344]" />
            </Link>
          </CardContent>
        </Card>
      </div>
    );
  }

  // =========================================================================
  // 3. GOLFER DASHBOARD — Clean Participant-Focused Experience
  // =========================================================================
  const myObs = financials?.obligations || [];
  const myPays = financials?.payment_records || [];
  const totalDue = myObs.reduce((s, o) => s + o.amount_due, 0);
  const totalPaid = myObs.reduce((s, o) => s + o.amount_paid, 0);
  const totalBal = myObs.reduce((s, o) => s + o.remaining_balance, 0);

  return (
    <div className="space-y-6">
      {/* Participant Welcome Banner */}
      <section className="rounded-2xl border border-[#E6DFD3] bg-[#FDFCF9] p-6 shadow-xs sm:p-8">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <Badge variant="pine">My Upcoming Golf Trip</Badge>
              <Badge variant="gold">
                RSVP: {(myParticipant?.rsvp_status || "invited").toUpperCase()}
              </Badge>
            </div>
            <h1 className="font-editorial mt-2 text-3xl font-semibold text-[#132033] sm:text-4xl">
              {selectedTrip?.title || "Your Golf Trip"}
            </h1>
            <p className="mt-1 text-sm text-[#526072]">
              {selectedTrip?.destination || "Destination voting open"} ·{" "}
              {selectedTrip?.start_date
                ? `${selectedTrip.start_date} → ${selectedTrip.end_date}`
                : selectedTrip?.proposed_dates_json?.[0] || "Dates TBD"}
            </p>
          </div>

          {myParticipant ? (
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs font-semibold text-[#526072]">My RSVP:</span>
              {(["confirmed", "interested", "declined"] as const).map((st) => (
                <Button
                  key={st}
                  size="sm"
                  variant={myParticipant.rsvp_status === st ? "primary" : "secondary"}
                  loading={updatingRsvp}
                  onClick={() => handleMyRsvp(st)}
                >
                  {st === "confirmed" ? <CheckCircle2 className="h-3.5 w-3.5 text-[#B89652]" /> : null}
                  {st.charAt(0).toUpperCase() + st.slice(1)}
                </Button>
              ))}
            </div>
          ) : null}
        </div>
      </section>

      {/* Row 1: My Itemized Bill & Payment History + Open Group Decisions */}
      <div className="grid gap-6 lg:grid-cols-12">
        <Card className="lg:col-span-7">
          <CardHeader>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <CardTitle className="flex items-center gap-2">
                  <Receipt className="h-4 w-4 text-[#B89652]" />
                  My Itemized Bill &amp; Payment History
                </CardTitle>
                <CardDescription>
                  Only your personal obligations and external payments are shown here.
                </CardDescription>
              </div>
              <Link
                href="/app/commit-and-plan"
                className="text-xs font-semibold text-[#8A7344] hover:underline"
              >
                Full Bill Details →
              </Link>
            </div>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid grid-cols-3 gap-3 rounded-xl border border-[#E6DFD3] bg-[#F7F4EE] p-3.5 text-center text-xs">
              <div>
                <p className="text-[#8A7344]">Total Due</p>
                <p className="font-editorial text-xl font-semibold text-[#132033]">
                  ${totalDue.toFixed(2)}
                </p>
              </div>
              <div>
                <p className="text-[#234B3A]">Confirmed Paid</p>
                <p className="font-editorial text-xl font-semibold text-[#234B3A]">
                  ${totalPaid.toFixed(2)}
                </p>
              </div>
              <div>
                <p className="text-[#991B1B]">Balance</p>
                <p className="font-editorial text-xl font-semibold text-[#991B1B]">
                  ${totalBal.toFixed(2)}
                </p>
              </div>
            </div>

            {myObs.length === 0 ? (
              <p className="text-xs text-[#526072]">No obligations assigned to your seat yet.</p>
            ) : (
              <div className="space-y-2">
                {myObs.map((ob) => (
                  <div
                    key={ob.id}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#E6DFD3] bg-[#FDFCF9] px-3.5 py-2.5 text-xs"
                  >
                    <div>
                      <span className="font-semibold text-[#132033]">{ob.title}</span>
                      <span className="ml-2 text-[#526072]">Due {ob.due_date || "TBD"}</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <Badge variant={ob.status === "paid" ? "pine" : "gold"}>
                        {ob.status.toUpperCase()}
                      </Badge>
                      <span className="font-semibold">${ob.amount_due.toFixed(2)}</span>
                    </div>
                  </div>
                ))}
              </div>
            )}

            {myPays.length > 0 ? (
              <div className="border-t border-[#E6DFD3] pt-3 text-xs">
                <p className="mb-1.5 font-semibold text-[#132033]">Recent Payments</p>
                {myPays.map((pr) => (
                  <p key={pr.id} className="text-[#526072]">
                    • ${pr.amount.toFixed(2)} via {pr.method_label} ({pr.payment_date}) —{" "}
                    <strong>{pr.confirmation_status.toUpperCase()}</strong>
                  </p>
                ))}
              </div>
            ) : null}
          </CardContent>
        </Card>

        <Card className="lg:col-span-5">
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Vote className="h-4 w-4 text-[#B89652]" />
              Group Decisions &amp; Voting
            </CardTitle>
            <CardDescription>Cast or revise your ranked preferences and constraints.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-3 text-xs">
            {decisions.length === 0 ? (
              <p className="text-[#526072]">No active votes for this trip.</p>
            ) : (
              decisions.map((d) => (
                <div
                  key={d.id}
                  className="rounded-xl border border-[#E6DFD3] bg-[#F7F4EE] p-3.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-[#132033]">{d.title}</span>
                    <Badge variant="gold">{d.status.toUpperCase()}</Badge>
                  </div>
                  <p className="mt-1 text-[#526072]">
                    {d.options.length} options · Option Set v{d.option_set_version}
                  </p>
                </div>
              ))
            )}
            <Link
              href="/app/decisions"
              className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-[#0B1628] px-4 py-2.5 text-xs font-semibold text-[#FDFCF9] hover:bg-[#142540]"
            >
              Open Voting Workspace
              <ArrowRight className="h-3.5 w-3.5 text-[#B89652]" />
            </Link>
          </CardContent>
        </Card>
      </div>

      {/* Row 2: My Itinerary + Golf Scorecard & Approved Photos */}
      <div className="grid gap-6 lg:grid-cols-12">
        <Card className="lg:col-span-6">
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Clock className="h-4 w-4 text-[#B89652]" />
              My Trip Itinerary
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-3 text-xs">
            {(planning?.itinerary || []).length === 0 ? (
              <p className="text-[#526072]">Itinerary will appear here once published.</p>
            ) : (
              planning?.itinerary.map((item) => (
                <div
                  key={item.id}
                  className="flex items-center justify-between gap-2 rounded-lg border border-[#E6DFD3] bg-[#F7F4EE] px-3.5 py-2.5"
                >
                  <div>
                    <p className="font-semibold text-[#132033]">{item.title}</p>
                    <p className="text-[#526072]">
                      {new Date(item.starts_at).toLocaleString([], {
                        month: "short",
                        day: "numeric",
                        hour: "2-digit",
                        minute: "2-digit",
                      })}{" "}
                      {item.location ? `· ${item.location}` : ""}
                    </p>
                  </div>
                  <Badge variant="neutral">{item.item_type.replace("_", " ")}</Badge>
                </div>
              ))
            )}
          </CardContent>
        </Card>

        <div className="space-y-6 lg:col-span-6">
          <Card>
            <CardHeader>
              <div className="flex items-center justify-between">
                <CardTitle className="flex items-center gap-2">
                  <Flag className="h-4 w-4 text-[#B89652]" />
                  My Golf Scorecard
                </CardTitle>
                <Link
                  href="/app/golf"
                  className="inline-flex items-center gap-1 rounded-lg bg-[#163326] px-3 py-1.5 text-xs font-semibold text-[#FDFCF9]"
                >
                  Open 18-Hole Scorecard →
                </Link>
              </div>
              <CardDescription>
                Enter your round offline and sync your scores safely to the group leaderboard.
              </CardDescription>
            </CardHeader>
          </Card>

          <Card>
            <CardHeader>
              <div className="flex items-center justify-between">
                <CardTitle className="flex items-center gap-2">
                  <ImageIcon className="h-4 w-4 text-[#B89652]" />
                  Approved Trip Photos ({photos.length})
                </CardTitle>
                <Link
                  href="/app/memories"
                  className="text-xs font-semibold text-[#8A7344] hover:underline"
                >
                  View All Memories →
                </Link>
              </div>
            </CardHeader>
            <CardContent>
              {photos.length === 0 ? (
                <p className="text-xs text-[#526072]">No approved photos posted yet.</p>
              ) : (
                <div className="grid grid-cols-2 gap-3">
                  {photos.slice(0, 2).map((p) => (
                    <figure
                      key={p.id}
                      className="overflow-hidden rounded-xl border border-[#E6DFD3] bg-[#F7F4EE]"
                    >
                      <img
                        src={getAuthorizedMediaUrl(p.url) || p.url}
                        alt={p.caption || p.original_filename}
                        className="aspect-[16/10] w-full object-cover"
                      />
                      <figcaption className="truncate px-2.5 py-1.5 text-[11px] text-[#526072]">
                        {p.caption || p.original_filename}
                      </figcaption>
                    </figure>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}
