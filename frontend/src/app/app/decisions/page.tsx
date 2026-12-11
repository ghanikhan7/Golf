"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  Download,
  EyeOff,
  History,
  Lock,
  Plus,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Vote as VoteIcon,
} from "lucide-react";
import {
  api,
  ApiClientError,
  type DecisionWorkspace,
  type VoteItem,
} from "@/lib/api";
import { useAuth } from "@/lib/auth-context";
import { useSelectedTrip } from "@/lib/trip-context";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/Card";
import { EmptyState } from "@/components/ui/EmptyState";
import { Modal } from "@/components/ui/Modal";
import { Tabs } from "@/components/ui/Tabs";
import { useToast } from "@/components/ui/ToastProvider";
import { AIDecisionSummaryCard } from "@/components/ai/AIDecisionSummaryCard";

const STRUCTURED_REASONS = [
  "price",
  "dates",
  "travel_time",
  "direct_flight",
  "course_quality",
  "difficulty",
  "lodging",
  "room",
  "amenities",
  "dining",
  "loyalty",
  "other",
];

const VOTING_METHODS = [
  { value: "ranked_choice", label: "Ranked Choice" },
  { value: "single_choice", label: "Single Choice" },
  { value: "approval", label: "Approval (Multi-Select)" },
  { value: "score_rating", label: "Score / Rating (1–10)" },
  { value: "availability", label: "Availability Check" },
];

export default function DecisionsWorkspacePage() {
  const { user, isOrganizer: platformOrg, isGuest } = useAuth();
  const { selectedTripId, refreshTrips, activeGroupRole } = useSelectedTrip();
  const isOrganizer =
    platformOrg || activeGroupRole === "owner" || activeGroupRole === "admin";
  const { pushToast } = useToast();

  const [decisions, setDecisions] = useState<DecisionWorkspace[]>([]);
  const [selectedDecId, setSelectedDecId] = useState<string>("");
  const [activeTab, setActiveTab] = useState<string>("options");
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);

  // Vote Form State
  const [primaryOptionId, setPrimaryOptionId] = useState<string>("");
  const [rankedOrder, setRankedOrder] = useState<string[]>([]);
  const [approvedIds, setApprovedIds] = useState<string[]>([]);
  const [ratings, setRatings] = useState<Record<string, number>>({});
  const [selectedReasons, setSelectedReasons] = useState<string[]>(["course_quality"]);
  const [conditionalAcc, setConditionalAcc] = useState("");
  const [maxBudget, setMaxBudget] = useState("");
  const [dateConstraint, setDateConstraint] = useState("");
  const [hardConstraint, setHardConstraint] = useState("");
  const [isBlocked, setIsBlocked] = useState(false);
  const [groupNote, setGroupNote] = useState("");
  const [privateNote, setPrivateNote] = useState("");

  // Modals
  const [newDecOpen, setNewDecOpen] = useState(false);
  const [newOptOpen, setNewOptOpen] = useState(false);
  const [lateModalOpen, setLateModalOpen] = useState(false);
  const [finalizeOpen, setFinalizeOpen] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [exportOpen, setExportOpen] = useState(false);

  const [historyRows, setHistoryRows] = useState<VoteItem[]>([]);
  const [exportPayload, setExportPayload] = useState<
    (DecisionWorkspace & { export_notice: string }) | null
  >(null);

  // New Decision Form
  const [decTitle, setDecTitle] = useState("");
  const [decCategory, setDecCategory] = useState("destination");
  const [decMethod, setDecMethod] = useState("ranked_choice");
  const [decDesc, setDecDesc] = useState("");

  // New Option Form
  const [optLabel, setOptLabel] = useState("");
  const [optRegion, setOptRegion] = useState("");
  const [optCost, setOptCost] = useState("2450");
  const [optCourses, setOptCourses] = useState("");
  const [optProperty, setOptProperty] = useState("");
  const [optAirport, setOptAirport] = useState("");
  const [optInclusions, setOptInclusions] = useState("4 nights lodging, 4 championship rounds");
  const [optSource, setOptSource] = useState("Resort Group Sales Desk");
  const [optSummary, setOptSummary] = useState("");
  const [optImage, setOptImage] = useState("/images/dest-kiawah.png");

  // Late option resolution form
  const [lateAction, setLateAction] = useState<"reopen" | "extend" | "no_revote_justified">("reopen");
  const [lateDeadline, setLateDeadline] = useState("2027-05-01T18:00");
  const [lateJustification, setLateJustification] = useState("");

  // Finalize form
  const [winOptionId, setWinOptionId] = useState("");
  const [finalizeRationale, setFinalizeRationale] = useState("");

  const activeDecision = decisions.find((d) => d.id === selectedDecId) || decisions[0] || null;

  const loadDecisionsForTrip = useCallback(async (tripId: string, keepDecId?: string) => {
    if (!tripId) return;
    const list = await api.listTripDecisions(tripId);
    setDecisions(list);
    const target = list.find((d) => d.id === keepDecId) || list[0];
    if (target) {
      setSelectedDecId(target.id);
      if (target.options[0]) {
        setPrimaryOptionId((prev) => prev || target.options[0].id);
        setWinOptionId((prev) => prev || target.analysis.tally[0]?.option_id || target.options[0].id);
      }
      setRankedOrder(target.options.map((o) => o.id));
    } else {
      setSelectedDecId("");
    }
  }, []);

  useEffect(() => {
    if (!user || !selectedTripId) return;
    let active = true;
    setLoading(true);
    setPrimaryOptionId("");
    setWinOptionId("");
    loadDecisionsForTrip(selectedTripId)
      .catch(() => {
        if (active) setDecisions([]);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [user, selectedTripId, loadDecisionsForTrip]);

  const applyKiawahPreset = () => {
    setOptLabel("Kiawah Island Golf Resort (Ocean Course)");
    setOptRegion("South Carolina, USA");
    setOptCost("2450");
    setOptCourses("The Ocean Course, Osprey Point, Oak Point, Turtle Point");
    setOptProperty("The Sanctuary & Oceanfront Villas");
    setOptAirport("CHS (45 min transfer, high direct flights)");
    setOptInclusions("4 nights oceanfront villa, 4 championship rounds, welcome dinner");
    setOptSource("Kiawah Group Sales Quote #KI-2027-19");
    setOptSummary(
      "Atlantic oceanfront championship golf with 45-minute Charleston transfer fitting under the $2,500 budget cap.",
    );
    setOptImage("/images/dest-kiawah.png");
  };

  const handleCreateDecision = async (e: FormEvent) => {
    e.preventDefault();
    if (!selectedTripId) return;
    setSubmitting(true);
    try {
      const created = await api.createDecision(selectedTripId, {
        title: decTitle,
        category: decCategory,
        voting_method: decMethod,
        description: decDesc || null,
      });
      pushToast("success", "Decision workspace created");
      setNewDecOpen(false);
      setDecTitle("");
      setDecDesc("");
      await loadDecisionsForTrip(selectedTripId, created.id);
    } catch (err) {
      pushToast("error", "Create decision failed", err instanceof ApiClientError ? err.message : undefined);
    } finally {
      setSubmitting(false);
    }
  };

  const handleAddOption = async (e: FormEvent) => {
    e.preventDefault();
    if (!selectedTripId || !activeDecision) return;
    setSubmitting(true);
    try {
      const updated = await api.addDecisionOption(selectedTripId, {
        decision_id: activeDecision.id,
        label: optLabel,
        destination_region: optRegion || null,
        summary: optSummary || null,
        courses_json: optCourses.split(",").map((s) => s.trim()).filter(Boolean),
        resort_details_json: optProperty ? { property: optProperty } : {},
        estimated_cost: optCost ? Number(optCost) : null,
        travel_info_json: optAirport ? { nearest_airport: optAirport } : {},
        inclusions_json: optInclusions.split(",").map((s) => s.trim()).filter(Boolean),
        source: optSource,
        image_url: optImage,
      });
      setDecisions((prev) => prev.map((d) => (d.id === updated.id ? updated : d)));
      setRankedOrder(updated.options.map((o) => o.id));
      setNewOptOpen(false);
      setOptLabel("");
      if (updated.late_option_pending) {
        pushToast(
          "info",
          `Late Option Added (Option Set v${updated.option_set_version})`,
          "Prior votes stay on their original version until an organizer handles the change.",
        );
      } else {
        pushToast("success", "Destination option added");
      }
    } catch (err) {
      pushToast("error", "Add option failed", err instanceof ApiClientError ? err.message : undefined);
    } finally {
      setSubmitting(false);
    }
  };

  const moveRankedOption = (id: string, dir: -1 | 1) => {
    setRankedOrder((prev) => {
      const idx = prev.indexOf(id);
      const swap = idx + dir;
      if (idx < 0 || swap < 0 || swap >= prev.length) return prev;
      const copy = [...prev];
      [copy[idx], copy[swap]] = [copy[swap], copy[idx]];
      return copy;
    });
  };

  const toggleReason = (reason: string) => {
    setSelectedReasons((prev) =>
      prev.includes(reason) ? prev.filter((r) => r !== reason) : [...prev, reason],
    );
  };

  const handleSubmitVote = async (e: FormEvent) => {
    e.preventDefault();
    if (!activeDecision) return;
    setSubmitting(true);

    let responsePayload: Record<string, unknown> = {};
    let chosenPrimary = primaryOptionId || activeDecision.options[0]?.id || null;

    if (activeDecision.voting_method === "ranked_choice") {
      const order = rankedOrder.length > 0 ? rankedOrder : activeDecision.options.map((o) => o.id);
      responsePayload = { ranked_option_ids: order };
      chosenPrimary = order[0] || chosenPrimary;
    } else if (activeDecision.voting_method === "approval") {
      responsePayload = { approved_option_ids: approvedIds };
      chosenPrimary = approvedIds[0] || chosenPrimary;
    } else if (activeDecision.voting_method === "availability") {
      responsePayload = { available_option_ids: approvedIds };
      chosenPrimary = approvedIds[0] || chosenPrimary;
    } else if (activeDecision.voting_method === "score_rating") {
      responsePayload = { ratings };
    } else {
      responsePayload = { option_id: chosenPrimary };
    }

    try {
      const updated = await api.submitVote(activeDecision.id, {
        primary_option_id: chosenPrimary,
        response_payload_json: responsePayload,
        structured_reasons_json: selectedReasons,
        conditional_acceptance: conditionalAcc || null,
        max_budget: maxBudget ? Number(maxBudget) : null,
        date_constraints_json: dateConstraint ? [dateConstraint] : [],
        hard_constraints_json: hardConstraint ? [hardConstraint] : [],
        is_blocked: isBlocked,
        group_note: groupNote || null,
        organizer_only_note: privateNote || null,
      });
      setDecisions((prev) => prev.map((d) => (d.id === updated.id ? updated : d)));
      pushToast(
        "success",
        "Vote recorded",
        `Saved against option set v${updated.option_set_version}.`,
      );
      setActiveTab("results");
    } catch (err) {
      pushToast("error", "Vote submission failed", err instanceof ApiClientError ? err.message : undefined);
    } finally {
      setSubmitting(false);
    }
  };

  const handleLateResolution = async (e: FormEvent) => {
    e.preventDefault();
    if (!activeDecision) return;
    setSubmitting(true);
    try {
      const updated = await api.reopenDecision(activeDecision.id, {
        action: lateAction,
        new_deadline_at: lateAction === "extend" ? new Date(lateDeadline).toISOString() : null,
        justification: lateJustification || null,
      });
      setDecisions((prev) => prev.map((d) => (d.id === updated.id ? updated : d)));
      setLateModalOpen(false);
      pushToast("success", "Late option handled", `Action applied: ${lateAction}.`);
    } catch (err) {
      pushToast("error", "Resolution failed", err instanceof ApiClientError ? err.message : undefined);
    } finally {
      setSubmitting(false);
    }
  };

  const handleFinalize = async (e: FormEvent) => {
    e.preventDefault();
    if (!activeDecision) return;
    setSubmitting(true);
    try {
      const updated = await api.finalizeDecision(activeDecision.id, {
        winning_option_id: winOptionId || activeDecision.options[0]?.id,
        organizer_rationale: finalizeRationale,
      });
      setDecisions((prev) => prev.map((d) => (d.id === updated.id ? updated : d)));
      setFinalizeOpen(false);
      await refreshTrips();
      pushToast(
        "success",
        "Decision Finalized & Trip Updated",
        "Immutable DecisionRecord created and winning destination, courses, and budget applied to the trip.",
      );
    } catch (err) {
      pushToast("error", "Finalization failed", err instanceof ApiClientError ? err.message : undefined);
    } finally {
      setSubmitting(false);
    }
  };

  const openHistoryModal = async () => {
    if (!activeDecision) return;
    try {
      const data = await api.getDecisionHistory(activeDecision.id);
      setHistoryRows(data.vote_revisions);
      setHistoryOpen(true);
    } catch {
      pushToast("error", "Failed to load vote history");
    }
  };

  const openGroupSafeExport = async () => {
    if (!activeDecision) return;
    try {
      const exp = await api.exportDecisionGroupSafe(activeDecision.id);
      setExportPayload(exp);
      setExportOpen(true);
    } catch {
      pushToast("error", "Export failed");
    }
  };

  return (
    <div className="space-y-6">
      {/* Top Controls */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <p className="text-[11px] font-semibold tracking-[0.18em] text-[#8A7344] uppercase">
            Step 1 · Decide Workspace
          </p>
          <h1 className="font-editorial text-3xl font-semibold text-[#132033]">
            Group Decisions &amp; Preferences
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {decisions.length > 0 ? (
            <select
              aria-label="Select Decision"
              value={activeDecision?.id || ""}
              onChange={(e) => setSelectedDecId(e.target.value)}
              className="rounded-lg border border-[#D8CEBE] bg-[#FDFCF9] px-3 py-2 text-xs font-semibold text-[#132033]"
            >
              {decisions.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.title}
                </option>
              ))}
            </select>
          ) : null}

          {isOrganizer ? (
            <Button variant="secondary" size="sm" onClick={() => setNewDecOpen(true)}>
              <Plus className="h-3.5 w-3.5" />
              New Decision
            </Button>
          ) : null}
        </div>
      </div>

      {loading ? (
        <div className="h-56 animate-pulse rounded-2xl border border-[#E6DFD3] bg-[#FDFCF9]" />
      ) : !activeDecision ? (
        <EmptyState
          title="No decisions for this trip yet"
          description="Create a structured destination, date, or course decision so members can compare sourced options and vote with constraints."
          action={
            isOrganizer ? (
              <Button variant="primary" onClick={() => setNewDecOpen(true)}>
                Create First Decision
              </Button>
            ) : undefined
          }
        />
      ) : (
        <>
          {/* Decision Header Banner */}
          <section className="rounded-2xl border border-[#1B3154] bg-[#0B1628] p-6 text-[#F7F4EE]">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <Badge variant="gold">Option Round {activeDecision.option_set_version}</Badge>
                  <Badge variant={activeDecision.status === "finalized" ? "pine" : "neutral"}>
                    {activeDecision.status.toUpperCase()}
                  </Badge>
                  <Badge variant="navy">
                    Method: {activeDecision.voting_method.replace("_", " ")}
                  </Badge>
                </div>
                <h2 className="font-editorial mt-2 text-2xl font-semibold text-[#FDFCF9] sm:text-3xl">
                  {activeDecision.title}
                </h2>
                {activeDecision.description ? (
                  <p className="mt-1.5 max-w-2xl text-xs leading-relaxed text-[#CBD5E1]">
                    {activeDecision.description}
                  </p>
                ) : null}
              </div>

              <div className="flex flex-wrap gap-2">
                {!isGuest && activeDecision.status !== "finalized" ? (
                  <Button variant="gold" size="sm" onClick={() => setNewOptOpen(true)}>
                    <Plus className="h-3.5 w-3.5" />
                    Add Destination Option
                  </Button>
                ) : null}
                <Button variant="secondary" size="sm" onClick={openHistoryModal}>
                  <History className="h-3.5 w-3.5" />
                  Vote History
                </Button>
                <Button variant="secondary" size="sm" onClick={openGroupSafeExport}>
                  <Download className="h-3.5 w-3.5" />
                  Group-Safe Export
                </Button>
              </div>
            </div>
          </section>

          {/* Late Option Workflow Alert Banner (BR-05 / DEC-009) */}
          {activeDecision.late_option_pending ? (
            <div className="rounded-2xl border-2 border-[#B89652] bg-[#F3ECDC] p-5 text-[#132033]">
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div className="flex items-start gap-3">
                  <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-[#8A7344]" />
                  <div>
                    <p className="text-xs font-bold tracking-wider text-[#7A6234] uppercase">
                      Late Option Added · Option Set Changed to v{activeDecision.option_set_version}
                    </p>
                    <p className="mt-1 text-sm font-medium">
                      {activeDecision.analysis.participation.stale_version_votes} earlier vote(s)
                      were recorded under a previous option set and have{" "}
                      <strong>not</strong> been applied to the newly added option.
                    </p>
                    <p className="mt-0.5 text-xs text-[#526072]">
                      An organizer must reopen the vote, extend the deadline, or enter a
                      written justification before this decision can be finalized.
                    </p>
                  </div>
                </div>
                {isOrganizer ? (
                  <Button variant="primary" size="sm" onClick={() => setLateModalOpen(true)}>
                    <RefreshCw className="h-3.5 w-3.5 text-[#B89652]" />
                    Resolve Late Option
                  </Button>
                ) : null}
              </div>
            </div>
          ) : null}

          <Tabs
            activeTab={activeTab}
            onChange={setActiveTab}
            tabs={[
              {
                id: "options",
                label: "Options & Side-by-Side Compare",
                badge: activeDecision.options.length,
              },
              {
                id: "vote",
                label: "Vote & Explain",
                badge: `${activeDecision.analysis.participation.responded_count}/${activeDecision.analysis.participation.eligible_count}`,
              },
              {
                id: "results",
                label: "Results & Final Summary",
                badge: activeDecision.status === "finalized" ? "Locked" : undefined,
              },
            ]}
          />

          {/* TAB 1: Options & Side-by-Side Comparison */}
          {activeTab === "options" ? (
            <div className="space-y-6">
              <div className="grid gap-6 md:grid-cols-2">
                {activeDecision.options.map((opt) => (
                  <Card key={opt.id} className="overflow-hidden">
                    <div className="relative aspect-[16/9] bg-[#0B1628]">
                      <img
                        src={opt.image_url || "/images/dest-pinehurst.png"}
                        alt={opt.label}
                        className="h-full w-full object-cover"
                      />
                      <div className="absolute inset-0 bg-gradient-to-t from-[#0B1628]/85 via-transparent to-transparent" />
                      <div className="absolute top-3 left-3 flex gap-2">
                        <Badge variant="navy">v{opt.option_version}</Badge>
                        {opt.is_late_addition ? (
                          <Badge variant="gold">Late Addition</Badge>
                        ) : null}
                      </div>
                      <div className="absolute right-4 bottom-3 left-4 flex items-end justify-between text-[#FDFCF9]">
                        <div>
                          <p className="text-[11px] text-[#E5C98B] uppercase">
                            {opt.destination_region || "Golf Destination"}
                          </p>
                          <h3 className="font-editorial text-xl font-semibold">{opt.label}</h3>
                        </div>
                        <span className="rounded-full bg-[#0B1628]/90 px-3 py-1 text-xs font-semibold text-[#B89652]">
                          ${opt.estimated_cost?.toLocaleString() || "TBD"}
                        </span>
                      </div>
                    </div>
                    <CardContent className="space-y-3 pt-4 text-xs text-[#526072]">
                      <p className="text-sm text-[#132033]">{opt.summary}</p>
                      <div className="flex flex-wrap gap-1.5">
                        {opt.courses_json.map((c) => (
                          <Badge key={c} variant="neutral">
                            {c}
                          </Badge>
                        ))}
                      </div>
                      <div className="grid grid-cols-2 gap-2 rounded-lg border border-[#E6DFD3] bg-[#F7F4EE] p-3">
                        <div>
                          <span className="block font-semibold text-[#132033]">Source</span>
                          <span>{opt.source}</span>
                        </div>
                        <div>
                          <span className="block font-semibold text-[#132033]">Added By / Verified</span>
                          <span>
                            {opt.added_by_name} ·{" "}
                            {opt.last_verified_at
                              ? new Date(opt.last_verified_at).toLocaleDateString()
                              : "Unverified"}
                          </span>
                        </div>
                      </div>
                    </CardContent>
                  </Card>
                ))}
              </div>

              {/* Side-by-Side Comparison Matrix */}
              <Card>
                <CardHeader>
                  <CardTitle>Side-by-Side Comparison (DEC-002)</CardTitle>
                  <CardDescription>
                    Normalized attributes with preserved source and freshness metadata.
                  </CardDescription>
                </CardHeader>
                <CardContent className="overflow-x-auto">
                  <table className="w-full min-w-[640px] border-collapse text-left text-xs">
                    <thead>
                      <tr className="border-b border-[#E6DFD3] text-[#8A7344] uppercase">
                        <th className="py-2.5 pr-4">Attribute</th>
                        {activeDecision.options.map((o) => (
                          <th key={o.id} className="px-3 py-2.5 font-semibold text-[#132033]">
                            {o.label}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#E6DFD3]">
                      <tr>
                        <td className="py-2.5 pr-4 font-semibold text-[#526072]">Est. / Player</td>
                        {activeDecision.options.map((o) => (
                          <td key={o.id} className="px-3 py-2.5 font-semibold text-[#132033]">
                            ${o.estimated_cost?.toLocaleString() || "TBD"}
                          </td>
                        ))}
                      </tr>
                      <tr>
                        <td className="py-2.5 pr-4 font-semibold text-[#526072]">Courses</td>
                        {activeDecision.options.map((o) => (
                          <td key={o.id} className="px-3 py-2.5">
                            {o.courses_json.join(", ") || "—"}
                          </td>
                        ))}
                      </tr>
                      <tr>
                        <td className="py-2.5 pr-4 font-semibold text-[#526072]">Lodging</td>
                        {activeDecision.options.map((o) => (
                          <td key={o.id} className="px-3 py-2.5">
                            {String(o.resort_details_json?.property || "Curated lodging")}
                          </td>
                        ))}
                      </tr>
                      <tr>
                        <td className="py-2.5 pr-4 font-semibold text-[#526072]">Travel</td>
                        {activeDecision.options.map((o) => (
                          <td key={o.id} className="px-3 py-2.5">
                            {String(o.travel_info_json?.nearest_airport || "Regional access")}
                          </td>
                        ))}
                      </tr>
                      <tr>
                        <td className="py-2.5 pr-4 font-semibold text-[#526072]">Inclusions</td>
                        {activeDecision.options.map((o) => (
                          <td key={o.id} className="px-3 py-2.5">
                            {o.inclusions_json.join(" · ") || "—"}
                          </td>
                        ))}
                      </tr>
                      <tr>
                        <td className="py-2.5 pr-4 font-semibold text-[#526072]">Version / Source</td>
                        {activeDecision.options.map((o) => (
                          <td key={o.id} className="px-3 py-2.5">
                            v{o.option_version} · {o.source}
                          </td>
                        ))}
                      </tr>
                    </tbody>
                  </table>
                </CardContent>
              </Card>
            </div>
          ) : null}

          {/* TAB 2: Rich Voting & Constraints */}
          {activeTab === "vote" ? (
            isGuest ? (
              <Card className="p-8 text-center">
                <Lock className="mx-auto h-8 w-8 text-[#8A7344]" />
                <h3 className="font-editorial mt-3 text-2xl font-semibold">
                  Spectators Cannot Submit Votes
                </h3>
                <p className="mt-1 text-sm text-[#526072]">
                  Switch to a Golfer or Organizer demo persona to test structured voting
                  and private organizer notes.
                </p>
              </Card>
            ) : activeDecision.status === "finalized" ? (
              <Card className="p-8 text-center">
                <CheckCircle2 className="mx-auto h-8 w-8 text-[#234B3A]" />
                <h3 className="font-editorial mt-3 text-2xl font-semibold">
                  Voting Closed — Decision Finalized
                </h3>
                <p className="mt-1 text-sm text-[#526072]">
                  Inspect the immutable DecisionRecord under the Results tab.
                </p>
              </Card>
            ) : (
              <Card>
                <CardHeader>
                  <div className="flex items-center gap-2 text-[#8A7344]">
                    <VoteIcon className="h-4 w-4" />
                    <span className="text-xs font-semibold tracking-wider uppercase">
                      Active Method: {activeDecision.voting_method.replace("_", " ")} · Option Set v
                      {activeDecision.option_set_version}
                    </span>
                  </div>
                  <CardTitle className="mt-1">Cast or Revise Your Vote</CardTitle>
                  <CardDescription>
                    Revising your vote preserves prior submissions and option versions in the audit trail.
                  </CardDescription>
                </CardHeader>

                <CardContent>
                  <form onSubmit={handleSubmitVote} className="space-y-6">
                    {/* Method-specific ballot */}
                    <div className="space-y-3 rounded-xl border border-[#E6DFD3] bg-[#F7F4EE] p-4">
                      <p className="text-xs font-semibold tracking-wider text-[#8A7344] uppercase">
                        1. Ballot Selection ({activeDecision.voting_method.replace("_", " ")})
                      </p>

                      {activeDecision.voting_method === "ranked_choice" ? (
                        <div className="space-y-2">
                          {(rankedOrder.length > 0
                            ? rankedOrder.map((id) => activeDecision.options.find((o) => o.id === id)).filter(Boolean)
                            : activeDecision.options
                          ).map((opt, idx) =>
                            opt ? (
                              <div
                                key={opt.id}
                                className="flex items-center justify-between rounded-lg border border-[#D8CEBE] bg-[#FDFCF9] px-3.5 py-2.5 text-sm"
                              >
                                <div className="flex items-center gap-3">
                                  <span className="flex h-6 w-6 items-center justify-center rounded-full bg-[#0B1628] text-xs font-bold text-[#B89652]">
                                    #{idx + 1}
                                  </span>
                                  <span className="font-semibold">{opt.label}</span>
                                  <span className="text-xs text-[#526072]">
                                    (${opt.estimated_cost?.toLocaleString() || "TBD"})
                                  </span>
                                </div>
                                <div className="flex gap-1.5">
                                  <button
                                    type="button"
                                    onClick={() => moveRankedOption(opt.id, -1)}
                                    className="rounded border border-[#D8CEBE] px-2 py-0.5 text-xs hover:border-[#B89652]"
                                  >
                                    ↑
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => moveRankedOption(opt.id, 1)}
                                    className="rounded border border-[#D8CEBE] px-2 py-0.5 text-xs hover:border-[#B89652]"
                                  >
                                    ↓
                                  </button>
                                </div>
                              </div>
                            ) : null,
                          )}
                        </div>
                      ) : activeDecision.voting_method === "approval" ||
                        activeDecision.voting_method === "availability" ? (
                        <div className="space-y-2">
                          {activeDecision.options.map((opt) => (
                            <label
                              key={opt.id}
                              className="flex items-center gap-3 rounded-lg border border-[#D8CEBE] bg-[#FDFCF9] px-3.5 py-2.5 text-sm"
                            >
                              <input
                                type="checkbox"
                                checked={approvedIds.includes(opt.id)}
                                onChange={() =>
                                  setApprovedIds((prev) =>
                                    prev.includes(opt.id)
                                      ? prev.filter((x) => x !== opt.id)
                                      : [...prev, opt.id],
                                  )
                                }
                                className="h-4 w-4 accent-[#0B1628]"
                              />
                              <span className="font-medium">{opt.label}</span>
                            </label>
                          ))}
                        </div>
                      ) : activeDecision.voting_method === "score_rating" ? (
                        <div className="space-y-3">
                          {activeDecision.options.map((opt) => (
                            <div
                              key={opt.id}
                              className="flex items-center justify-between gap-4 rounded-lg border border-[#D8CEBE] bg-[#FDFCF9] px-3.5 py-2.5 text-sm"
                            >
                              <span className="font-medium">{opt.label}</span>
                              <div className="flex items-center gap-2">
                                <input
                                  type="range"
                                  min={1}
                                  max={10}
                                  value={ratings[opt.id] ?? 7}
                                  onChange={(e) =>
                                    setRatings((prev) => ({
                                      ...prev,
                                      [opt.id]: Number(e.target.value),
                                    }))
                                  }
                                />
                                <span className="w-6 text-right font-bold">
                                  {ratings[opt.id] ?? 7}
                                </span>
                              </div>
                            </div>
                          ))}
                        </div>
                      ) : (
                        <div className="space-y-2">
                          {activeDecision.options.map((opt) => (
                            <label
                              key={opt.id}
                              className="flex items-center gap-3 rounded-lg border border-[#D8CEBE] bg-[#FDFCF9] px-3.5 py-2.5 text-sm"
                            >
                              <input
                                type="radio"
                                name="singleOption"
                                checked={primaryOptionId === opt.id}
                                onChange={() => setPrimaryOptionId(opt.id)}
                                className="h-4 w-4 accent-[#0B1628]"
                              />
                              <span className="font-medium">{opt.label}</span>
                            </label>
                          ))}
                        </div>
                      )}
                    </div>

                    {/* Structured Preference Reasons */}
                    <div>
                      <p className="text-xs font-semibold tracking-wider text-[#8A7344] uppercase">
                        2. Structured Preference Reasons (DEC-004)
                      </p>
                      <div className="mt-2 flex flex-wrap gap-2">
                        {STRUCTURED_REASONS.map((r) => {
                          const active = selectedReasons.includes(r);
                          return (
                            <button
                              key={r}
                              type="button"
                              onClick={() => toggleReason(r)}
                              className={`rounded-full border px-3 py-1 text-xs font-medium ${
                                active
                                  ? "border-[#0B1628] bg-[#0B1628] text-[#FDFCF9]"
                                  : "border-[#D8CEBE] bg-[#FDFCF9] text-[#526072]"
                              }`}
                            >
                              {r.replace("_", " ")}
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    {/* Constraints & Conditional Acceptance */}
                    <div className="grid gap-4 sm:grid-cols-2">
                      <div>
                        <label className="block text-xs font-semibold text-[#132033]">
                          Conditional Acceptance (&ldquo;Acceptable if...&rdquo;)
                        </label>
                        <input
                          type="text"
                          value={conditionalAcc}
                          onChange={(e) => setConditionalAcc(e.target.value)}
                          placeholder="e.g., Acceptable if lodging has single rooms"
                          className="mt-1 w-full rounded-lg border border-[#D8CEBE] bg-[#FDFCF9] px-3 py-2 text-xs"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-[#132033]">
                          Max Budget Ceiling ($)
                        </label>
                        <input
                          type="number"
                          value={maxBudget}
                          onChange={(e) => setMaxBudget(e.target.value)}
                          placeholder="2600"
                          className="mt-1 w-full rounded-lg border border-[#D8CEBE] bg-[#FDFCF9] px-3 py-2 text-xs"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-[#132033]">
                          Date Constraint
                        </label>
                        <input
                          type="text"
                          value={dateConstraint}
                          onChange={(e) => setDateConstraint(e.target.value)}
                          placeholder="e.g., Cannot fly before Thursday noon"
                          className="mt-1 w-full rounded-lg border border-[#D8CEBE] bg-[#FDFCF9] px-3 py-2 text-xs"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-[#132033]">
                          Hard Constraint / Blocker
                        </label>
                        <div className="mt-1 flex items-center gap-2">
                          <input
                            type="text"
                            value={hardConstraint}
                            onChange={(e) => setHardConstraint(e.target.value)}
                            placeholder="e.g., Hard budget cap $2,500"
                            className="w-full rounded-lg border border-[#D8CEBE] bg-[#FDFCF9] px-3 py-2 text-xs"
                          />
                          <label className="flex shrink-0 items-center gap-1.5 text-xs font-semibold text-[#991B1B]">
                            <input
                              type="checkbox"
                              checked={isBlocked}
                              onChange={(e) => setIsBlocked(e.target.checked)}
                              className="h-4 w-4 accent-[#991B1B]"
                            />
                            Blocked
                          </label>
                        </div>
                      </div>
                    </div>

                    {/* Group vs Organizer-Only Private Notes */}
                    <div className="grid gap-4 sm:grid-cols-2">
                      <div>
                        <label className="block text-xs font-semibold text-[#132033]">
                          Group-Visible Note
                        </label>
                        <textarea
                          rows={3}
                          value={groupNote}
                          onChange={(e) => setGroupNote(e.target.value)}
                          placeholder="Visible to group members in decision rationale."
                          className="mt-1 w-full rounded-lg border border-[#D8CEBE] bg-[#FDFCF9] px-3 py-2 text-xs"
                        />
                      </div>
                      <div className="rounded-xl border border-[#DFCFA9] bg-[#F3ECDC]/50 p-3">
                        <label className="flex items-center gap-1.5 text-xs font-semibold text-[#7A6234]">
                          <EyeOff className="h-3.5 w-3.5" />
                          Organizer-Only Private Note (BR-04 / DEC-005)
                        </label>
                        <textarea
                          rows={2}
                          value={privateNote}
                          onChange={(e) => setPrivateNote(e.target.value)}
                          placeholder="Strictly hidden from other golfers, guests, and group exports."
                          className="mt-1.5 w-full rounded-lg border border-[#D8CEBE] bg-[#FDFCF9] px-3 py-2 text-xs"
                        />
                      </div>
                    </div>

                    <div className="flex justify-end">
                      <Button type="submit" variant="primary" loading={submitting}>
                        Submit / Update Vote
                      </Button>
                    </div>
                  </form>
                </CardContent>
              </Card>
            )
          ) : null}

          {/* TAB 3: Results, Privacy-Filtered Notes, and Final Summary */}
          {activeTab === "results" ? (
            <div className="space-y-6">
              {!isGuest ? (
                <AIDecisionSummaryCard
                  decisionId={activeDecision.id}
                  canViewOrganizerBrief={isOrganizer}
                  onApplyRationale={(draft) => {
                    setFinalizeRationale(draft);
                    setFinalizeOpen(true);
                    pushToast("info", "Draft rationale loaded", "Review and edit before finalizing.");
                  }}
                />
              ) : null}
              <div className="grid gap-6 lg:grid-cols-3">
                <Card className="lg:col-span-2">
                  <CardHeader>
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <CardTitle>Deterministic Tally &amp; Participation</CardTitle>
                        <CardDescription>
                          {activeDecision.analysis.participation.responded_count} of{" "}
                          {activeDecision.analysis.participation.eligible_count} golfers responded
                          · {activeDecision.analysis.participation.blocked_count} blocker(s)
                        </CardDescription>
                      </div>
                      {isOrganizer && activeDecision.status !== "finalized" ? (
                        <Button
                          variant="forest"
                          size="sm"
                          onClick={() => {
                            setWinOptionId(
                              activeDecision.analysis.tally[0]?.option_id ||
                                activeDecision.options[0]?.id ||
                                "",
                            );
                            setFinalizeOpen(true);
                          }}
                        >
                          <Lock className="h-3.5 w-3.5 text-[#B89652]" />
                          Finalize Decision
                        </Button>
                      ) : null}
                    </div>
                  </CardHeader>
                  <CardContent className="space-y-3">
                    {activeDecision.analysis.tally.map((row, idx) => (
                      <div
                        key={row.option_id}
                        className="rounded-xl border border-[#E6DFD3] bg-[#F7F4EE]/70 p-4"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-center gap-2">
                            <span className="font-editorial text-lg font-semibold text-[#132033]">
                              #{idx + 1} {row.label}
                            </span>
                            <Badge variant="neutral">v{row.option_version}</Badge>
                            {row.is_late_addition ? (
                              <Badge variant="gold">Late Addition</Badge>
                            ) : null}
                          </div>
                          <span className="text-sm font-bold text-[#0B1628]">
                            Score: {row.score} ({row.first_choice_votes} first-choice)
                          </span>
                        </div>
                      </div>
                    ))}
                  </CardContent>
                </Card>

                <Card>
                  <CardHeader>
                    <CardTitle>Top Preference Reasons</CardTitle>
                    <CardDescription>Aggregated separately from tally (DEC-004).</CardDescription>
                  </CardHeader>
                  <CardContent className="space-y-2 text-xs">
                    {activeDecision.analysis.reasons_breakdown.length === 0 ? (
                      <p className="text-[#526072]">No structured reasons submitted yet.</p>
                    ) : (
                      activeDecision.analysis.reasons_breakdown.map((rb) => (
                        <div
                          key={rb.reason}
                          className="flex items-center justify-between rounded-lg border border-[#E6DFD3] bg-[#F7F4EE] px-3 py-2"
                        >
                          <span className="font-medium capitalize">
                            {rb.reason.replace("_", " ")}
                          </span>
                          <Badge variant="navy">{rb.count}</Badge>
                        </div>
                      ))
                    )}

                    {!isGuest && activeDecision.analysis.constraints_and_blockers.length > 0 ? (
                      <div className="mt-4 space-y-2 border-t border-[#E6DFD3] pt-3">
                        <p className="font-semibold text-[#991B1B]">Constraints &amp; Blockers</p>
                        {activeDecision.analysis.constraints_and_blockers.map((cb, idx) => (
                          <div
                            key={`${cb.participant_name}-${idx}`}
                            className="rounded-lg border border-[#FECACA] bg-[#FEF2F2] p-2.5 text-[11px]"
                          >
                            <span className="font-semibold text-[#991B1B]">
                              {cb.participant_name}
                              {cb.is_blocked ? " (BLOCKED)" : ""}
                            </span>
                            {cb.max_budget ? <p>Max Budget: ${cb.max_budget}</p> : null}
                            {cb.hard_constraints.map((hc) => (
                              <p key={hc}>• {hc}</p>
                            ))}
                          </div>
                        ))}
                      </div>
                    ) : null}
                  </CardContent>
                </Card>
              </div>

              {/* Permission-Filtered Voter Responses & Private Notes */}
              <Card>
                <CardHeader>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <CardTitle>Voter Reasoning &amp; Note Scoping</CardTitle>
                      <CardDescription>
                        {isOrganizer
                          ? "Organizer view: you can see organizer-only private notes (excluded from group exports)."
                          : isGuest
                            ? "Guest view: all voting notes and private constraints are redacted (BR-14)."
                            : "Golfer view: only your own private note is visible; other golfers' organizer-only notes are strictly hidden."}
                      </CardDescription>
                    </div>
                    <Badge variant={isOrganizer ? "pine" : "gold"}>
                      <ShieldCheck className="h-3 w-3" />
                      {isOrganizer ? "Organizer Scope" : isGuest ? "Spectator Redacted" : "Golfer Scoped"}
                    </Badge>
                  </div>
                </CardHeader>
                <CardContent className="space-y-3">
                  {activeDecision.votes.map((v) => (
                    <div
                      key={v.id}
                      className="rounded-xl border border-[#E6DFD3] bg-[#F7F4EE]/70 p-4 text-xs"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="text-sm font-semibold text-[#132033]">
                          {v.participant_name}
                        </span>
                        <div className="flex items-center gap-2">
                          <Badge variant="neutral">Option Set v{v.option_set_version}</Badge>
                          <Badge variant="neutral">Rev #{v.revision_number}</Badge>
                          {v.is_blocked ? <Badge variant="gold">Blocked</Badge> : null}
                        </div>
                      </div>
                      {v.group_note ? (
                        <p className="mt-2 text-[#132033]">
                          <strong>Group Note:</strong> {v.group_note}
                        </p>
                      ) : null}
                      {v.organizer_only_note ? (
                        <p className="mt-2 rounded-lg border border-[#DFCFA9] bg-[#F3ECDC] px-3 py-2 text-[#6E5629]">
                          <strong>Organizer-Only Private Note:</strong> {v.organizer_only_note}
                        </p>
                      ) : null}
                    </div>
                  ))}
                </CardContent>
              </Card>

              {/* Immutable DecisionRecord */}
              {activeDecision.decision_record ? (
                <Card className="border-2 border-[#234B3A]">
                  <CardHeader>
                    <div className="flex items-center gap-2 text-[#234B3A]">
                      <Sparkles className="h-4 w-4" />
                      <span className="text-xs font-semibold tracking-wider uppercase">
                        Immutable DecisionRecord (BR-06 / DEC-011)
                      </span>
                    </div>
                    <CardTitle className="mt-1">
                      Finalized by {activeDecision.decision_record.finalized_by_name}
                    </CardTitle>
                    <CardDescription>
                      Snapshot locked at{" "}
                      {new Date(activeDecision.decision_record.finalized_at).toLocaleString()} on
                      Option Set v{activeDecision.decision_record.option_set_version}
                    </CardDescription>
                  </CardHeader>
                  <CardContent className="space-y-3 text-sm">
                    <div className="rounded-xl border border-[#C5DAD0] bg-[#E8F0EC]/70 p-4">
                      <p className="text-xs font-semibold text-[#234B3A] uppercase">
                        Organizer Rationale
                      </p>
                      <p className="mt-1 text-[#132033]">
                        {activeDecision.decision_record.organizer_rationale}
                      </p>
                    </div>
                    <p className="text-xs text-[#526072]">
                      Preserved Option Snapshot:{" "}
                      {activeDecision.decision_record.option_snapshot_json
                        .map((o) => `${o.label} (v${o.option_version})`)
                        .join(" · ")}
                    </p>
                  </CardContent>
                </Card>
              ) : null}
            </div>
          ) : null}
        </>
      )}

      {/* Create Decision Modal */}
      <Modal open={newDecOpen} onClose={() => setNewDecOpen(false)} title="Create Structured Decision">
        <form onSubmit={handleCreateDecision} className="space-y-4">
          <div>
            <label className="block text-xs font-semibold">Decision Title *</label>
            <input
              type="text"
              required
              value={decTitle}
              onChange={(e) => setDecTitle(e.target.value)}
              placeholder="e.g., 2027 Destination Selection"
              className="mt-1 w-full rounded-lg border border-[#D8CEBE] bg-[#FDFCF9] px-3 py-2 text-sm"
            />
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="block text-xs font-semibold">Category</label>
              <select
                value={decCategory}
                onChange={(e) => setDecCategory(e.target.value)}
                className="mt-1 w-full rounded-lg border border-[#D8CEBE] bg-[#FDFCF9] px-3 py-2 text-sm"
              >
                <option value="destination">Destination</option>
                <option value="dates">Dates</option>
                <option value="course">Course</option>
                <option value="lodging">Lodging</option>
                <option value="format">Format</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold">Voting Method (DEC-003)</label>
              <select
                value={decMethod}
                onChange={(e) => setDecMethod(e.target.value)}
                className="mt-1 w-full rounded-lg border border-[#D8CEBE] bg-[#FDFCF9] px-3 py-2 text-sm"
              >
                {VOTING_METHODS.map((m) => (
                  <option key={m.value} value={m.value}>
                    {m.label}
                  </option>
                ))}
              </select>
            </div>
          </div>
          <div>
            <label className="block text-xs font-semibold">Description</label>
            <textarea
              rows={2}
              value={decDesc}
              onChange={(e) => setDecDesc(e.target.value)}
              className="mt-1 w-full rounded-lg border border-[#D8CEBE] bg-[#FDFCF9] px-3 py-2 text-sm"
            />
          </div>
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setNewDecOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" variant="primary" loading={submitting}>
              Open Decision
            </Button>
          </div>
        </form>
      </Modal>

      {/* Add Destination Option Modal */}
      <Modal
        open={newOptOpen}
        onClose={() => setNewOptOpen(false)}
        title="Add Destination Option"
        subtitle="If votes already exist, this automatically increments the option set version."
      >
        <form onSubmit={handleAddOption} className="space-y-4">
          <div className="flex items-center justify-between rounded-lg border border-[#DFCFA9] bg-[#F3ECDC]/60 px-3 py-2 text-xs">
            <span className="text-[#6E5629]">Testing the 4th late destination scenario?</span>
            <Button type="button" variant="gold" size="sm" onClick={applyKiawahPreset}>
              Fill Kiawah 4th Option Preset
            </Button>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="block text-xs font-semibold">Option Label *</label>
              <input
                type="text"
                required
                value={optLabel}
                onChange={(e) => setOptLabel(e.target.value)}
                className="mt-1 w-full rounded-lg border border-[#D8CEBE] bg-[#FDFCF9] px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold">Region</label>
              <input
                type="text"
                value={optRegion}
                onChange={(e) => setOptRegion(e.target.value)}
                className="mt-1 w-full rounded-lg border border-[#D8CEBE] bg-[#FDFCF9] px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold">Estimated Cost / Player ($)</label>
              <input
                type="number"
                value={optCost}
                onChange={(e) => setOptCost(e.target.value)}
                className="mt-1 w-full rounded-lg border border-[#D8CEBE] bg-[#FDFCF9] px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold">Source &amp; Quote Reference *</label>
              <input
                type="text"
                required
                value={optSource}
                onChange={(e) => setOptSource(e.target.value)}
                className="mt-1 w-full rounded-lg border border-[#D8CEBE] bg-[#FDFCF9] px-3 py-2 text-sm"
              />
            </div>
          </div>
          <div>
            <label className="block text-xs font-semibold">Courses (comma-separated)</label>
            <input
              type="text"
              value={optCourses}
              onChange={(e) => setOptCourses(e.target.value)}
              className="mt-1 w-full rounded-lg border border-[#D8CEBE] bg-[#FDFCF9] px-3 py-2 text-sm"
            />
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="block text-xs font-semibold">Resort / Lodging</label>
              <input
                type="text"
                value={optProperty}
                onChange={(e) => setOptProperty(e.target.value)}
                className="mt-1 w-full rounded-lg border border-[#D8CEBE] bg-[#FDFCF9] px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold">Travel / Airport</label>
              <input
                type="text"
                value={optAirport}
                onChange={(e) => setOptAirport(e.target.value)}
                className="mt-1 w-full rounded-lg border border-[#D8CEBE] bg-[#FDFCF9] px-3 py-2 text-sm"
              />
            </div>
          </div>
          <div>
            <label className="block text-xs font-semibold">Summary</label>
            <textarea
              rows={2}
              value={optSummary}
              onChange={(e) => setOptSummary(e.target.value)}
              className="mt-1 w-full rounded-lg border border-[#D8CEBE] bg-[#FDFCF9] px-3 py-2 text-sm"
            />
          </div>
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setNewOptOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" variant="primary" loading={submitting}>
              Add Option
            </Button>
          </div>
        </form>
      </Modal>

      {/* Late Option Resolution Modal */}
      <Modal
        open={lateModalOpen}
        onClose={() => setLateModalOpen(false)}
        title="Handle Late-Arriving Option (BR-05)"
      >
        <form onSubmit={handleLateResolution} className="space-y-4">
          <div className="space-y-2 text-xs">
            <label className="flex items-center gap-2 rounded-lg border border-[#E6DFD3] p-3">
              <input
                type="radio"
                checked={lateAction === "reopen"}
                onChange={() => setLateAction("reopen")}
              />
              <span>
                <strong>Reopen Vote</strong> — notify prior voters to review the new option.
              </span>
            </label>
            <label className="flex items-center gap-2 rounded-lg border border-[#E6DFD3] p-3">
              <input
                type="radio"
                checked={lateAction === "extend"}
                onChange={() => setLateAction("extend")}
              />
              <span>
                <strong>Extend Deadline</strong> — keep voting open with a new cutoff timestamp.
              </span>
            </label>
            <label className="flex items-center gap-2 rounded-lg border border-[#E6DFD3] p-3">
              <input
                type="radio"
                checked={lateAction === "no_revote_justified"}
                onChange={() => setLateAction("no_revote_justified")}
              />
              <span>
                <strong>No Revote (Written Justification Required)</strong>
              </span>
            </label>
          </div>

          {lateAction === "extend" ? (
            <div>
              <label className="flex items-center gap-1.5 text-xs font-semibold">
                <Clock className="h-3.5 w-3.5" />
                New Deadline
              </label>
              <input
                type="datetime-local"
                required
                value={lateDeadline}
                onChange={(e) => setLateDeadline(e.target.value)}
                className="mt-1 w-full rounded-lg border border-[#D8CEBE] bg-[#FDFCF9] px-3 py-2 text-sm"
              />
            </div>
          ) : null}

          <div>
            <label className="block text-xs font-semibold">
              Organizer Explanation {lateAction === "no_revote_justified" ? "*" : "(Optional)"}
            </label>
            <textarea
              rows={2}
              required={lateAction === "no_revote_justified"}
              value={lateJustification}
              onChange={(e) => setLateJustification(e.target.value)}
              placeholder="Explain why the vote was reopened, extended, or kept intact."
              className="mt-1 w-full rounded-lg border border-[#D8CEBE] bg-[#FDFCF9] px-3 py-2 text-sm"
            />
          </div>

          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setLateModalOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" variant="primary" loading={submitting}>
              Apply Resolution
            </Button>
          </div>
        </form>
      </Modal>

      {/* Finalize Decision Modal */}
      <Modal
        open={finalizeOpen}
        onClose={() => setFinalizeOpen(false)}
        title="Finalize Decision & Lock DecisionRecord"
      >
        <form onSubmit={handleFinalize} className="space-y-4">
          <div>
            <label className="block text-xs font-semibold">Winning Option *</label>
            <select
              value={winOptionId}
              onChange={(e) => setWinOptionId(e.target.value)}
              className="mt-1 w-full rounded-lg border border-[#D8CEBE] bg-[#FDFCF9] px-3 py-2 text-sm"
            >
              {activeDecision?.options.map((o) => (
                <option key={o.id} value={o.id}>
                  {o.label} (${o.estimated_cost?.toLocaleString() || "TBD"})
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-semibold">Organizer Rationale *</label>
            <textarea
              rows={3}
              required
              minLength={5}
              value={finalizeRationale}
              onChange={(e) => setFinalizeRationale(e.target.value)}
              placeholder="Summarize consensus, how budget/date blockers were addressed, and final choice."
              className="mt-1 w-full rounded-lg border border-[#D8CEBE] bg-[#FDFCF9] px-3 py-2 text-sm"
            />
          </div>
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setFinalizeOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" variant="forest" loading={submitting}>
              Lock Final Decision
            </Button>
          </div>
        </form>
      </Modal>

      {/* Vote History Modal */}
      <Modal open={historyOpen} onClose={() => setHistoryOpen(false)} title="Vote Revision History">
        <div className="space-y-2.5 text-xs">
          {historyRows.map((row) => (
            <div
              key={row.id}
              className="rounded-lg border border-[#E6DFD3] bg-[#F7F4EE] p-3"
            >
              <div className="flex items-center justify-between">
                <span className="font-semibold text-[#132033]">{row.participant_name}</span>
                <div className="flex gap-1.5">
                  <Badge variant={row.is_current ? "pine" : "neutral"}>
                    {row.is_current ? "Current" : "Superseded"}
                  </Badge>
                  <Badge variant="navy">Rev #{row.revision_number}</Badge>
                  <Badge variant="gold">Options v{row.option_set_version}</Badge>
                </div>
              </div>
              {row.group_note ? <p className="mt-1 text-[#526072]">{row.group_note}</p> : null}
            </div>
          ))}
        </div>
      </Modal>

      {/* Group-Safe Export Modal */}
      <Modal
        open={exportOpen}
        onClose={() => setExportOpen(false)}
        title="Group-Safe Export (DEC-005 Verified)"
        subtitle="All organizer-only private notes are strictly excluded from group exports."
      >
        <pre className="max-h-96 overflow-auto rounded-xl border border-[#E6DFD3] bg-[#0B1628] p-4 text-[11px] text-[#E5C98B]">
          {JSON.stringify(exportPayload, null, 2)}
        </pre>
      </Modal>
    </div>
  );
}
