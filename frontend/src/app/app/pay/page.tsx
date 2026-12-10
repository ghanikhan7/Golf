"use client";

import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  ArrowRight,
  BellRing,
  Lock,
  Receipt,
  RefreshCw,
  ShieldCheck,
} from "lucide-react";
import {
  api,
  ApiClientError,
  type FinancialsPayload,
  type TripSummary,
} from "@/lib/api";
import { useAuth } from "@/lib/auth-context";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/Card";
import { Modal } from "@/components/ui/Modal";
import { useToast } from "@/components/ui/ToastProvider";

export default function PayStagePage() {
  const { user, isGuest, isFinancialAdmin } = useAuth();
  const { pushToast } = useToast();

  const [trips, setTrips] = useState<TripSummary[]>([]);
  const [selectedTripId, setSelectedTripId] = useState("");
  const [financials, setFinancials] = useState<FinancialsPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);

  // Record external payment modal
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

  const loadPayData = useCallback(
    async (tripId: string) => {
      if (!tripId || isGuest) return;
      const fin = await api.getTripFinancials(tripId);
      setFinancials(fin);
    },
    [isGuest],
  );

  useEffect(() => {
    if (!user) return;
    if (isGuest) {
      setLoading(false);
      return;
    }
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
          await loadPayData(primary.id);
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [user, isGuest, loadPayData]);

  const overdueObligations = useMemo(() => {
    return (financials?.obligations || []).filter(
      (ob) => ob.status === "overdue" || ob.status === "disputed",
    );
  }, [financials]);

  const organizerOutOfPocketExposure = useMemo(() => {
    const rec = financials?.reconciliation;
    if (!rec) return 0;
    return Math.max(0, rec.total_organizer_funded - rec.total_confirmed_paid);
  }, [financials]);

  if (isGuest) {
    return (
      <Card className="mx-auto max-w-xl p-8 text-center">
        <Lock className="mx-auto h-10 w-10 text-[#991B1B]" />
        <h1 className="font-editorial mt-4 text-3xl font-semibold text-[#132033]">
          Financial Access Restricted (BR-14 / FIN-017)
        </h1>
        <p className="mt-2 text-sm text-[#526072]">
          Guest / Spectator sessions cannot view payment records, balances, or organizer exposure.
        </p>
      </Card>
    );
  }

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
        "Awaiting organizer/treasurer confirmation (squeez_processed = false).",
      );
      setPayObId(null);
      setPRef("");
      setPNote("");
      await loadPayData(selectedTripId);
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
      await loadPayData(selectedTripId);
    } catch (err) {
      pushToast("error", "Action failed", err instanceof ApiClientError ? err.message : undefined);
    }
  };

  const handleReconcile = async () => {
    try {
      const res = await api.reconcileFinancials(selectedTripId, "Stage 5 Pay reconciliation check");
      pushToast(
        res.within_tolerance ? "success" : "info",
        `Reconciliation Variance: $${res.variance_amount.toFixed(2)}`,
        res.within_tolerance ? "Within $1.00 tolerance." : "Exceeds $1.00 tolerance.",
      );
      await loadPayData(selectedTripId);
    } catch (err) {
      pushToast("error", "Reconciliation failed", err instanceof ApiClientError ? err.message : undefined);
    }
  };

  const handlePreviewReminders = async () => {
    try {
      const res = await api.remindOverdue(selectedTripId, true);
      setReminderPreview(res);
    } catch (err) {
      pushToast("error", "Preview failed", err instanceof ApiClientError ? err.message : undefined);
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
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <p className="text-[11px] font-semibold tracking-[0.18em] text-[#8A7344] uppercase">
            Stage 5 · Pay (External Payments, Overdue Reminders &amp; Organizer Exposure)
          </p>
          <h1 className="font-editorial text-3xl font-semibold text-[#132033]">
            Payments, Balances &amp; Exposure
          </h1>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          <select
            aria-label="Select Trip"
            value={selectedTripId}
            onChange={async (e) => {
              setSelectedTripId(e.target.value);
              await loadPayData(e.target.value);
            }}
            className="rounded-lg border border-[#D8CEBE] bg-[#FDFCF9] px-3 py-2 text-xs font-semibold text-[#132033]"
          >
            {trips.map((t) => (
              <option key={t.id} value={t.id}>
                {t.title}
              </option>
            ))}
          </select>
          <Link
            href="/app/memories"
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#0B1628] px-3.5 py-2 text-xs font-semibold text-[#FDFCF9] hover:bg-[#142540]"
          >
            Next: 6. Remember
            <ArrowRight className="h-3.5 w-3.5 text-[#B89652]" />
          </Link>
        </div>
      </div>

      {/* Non-Custodial Guarantee */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#C5DAD0] bg-[#E8F0EC] px-4 py-3 text-xs text-[#234B3A]">
        <div className="flex items-center gap-2">
          <ShieldCheck className="h-4 w-4 shrink-0" />
          <span>
            <strong>Non-Custodial Ledger (BR-10 / FIN-006):</strong> SQUEEZ never holds or moves
            participant money and blocks raw bank/card credentials. All payments are external
            assertions confirmed by the organizer or treasurer.
          </span>
        </div>
        <Badge variant="pine">
          {financials?.scope === "organizer_exposure" ? "Organizer Exposure View" : "Personal Payments View"}
        </Badge>
      </div>

      {loading ? (
        <div className="h-56 animate-pulse rounded-2xl border border-[#E6DFD3] bg-[#FDFCF9]" />
      ) : (
        <div className="space-y-6">
          {/* Launch Requirement C: Organizer Exposure & Overdue Dashboard */}
          {isFinancialAdmin && financials?.reconciliation ? (
            <Card className="border-2 border-[#B89652]/60">
              <CardHeader>
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <Badge variant="gold">Launch Requirement C · Organizer Exposure &amp; Overdue</Badge>
                    <CardTitle className="mt-2">
                      Organizer Financial Exposure &amp; Overdue Control
                    </CardTitle>
                    <CardDescription>
                      Live visibility into vendor commitments fronted by organizers, confirmed
                      collections, overdue balances, and reconciliation variance.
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
                <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                  <div className="rounded-xl border border-[#E6DFD3] bg-[#F7F4EE] p-4">
                    <p className="text-[11px] font-semibold text-[#8A7344] uppercase">
                      Organizer Exposure
                    </p>
                    <p className="font-editorial mt-1 text-2xl font-semibold text-[#0B1628]">
                      ${organizerOutOfPocketExposure.toLocaleString()}
                    </p>
                    <p className="text-xs text-[#526072]">
                      Fronted ${financials.reconciliation.total_organizer_funded.toLocaleString()} of $
                      {financials.reconciliation.total_committed_cost.toLocaleString()}
                    </p>
                  </div>
                  <div className="rounded-xl border border-[#E6DFD3] bg-[#F7F4EE] p-4">
                    <p className="text-[11px] font-semibold text-[#234B3A] uppercase">
                      Confirmed Collected
                    </p>
                    <p className="font-editorial mt-1 text-2xl font-semibold text-[#234B3A]">
                      ${financials.reconciliation.total_confirmed_paid.toLocaleString()}
                    </p>
                    <p className="text-xs text-[#526072]">
                      Allocated: ${financials.reconciliation.total_allocated_obligations.toLocaleString()}
                    </p>
                  </div>
                  <div className="rounded-xl border border-[#E6DFD3] bg-[#FDF2F2] p-4">
                    <p className="text-[11px] font-semibold text-[#991B1B] uppercase">
                      Overdue &amp; Disputed
                    </p>
                    <p className="font-editorial mt-1 text-2xl font-semibold text-[#991B1B]">
                      ${financials.reconciliation.total_overdue.toLocaleString()}
                    </p>
                    <p className="text-xs text-[#526072]">
                      Disputed: ${financials.reconciliation.total_disputed.toLocaleString()} · At-risk:{" "}
                      {financials.reconciliation.at_risk_bookings_count}
                    </p>
                  </div>
                  <div className="rounded-xl border border-[#E6DFD3] bg-[#F7F4EE] p-4">
                    <p className="text-[11px] font-semibold text-[#8A7344] uppercase">
                      Variance Check
                    </p>
                    <p className="font-editorial mt-1 text-2xl font-semibold text-[#132033]">
                      ${financials.reconciliation.variance_amount.toFixed(2)}
                    </p>
                    <p className="text-xs text-[#234B3A]">
                      {financials.reconciliation.within_tolerance
                        ? "Within $1.00 tolerance"
                        : "Exceeds $1.00 tolerance"}
                    </p>
                  </div>
                </div>

                {overdueObligations.length > 0 ? (
                  <div className="rounded-xl border border-[#DFCFA9] bg-[#F3ECDC]/60 p-4 text-xs">
                    <p className="flex items-center gap-1.5 font-semibold text-[#7A6234]">
                      <AlertTriangle className="h-4 w-4" />
                      Overdue / Disputed Obligations Requiring Action ({overdueObligations.length})
                    </p>
                    <div className="mt-2.5 space-y-2">
                      {overdueObligations.map((ob) => (
                        <div
                          key={ob.id}
                          className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#E6DFD3] bg-[#FDFCF9] px-3 py-2"
                        >
                          <div>
                            <span className="font-semibold text-[#132033]">
                              {ob.participant_name}
                            </span>{" "}
                            — {ob.title}
                            <span className="ml-2 text-[#526072]">(Due {ob.due_date || "TBD"})</span>
                          </div>
                          <div className="flex items-center gap-2">
                            <Badge variant="gold">{ob.status.toUpperCase()}</Badge>
                            <span className="font-semibold text-[#991B1B]">
                              ${ob.remaining_balance.toFixed(2)} due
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

          {/* Record External Payment against Open Balances */}
          <Card>
            <CardHeader>
              <CardTitle>Open Balances &amp; External Payment Recording</CardTitle>
              <CardDescription>
                Log an external Zelle, Venmo, wire, or check payment against any open obligation.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-2.5">
              {(financials?.obligations || []).length === 0 ? (
                <p className="text-xs text-[#526072]">No obligations on this trip.</p>
              ) : (
                financials?.obligations.map((ob) => (
                  <div
                    key={ob.id}
                    className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#E6DFD3] bg-[#F7F4EE]/80 p-3.5 text-xs"
                  >
                    <div>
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
                        Pay to: <strong>{ob.recipient_label}</strong> · Due ${ob.amount_due.toFixed(2)}{" "}
                        · Paid ${ob.amount_paid.toFixed(2)} · Balance ${ob.remaining_balance.toFixed(2)}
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
                        <Receipt className="h-3.5 w-3.5 text-[#B89652]" />
                        Record External Payment
                      </Button>
                    ) : (
                      <Badge variant="pine">Settled</Badge>
                    )}
                  </div>
                ))
              )}
            </CardContent>
          </Card>

          {/* External Payment Records Audit Ledger */}
          <Card>
            <CardHeader>
              <CardTitle>External Payment Records (FIN-006 / FIN-008)</CardTitle>
              <CardDescription>
                Every record logs <code>squeez_processed = false</code> and requires organizer or
                treasurer confirmation to credit the player&apos;s balance.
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
                        {pr.method_label} · Ref: {pr.external_reference || "—"} · {pr.payment_date}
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
      )}

      {/* Modal: Record External Payment */}
      <Modal
        open={Boolean(payObId)}
        onClose={() => setPayObId(null)}
        title="Record External Payment (Non-Custodial)"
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
              External Reference (No raw card/bank numbers — FIN-006)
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
              placeholder="Optional memo or receipt note"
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

      {/* Modal: Targeted Overdue Reminder Preview */}
      <Modal
        open={Boolean(reminderPreview)}
        onClose={() => setReminderPreview(null)}
        title="Targeted Overdue Reminder Preview"
      >
        {reminderPreview ? (
          <div className="space-y-4 text-xs">
            <p className="text-[#526072]">
              Only golfers with unpaid/overdue obligations are included ({reminderPreview.recipient_count}{" "}
              recipient{reminderPreview.recipient_count === 1 ? "" : "s"}). Paid golfers are
              automatically excluded.
            </p>
            <div className="max-h-56 divide-y divide-[#E6DFD3] overflow-y-auto rounded-xl border border-[#E6DFD3]">
              {reminderPreview.recipients.map((r, idx) => (
                <div key={idx} className="flex items-center justify-between px-3 py-2">
                  <div>
                    <span className="font-semibold text-[#132033]">{r.participant_name}</span>
                    <span className="ml-1.5 text-[#526072]">— {r.obligation_title}</span>
                  </div>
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
