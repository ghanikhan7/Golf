"use client";

import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  ArrowRight,
  BedDouble,
  BellRing,
  Calendar,
  ClipboardList,
  Clock,
  Copy,
  Flag,
  Lock,
  MapPin,
  Plane,
  Plus,
  Receipt,
  RefreshCw,
  Share2,
  ShieldCheck,
  Users,
} from "lucide-react";
import {
  api,
  ApiClientError,
  type FinancialsPayload,
  type TripDetail,
} from "@/lib/api";
import { useAuth } from "@/lib/auth-context";
import { useSelectedTrip } from "@/lib/trip-context";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/Card";
import { Modal } from "@/components/ui/Modal";
import { Tabs } from "@/components/ui/Tabs";
import { useToast } from "@/components/ui/ToastProvider";

const RSVP_STATES = ["invited", "viewed", "interested", "confirmed", "declined", "waitlisted"];
const OBLIGATION_STATUSES = [
  "estimated",
  "confirmed",
  "due",
  "partially_paid",
  "paid",
  "overdue",
  "waived",
  "refunded",
  "disputed",
];

type PlanningPayload = Awaited<ReturnType<typeof api.getTripPlanning>>;

export default function Step2CommitAndPlanPage() {
  const { user, isGuest } = useAuth();
  const { selectedTripId, activeGroupRole } = useSelectedTrip();
  const isOrganizer =
    activeGroupRole === "owner" ||
    activeGroupRole === "admin" ||
    user?.platform_role === "operations";
  const isFinancialAdmin =
    activeGroupRole === "owner" ||
    user?.platform_role === "treasurer" ||
    user?.platform_role === "operations";
  const { pushToast } = useToast();

  const [tripDetail, setTripDetail] = useState<TripDetail | null>(null);
  const [planning, setPlanning] = useState<PlanningPayload | null>(null);
  const [financials, setFinancials] = useState<FinancialsPayload | null>(null);
  const [activeTab, setActiveTab] = useState("commitments");
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);

  // Share invite link state
  const [shareLink, setShareLink] = useState<string | null>(null);
  const [sharing, setSharing] = useState(false);

  // Planning modals
  const [itinOpen, setItinOpen] = useState(false);
  const [itinType, setItinType] = useState("tee_time");
  const [itinTitle, setItinTitle] = useState("");
  const [itinLocation, setItinLocation] = useState("");
  const [itinStart, setItinStart] = useState("2027-10-16T08:30");

  const [roomOpen, setRoomOpen] = useState(false);
  const [roomProp, setRoomProp] = useState("The Carolina Hotel");
  const [roomLabel, setRoomLabel] = useState("Suite 302");
  const [roomType, setRoomType] = useState("Double Queen");
  const [roomCap, setRoomCap] = useState("2");
  const [roomOccupants, setRoomOccupants] = useState("");

  const [travelOpen, setTravelOpen] = useState(false);
  const [travelPid, setTravelPid] = useState("");
  const [travelAirport, setTravelAirport] = useState("RDU");
  const [travelFlight, setTravelFlight] = useState("DL 1420");
  const [travelRide, setTravelRide] = useState("Shuttle Van B");

  // Commitment & allocation modals
  const [commitOpen, setCommitOpen] = useState(false);
  const [cTitle, setCTitle] = useState("");
  const [cVendor, setCVendor] = useState("");
  const [cCategory, setCCategory] = useState("lodging");
  const [cTotal, setCTotal] = useState("3000");
  const [cDue, setCDue] = useState("2027-06-01");

  const [allocTargetId, setAllocTargetId] = useState<string | null>(null);
  const [allocMethod, setAllocMethod] = useState("equal");
  const [allocPreview, setAllocPreview] = useState<
    Array<{ participant_id: string; participant_name: string; amount_due: number }>
  >([]);

  // Obligation audited status modal
  const [statusObId, setStatusObId] = useState<string | null>(null);
  const [nextObStatus, setNextObStatus] = useState("waived");
  const [obReason, setObReason] = useState("");
  const [obRefundAmt, setObRefundAmt] = useState("0");

  // External payment recording modal
  const [payObId, setPayObId] = useState<string | null>(null);
  const [pAmount, setPAmount] = useState("");
  const [pDate, setPDate] = useState("2027-04-05");
  const [pMethod, setPMethod] = useState("Zelle (External)");
  const [pRecipient, setPRecipient] = useState("David Sterling");
  const [pRef, setPRef] = useState("");
  const [pNote, setPNote] = useState("");

  // Overdue reminder preview modal
  const [reminderPreview, setReminderPreview] = useState<{
    recipient_count: number;
    recipients: Array<{
      participant_name: string;
      obligation_title: string;
      remaining_amount: number;
      status: string;
    }>;
  } | null>(null);

  const loadAll = useCallback(
    async (tripId: string) => {
      if (!tripId || isGuest) return;
      const [td, pln, fin] = await Promise.all([
        api.getTrip(tripId),
        api.getTripPlanning(tripId),
        api.getTripFinancials(tripId),
      ]);
      setTripDetail(td);
      setPlanning(pln);
      setFinancials(fin);
      if (td.participants[0] && !travelPid) {
        setTravelPid(td.participants[0].id);
      }
    },
    [isGuest, travelPid],
  );

  useEffect(() => {
    if (!user) return;
    if (isGuest) {
      setLoading(false);
      return;
    }
    if (!selectedTripId) return;
    let active = true;
    setLoading(true);
    setShareLink(null);
    loadAll(selectedTripId)
      .catch(() => {
        if (active) {
          setTripDetail(null);
          setPlanning(null);
          setFinancials(null);
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [user, isGuest, selectedTripId, loadAll]);

  // Personal itemized bill & personal payment history for the signed-in user
  const myObligations = useMemo(() => {
    if (!financials || !user) return [];
    if (financials.scope === "personal_obligations_only") return financials.obligations;
    return financials.obligations.filter(
      (ob) => ob.participant_name.toLowerCase() === user.full_name.toLowerCase(),
    );
  }, [financials, user]);

  const myPayments = useMemo(() => {
    if (!financials || !user) return [];
    if (financials.scope === "personal_obligations_only") return financials.payment_records;
    return financials.payment_records.filter(
      (pr) => pr.payer_name.toLowerCase() === user.full_name.toLowerCase(),
    );
  }, [financials, user]);

  const myBillTotals = useMemo(
    () =>
      myObligations.reduce(
        (acc, ob) => ({
          due: acc.due + ob.amount_due,
          paid: acc.paid + ob.amount_paid,
          remaining: acc.remaining + ob.remaining_balance,
        }),
        { due: 0, paid: 0, remaining: 0 },
      ),
    [myObligations],
  );

  const overdueOrDisputed = useMemo(
    () =>
      (financials?.obligations || []).filter(
        (ob) => ob.status === "overdue" || ob.status === "disputed",
      ),
    [financials],
  );

  if (isGuest) {
    return (
      <Card className="mx-auto max-w-xl p-8 text-center">
        <Lock className="mx-auto h-10 w-10 text-[#991B1B]" />
        <h1 className="font-editorial mt-4 text-3xl font-semibold text-[#132033]">
          Step 2: Commit &amp; Plan Restricted
        </h1>
        <p className="mt-2 text-sm text-[#526072]">
          Guest / Spectator sessions cannot view cost commitments, player obligations,
          external payment records, private room assignments, or flight/travel details.
        </p>
      </Card>
    );
  }

  const confirmedFinanciallyResponsible = (tripDetail?.participants || []).filter(
    (p) => p.rsvp_status === "confirmed" && !p.financial_exempt && p.role !== "guest",
  ).length;

  const rec = financials?.reconciliation;
  const unallocatedAmount =
    rec?.unallocated_amount ??
    (rec ? Math.max(0, rec.total_committed_cost - rec.total_allocated_obligations) : 0);

  // Handlers
  const handleRsvpChange = async (participantId: string, nextRsvp: string) => {
    try {
      await api.updateTripParticipant(selectedTripId, participantId, {
        rsvp_status: nextRsvp,
        is_waitlisted: nextRsvp === "waitlisted",
      });
      pushToast("success", "RSVP updated", `Status set to ${nextRsvp}.`);
      await loadAll(selectedTripId);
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
      pushToast("success", "Itinerary item published");
      await loadAll(selectedTripId);
    } catch (err) {
      pushToast("error", "Itinerary add failed", err instanceof ApiClientError ? err.message : undefined);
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
      setRoomOccupants("");
      pushToast("success", "Room assignment saved");
      await loadAll(selectedTripId);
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
      await loadAll(selectedTripId);
    } catch (err) {
      pushToast("error", "Travel save failed", err instanceof ApiClientError ? err.message : undefined);
    }
  };

  const handleCreateCommitment = async (e: FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      await api.createCostCommitment(selectedTripId, {
        title: cTitle,
        vendor_name: cVendor,
        category: cCategory,
        total_amount: Number(cTotal),
        due_date: cDue || null,
      });
      pushToast("success", "Cost commitment added");
      setCommitOpen(false);
      setCTitle("");
      setCVendor("");
      await loadAll(selectedTripId);
    } catch (err) {
      pushToast("error", "Create commitment failed", err instanceof ApiClientError ? err.message : undefined);
    } finally {
      setSubmitting(false);
    }
  };

  const handlePreviewAllocate = async (commitmentId: string) => {
    setAllocTargetId(commitmentId);
    try {
      const res = await api.allocateCommitment(commitmentId, {
        allocation_method: allocMethod,
        preview_only: true,
      });
      setAllocPreview(res.proposed_obligations || []);
    } catch (err) {
      pushToast("error", "Preview failed", err instanceof ApiClientError ? err.message : undefined);
    }
  };

  const handleConfirmAllocate = async () => {
    if (!allocTargetId) return;
    setSubmitting(true);
    try {
      await api.allocateCommitment(allocTargetId, {
        allocation_method: allocMethod,
        preview_only: false,
      });
      pushToast("success", "Obligations allocated across confirmed players");
      setAllocTargetId(null);
      setAllocPreview([]);
      await loadAll(selectedTripId);
    } catch (err) {
      pushToast("error", "Allocation failed", err instanceof ApiClientError ? err.message : undefined);
    } finally {
      setSubmitting(false);
    }
  };

  const handleUpdateObStatus = async (e: FormEvent) => {
    e.preventDefault();
    if (!statusObId) return;
    setSubmitting(true);
    try {
      await api.updateObligationStatus(statusObId, {
        status: nextObStatus,
        reason: obReason,
        refunded_amount: nextObStatus === "refunded" ? Number(obRefundAmt) : undefined,
      });
      pushToast("success", "Obligation status updated", `Transitioned to ${nextObStatus}.`);
      setStatusObId(null);
      setObReason("");
      await loadAll(selectedTripId);
    } catch (err) {
      pushToast("error", "Status update failed", err instanceof ApiClientError ? err.message : undefined);
    } finally {
      setSubmitting(false);
    }
  };

  const handleRecordPayment = async (e: FormEvent) => {
    e.preventDefault();
    if (!payObId) return;
    setSubmitting(true);
    try {
      await api.recordPayment(payObId, {
        amount: Number(pAmount),
        payment_date: pDate,
        method_label: pMethod,
        recipient_name: pRecipient,
        external_reference: pRef || null,
        evidence_note: pNote || null,
      });
      pushToast(
        "success",
        "External payment logged",
        "Pending Owner confirmation — SQUEEZ records external payments without holding funds.",
      );
      setPayObId(null);
      setPRef("");
      setPNote("");
      await loadAll(selectedTripId);
    } catch (err) {
      pushToast("error", "Payment record rejected", err instanceof ApiClientError ? err.message : undefined);
    } finally {
      setSubmitting(false);
    }
  };

  const handlePaymentConfirmAction = async (
    recordId: string,
    action: "confirm" | "reject" | "dispute",
  ) => {
    try {
      await api.confirmPayment(recordId, {
        action,
        reason: action !== "confirm" ? `Marked ${action} by ${user?.full_name}` : undefined,
      });
      pushToast("success", `Payment ${action}ed`);
      await loadAll(selectedTripId);
    } catch (err) {
      pushToast("error", "Action failed", err instanceof ApiClientError ? err.message : undefined);
    }
  };

  const handleReconcile = async () => {
    try {
      const res = await api.reconcileFinancials(selectedTripId, "Step 2 reconciliation check");
      pushToast(
        res.within_tolerance ? "success" : "info",
        `Reconciliation Variance: $${res.variance_amount.toFixed(2)}`,
        res.within_tolerance ? "Within $1.00 tolerance." : "Exceeds $1.00 tolerance.",
      );
      await loadAll(selectedTripId);
    } catch (err) {
      pushToast("error", "Reconciliation failed", err instanceof ApiClientError ? err.message : undefined);
    }
  };

  const handlePreviewReminders = async () => {
    try {
      const res = await api.remindOverdue(selectedTripId, true);
      setReminderPreview(res);
    } catch (err) {
      pushToast("error", "Reminder preview failed", err instanceof ApiClientError ? err.message : undefined);
    }
  };

  const handleSendReminders = async () => {
    try {
      const res = await api.remindOverdue(selectedTripId, false);
      pushToast("success", `Sent ${res.recipient_count} targeted reminders`, "Paid golfers excluded.");
      setReminderPreview(null);
    } catch (err) {
      pushToast("error", "Send failed", err instanceof ApiClientError ? err.message : undefined);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <p className="text-[11px] font-semibold tracking-[0.18em] text-[#8A7344] uppercase">
            Step 2 · Commit &amp; Plan
          </p>
          <h1 className="font-editorial text-3xl font-semibold text-[#132033]">
            Commit, Plan &amp; Financial Ledger
          </h1>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          {isOrganizer ? (
            <Button variant="gold" size="sm" loading={sharing} onClick={handleShareTripLink}>
              <Share2 className="h-3.5 w-3.5" />
              Share Trip Link
            </Button>
          ) : null}
          <Link
            href="/app/golf"
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#0B1628] px-3.5 py-2 text-xs font-semibold text-[#FDFCF9] hover:bg-[#142540]"
          >
            Next: Step 3 · Play
            <ArrowRight className="h-3.5 w-3.5 text-[#B89652]" />
          </Link>
        </div>
      </div>

      {/* Step 1 Carry-Forward Summary Banner */}
      {tripDetail ? (
        <section className="rounded-2xl border border-[#1B3154] bg-[#0B1628] p-5 text-[#FDFCF9]">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <Badge variant="gold">{tripDetail.group_name}</Badge>
                <Badge variant="pine">{tripDetail.status.toUpperCase()}</Badge>
                {tripDetail.is_archived ? <Badge variant="neutral">Archived</Badge> : null}
              </div>
              <h2 className="font-editorial mt-2 text-2xl font-semibold">{tripDetail.title}</h2>
            </div>
            <div className="grid gap-3 text-xs sm:grid-cols-3">
              <div className="rounded-lg border border-white/10 bg-white/5 px-3 py-2">
                <p className="flex items-center gap-1 text-[10px] text-[#E5C98B] uppercase">
                  <MapPin className="h-3 w-3" />
                  Destination (from Step 1)
                </p>
                <p className="mt-0.5 font-semibold text-white">
                  {tripDetail.destination || "Open Group Vote"}
                </p>
              </div>
              <div className="rounded-lg border border-white/10 bg-white/5 px-3 py-2">
                <p className="flex items-center gap-1 text-[10px] text-[#E5C98B] uppercase">
                  <Flag className="h-3 w-3" />
                  Golf Courses
                </p>
                <p className="mt-0.5 font-semibold text-white">
                  {tripDetail.golf_course_summary || "Determined by Step 1 Decide"}
                </p>
              </div>
              <div className="rounded-lg border border-white/10 bg-white/5 px-3 py-2">
                <p className="text-[10px] text-[#E5C98B] uppercase">Target Budget &amp; Roster</p>
                <p className="mt-0.5 font-semibold text-white">
                  ${tripDetail.target_budget_per_player?.toLocaleString() || "TBD"} / player ·{" "}
                  {confirmedFinanciallyResponsible} confirmed &amp; billed ·{" "}
                  {Math.max(0, tripDetail.participants.length - confirmedFinanciallyResponsible)}{" "}
                  pending / non-billable ({tripDetail.participants.length} roster entries)
                </p>
              </div>
            </div>
          </div>
        </section>
      ) : null}

      {shareLink ? (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#C5DAD0] bg-[#E8F0EC] px-4 py-3 text-xs text-[#234B3A]">
          <div>
            <span className="font-semibold">Secure Participant Link:</span>{" "}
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

      {/* Non-Custodial & Simulated Integration Disclosure */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#C5DAD0] bg-[#E8F0EC] px-4 py-3 text-xs text-[#234B3A]">
        <div className="flex items-center gap-2">
          <ShieldCheck className="h-4 w-4 shrink-0" />
          <span>
            <strong>Direct-Pay Transparency:</strong> SQUEEZ does not hold or move
            participant funds and blocks raw bank/card numbers. Recording &amp; confirming external
            Zelle/Venmo/wire payments below is live and audited; no automated payment-processor API
            is connected.
          </span>
        </div>
        <Badge variant="pine">
          {financials?.scope === "organizer_exposure"
            ? "Owner Financial View"
            : "My Personal Bill"}
        </Badge>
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
                label: "1. Roster & RSVP",
                badge: tripDetail?.participants.length ?? 0,
              },
              {
                id: "planning",
                label: "2. Itinerary, Rooms & Travel",
                badge: planning?.itinerary.length ?? 0,
              },
              {
                id: "commitments",
                label: "3. Commitments & My Bill",
                badge: financials?.obligations.length ?? 0,
              },
              {
                id: "payments",
                label: isFinancialAdmin ? "4. Payments & Exposure" : "4. My Payments",
                badge: financials?.payment_records.length ?? 0,
              },
            ]}
          />

          {/* SECTION 1: Roster & RSVP */}
          {activeTab === "roster" ? (
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <Users className="h-4 w-4 text-[#B89652]" />
                  Group Roster, RSVP &amp; Financial Eligibility ({tripDetail?.participants.length ?? 0})
                </CardTitle>
                <CardDescription>
                  Only confirmed, non-exempt golfers receive financial obligations. Spectators and
                  unconfirmed invitees (`interested` / `viewed`) are excluded from billing.
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-2.5">
                {(tripDetail?.participants || []).map((p) => {
                  const canEditOwn = p.user_id === user?.id;
                  const isBillable =
                    p.rsvp_status === "confirmed" && !p.financial_exempt && p.role !== "guest";
                  return (
                    <div
                      key={p.id}
                      className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#E6DFD3] bg-[#FDFCF9] p-3.5 text-xs"
                    >
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-semibold text-[#132033]">{p.full_name}</span>
                          <Badge variant="neutral">{p.role.replace("_", " ")}</Badge>
                          {p.financial_exempt || p.role === "guest" ? (
                            <Badge variant="neutral">Financial Exempt</Badge>
                          ) : isBillable ? (
                            <Badge variant="pine">Financially Responsible</Badge>
                          ) : (
                            <Badge variant="gold">Not Confirmed (No Obligation)</Badge>
                          )}
                        </div>
                        <p className="mt-0.5 text-[#526072]">
                          HCP {p.handicap_index ?? "N/A"} · Room pref:{" "}
                          {p.room_preference || "Standard"}
                          {p.exemption_reason ? ` · Note: ${p.exemption_reason}` : ""}
                        </p>
                      </div>
                      <div>
                        {isOrganizer || canEditOwn ? (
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

          {/* SECTION 2: Itinerary, Accommodation, Rooms, Transport & Tee Times */}
          {activeTab === "planning" ? (
            <div className="grid gap-6 lg:grid-cols-12">
              <Card className="lg:col-span-7">
                <CardHeader>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <CardTitle className="flex items-center gap-2">
                        <Calendar className="h-4 w-4 text-[#B89652]" />
                        Itinerary &amp; Tee Times
                      </CardTitle>
                      <CardDescription>
                        Chronological schedule for tee times, resort check-in, dining, and shuttles.
                      </CardDescription>
                    </div>
                    {isOrganizer ? (
                      <Button size="sm" variant="primary" onClick={() => setItinOpen(true)}>
                        <Plus className="h-3.5 w-3.5 text-[#B89652]" />
                        Add Milestone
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
                        </li>
                      ))}
                    </ol>
                  ) : (
                    <p className="text-xs text-[#526072]">No itinerary milestones added yet.</p>
                  )}
                </CardContent>
              </Card>

              <div className="space-y-6 lg:col-span-5">
                <Card>
                  <CardHeader>
                    <div className="flex items-center justify-between">
                      <CardTitle className="flex items-center gap-2">
                        <BedDouble className="h-4 w-4 text-[#B89652]" />
                        Accommodation &amp; Rooms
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
                    {tripDetail?.accommodation_summary ? (
                      <div className="rounded-lg border border-[#DFCFA9] bg-[#F3ECDC]/60 p-3 text-[#6E5629]">
                        <strong>Selected Lodging:</strong> {tripDetail.accommodation_summary}
                      </div>
                    ) : null}
                    {(planning?.rooms || []).length === 0 ? (
                      <p className="text-[#526072]">No room assignments logged yet.</p>
                    ) : (
                      planning?.rooms.map((r) => (
                        <div
                          key={r.id}
                          className="rounded-xl border border-[#E6DFD3] bg-[#F7F4EE] p-3"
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
                        Transport &amp; Rides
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
            </div>
          ) : null}

          {/* SECTION 3: Trip Cost Commitments & My Itemized Bill */}
          {activeTab === "commitments" ? (
            <div className="space-y-6">
              {/* My Itemized Bill & Payment History */}
              <Card className="border-2 border-[#B89652]/60">
                <CardHeader>
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <Badge variant="gold">My Itemized Bill</Badge>
                      <CardTitle className="mt-1.5 flex items-center gap-2">
                        <Receipt className="h-4 w-4 text-[#B89652]" />
                        My Itemized Bill ({user?.full_name})
                      </CardTitle>
                      <CardDescription>
                        Your exact allocated obligations, confirmed payments, and outstanding balance.
                      </CardDescription>
                    </div>
                    <div className="grid grid-cols-3 gap-4 rounded-xl border border-[#E6DFD3] bg-[#F7F4EE] px-4 py-2.5 text-right text-xs">
                      <div>
                        <p className="text-[#8A7344]">Total Due</p>
                        <p className="font-editorial text-xl font-semibold text-[#132033]">
                          ${myBillTotals.due.toFixed(2)}
                        </p>
                      </div>
                      <div>
                        <p className="text-[#234B3A]">Paid</p>
                        <p className="font-editorial text-xl font-semibold text-[#234B3A]">
                          ${myBillTotals.paid.toFixed(2)}
                        </p>
                      </div>
                      <div>
                        <p className="text-[#991B1B]">Balance</p>
                        <p className="font-editorial text-xl font-semibold text-[#991B1B]">
                          ${myBillTotals.remaining.toFixed(2)}
                        </p>
                      </div>
                    </div>
                  </div>
                </CardHeader>
                <CardContent className="space-y-4">
                  {myObligations.length === 0 ? (
                    <p className="text-xs text-[#526072]">
                      No itemized obligations are currently assigned to your account on this trip.
                    </p>
                  ) : (
                    <div className="space-y-2.5">
                      {myObligations.map((ob) => (
                        <div
                          key={ob.id}
                          className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#E6DFD3] bg-[#FDFCF9] p-4 text-xs"
                        >
                          <div className="min-w-[240px] flex-1">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="text-sm font-semibold text-[#132033]">{ob.title}</span>
                              <Badge
                                variant={
                                  ob.status === "paid"
                                    ? "pine"
                                    : ob.status === "overdue" || ob.status === "disputed"
                                      ? "gold"
                                      : "neutral"
                                }
                              >
                                {ob.status.replace("_", " ").toUpperCase()}
                              </Badge>
                            </div>
                            <p className="mt-1 text-[#526072]">
                              Basis: {ob.explanation} · Pay to: <strong>{ob.recipient_label}</strong>{" "}
                              · Due: {ob.due_date || "TBD"}
                            </p>
                          </div>
                          <div className="flex items-center gap-3">
                            <div className="text-right">
                              <p className="font-semibold text-[#132033]">
                                Due ${ob.amount_due.toFixed(2)}
                              </p>
                              <p className="text-[#526072]">
                                Paid ${ob.amount_paid.toFixed(2)} · Bal $
                                {ob.remaining_balance.toFixed(2)}
                              </p>
                            </div>
                            {ob.remaining_balance > 0 ? (
                              <Button
                                size="sm"
                                variant="primary"
                                onClick={() => {
                                  setPayObId(ob.id);
                                  setPAmount(String(ob.remaining_balance));
                                  setPRecipient(ob.recipient_label);
                                }}
                              >
                                Record Payment
                              </Button>
                            ) : null}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}

                  {myPayments.length > 0 ? (
                    <div className="border-t border-[#E6DFD3] pt-3">
                      <p className="mb-2 text-xs font-semibold text-[#132033]">
                        My Payment History ({myPayments.length})
                      </p>
                      <div className="space-y-2">
                        {myPayments.map((pr) => (
                          <div
                            key={pr.id}
                            className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#E6DFD3] bg-[#F7F4EE] px-3 py-2 text-xs"
                          >
                            <span>
                              <strong>${pr.amount.toFixed(2)}</strong> via {pr.method_label} to{" "}
                              {pr.recipient_name} ({pr.payment_date}) · Ref:{" "}
                              {pr.external_reference || "—"}
                            </span>
                            <Badge variant={pr.confirmation_status === "confirmed" ? "pine" : "gold"}>
                              {pr.confirmation_status.toUpperCase()}
                            </Badge>
                          </div>
                        ))}
                      </div>
                    </div>
                  ) : null}
                </CardContent>
              </Card>

              {/* Organizer / Treasurer: Vendor Cost Commitments & Roster Obligations */}
              {isFinancialAdmin ? (
                <>
                  <Card>
                    <CardHeader>
                      <div className="flex flex-wrap items-center justify-between gap-3">
                        <div>
                          <CardTitle className="flex items-center gap-2">
                            <ClipboardList className="h-4 w-4 text-[#B89652]" />
                            Trip Cost Commitments ({financials?.cost_commitments.length ?? 0})
                          </CardTitle>
                          <CardDescription>
                            Vendor deposits &amp; group costs. Allocations preview exact shares across
                            confirmed financially responsible players before committing.
                          </CardDescription>
                        </div>
                        <Button variant="primary" size="sm" onClick={() => setCommitOpen(true)}>
                          <Plus className="h-3.5 w-3.5 text-[#B89652]" />
                          Add Cost Commitment
                        </Button>
                      </div>
                    </CardHeader>
                    <CardContent className="space-y-3">
                      {(financials?.cost_commitments || []).length === 0 ? (
                        <p className="text-xs text-[#526072]">No cost commitments on this trip.</p>
                      ) : (
                        financials?.cost_commitments.map((c) => (
                          <div
                            key={c.id}
                            className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#E6DFD3] bg-[#F7F4EE] p-4 text-xs"
                          >
                            <div>
                              <div className="flex flex-wrap items-center gap-2">
                                <span className="text-sm font-semibold text-[#132033]">
                                  {c.title}
                                </span>
                                <Badge variant="navy">{c.category}</Badge>
                                <Badge variant="neutral">{c.currency}</Badge>
                              </div>
                              <p className="mt-1 text-[#526072]">
                                Vendor: {c.vendor_name || "TBD"} · Total:{" "}
                                <strong>${c.total_amount.toLocaleString()}</strong> · Due:{" "}
                                {c.due_date || "TBD"}
                              </p>
                            </div>
                            <Button
                              size="sm"
                              variant="gold"
                              onClick={() => handlePreviewAllocate(c.id)}
                            >
                              Preview Allocation
                            </Button>
                          </div>
                        ))
                      )}
                    </CardContent>
                  </Card>

                  <Card>
                    <CardHeader>
                      <CardTitle>
                        All Confirmed Player Obligations ({financials?.obligations.length ?? 0})
                      </CardTitle>
                      <CardDescription>
                        Nine audited statuses (no single boolean). Historical payment records are
                        never overwritten.
                      </CardDescription>
                    </CardHeader>
                    <CardContent className="space-y-2.5">
                      {(financials?.obligations || []).map((ob) => (
                        <div
                          key={ob.id}
                          className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#E6DFD3] bg-[#FDFCF9] p-3.5 text-xs"
                        >
                          <div className="min-w-[220px] flex-1">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="font-semibold text-[#132033]">
                                {ob.participant_name} — {ob.title}
                              </span>
                              <Badge
                                variant={
                                  ob.status === "paid"
                                    ? "pine"
                                    : ob.status === "overdue" || ob.status === "disputed"
                                      ? "gold"
                                      : "neutral"
                                }
                              >
                                {ob.status.replace("_", " ").toUpperCase()}
                              </Badge>
                            </div>
                            <p className="mt-0.5 text-[#526072]">
                              Due ${ob.amount_due.toFixed(2)} · Paid ${ob.amount_paid.toFixed(2)} ·
                              Balance ${ob.remaining_balance.toFixed(2)} · Due {ob.due_date || "TBD"}
                            </p>
                          </div>
                          <div className="flex gap-2">
                            {ob.remaining_balance > 0 ? (
                              <Button
                                size="sm"
                                variant="primary"
                                onClick={() => {
                                  setPayObId(ob.id);
                                  setPAmount(String(ob.remaining_balance));
                                  setPRecipient(ob.recipient_label);
                                }}
                              >
                                Record Payment
                              </Button>
                            ) : null}
                            <Button
                              size="sm"
                              variant="secondary"
                              onClick={() => {
                                setStatusObId(ob.id);
                                setNextObStatus(ob.status);
                              }}
                            >
                              Adjust / Refund
                            </Button>
                          </div>
                        </div>
                      ))}
                    </CardContent>
                  </Card>
                </>
              ) : null}
            </div>
          ) : null}

          {/* SECTION 4: External Payments, Outstanding Balances & Organizer Exposure */}
          {activeTab === "payments" ? (
            <div className="space-y-6">
              {isFinancialAdmin && rec ? (
                <Card className="border-2 border-[#B89652]/60">
                  <CardHeader>
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div>
                        <Badge variant="gold">Organizer Exposure &amp; Reconciliation</Badge>
                        <CardTitle className="mt-1.5">
                          Committed, Allocated, Collected, Overdue &amp; Unallocated Breakdown
                        </CardTitle>
                        <CardDescription>
                          Unallocated vendor commitments are surfaced explicitly so organizer
                          exposure is never hidden or silently reassigned.
                        </CardDescription>
                      </div>
                      <div className="flex flex-wrap gap-2">
                        <Button size="sm" variant="gold" onClick={handlePreviewReminders}>
                          <BellRing className="h-3.5 w-3.5" />
                          Preview Overdue Reminders
                        </Button>
                        <Button size="sm" variant="secondary" onClick={handleReconcile}>
                          <RefreshCw className="h-3.5 w-3.5" />
                          Run Reconciliation
                        </Button>
                      </div>
                    </div>
                  </CardHeader>
                  <CardContent className="space-y-4">
                    <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
                      <div className="rounded-xl border border-[#E6DFD3] bg-[#F7F4EE] p-4">
                        <p className="text-[11px] font-semibold text-[#8A7344] uppercase">
                          Committed Vendor Costs
                        </p>
                        <p className="font-editorial mt-1 text-2xl font-semibold text-[#0B1628]">
                          ${rec.total_committed_cost.toLocaleString(undefined, { minimumFractionDigits: 2 })}
                        </p>
                        <p className="text-xs text-[#526072]">
                          Fronted: ${rec.total_organizer_funded.toLocaleString()}
                        </p>
                      </div>
                      <div className="rounded-xl border border-[#E6DFD3] bg-[#F7F4EE] p-4">
                        <p className="text-[11px] font-semibold text-[#8A7344] uppercase">
                          Allocated Obligations
                        </p>
                        <p className="font-editorial mt-1 text-2xl font-semibold text-[#132033]">
                          ${rec.total_allocated_obligations.toLocaleString(undefined, { minimumFractionDigits: 2 })}
                        </p>
                        <p className="text-xs text-[#526072]">
                          Across {financials?.obligations.length ?? 0} billable items
                        </p>
                      </div>
                      <div className="rounded-xl border border-[#C5DAD0] bg-[#E8F0EC]/70 p-4">
                        <p className="text-[11px] font-semibold text-[#234B3A] uppercase">
                          Confirmed Collected
                        </p>
                        <p className="font-editorial mt-1 text-2xl font-semibold text-[#234B3A]">
                          ${rec.total_confirmed_paid.toLocaleString(undefined, { minimumFractionDigits: 2 })}
                        </p>
                        <p className="text-xs text-[#526072]">
                          Outstanding: $
                          {(
                            rec.outstanding_allocated_balance ??
                            Math.max(0, rec.total_allocated_obligations - rec.total_confirmed_paid)
                          ).toLocaleString(undefined, { minimumFractionDigits: 2 })}
                        </p>
                      </div>
                      <div className="rounded-xl border border-[#F2C6C6] bg-[#FDF2F2] p-4">
                        <p className="text-[11px] font-semibold text-[#991B1B] uppercase">
                          Overdue Amount
                        </p>
                        <p className="font-editorial mt-1 text-2xl font-semibold text-[#991B1B]">
                          ${rec.total_overdue.toLocaleString(undefined, { minimumFractionDigits: 2 })}
                        </p>
                        <p className="text-xs text-[#526072]">
                          Disputed: ${rec.total_disputed.toLocaleString(undefined, { minimumFractionDigits: 2 })}
                        </p>
                      </div>
                      <div
                        className={`rounded-xl border p-4 ${
                          unallocatedAmount > 0
                            ? "border-[#B89652] bg-[#F3ECDC]"
                            : "border-[#E6DFD3] bg-[#F7F4EE]"
                        }`}
                      >
                        <p className="text-[11px] font-semibold text-[#7A6234] uppercase">
                          Unallocated Amount
                        </p>
                        <p className="font-editorial mt-1 text-2xl font-semibold text-[#7A6234]">
                          ${unallocatedAmount.toLocaleString(undefined, { minimumFractionDigits: 2 })}
                        </p>
                        <p className="text-xs text-[#6E5629]">
                          {unallocatedAmount > 0
                            ? "Explicitly unallocated exposure"
                            : "Fully allocated"}
                        </p>
                      </div>
                    </div>

                    {overdueOrDisputed.length > 0 ? (
                      <div className="rounded-xl border border-[#DFCFA9] bg-[#F3ECDC]/60 p-4 text-xs">
                        <p className="flex items-center gap-1.5 font-semibold text-[#7A6234]">
                          <AlertTriangle className="h-4 w-4" />
                          Overdue &amp; Disputed Obligations ({overdueOrDisputed.length})
                        </p>
                        <div className="mt-2.5 space-y-2">
                          {overdueOrDisputed.map((ob) => (
                            <div
                              key={ob.id}
                              className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#E6DFD3] bg-[#FDFCF9] px-3 py-2"
                            >
                              <span>
                                <strong>{ob.participant_name}</strong> — {ob.title} (Due{" "}
                                {ob.due_date || "TBD"})
                              </span>
                              <div className="flex items-center gap-2">
                                <Badge variant="gold">{ob.status.toUpperCase()}</Badge>
                                <span className="font-semibold text-[#991B1B]">
                                  ${ob.remaining_balance.toFixed(2)}
                                </span>
                              </div>
                            </div>
                          ))}
                        </div>
                      </div>
                    ) : null}
                  </CardContent>
                </Card>
              ) : null}

              {/* External Payment Records Audit Ledger */}
              <Card>
                <CardHeader>
                  <CardTitle>External Payment Records</CardTitle>
                  <CardDescription>
                    All payment records log <code>squeez_processed = false</code>. Organizers and
                    Group Owners confirm, dispute, or reject submitted external payment records.
                  </CardDescription>
                </CardHeader>
                <CardContent className="space-y-2.5">
                  {(financials?.payment_records || []).length === 0 ? (
                    <p className="text-xs text-[#526072]">No external payment records logged yet.</p>
                  ) : (
                    financials?.payment_records.map((pr) => (
                      <div
                        key={pr.id}
                        className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#E6DFD3] bg-[#FDFCF9] p-3.5 text-xs"
                      >
                        <div>
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-semibold text-[#132033]">
                              {pr.payer_name} → {pr.recipient_name}: ${pr.amount.toFixed(2)}
                            </span>
                            <Badge
                              variant={
                                pr.confirmation_status === "confirmed"
                                  ? "pine"
                                  : pr.confirmation_status === "disputed"
                                    ? "gold"
                                    : "neutral"
                              }
                            >
                              {pr.confirmation_status.toUpperCase()}
                            </Badge>
                            <Badge variant="neutral">SQUEEZ Processed: No</Badge>
                          </div>
                          <p className="mt-1 text-[#526072]">
                            {pr.method_label} · Ref: {pr.external_reference || "—"} ·{" "}
                            {pr.payment_date}
                            {pr.dispute_reason ? ` · Dispute: ${pr.dispute_reason}` : ""}
                          </p>
                        </div>

                        {isFinancialAdmin && pr.confirmation_status !== "confirmed" ? (
                          <div className="flex gap-2">
                            <Button
                              size="sm"
                              variant="forest"
                              onClick={() => handlePaymentConfirmAction(pr.id, "confirm")}
                            >
                              Confirm
                            </Button>
                            <Button
                              size="sm"
                              variant="secondary"
                              onClick={() => handlePaymentConfirmAction(pr.id, "dispute")}
                            >
                              Dispute
                            </Button>
                            <Button
                              size="sm"
                              variant="danger"
                              onClick={() => handlePaymentConfirmAction(pr.id, "reject")}
                            >
                              Reject
                            </Button>
                          </div>
                        ) : null}
                      </div>
                    ))
                  )}
                </CardContent>
              </Card>
            </div>
          ) : null}
        </>
      )}

      {/* MODALS */}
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
              placeholder="e.g., Round 2 — Pinehurst No. 4 (08:30)"
              className="mt-1 w-full rounded-lg border border-[#D8CEBE] bg-[#FDFCF9] px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold">Location</label>
            <input
              type="text"
              value={itinLocation}
              onChange={(e) => setItinLocation(e.target.value)}
              className="mt-1 w-full rounded-lg border border-[#D8CEBE] bg-[#FDFCF9] px-3 py-2 text-sm"
            />
          </div>
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setItinOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" variant="primary">
              Publish
            </Button>
          </div>
        </form>
      </Modal>

      <Modal open={roomOpen} onClose={() => setRoomOpen(false)} title="Assign Room">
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

      <Modal open={travelOpen} onClose={() => setTravelOpen(false)} title="Add Travel & Ride">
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

      <Modal open={commitOpen} onClose={() => setCommitOpen(false)} title="Create Trip Cost Commitment">
        <form onSubmit={handleCreateCommitment} className="space-y-4">
          <div>
            <label className="block text-xs font-semibold">Commitment Title *</label>
            <input
              type="text"
              required
              value={cTitle}
              onChange={(e) => setCTitle(e.target.value)}
              placeholder="e.g., Resort Villa Balance"
              className="mt-1 w-full rounded-lg border border-[#D8CEBE] bg-[#FDFCF9] px-3 py-2 text-sm"
            />
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="block text-xs font-semibold">Vendor Name</label>
              <input
                type="text"
                value={cVendor}
                onChange={(e) => setCVendor(e.target.value)}
                className="mt-1 w-full rounded-lg border border-[#D8CEBE] bg-[#FDFCF9] px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold">Category</label>
              <select
                value={cCategory}
                onChange={(e) => setCCategory(e.target.value)}
                className="mt-1 w-full rounded-lg border border-[#D8CEBE] bg-[#FDFCF9] px-3 py-2 text-sm"
              >
                <option value="lodging">Lodging</option>
                <option value="golf">Golf / Tee Times</option>
                <option value="transport">Transport</option>
                <option value="dining">Dining</option>
                <option value="other">Other</option>
              </select>
            </div>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="block text-xs font-semibold">Total Amount ($) *</label>
              <input
                type="number"
                required
                min={1}
                step="0.01"
                value={cTotal}
                onChange={(e) => setCTotal(e.target.value)}
                className="mt-1 w-full rounded-lg border border-[#D8CEBE] bg-[#FDFCF9] px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold">Due Date</label>
              <input
                type="date"
                value={cDue}
                onChange={(e) => setCDue(e.target.value)}
                className="mt-1 w-full rounded-lg border border-[#D8CEBE] bg-[#FDFCF9] px-3 py-2 text-sm"
              />
            </div>
          </div>
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setCommitOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" variant="primary" loading={submitting}>
              Save Commitment
            </Button>
          </div>
        </form>
      </Modal>

      <Modal
        open={Boolean(allocTargetId)}
        onClose={() => {
          setAllocTargetId(null);
          setAllocPreview([]);
        }}
        title="Allocation Preview (Confirmed Non-Exempt Players Only)"
      >
        <div className="space-y-4 text-xs">
          <div>
            <label className="block font-semibold">Allocation Method</label>
            <select
              value={allocMethod}
              onChange={(e) => setAllocMethod(e.target.value)}
              className="mt-1 w-full rounded-lg border border-[#D8CEBE] bg-[#FDFCF9] px-3 py-2 text-sm"
            >
              <option value="equal">Equal Split Across Confirmed Non-Exempt Golfers</option>
            </select>
          </div>
          <div className="max-h-60 divide-y divide-[#E6DFD3] overflow-y-auto rounded-xl border border-[#E6DFD3]">
            {allocPreview.map((row) => (
              <div key={row.participant_id} className="flex justify-between px-3 py-2">
                <span className="font-medium text-[#132033]">{row.participant_name}</span>
                <span className="font-semibold text-[#0B1628]">${row.amount_due.toFixed(2)}</span>
              </div>
            ))}
          </div>
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setAllocTargetId(null)}>
              Cancel
            </Button>
            <Button variant="primary" loading={submitting} onClick={handleConfirmAllocate}>
              Commit Itemized Obligations
            </Button>
          </div>
        </div>
      </Modal>

      <Modal
        open={Boolean(statusObId)}
        onClose={() => setStatusObId(null)}
        title="Adjust Obligation Status (Audited)"
      >
        <form onSubmit={handleUpdateObStatus} className="space-y-4">
          <div>
            <label className="block text-xs font-semibold">New Status</label>
            <select
              value={nextObStatus}
              onChange={(e) => setNextObStatus(e.target.value)}
              className="mt-1 w-full rounded-lg border border-[#D8CEBE] bg-[#FDFCF9] px-3 py-2 text-sm"
            >
              {OBLIGATION_STATUSES.map((s) => (
                <option key={s} value={s}>
                  {s.replace("_", " ").toUpperCase()}
                </option>
              ))}
            </select>
          </div>
          {nextObStatus === "refunded" ? (
            <div>
              <label className="block text-xs font-semibold">Refund Amount ($)</label>
              <input
                type="number"
                step="0.01"
                value={obRefundAmt}
                onChange={(e) => setObRefundAmt(e.target.value)}
                className="mt-1 w-full rounded-lg border border-[#D8CEBE] bg-[#FDFCF9] px-3 py-2 text-sm"
              />
            </div>
          ) : null}
          <div>
            <label className="block text-xs font-semibold">Audit Reason *</label>
            <textarea
              required
              rows={2}
              value={obReason}
              onChange={(e) => setObReason(e.target.value)}
              className="mt-1 w-full rounded-lg border border-[#D8CEBE] bg-[#FDFCF9] px-3 py-2 text-sm"
            />
          </div>
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setStatusObId(null)}>
              Cancel
            </Button>
            <Button type="submit" variant="primary" loading={submitting}>
              Save Audited Change
            </Button>
          </div>
        </form>
      </Modal>

      <Modal
        open={Boolean(payObId)}
        onClose={() => setPayObId(null)}
        title="Record External Payment"
      >
        <form onSubmit={handleRecordPayment} className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="block text-xs font-semibold">Amount ($) *</label>
              <input
                type="number"
                required
                min={0.01}
                step="0.01"
                value={pAmount}
                onChange={(e) => setPAmount(e.target.value)}
                className="mt-1 w-full rounded-lg border border-[#D8CEBE] bg-[#FDFCF9] px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold">Payment Date *</label>
              <input
                type="date"
                required
                value={pDate}
                onChange={(e) => setPDate(e.target.value)}
                className="mt-1 w-full rounded-lg border border-[#D8CEBE] bg-[#FDFCF9] px-3 py-2 text-sm"
              />
            </div>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="block text-xs font-semibold">External Method *</label>
              <input
                type="text"
                required
                value={pMethod}
                onChange={(e) => setPMethod(e.target.value)}
                className="mt-1 w-full rounded-lg border border-[#D8CEBE] bg-[#FDFCF9] px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold">Recipient *</label>
              <input
                type="text"
                required
                value={pRecipient}
                onChange={(e) => setPRecipient(e.target.value)}
                className="mt-1 w-full rounded-lg border border-[#D8CEBE] bg-[#FDFCF9] px-3 py-2 text-sm"
              />
            </div>
          </div>
          <div>
            <label className="block text-xs font-semibold">
              External Payment Reference (do not enter bank or card numbers)
            </label>
            <input
              type="text"
              value={pRef}
              onChange={(e) => setPRef(e.target.value)}
              placeholder="e.g., ZELLE-2027-0405"
              className="mt-1 w-full rounded-lg border border-[#D8CEBE] bg-[#FDFCF9] px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold">Evidence Note</label>
            <input
              type="text"
              value={pNote}
              onChange={(e) => setPNote(e.target.value)}
              className="mt-1 w-full rounded-lg border border-[#D8CEBE] bg-[#FDFCF9] px-3 py-2 text-sm"
            />
          </div>
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setPayObId(null)}>
              Cancel
            </Button>
            <Button type="submit" variant="primary" loading={submitting}>
              Log External Payment
            </Button>
          </div>
        </form>
      </Modal>

      <Modal
        open={Boolean(reminderPreview)}
        onClose={() => setReminderPreview(null)}
        title="Targeted Overdue Reminder Preview"
      >
        {reminderPreview ? (
          <div className="space-y-4 text-xs">
            <p className="text-[#526072]">
              Includes only unpaid/overdue golfers ({reminderPreview.recipient_count} recipient
              {reminderPreview.recipient_count === 1 ? "" : "s"}). Paid golfers are automatically
              excluded.
            </p>
            <div className="max-h-56 divide-y divide-[#E6DFD3] overflow-y-auto rounded-xl border border-[#E6DFD3]">
              {reminderPreview.recipients.map((r, idx) => (
                <div key={idx} className="flex items-center justify-between px-3 py-2">
                  <span>
                    <strong>{r.participant_name}</strong> — {r.obligation_title}
                  </span>
                  <span className="font-semibold text-[#991B1B]">
                    ${r.remaining_amount.toFixed(2)} ({r.status})
                  </span>
                </div>
              ))}
            </div>
            <div className="flex justify-end gap-2">
              <Button variant="secondary" onClick={() => setReminderPreview(null)}>
                Cancel
              </Button>
              <Button variant="gold" onClick={handleSendReminders}>
                Send Targeted Reminders
              </Button>
            </div>
          </div>
        ) : null}
      </Modal>
    </div>
  );
}
