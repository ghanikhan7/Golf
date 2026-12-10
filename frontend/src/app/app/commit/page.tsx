"use client";

import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react";
import Link from "next/link";
import {
  ArrowRight,
  ClipboardList,
  Lock,
  Plus,
  Receipt,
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

export default function CommitStagePage() {
  const { user, isGuest, isFinancialAdmin } = useAuth();
  const { pushToast } = useToast();

  const [trips, setTrips] = useState<TripSummary[]>([]);
  const [selectedTripId, setSelectedTripId] = useState("");
  const [financials, setFinancials] = useState<FinancialsPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);

  // Cost commitment + allocation preview modals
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

  // Audited status adjustment modal
  const [statusObId, setStatusObId] = useState<string | null>(null);
  const [nextObStatus, setNextObStatus] = useState("waived");
  const [obReason, setObReason] = useState("");
  const [obRefundAmt, setObRefundAmt] = useState("0");

  const loadCommitData = useCallback(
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
          await loadCommitData(primary.id);
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [user, isGuest, loadCommitData]);

  // Confirmed player's personal itemized bill summary (Launch Requirement B)
  const myObligations = useMemo(() => {
    if (!financials || !user) return [];
    if (financials.scope === "personal_obligations_only") return financials.obligations;
    return financials.obligations.filter(
      (ob) => ob.participant_name.toLowerCase() === user.full_name.toLowerCase(),
    );
  }, [financials, user]);

  const myBillTotals = useMemo(() => {
    return myObligations.reduce(
      (acc, ob) => ({
        due: acc.due + ob.amount_due,
        paid: acc.paid + ob.amount_paid,
        remaining: acc.remaining + ob.remaining_balance,
      }),
      { due: 0, paid: 0, remaining: 0 },
    );
  }, [myObligations]);

  if (isGuest) {
    return (
      <Card className="mx-auto max-w-xl p-8 text-center">
        <Lock className="mx-auto h-10 w-10 text-[#991B1B]" />
        <h1 className="font-editorial mt-4 text-3xl font-semibold text-[#132033]">
          Financial Commitments Restricted (BR-14 / FIN-017)
        </h1>
        <p className="mt-2 text-sm text-[#526072]">
          Guest / Spectator sessions cannot view cost commitments or player obligations.
        </p>
      </Card>
    );
  }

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
      pushToast("success", "Cost commitment created", "Preview allocation to distribute obligations.");
      setCommitOpen(false);
      setCTitle("");
      setCVendor("");
      await loadCommitData(selectedTripId);
    } catch (err) {
      pushToast("error", "Create failed", err instanceof ApiClientError ? err.message : undefined);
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
      pushToast("success", "Itemized obligations committed");
      setAllocTargetId(null);
      setAllocPreview([]);
      await loadCommitData(selectedTripId);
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
      await loadCommitData(selectedTripId);
    } catch (err) {
      pushToast("error", "Update failed", err instanceof ApiClientError ? err.message : undefined);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <p className="text-[11px] font-semibold tracking-[0.18em] text-[#8A7344] uppercase">
            Stage 3 · Commit (Cost Commitments &amp; Itemized Player Bills)
          </p>
          <h1 className="font-editorial text-3xl font-semibold text-[#132033]">
            Itemized Obligations &amp; Commitments
          </h1>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          <select
            aria-label="Select Trip"
            value={selectedTripId}
            onChange={async (e) => {
              setSelectedTripId(e.target.value);
              await loadCommitData(e.target.value);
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
            href="/app/pay"
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#0B1628] px-3.5 py-2 text-xs font-semibold text-[#FDFCF9] hover:bg-[#142540]"
          >
            Record Payment in 5. Pay
            <ArrowRight className="h-3.5 w-3.5 text-[#B89652]" />
          </Link>
        </div>
      </div>

      {/* Non-custodial guarantee */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#C5DAD0] bg-[#E8F0EC] px-4 py-3 text-xs text-[#234B3A]">
        <div className="flex items-center gap-2">
          <ShieldCheck className="h-4 w-4 shrink-0" />
          <span>
            <strong>Transparent Allocation (BR-08 / BR-10):</strong> Every confirmed golfer sees an
            exact itemized breakdown of what they owe and why. SQUEEZ never holds or transfers funds.
          </span>
        </div>
        <Badge variant="pine">
          {financials?.scope === "organizer_exposure" ? "Organizer & Personal View" : "Personal Bill View"}
        </Badge>
      </div>

      {loading ? (
        <div className="h-56 animate-pulse rounded-2xl border border-[#E6DFD3] bg-[#FDFCF9]" />
      ) : (
        <div className="space-y-6">
          {/* Launch Requirement B: My Itemized Bill */}
          <Card className="border-2 border-[#B89652]/60">
            <CardHeader>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <Badge variant="gold">Launch Requirement B · Confirmed Player Bill</Badge>
                  <CardTitle className="mt-2 flex items-center gap-2">
                    <Receipt className="h-4 w-4 text-[#B89652]" />
                    My Itemized Bill ({user?.full_name})
                  </CardTitle>
                  <CardDescription>
                    Accurate line-by-line obligations allocated to your roster seat, with recipient
                    and due dates.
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
                    <p className="text-[#234B3A]">Confirmed Paid</p>
                    <p className="font-editorial text-xl font-semibold text-[#234B3A]">
                      ${myBillTotals.paid.toFixed(2)}
                    </p>
                  </div>
                  <div>
                    <p className="text-[#991B1B]">Remaining</p>
                    <p className="font-editorial text-xl font-semibold text-[#991B1B]">
                      ${myBillTotals.remaining.toFixed(2)}
                    </p>
                  </div>
                </div>
              </div>
            </CardHeader>
            <CardContent className="space-y-2.5">
              {myObligations.length === 0 ? (
                <p className="text-xs text-[#526072]">
                  No itemized obligations are assigned to your account on this trip yet.
                </p>
              ) : (
                myObligations.map((ob) => (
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
                        Basis: {ob.explanation} · Pay to: <strong>{ob.recipient_label}</strong> ·
                        Due: {ob.due_date || "TBD"}
                      </p>
                    </div>
                    <div className="flex items-center gap-4">
                      <div className="text-right">
                        <p className="font-semibold text-[#132033]">
                          Line Item: ${ob.amount_due.toFixed(2)}
                        </p>
                        <p className="text-[#526072]">
                          Paid ${ob.amount_paid.toFixed(2)} · Balance ${ob.remaining_balance.toFixed(2)}
                        </p>
                      </div>
                      {ob.remaining_balance > 0 ? (
                        <Link
                          href="/app/pay"
                          className="inline-flex items-center gap-1 rounded-lg bg-[#0B1628] px-3 py-1.5 text-xs font-semibold text-[#FDFCF9] hover:bg-[#142540]"
                        >
                          Pay Externally →
                        </Link>
                      ) : null}
                    </div>
                  </div>
                ))
              )}
            </CardContent>
          </Card>

          {/* Organizer / Treasurer: Trip Cost Commitments & Allocation */}
          {isFinancialAdmin ? (
            <Card>
              <CardHeader>
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <CardTitle className="flex items-center gap-2">
                      <ClipboardList className="h-4 w-4 text-[#B89652]" />
                      Trip Cost Commitments &amp; Allocation Preview
                    </CardTitle>
                    <CardDescription>
                      Define vendor deposits or resort packages, preview exact per-player shares,
                      and commit obligations to the confirmed roster.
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
                  <p className="text-xs text-[#526072]">No cost commitments yet.</p>
                ) : (
                  financials?.cost_commitments.map((c) => (
                    <div
                      key={c.id}
                      className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#E6DFD3] bg-[#F7F4EE] p-4 text-xs"
                    >
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-sm font-semibold text-[#132033]">{c.title}</span>
                          <Badge variant="navy">{c.category}</Badge>
                          <Badge variant="neutral">{c.currency}</Badge>
                        </div>
                        <p className="mt-1 text-[#526072]">
                          Vendor: {c.vendor_name || "TBD"} · Total: ${c.total_amount.toLocaleString()}{" "}
                          · Due: {c.due_date || "TBD"}
                        </p>
                      </div>
                      <Button
                        size="sm"
                        variant="gold"
                        onClick={() => handlePreviewAllocate(c.id)}
                      >
                        Preview &amp; Allocate Shares
                      </Button>
                    </div>
                  ))
                )}
              </CardContent>
            </Card>
          ) : null}

          {/* Organizer / Treasurer: Full Roster Obligations Schedule */}
          {isFinancialAdmin ? (
            <Card>
              <CardHeader>
                <CardTitle>All Confirmed Player Obligations ({financials?.obligations.length ?? 0})</CardTitle>
                <CardDescription>
                  Nine audited statuses (never a single paid/unpaid boolean). Waivers and refunds
                  require an explicit reason.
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
                        Remaining ${ob.remaining_balance.toFixed(2)} · Due {ob.due_date || "TBD"}
                      </p>
                    </div>
                    <Button
                      size="sm"
                      variant="secondary"
                      onClick={() => {
                        setStatusObId(ob.id);
                        setNextObStatus(ob.status);
                      }}
                    >
                      Adjust / Waive / Refund
                    </Button>
                  </div>
                ))}
              </CardContent>
            </Card>
          ) : null}
        </div>
      )}

      {/* Modal: Add Cost Commitment */}
      <Modal open={commitOpen} onClose={() => setCommitOpen(false)} title="Create Trip Cost Commitment">
        <form onSubmit={handleCreateCommitment} className="space-y-4">
          <div>
            <label className="block text-xs font-semibold">Commitment Title *</label>
            <input
              type="text"
              required
              value={cTitle}
              onChange={(e) => setCTitle(e.target.value)}
              placeholder="e.g., Resort Villa Deposit"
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
                placeholder="Pinehurst Resort"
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

      {/* Modal: Preview & Commit Allocation */}
      <Modal
        open={Boolean(allocTargetId)}
        onClose={() => {
          setAllocTargetId(null);
          setAllocPreview([]);
        }}
        title="Allocation Preview (Verify Before Commit)"
      >
        <div className="space-y-4 text-xs">
          <div>
            <label className="block font-semibold">Allocation Method</label>
            <select
              value={allocMethod}
              onChange={(e) => setAllocMethod(e.target.value)}
              className="mt-1 w-full rounded-lg border border-[#D8CEBE] bg-[#FDFCF9] px-3 py-2 text-sm"
            >
              <option value="equal">Equal Split Across Confirmed Non-Exempt Players</option>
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

      {/* Modal: Audited Obligation Status Adjustment */}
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
              placeholder="Explain why this obligation is being adjusted, waived, or refunded..."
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
    </div>
  );
}
