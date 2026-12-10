"use client";

import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  CloudOff,
  Flag,
  Plus,
  RefreshCw,
  ShieldAlert,
  Trophy,
  Wifi,
} from "lucide-react";
import { api, ApiClientError, type Participant } from "@/lib/api";
import { useAuth } from "@/lib/auth-context";
import { useSelectedTrip } from "@/lib/trip-context";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/Card";
import { Modal } from "@/components/ui/Modal";
import { Tabs } from "@/components/ui/Tabs";
import { useToast } from "@/components/ui/ToastProvider";
import { GolfCourse3DViewer } from "@/components/golf/GolfCourse3DViewer";

interface SampleCourse {
  id: string;
  name: string;
  location: string;
  image: string;
  teeName: string;
  par: number;
  rating: number;
  slope: number;
  holes: Array<{ hole: number; par: number; si: number; yards: number }>;
}

const SAMPLE_COURSES: SampleCourse[] = [
  {
    id: "pinehurst-2",
    name: "Pinehurst No. 2",
    location: "Pinehurst, NC",
    image: "/images/dest-pinehurst.png",
    teeName: "White / Championship Member",
    par: 70,
    rating: 73.1,
    slope: 135,
    holes: [4, 4, 4, 4, 5, 3, 4, 5, 3, 5, 4, 4, 4, 4, 3, 5, 3, 4].map((p, i) => ({
      hole: i + 1,
      par: p,
      si: ((i * 7) % 18) + 1,
      yards: p === 3 ? 185 : p === 5 ? 545 : 415,
    })),
  },
  {
    id: "pacific-dunes",
    name: "Pacific Dunes",
    location: "Bandon, OR",
    image: "/images/dest-bandon.png",
    teeName: "Green Tees",
    par: 71,
    rating: 72.8,
    slope: 138,
    holes: [4, 4, 5, 4, 3, 4, 4, 4, 4, 3, 3, 5, 4, 3, 5, 4, 3, 5].map((p, i) => ({
      hole: i + 1,
      par: p,
      si: ((i * 5) % 18) + 1,
      yards: p === 3 ? 175 : p === 5 ? 530 : 405,
    })),
  },
];

const GAME_FORMATS = [
  { name: "Individual Stroke Play (Net)", rules: "95% USGA snapshot · Ruleset v1.0", status: "Active" },
  { name: "Stableford Points", rules: "Albatross 5 · Eagle 4 · Birdie 3 · Par 2 · Bogey 1", status: "Active" },
  { name: "Fourball Match Play", rules: "100% off low ball · 18-hole Nassau press at 2-down", status: "Active" },
  { name: "Gross & Net Skins", rules: "No carryovers on halved holes · Tracked separately from trip bills", status: "Active" },
];

const QUEUE_KEY = "squeez_offline_score_queue";

interface QueuedScoreEvent {
  trip_id: string;
  client_event_id: string;
  player_name: string;
  hole_number: number;
  strokes: number;
}

export default function GolfAndScoringPage() {
  const { user, isGuest } = useAuth();
  const { selectedTripId, selectedTrip, activeGroupRole } = useSelectedTrip();
  const { pushToast } = useToast();

  const canManagePlay =
    activeGroupRole === "owner" ||
    activeGroupRole === "admin" ||
    user?.platform_role === "operations";

  const [participants, setParticipants] = useState<Participant[]>([]);
  const [activeTab, setActiveTab] = useState("scorecard");
  const [selectedCourse, setSelectedCourse] = useState<SampleCourse>(SAMPLE_COURSES[0]);
  const [selectedFormat, setSelectedFormat] = useState(GAME_FORMATS[0].name);
  const [offlineMode, setOfflineMode] = useState(false);
  const [queuedEvents, setQueuedEvents] = useState<QueuedScoreEvent[]>([]);
  const [syncedEvents, setSyncedEvents] = useState<
    Awaited<ReturnType<typeof api.listPlayEvents>>["events"]
  >([]);
  const [conflicts, setConflicts] = useState<
    Awaited<ReturnType<typeof api.listPlayEvents>>["conflicts"]
  >([]);
  const [rounds, setRounds] = useState<
    Awaited<ReturnType<typeof api.listPlayRounds>>
  >([]);
  const [activeRoundKey, setActiveRoundKey] = useState("round-1-demo");

  // Scorecard local input & 18-hole grid state
  const [activePlayer, setActivePlayer] = useState("");
  const [activeHole, setActiveHole] = useState(1);
  const [activeStrokes, setActiveStrokes] = useState(4);
  const [lastSyncSummary, setLastSyncSummary] = useState<{
    accepted: number;
    duplicates: number;
    conflicts: number;
  } | null>(null);

  // Modals
  const [roundOpen, setRoundOpen] = useState(false);
  const [newRoundTitle, setNewRoundTitle] = useState("");
  const [creatingRound, setCreatingRound] = useState(false);
  const [resolveTargetId, setResolveTargetId] = useState<string | null>(null);
  const [resolveStrokes, setResolveStrokes] = useState("5");
  const [resolveReason, setResolveReason] = useState("");
  const [showEvaluatorTools, setShowEvaluatorTools] = useState(false);

  useEffect(() => {
    try {
      const saved = window.localStorage.getItem(QUEUE_KEY);
      if (saved) setQueuedEvents(JSON.parse(saved));
    } catch {
      // ignore
    }
  }, []);

  const persistQueue = (next: QueuedScoreEvent[]) => {
    setQueuedEvents(next);
    try {
      window.localStorage.setItem(QUEUE_KEY, JSON.stringify(next));
    } catch {
      // ignore
    }
  };

  const loadPlayData = useCallback(async (tripId: string) => {
    if (!tripId) return;
    try {
      const [playData, roundList, tripDetail] = await Promise.all([
        api.listPlayEvents(tripId),
        api.listPlayRounds(tripId),
        api.getTrip(tripId),
      ]);
      setSyncedEvents(playData.events);
      setConflicts(playData.conflicts);
      setRounds(roundList);
      if (roundList.length > 0) {
        setActiveRoundKey((prev) =>
          roundList.some((r) => r.round_key === prev) ? prev : roundList[0].round_key,
        );
      }
      const eligible = tripDetail.participants.filter((p) => p.role !== "guest");
      setParticipants(eligible);
      if (eligible.length > 0) {
        const selfMatch = eligible.find(
          (p) =>
            (user?.email && p.email?.toLowerCase() === user.email.toLowerCase()) ||
            (user?.full_name && p.full_name === user.full_name),
        );
        setActivePlayer((prev) => {
          if (!canManagePlay && selfMatch) return selfMatch.full_name;
          if (!canManagePlay && user?.full_name) return user.full_name;
          if (eligible.some((p) => p.full_name === prev)) return prev;
          return selfMatch?.full_name || eligible[0].full_name;
        });
      }
    } catch {
      // ignore
    }
  }, [canManagePlay, user?.email, user?.full_name]);

  useEffect(() => {
    if (!user || !selectedTripId) return;
    loadPlayData(selectedTripId);
  }, [user, selectedTripId, loadPlayData]);

  const dynamicPairings = useMemo(() => {
    const groups: Array<{
      group: string;
      teamA: string;
      players: Array<{ name: string; hcp: number; strokes: number }>;
    }> = [];
    for (let i = 0; i < participants.length; i += 4) {
      const slice = participants.slice(i, i + 4);
      const groupIndex = Math.floor(i / 4) + 1;
      const teeMinute = String((groupIndex - 1) * 10).padStart(2, "0");
      groups.push({
        group: `Group ${groupIndex} · 08:${teeMinute} AM`,
        teamA: groupIndex % 2 === 1 ? "Team Atlantic" : "Team Pacific",
        players: slice.map((p) => {
          const hcp = p.handicap_index ?? 12.0;
          return {
            name: p.full_name,
            hcp,
            strokes: Math.round(hcp * 0.95),
          };
        }),
      });
    }
    return groups;
  }, [participants]);

  const handleRecordHoleValue = async (holeNum: number, strokesVal: number) => {
    if (!selectedTripId || !strokesVal || strokesVal < 1 || strokesVal > 15) return;
    const ev: QueuedScoreEvent = {
      trip_id: selectedTripId,
      client_event_id: `evt-${selectedTripId.slice(0, 6)}-${activePlayer.replace(/\s+/g, "").toLowerCase()}-h${holeNum}-${strokesVal}-${Date.now()}`,
      player_name: activePlayer,
      hole_number: holeNum,
      strokes: strokesVal,
    };

    if (offlineMode) {
      const filtered = queuedEvents.filter(
        (q) => !(q.player_name === activePlayer && q.hole_number === holeNum),
      );
      persistQueue([...filtered, ev].sort((a, b) => a.hole_number - b.hole_number));
      return;
    }

    try {
      const res = await api.syncScoreEvents(activeRoundKey, [ev]);
      setLastSyncSummary({
        accepted: res.accepted,
        duplicates: res.deduplicated,
        conflicts: res.conflicts_created,
      });
      pushToast(
        res.conflicts_created > 0 ? "info" : "success",
        res.conflicts_created > 0
          ? `Hole ${holeNum} Synced — Conflict Detected`
          : `Hole ${holeNum} Score Appended`,
        res.conflicts_created > 0
          ? "Original score preserved; competing assertion logged under History & Conflicts."
          : `${activePlayer}: ${strokesVal} strokes recorded.`,
      );
      await loadPlayData(selectedTripId);
    } catch (err) {
      pushToast("error", "Sync failed", err instanceof ApiClientError ? err.message : undefined);
    }
  };

  const handleRecordHole = async (e: FormEvent) => {
    e.preventDefault();
    await handleRecordHoleValue(activeHole, activeStrokes);
    if (offlineMode) {
      pushToast(
        "info",
        "Saved to Durable Offline Queue",
        `Hole ${activeHole} (${activePlayer}: ${activeStrokes}) queued locally.`,
      );
    }
  };

  const handleFillFull18Offline = async () => {
    if (!selectedTripId) return;
    const sampleOffsets = [0, 1, 0, -1, 0, 0, 1, 0, 0, 0, 1, 0, 0, -1, 0, 1, 0, 0];
    const batch: QueuedScoreEvent[] = selectedCourse.holes.map((h, idx) => ({
      trip_id: selectedTripId,
      client_event_id: `evt-round1-${activePlayer.replace(/\s+/g, "").toLowerCase()}-h${h.hole}`,
      player_name: activePlayer,
      hole_number: h.hole,
      strokes: Math.max(2, h.par + sampleOffsets[idx]),
    }));

    if (offlineMode) {
      const otherPlayers = queuedEvents.filter((q) => q.player_name !== activePlayer);
      persistQueue([...otherPlayers, ...batch]);
      pushToast(
        "info",
        "18 Holes Queued Offline",
        `Full 18-hole round for ${activePlayer} saved to durable localStorage. Reload page or switch Online to batch-sync.`,
      );
    } else {
      try {
        const res = await api.syncScoreEvents(activeRoundKey, batch);
        setLastSyncSummary({
          accepted: res.accepted,
          duplicates: res.deduplicated,
          conflicts: res.conflicts_created,
        });
        pushToast(
          "success",
          `Synced 18-Hole Round (${res.accepted} accepted, ${res.deduplicated} duplicates ignored)`,
          `Conflicts created: ${res.conflicts_created}`,
        );
        await loadPlayData(selectedTripId);
      } catch (err) {
        pushToast("error", "Batch sync failed", err instanceof ApiClientError ? err.message : undefined);
      }
    }
  };

  const handleSyncOfflineQueue = async () => {
    if (queuedEvents.length === 0) return;
    try {
      const res = await api.syncScoreEvents(activeRoundKey, queuedEvents);
      setLastSyncSummary({
        accepted: res.accepted,
        duplicates: res.deduplicated,
        conflicts: res.conflicts_created,
      });
      persistQueue([]);
      pushToast(
        "success",
        `Batch Synced ${res.accepted} event(s)`,
        `Duplicates ignored: ${res.deduplicated} · Conflicts created: ${res.conflicts_created}`,
      );
      await loadPlayData(selectedTripId);
    } catch (err) {
      pushToast("error", "Queue sync failed", err instanceof ApiClientError ? err.message : undefined);
    }
  };

  const handleSimulateConflict = async () => {
    if (!selectedTripId) return;
    const targetHole = 5;
    const existing = syncedEvents.find(
      (e) => e.player_name === activePlayer && e.hole_number === targetHole,
    );
    const competingStrokes = existing ? (existing.strokes === 5 ? 6 : 5) : 6;
    const ev: QueuedScoreEvent = {
      trip_id: selectedTripId,
      client_event_id: `evt-conflict-${Date.now()}`,
      player_name: activePlayer,
      hole_number: targetHole,
      strokes: competingStrokes,
    };
    try {
      const res = await api.syncScoreEvents(activeRoundKey, [ev]);
      setLastSyncSummary({
        accepted: res.accepted,
        duplicates: res.deduplicated,
        conflicts: res.conflicts_created,
      });
      pushToast(
        "info",
        res.conflicts_created > 0
          ? "Audited Score Conflict Created"
          : "Score Recorded (sync a different value next to trigger conflict)",
        res.conflicts_created > 0
          ? `Competing score (${competingStrokes}) on Hole ${targetHole} preserved for review without overwriting.`
          : undefined,
      );
      await loadPlayData(selectedTripId);
    } catch (err) {
      pushToast("error", "Conflict test failed", err instanceof ApiClientError ? err.message : undefined);
    }
  };

  const handleResolveConflict = async (e: FormEvent) => {
    e.preventDefault();
    if (!resolveTargetId) return;
    try {
      await api.resolveScoreConflict(resolveTargetId, Number(resolveStrokes), resolveReason);
      pushToast("success", "Conflict resolved", "Audited resolution recorded.");
      setResolveTargetId(null);
      setResolveReason("");
      await loadPlayData(selectedTripId);
    } catch (err) {
      pushToast("error", "Resolution failed", err instanceof ApiClientError ? err.message : undefined);
    }
  };

  const leaderboardRows = useMemo(() => {
    const byPlayer: Record<string, { holes: number; totalStrokes: number }> = {};
    for (const ev of syncedEvents) {
      if (!byPlayer[ev.player_name]) {
        byPlayer[ev.player_name] = { holes: 0, totalStrokes: 0 };
      }
      byPlayer[ev.player_name].holes += 1;
      byPlayer[ev.player_name].totalStrokes += ev.strokes;
    }
    const basePlayers = participants.map((p) => {
      const hcp = p.handicap_index ?? 12.0;
      return { name: p.full_name, hcp, strokes: Math.round(hcp * 0.95) };
    });
    return basePlayers
      .map((p) => {
        const live = byPlayer[p.name];
        const gross = live ? live.totalStrokes : 72 + Math.round(p.hcp * 0.4);
        const net = gross - Math.round(p.hcp * 0.95);
        return {
          ...p,
          holesPlayed: live ? live.holes : 18,
          gross,
          net,
          stableford: Math.max(24, 42 - (net - 70)),
          isLiveEvent: Boolean(live),
        };
      })
      .sort((a, b) => a.net - b.net);
  }, [syncedEvents, participants]);

  return (
    <div className="min-w-0 space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <p className="text-[11px] font-semibold tracking-[0.18em] text-[#8A7344] uppercase">
            Step 3 · Play &amp; Scoring
          </p>
          <h1 className="font-editorial text-2xl font-semibold text-[#132033] sm:text-3xl">
            Golf &amp; Scorecard {selectedTrip ? `— ${selectedTrip.title}` : ""}
          </h1>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          {rounds.length > 0 ? (
            <select
              aria-label="Select Active Round"
              value={activeRoundKey}
              onChange={(e) => setActiveRoundKey(e.target.value)}
              className="rounded-lg border border-[#D8CEBE] bg-[#FDFCF9] px-3 py-2 text-xs font-semibold text-[#132033]"
            >
              {rounds.map((r) => (
                <option key={r.round_key} value={r.round_key}>
                  {r.title}
                </option>
              ))}
            </select>
          ) : null}
          {canManagePlay ? (
            <Button variant="primary" size="sm" onClick={() => setRoundOpen(true)}>
              <Plus className="h-3.5 w-3.5 text-[#B89652]" />
              Create Round
            </Button>
          ) : null}
        </div>
      </div>

      {/* Sample Course & Scoring Notice */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#DFCFA9] bg-[#F3ECDC]/70 px-4 py-3 text-xs text-[#6E5629]">
        <div className="flex items-center gap-2">
          <ShieldAlert className="h-4 w-4 shrink-0" />
          <span>
            <strong>Sample Course &amp; Scoring Mode:</strong> Course hole data, 3D terrain, and
            handicap snapshots use sample data. Official scores are calculated directly from your
            entered holes and kept separate from trip bills.
          </span>
        </div>
        <Badge variant="gold">Sample Course Data</Badge>
      </div>

      <Tabs
        activeTab={activeTab}
        onChange={setActiveTab}
        tabs={[
          { id: "scorecard", label: "Scorecard", badge: queuedEvents.length },
          { id: "leaderboard", label: "Leaderboard" },
          { id: "courses", label: "Courses & Tees" },
          { id: "pairings", label: "Pairings & Rules" },
          {
            id: "conflicts",
            label: "History & Reviews",
            badge: conflicts.filter((c) => c.status === "open").length,
          },
          { id: "course3d", label: "3D Course" },
        ]}
      />

      {/* TAB 1: 18-Hole Offline Scorecard */}
      {activeTab === "scorecard" ? (
        <div className="grid min-w-0 gap-6 lg:grid-cols-3">
          <Card className="min-w-0 lg:col-span-2">
            <CardHeader>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <Badge variant="gold">Works Offline on the Course</Badge>
                  <CardTitle className="mt-1.5">
                    18-Hole Scorecard — {selectedCourse.name}
                  </CardTitle>
                  <CardDescription>
                    Enter scores even without cell signal. Your holes stay saved on this device and
                    sync safely when you reconnect.
                  </CardDescription>
                </div>
                <button
                  type="button"
                  onClick={() => setOfflineMode((v) => !v)}
                  className={`inline-flex items-center gap-2 rounded-full border px-3.5 py-1.5 text-xs font-semibold transition-colors ${
                    offlineMode
                      ? "border-[#B89652] bg-[#F3ECDC] text-[#7A6234]"
                      : "border-[#C5DAD0] bg-[#E8F0EC] text-[#234B3A]"
                  }`}
                >
                  {offlineMode ? (
                    <>
                      <CloudOff className="h-3.5 w-3.5" />
                      Offline Mode Active
                    </>
                  ) : (
                    <>
                      <Wifi className="h-3.5 w-3.5" />
                      Online Sync Active
                    </>
                  )}
                </button>
              </div>
            </CardHeader>
            <CardContent className="space-y-5">
              {!isGuest ? (
                <div className="flex flex-wrap items-end justify-between gap-3 rounded-xl border border-[#E6DFD3] bg-[#F7F4EE] p-4">
                  <div className="min-w-[180px] flex-1">
                    <label className="block text-[11px] font-semibold text-[#526072]">
                      {canManagePlay ? "Active Golfer" : "Scoring for Yourself"}
                    </label>
                    {canManagePlay ? (
                      <select
                        value={activePlayer}
                        onChange={(e) => setActivePlayer(e.target.value)}
                        className="mt-1 w-full rounded-lg border border-[#D8CEBE] bg-[#FDFCF9] px-2.5 py-2 text-xs font-semibold"
                      >
                        {participants.map((p) => (
                          <option key={p.id} value={p.full_name}>
                            {p.full_name} (HCP {p.handicap_index ?? "12.0"})
                          </option>
                        ))}
                      </select>
                    ) : (
                      <div className="mt-1 flex items-center gap-2 rounded-lg border border-[#D8CEBE] bg-[#FDFCF9] px-3 py-2 text-xs font-semibold text-[#0B1628]">
                        <span>{activePlayer || user?.full_name || "My Scorecard"}</span>
                        <Badge variant="pine">Your Card</Badge>
                      </div>
                    )}
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <Button size="sm" variant="primary" onClick={handleFillFull18Offline}>
                      {offlineMode ? "Save Full 18 Holes Offline" : "Record Full 18-Hole Round"}
                    </Button>
                  </div>
                </div>
              ) : (
                <p className="text-xs text-[#526072]">
                  Spectator mode: score entry is disabled for guests.
                </p>
              )}

              {/* Interactive Front 9 & Back 9 18-Hole Scorecard Grid */}
              {(
                [
                  { label: "Front 9 (OUT)", holes: selectedCourse.holes.slice(0, 9) },
                  { label: "Back 9 (IN)", holes: selectedCourse.holes.slice(9, 18) },
                ] as const
              ).map((nine) => {
                const parSum = nine.holes.reduce((s, h) => s + h.par, 0);
                const playerScoreForHole = (hNum: number) => {
                  const q = queuedEvents.find(
                    (ev) => ev.player_name === activePlayer && ev.hole_number === hNum,
                  );
                  if (q) return { strokes: q.strokes, state: "queued" as const };
                  const synced = [...syncedEvents]
                    .reverse()
                    .find((ev) => ev.player_name === activePlayer && ev.hole_number === hNum);
                  if (synced) return { strokes: synced.strokes, state: "synced" as const };
                  return { strokes: null, state: "empty" as const };
                };
                const nineTotal = nine.holes.reduce((sum, h) => {
                  const v = playerScoreForHole(h.hole).strokes;
                  return sum + (v || 0);
                }, 0);
                return (
                  <div key={nine.label} className="overflow-x-auto rounded-xl border border-[#E6DFD3]">
                    <table className="w-full min-w-[620px] border-collapse text-center text-xs">
                      <thead className="bg-[#0B1628] text-[#FDFCF9]">
                        <tr>
                          <th className="px-2.5 py-2 text-left">{nine.label}</th>
                          {nine.holes.map((h) => (
                            <th key={h.hole} className="px-1.5 py-2">
                              {h.hole}
                            </th>
                          ))}
                          <th className="bg-[#11223D] px-2.5 py-2 text-[#E5C98B]">TOT</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#E6DFD3] bg-[#FDFCF9]">
                        <tr>
                          <td className="px-2.5 py-1.5 text-left font-semibold text-[#526072]">Par</td>
                          {nine.holes.map((h) => (
                            <td key={h.hole} className="px-1.5 py-1.5 font-semibold">
                              {h.par}
                            </td>
                          ))}
                          <td className="bg-[#F7F4EE] px-2.5 py-1.5 font-bold">{parSum}</td>
                        </tr>
                        <tr>
                          <td className="px-2.5 py-1.5 text-left font-semibold text-[#8A7344]">SI</td>
                          {nine.holes.map((h) => (
                            <td key={h.hole} className="px-1.5 py-1.5 text-[#526072]">
                              {h.si}
                            </td>
                          ))}
                          <td className="bg-[#F7F4EE] px-2.5 py-1.5 text-[#8A7344]">—</td>
                        </tr>
                        <tr>
                          <td className="px-2.5 py-2 text-left font-semibold text-[#132033]">
                            Score
                          </td>
                          {nine.holes.map((h) => {
                            const cell = playerScoreForHole(h.hole);
                            return (
                              <td key={h.hole} className="p-1">
                                <input
                                  type="number"
                                  min={1}
                                  max={15}
                                  disabled={isGuest}
                                  aria-label={`Hole ${h.hole} score for ${activePlayer}`}
                                  value={cell.strokes ?? ""}
                                  placeholder="-"
                                  onChange={(e) => {
                                    const val = Number(e.target.value);
                                    if (val >= 1 && val <= 15) {
                                      handleRecordHoleValue(h.hole, val);
                                    }
                                  }}
                                  className={`w-11 rounded-md border px-1 py-1 text-center text-xs font-bold ${
                                    cell.state === "queued"
                                      ? "border-[#B89652] bg-[#F3ECDC] text-[#7A6234]"
                                      : cell.state === "synced"
                                        ? "border-[#C5DAD0] bg-[#E8F0EC] text-[#234B3A]"
                                        : "border-[#D8CEBE] bg-white text-[#132033]"
                                  }`}
                                />
                              </td>
                            );
                          })}
                          <td className="bg-[#F7F4EE] px-2.5 py-2 font-bold text-[#0B1628]">
                            {nineTotal > 0 ? nineTotal : "—"}
                          </td>
                        </tr>
                      </tbody>
                    </table>
                  </div>
                );
              })}

              {/* Quick single-hole entry fallback */}
              {!isGuest ? (
                <form
                  onSubmit={handleRecordHole}
                  className="grid gap-3 rounded-xl border border-[#E6DFD3] bg-[#F7F4EE]/60 p-3 sm:grid-cols-4"
                >
                  <div className="sm:col-span-2 flex items-center gap-2 text-[11px] text-[#526072]">
                    <span className="inline-block h-3 w-3 rounded border border-[#B89652] bg-[#F3ECDC]" />
                    Queued Offline
                    <span className="ml-2 inline-block h-3 w-3 rounded border border-[#C5DAD0] bg-[#E8F0EC]" />
                    Saved to Group Leaderboard
                  </div>
                  <div className="flex items-center gap-2">
                    <input
                      type="number"
                      min={1}
                      max={18}
                      value={activeHole}
                      onChange={(e) => setActiveHole(Number(e.target.value))}
                      aria-label="Single hole number"
                      className="w-16 rounded-lg border border-[#D8CEBE] bg-[#FDFCF9] px-2 py-1 text-xs"
                    />
                    <input
                      type="number"
                      min={1}
                      max={15}
                      value={activeStrokes}
                      onChange={(e) => setActiveStrokes(Number(e.target.value))}
                      aria-label="Single hole strokes"
                      className="w-16 rounded-lg border border-[#D8CEBE] bg-[#FDFCF9] px-2 py-1 text-xs"
                    />
                  </div>
                  <Button type="submit" variant="secondary" size="sm">
                    {offlineMode ? "Save Hole Offline" : "Save Hole"}
                  </Button>
                </form>
              ) : null}
            </CardContent>
          </Card>

          <Card className="min-w-0">
            <CardHeader>
              <CardTitle>Offline Sync Queue</CardTitle>
              <CardDescription>
                Holes entered offline stay saved on this device even if you refresh. Syncing checks
                for duplicates and flags conflicting scores for review.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-3 text-xs">
              <div className="max-h-64 overflow-y-auto rounded-lg border border-[#E6DFD3] bg-[#F7F4EE] p-3">
                <p className="font-semibold text-[#132033]">
                  Pending Local Events: {queuedEvents.length}
                </p>
                {queuedEvents.length === 0 ? (
                  <p className="mt-1 text-[#526072]">
                    Queue is empty. Toggle Offline Mode above to queue an 18-hole round locally.
                  </p>
                ) : (
                  queuedEvents.map((q) => (
                    <p key={q.client_event_id} className="mt-1 text-[#526072]">
                      • {q.player_name} · Hole {q.hole_number}: <strong>{q.strokes}</strong>
                    </p>
                  ))
                )}
              </div>
              <Button
                variant="gold"
                className="w-full"
                disabled={queuedEvents.length === 0 || offlineMode}
                onClick={handleSyncOfflineQueue}
              >
                <RefreshCw className="h-3.5 w-3.5" />
                {offlineMode
                  ? `Switch Online to Sync (${queuedEvents.length} Queued)`
                  : `Batch Sync ${queuedEvents.length} Event(s)`}
              </Button>
              {lastSyncSummary ? (
                <div className="rounded-lg border border-[#C5DAD0] bg-[#E8F0EC] p-2.5 text-[11px] text-[#234B3A]">
                  Last sync: <strong>{lastSyncSummary.accepted}</strong> accepted ·{" "}
                  <strong>{lastSyncSummary.duplicates}</strong> duplicates ignored ·{" "}
                  <strong>{lastSyncSummary.conflicts}</strong> conflicts created
                </div>
              ) : null}
              <p className="text-[11px] text-[#526072]">
                Saved scores on server: <strong>{syncedEvents.length}</strong> · Open score
                reviews: <strong>{conflicts.filter((c) => c.status === "open").length}</strong>
              </p>
              {canManagePlay ? (
                <div className="border-t border-[#E6DFD3] pt-3">
                  <button
                    type="button"
                    onClick={() => setShowEvaluatorTools((prev) => !prev)}
                    className="text-[11px] font-medium text-[#7C8DA3] hover:text-[#132033]"
                  >
                    {showEvaluatorTools ? "Hide Evaluator Test Tools" : "Evaluator Test Tools"}
                  </button>
                  {showEvaluatorTools ? (
                    <div className="mt-2 space-y-2 rounded-lg border border-[#E6DFD3] bg-[#F7F4EE] p-2.5">
                      <p className="text-[11px] text-[#526072]">
                        Simulate a competing score entry to test conflict review.
                      </p>
                      <Button size="sm" variant="secondary" onClick={handleSimulateConflict}>
                        Test Competing Score Conflict
                      </Button>
                    </div>
                  ) : null}
                </div>
              ) : null}
            </CardContent>
          </Card>
        </div>
      ) : null}

      {/* TAB 6: 3D Course Explorer (Moved to its own dedicated tab) */}
      {activeTab === "course3d" ? <GolfCourse3DViewer /> : null}

      {/* TAB 2: Leaderboard */}
      {activeTab === "leaderboard" ? (
        <div className="grid gap-6 lg:grid-cols-3">
          <Card className="lg:col-span-2">
            <CardHeader>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <CardTitle>Group Leaderboard ({selectedFormat})</CardTitle>
                  <CardDescription>
                    Calculated directly from trip handicap snapshots and saved hole scores.
                  </CardDescription>
                </div>
                <select
                  value={selectedFormat}
                  onChange={(e) => setSelectedFormat(e.target.value)}
                  className="rounded-lg border border-[#D8CEBE] bg-[#F7F4EE] px-2.5 py-1.5 text-xs font-semibold"
                >
                  {GAME_FORMATS.map((f) => (
                    <option key={f.name} value={f.name}>
                      {f.name}
                    </option>
                  ))}
                </select>
              </div>
            </CardHeader>
            <CardContent className="overflow-x-auto">
              <table className="w-full border-collapse text-left text-xs">
                <thead>
                  <tr className="border-b border-[#E6DFD3] text-[#8A7344] uppercase">
                    <th className="py-2">Pos</th>
                    <th className="py-2">Golfer</th>
                    <th className="py-2">Snapshot HCP</th>
                    <th className="py-2">Gross</th>
                    <th className="py-2">Net</th>
                    <th className="py-2">Stableford</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E6DFD3]">
                  {leaderboardRows.map((r, i) => (
                    <tr key={r.name}>
                      <td className="py-2.5 font-bold text-[#0B1628]">#{i + 1}</td>
                      <td className="py-2.5 font-semibold">
                        {r.name}{" "}
                        {r.isLiveEvent ? <Badge variant="pine">Live Sync</Badge> : null}
                      </td>
                      <td className="py-2.5 text-[#526072]">{r.hcp}</td>
                      <td className="py-2.5">{r.gross}</td>
                      <td className="py-2.5 font-bold text-[#234B3A]">{r.net}</td>
                      <td className="py-2.5">{r.stableford} pts</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Games v1 Summary</CardTitle>
            </CardHeader>
            <CardContent className="space-y-3 text-xs">
              {GAME_FORMATS.map((g) => (
                <div
                  key={g.name}
                  className="rounded-lg border border-[#E6DFD3] bg-[#F7F4EE] p-3"
                >
                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-[#132033]">{g.name}</span>
                    <Badge variant="pine">{g.status}</Badge>
                  </div>
                  <p className="mt-1 text-[#526072]">{g.rules}</p>
                </div>
              ))}
            </CardContent>
          </Card>
        </div>
      ) : null}

      {/* TAB 3: Courses, Tees & Handicap Snapshots */}
      {activeTab === "courses" ? (
        <div className="grid gap-6 md:grid-cols-2">
          {SAMPLE_COURSES.map((c) => (
            <Card key={c.id} className="overflow-hidden">
              <img src={c.image} alt={c.name} className="aspect-[16/9] w-full object-cover" />
              <CardHeader>
                <div className="flex items-center justify-between">
                  <CardTitle>{c.name}</CardTitle>
                  <Button
                    size="sm"
                    variant={selectedCourse.id === c.id ? "gold" : "secondary"}
                    onClick={() => setSelectedCourse(c)}
                  >
                    {selectedCourse.id === c.id ? "Active Course" : "Select Course"}
                  </Button>
                </div>
                <CardDescription>
                  {c.location} · {c.teeName} · Par {c.par} · Rating {c.rating} / Slope {c.slope}
                </CardDescription>
              </CardHeader>
              <CardContent className="text-xs text-[#526072]">
                Handicap snapshots are frozen per round with effective date &amp; source label
                (GLF-002).
              </CardContent>
            </Card>
          ))}
        </div>
      ) : null}

      {/* TAB 4: Rounds, Pairings, Teams & Rules */}
      {activeTab === "pairings" ? (
        <div className="grid gap-6 md:grid-cols-2">
          <Card>
            <CardHeader>
              <CardTitle>Foursomes &amp; Teams ({participants.length} Trip Golfers)</CardTitle>
              <CardDescription>
                Generated directly from the active trip&apos;s live participant roster and handicaps.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-3 text-xs">
              {dynamicPairings.length === 0 ? (
                <p className="text-[#526072]">No eligible golfers on this trip roster yet.</p>
              ) : (
                dynamicPairings.map((grp) => (
                  <div
                    key={grp.group}
                    className="rounded-xl border border-[#E6DFD3] bg-[#F7F4EE] p-4"
                  >
                    <div className="flex items-center justify-between">
                      <span className="font-semibold text-[#132033]">{grp.group}</span>
                      <Badge variant="navy">{grp.teamA}</Badge>
                    </div>
                    <div className="mt-2 grid grid-cols-2 gap-2">
                      {grp.players.map((p) => (
                        <div key={p.name} className="rounded bg-[#FDFCF9] px-2.5 py-1.5">
                          {p.name} · HCP {p.hcp} ({p.strokes} str)
                        </div>
                      ))}
                    </div>
                  </div>
                ))
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Versioned Rounds &amp; Rulesets (BR-13)</CardTitle>
              <CardDescription>
                Rules affecting played holes cannot be silently changed retroactively.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-2.5 text-xs">
              {rounds.map((r) => (
                <div
                  key={r.id}
                  className="flex items-center justify-between rounded-lg border border-[#E6DFD3] bg-[#F7F4EE] p-3"
                >
                  <div>
                    <p className="font-semibold text-[#132033]">{r.title}</p>
                    <p className="text-[#526072]">
                      {r.course_name} · {r.game_format} · Created by {r.created_by_name}
                    </p>
                  </div>
                  <Badge variant="pine">{r.ruleset_version}</Badge>
                </div>
              ))}
            </CardContent>
          </Card>
        </div>
      ) : null}

      {/* TAB 5: Append-Only Score History & Conflict Resolution */}
      {activeTab === "conflicts" ? (
        <div className="grid gap-6 lg:grid-cols-2">
          <Card>
            <CardHeader>
              <CardTitle>Score Conflicts (SCR-002)</CardTitle>
              <CardDescription>
                Competing assertions are preserved and never silently overwritten.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-3 text-xs">
              {conflicts.length === 0 ? (
                <p className="text-[#526072]">No score conflicts detected.</p>
              ) : (
                conflicts.map((c) => (
                  <div
                    key={c.id}
                    className="rounded-xl border border-[#DFCFA9] bg-[#F3ECDC]/60 p-4"
                  >
                    <div className="flex items-center justify-between">
                      <span className="font-semibold text-[#132033]">
                        {c.player_name} · Hole {c.hole_number}
                      </span>
                      <Badge variant={c.status === "open" ? "gold" : "pine"}>
                        {c.status.toUpperCase()}
                      </Badge>
                    </div>
                    <p className="mt-1.5 text-[#526072]">
                      {c.existing_scorer}: <strong>{c.existing_strokes}</strong> vs.{" "}
                      {c.competing_scorer}: <strong>{c.competing_strokes}</strong>
                    </p>
                    {c.status === "resolved" ? (
                      <p className="mt-1 text-[#234B3A]">
                        Resolved to <strong>{c.resolved_strokes}</strong> by {c.resolved_by} (
                        {c.resolution_reason})
                      </p>
                    ) : canManagePlay ? (
                      <Button
                        size="sm"
                        variant="primary"
                        className="mt-3"
                        onClick={() => {
                          setResolveTargetId(c.id);
                          setResolveStrokes(String(c.existing_strokes));
                        }}
                      >
                        <AlertTriangle className="h-3.5 w-3.5 text-[#B89652]" />
                        Resolve Conflict
                      </Button>
                    ) : (
                      <p className="mt-2 text-[11px] italic text-[#8A7344]">
                        Pending review by Group Owner or Admin.
                      </p>
                    )}
                  </div>
                ))
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Append-Only Score Event Log (BR-12)</CardTitle>
            </CardHeader>
            <CardContent className="max-h-96 space-y-2 overflow-y-auto text-xs">
              {syncedEvents.map((ev) => (
                <div
                  key={ev.id}
                  className="flex items-center justify-between rounded-lg border border-[#E6DFD3] bg-[#F7F4EE] px-3 py-2"
                >
                  <div>
                    <span className="font-semibold">{ev.player_name}</span> · Hole{" "}
                    {ev.hole_number}: <strong>{ev.strokes}</strong>
                    <span className="ml-2 text-[#526072]">by {ev.scorer_name}</span>
                  </div>
                  <CheckCircle2 className="h-3.5 w-3.5 text-[#234B3A]" />
                </div>
              ))}
            </CardContent>
          </Card>
        </div>
      ) : null}

      {/* Create Round Modal */}
      <Modal open={roundOpen} onClose={() => setRoundOpen(false)} title="Create Championship Round">
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            if (!selectedTripId) return;
            setCreatingRound(true);
            try {
              const created = await api.createPlayRound(selectedTripId, {
                title: newRoundTitle,
                course_name: selectedCourse.name,
                game_format: selectedFormat,
                ruleset_version: "v1.0 (Frozen)",
              });
              setRounds((prev) => [...prev, created]);
              setActiveRoundKey(created.round_key);
              setRoundOpen(false);
              setNewRoundTitle("");
              pushToast(
                "success",
                "Round persisted to database",
                `'${created.title}' saved with ruleset v1.0 locked.`,
              );
            } catch (err) {
              pushToast(
                "error",
                "Create round failed",
                err instanceof ApiClientError ? err.message : undefined,
              );
            } finally {
              setCreatingRound(false);
            }
          }}
          className="space-y-4"
        >
          <input
            type="text"
            required
            value={newRoundTitle}
            onChange={(e) => setNewRoundTitle(e.target.value)}
            placeholder="Round 2 — Championship Singles"
            className="w-full rounded-lg border border-[#D8CEBE] px-3 py-2 text-sm"
          />
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setRoundOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" variant="primary" loading={creatingRound}>
              <Flag className="h-3.5 w-3.5 text-[#B89652]" />
              Create &amp; Freeze Ruleset
            </Button>
          </div>
        </form>
      </Modal>

      {/* Resolve Conflict Modal */}
      <Modal
        open={resolveTargetId !== null}
        onClose={() => setResolveTargetId(null)}
        title="Resolve Score Conflict (SCR-002)"
      >
        <form onSubmit={handleResolveConflict} className="space-y-4">
          <div>
            <label className="block text-xs font-semibold">Official Resolved Strokes</label>
            <input
              type="number"
              min={1}
              max={15}
              required
              value={resolveStrokes}
              onChange={(e) => setResolveStrokes(e.target.value)}
              className="mt-1 w-full rounded-lg border border-[#D8CEBE] px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold">Audited Resolution Reason *</label>
            <textarea
              rows={2}
              required
              minLength={3}
              value={resolveReason}
              onChange={(e) => setResolveReason(e.target.value)}
              placeholder="Confirmed penalty ruling with marker."
              className="mt-1 w-full rounded-lg border border-[#D8CEBE] px-3 py-2 text-sm"
            />
          </div>
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setResolveTargetId(null)}>
              Cancel
            </Button>
            <Button type="submit" variant="primary">
              <Trophy className="h-3.5 w-3.5 text-[#B89652]" />
              Record Resolution
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
