"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  AlertCircle,
  ArrowRight,
  Award,
  Building2,
  CheckCircle2,
  Compass,
  Crown,
  Lock,
  MapPin,
  Search,
  ShieldAlert,
  Sparkles,
} from "lucide-react";
import { api, ApiClientError, type DecisionWorkspace } from "@/lib/api";
import { useAuth } from "@/lib/auth-context";
import { useSelectedTrip } from "@/lib/trip-context";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/Card";
import { Modal } from "@/components/ui/Modal";
import { useToast } from "@/components/ui/ToastProvider";
import { AITripAssistantPanel } from "@/components/ai/AITripAssistantPanel";

interface InventoryPackage {
  id: string;
  name: string;
  region: string;
  tier: "Signature" | "Access" | "Loyalty" | "External";
  isSqueezPartner: boolean;
  price: number;
  image: string;
  resort: string;
  courses: string[];
  tags: string[];
  perks: string[];
  partnerOpportunity: string;
}

const DEMO_INVENTORY: InventoryPackage[] = [
  {
    id: "pkg-pinehurst",
    name: "Pinehurst Founders Manor Package",
    region: "North Carolina, USA",
    tier: "Signature",
    isSqueezPartner: true,
    price: 2650,
    image: "/images/dest-pinehurst.png",
    resort: "The Carolina Hotel & Manor Suites",
    courses: ["Pinehurst No. 2", "Pinehurst No. 4", "Pinehurst No. 10", "The Cradle"],
    tags: ["walking", "championship", "match play", "sandhills"],
    perks: [
      "Demo: Priority morning tee times",
      "Demo: Complimentary Cradle twilight loop",
      "Demo: Private dining room hold",
    ],
    partnerOpportunity:
      "SQUEEZ Partner (Demo): Resort group desk receives structured 12-golfer intent & room mix.",
  },
  {
    id: "pkg-bandon",
    name: "Bandon Pacific Links Immersion",
    region: "Oregon Coast, USA",
    tier: "Access",
    isSqueezPartner: true,
    price: 2950,
    image: "/images/dest-bandon.png",
    resort: "Chrome Lake 4-Bedroom Cottages",
    courses: ["Pacific Dunes", "Bandon Dunes", "Sheep Ranch", "Bandon Trails"],
    tags: ["walking", "links", "coastal", "match play"],
    perks: [
      "Demo: Guaranteed foursome caddie block",
      "Demo: Shorty's warm-up access",
      "Demo: Shuttle coordination",
    ],
    partnerOpportunity:
      "SQUEEZ Partner (Demo): Operator sees non-negotiable walking/caddie constraints upfront.",
  },
  {
    id: "pkg-streamsong",
    name: "Streamsong Red-Blue-Black Triad",
    region: "Central Florida, USA",
    tier: "Loyalty",
    isSqueezPartner: true,
    price: 2350,
    image: "/images/dest-streamsong.png",
    resort: "The Lodge Lakeside King Suites",
    courses: ["Streamsong Red", "Streamsong Blue", "Streamsong Black"],
    tags: ["walking", "championship", "dunes", "direct flight"],
    perks: [
      "Demo: Illustrative $150 loyalty resort credit",
      "Demo: Private rooftop terrace reception",
      "Demo: TPA airport shuttle",
    ],
    partnerOpportunity:
      "SQUEEZ Partner (Demo): Shoulder-season package matching budget-capped cohorts.",
  },
  {
    id: "pkg-kiawah",
    name: "Kiawah Ocean Course Ryder Week",
    region: "South Carolina, USA",
    tier: "Signature",
    isSqueezPartner: true,
    price: 2450,
    image: "/images/dest-kiawah.png",
    resort: "The Sanctuary & Oceanfront Villas",
    courses: ["The Ocean Course", "Osprey Point", "Oak Point", "Turtle Point"],
    tags: ["coastal", "championship", "match play", "direct flight"],
    perks: [
      "Demo: Ocean Course twilight replay window",
      "Demo: Charleston airport van",
      "Demo: Ryder Cup Bar table",
    ],
    partnerOpportunity:
      "SQUEEZ Partner (Demo): Matches coastal packages against live group budget constraints.",
  },
  {
    id: "pkg-scottsdale-external",
    name: "Scottsdale Desert Public Links (External Alternative)",
    region: "Arizona, USA",
    tier: "External",
    isSqueezPartner: false,
    price: 2100,
    image: "/images/resort-clubhouse.png",
    resort: "Independent Desert Resort & Casitas",
    courses: ["We-Ko-Pa Saguaro", "Troon North Monument", "Grayhawk Raptor"],
    tags: ["desert", "direct flight", "budget"],
    perks: [
      "External booking — no SQUEEZ partner markup or lock-in",
      "Direct PHX airport access for nationwide cohorts",
      "Flexible public tee-sheet booking",
    ],
    partnerOpportunity:
      "Non-Partner Alternative: SQUEEZ never restricts groups to partner inventory—external options compare side-by-side equally in Step 1 Decide.",
  },
];

export default function DiscoverDifferentiationPage() {
  const { user } = useAuth();
  const { trips, selectedTrip, selectedTripId, activeGroupRole } = useSelectedTrip();
  const { pushToast } = useToast();

  const [search, setSearch] = useState("");
  const [tierFilter, setTierFilter] = useState("all");
  const [selectedPkg, setSelectedPkg] = useState<InventoryPackage | null>(null);
  const [decisions, setDecisions] = useState<DecisionWorkspace[]>([]);
  const [adding, setAdding] = useState(false);

  const canManageShortlist =
    activeGroupRole === "owner" ||
    activeGroupRole === "admin" ||
    user?.platform_role === "operations";

  const loadDecisions = useCallback(async () => {
    if (!user || !selectedTripId) {
      setDecisions([]);
      return;
    }
    try {
      const list = await api.listTripDecisions(selectedTripId);
      setDecisions(list);
    } catch {
      setDecisions([]);
    }
  }, [user, selectedTripId]);

  useEffect(() => {
    loadDecisions();
  }, [loadDecisions]);

  // Open destination decision eligible for adding shortlist options
  const openDestinationDecision = useMemo(
    () =>
      decisions.find(
        (d) => d.category === "destination" && d.status !== "finalized",
      ) || null,
    [decisions],
  );

  const finalizedDestinationDecision = useMemo(
    () =>
      decisions.find(
        (d) => d.category === "destination" && d.status === "finalized",
      ) || null,
    [decisions],
  );

  // Derive demo loyalty tier strictly from the group's actual archived trip history
  const groupArchivedTrips = useMemo(() => {
    if (!selectedTrip) return [];
    return trips.filter((t) => t.group_id === selectedTrip.group_id && t.is_archived);
  }, [trips, selectedTrip]);

  const loyaltyTier = useMemo(() => {
    const count = groupArchivedTrips.length;
    if (count >= 3) {
      return {
        label: "Heritage Society (Demo Tier 2)",
        note: `Derived from ${count} archived trips in this group's history.`,
        demoBenefit: "Illustrative Demo Benefit: Priority caddie block & preferred manor rooms.",
      };
    }
    if (count >= 1) {
      return {
        label: "Founders Society (Demo Tier 1)",
        note: `Derived from ${count} archived trip (${groupArchivedTrips[0]?.title}).`,
        demoBenefit: "Illustrative Demo Benefit: $150 resort credit & twilight replay window on partner packages.",
      };
    }
    return {
      label: "New Society (0 Archived Trips)",
      note: "Complete and archive your first trip in Step 4 to unlock Demo Tier 1.",
      demoBenefit: "No archived trip history yet.",
    };
  }, [groupArchivedTrips]);

  // Compute transparent match signals for each inventory item against the active trip
  const computeMatchReasons = (pkg: InventoryPackage) => {
    const reasons: string[] = [];
    const budget = selectedTrip?.target_budget_per_player;
    if (budget) {
      if (pkg.price <= budget) {
        reasons.push(`Within $${budget.toLocaleString()} trip budget`);
      } else {
        reasons.push(`$${(pkg.price - budget).toLocaleString()} above target budget`);
      }
    }
    const charLower = (selectedTrip?.trip_character || "").toLowerCase();
    const matchedTags = pkg.tags.filter((tag) => charLower.includes(tag));
    if (matchedTags.length > 0) {
      reasons.push(`Matches preferences: ${matchedTags.join(", ")}`);
    }
    if (selectedTrip?.proposed_dates_json && selectedTrip.proposed_dates_json.length > 0) {
      reasons.push(`Fits proposed dates (${selectedTrip.proposed_dates_json[0]})`);
    }
    if (reasons.length === 0) {
      reasons.push("Comparable destination option for group voting");
    }
    return reasons;
  };

  const isAlreadyInDecision = (pkg: InventoryPackage) => {
    if (!openDestinationDecision) return false;
    const pkgKey = pkg.name.toLowerCase().split(" ")[0];
    return openDestinationDecision.options.some(
      (o) =>
        o.label.toLowerCase() === pkg.name.toLowerCase() ||
        o.label.toLowerCase().includes(pkgKey),
    );
  };

  const handleAddToShortlist = async (pkg: InventoryPackage) => {
    if (!selectedTripId || !openDestinationDecision) return;
    setAdding(true);
    try {
      const updated = await api.addDecisionOption(selectedTripId, {
        decision_id: openDestinationDecision.id,
        label: pkg.name,
        destination_region: pkg.region,
        summary: `${pkg.resort} · ${pkg.perks[0]}`,
        courses_json: pkg.courses,
        resort_details_json: { property: pkg.resort },
        estimated_cost: pkg.price,
        inclusions_json: pkg.perks,
        source: pkg.isSqueezPartner ? "squeez_curated_demo" : "external_alternative_demo",
        image_url: pkg.image,
      });
      await loadDecisions();
      setSelectedPkg(null);
      pushToast(
        updated.late_option_pending ? "info" : "success",
        `Added '${pkg.name}' to Step 1 Decide`,
        updated.late_option_pending
          ? `Option Set incremented to v${updated.option_set_version}. Existing votes preserved on prior version until organizer handles the late option.`
          : `Now available for group voting on '${updated.title}'.`,
      );
    } catch (err) {
      pushToast(
        "error",
        "Could not add to decision",
        err instanceof ApiClientError ? err.message : undefined,
      );
    } finally {
      setAdding(false);
    }
  };

  const filtered = DEMO_INVENTORY.filter((p) => {
    const matchesSearch =
      p.name.toLowerCase().includes(search.toLowerCase()) ||
      p.region.toLowerCase().includes(search.toLowerCase()) ||
      p.courses.some((c) => c.toLowerCase().includes(search.toLowerCase()));
    const matchesTier = tierFilter === "all" || p.tier === tierFilter;
    return matchesSearch && matchesTier;
  });

  return (
    <div className="space-y-6">
      {/* Header */}
      <section className="rounded-2xl border border-[#1B3154] bg-[#0B1628] p-6 text-[#F7F4EE] sm:p-8">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-[11px] font-semibold tracking-[0.18em] text-[#B89652] uppercase">
            Step 5 · SQUEEZ Differentiation &amp; Curated Demo Inventory
          </p>
          <Badge variant="gold">Demo Inventory · No Live Supplier Integration</Badge>
        </div>
        <h1 className="font-editorial mt-2 text-3xl font-semibold text-[#FDFCF9] sm:text-4xl">
          Preference-Matched Golf Packages, Access &amp; Loyalty
        </h1>
        <p className="mt-2 max-w-2xl text-sm text-[#CBD5E1]">
          Matched against{" "}
          <strong>{selectedTrip?.title || "your active trip"}</strong> (budget{" "}
          {selectedTrip?.target_budget_per_player
            ? `$${selectedTrip.target_budget_per_player.toLocaleString()}/player`
            : "TBD"}
          ). Both SQUEEZ Partner demo packages and External Alternatives are shown transparently.
        </p>
      </section>

      {/* Honest Demo Disclosure + Decision Target Status */}
      <div className="grid gap-4 lg:grid-cols-12">
        <div className="flex items-start gap-2.5 rounded-xl border border-[#DFCFA9] bg-[#F3ECDC]/60 px-4 py-3 text-xs text-[#6E5629] lg:col-span-7">
          <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" />
          <span>
            <strong>Sample Inventory Notice:</strong> Packages, pricing, and loyalty tiers below
            use sample demonstration data (no live resort booking feed is connected). Adding a
            package to the shortlist adds it directly as a destination option in Step 1 Decide.
          </span>
        </div>

        <div className="flex items-center justify-between gap-3 rounded-xl border border-[#E6DFD3] bg-[#FDFCF9] px-4 py-3 text-xs lg:col-span-5">
          {openDestinationDecision ? (
            <div>
              <p className="font-semibold text-[#234B3A]">
                Target Open Decision: {openDestinationDecision.title}
              </p>
              <p className="text-[#526072]">
                Option Set v{openDestinationDecision.option_set_version} ·{" "}
                {openDestinationDecision.options.length} options
              </p>
            </div>
          ) : (
            <div className="flex items-start gap-2 text-[#7A6234]">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>
                {finalizedDestinationDecision
                  ? `Destination decision on '${selectedTrip?.title}' is finalized and locked. Switch to an active trip to add options.`
                  : "No open destination decision exists on this trip yet."}
              </span>
            </div>
          )}
          <Link
            href="/app/decisions"
            className="shrink-0 font-semibold text-[#0B1628] hover:text-[#8A7344]"
          >
            Step 1 →
          </Link>
        </div>
      </div>

      {/* AI Trip Planning Assistant (Owner / Admin only) */}
      {canManageShortlist && selectedTripId && selectedTrip ? (
        <AITripAssistantPanel tripId={selectedTripId} tripTitle={selectedTrip.title} />
      ) : null}

      {/* Filters */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="relative min-w-[240px] max-w-md flex-1">
          <Search className="absolute top-2.5 left-3 h-4 w-4 text-[#526072]" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Filter destinations, resorts, or courses..."
            className="w-full rounded-lg border border-[#D8CEBE] bg-[#FDFCF9] py-2 pr-3 pl-9 text-xs"
          />
        </div>
        <div className="flex flex-wrap gap-2">
          {["all", "Signature", "Access", "Loyalty", "External"].map((tier) => (
            <button
              key={tier}
              type="button"
              onClick={() => setTierFilter(tier)}
              className={`rounded-full border px-3.5 py-1.5 text-xs font-medium ${
                tierFilter === tier
                  ? "border-[#0B1628] bg-[#0B1628] text-[#FDFCF9]"
                  : "border-[#D8CEBE] bg-[#FDFCF9] text-[#526072]"
              }`}
            >
              {tier === "all" ? "All Inventory" : tier === "External" ? "External Alternatives" : tier}
            </button>
          ))}
        </div>
      </div>

      {/* Curated Inventory Grid */}
      <div className="grid gap-6 md:grid-cols-2">
        {filtered.map((pkg) => {
          const matchReasons = computeMatchReasons(pkg);
          const alreadyAdded = isAlreadyInDecision(pkg);
          return (
            <Card key={pkg.id} className="overflow-hidden">
              <div className="relative aspect-[16/9]">
                <img src={pkg.image} alt={pkg.name} className="h-full w-full object-cover" />
                <div className="absolute inset-0 bg-gradient-to-t from-[#0B1628]/85 via-transparent to-transparent" />
                <div className="absolute top-3 left-3 flex flex-wrap gap-1.5">
                  <Badge variant={pkg.isSqueezPartner ? "gold" : "neutral"}>
                    {pkg.isSqueezPartner ? `SQUEEZ Partner · ${pkg.tier} (Demo)` : "External Alternative"}
                  </Badge>
                  {alreadyAdded ? <Badge variant="pine">In Active Decision</Badge> : null}
                </div>
                <div className="absolute right-4 bottom-3 left-4 flex items-end justify-between text-[#FDFCF9]">
                  <div>
                    <p className="flex items-center gap-1 text-[11px] text-[#E5C98B] uppercase">
                      <MapPin className="h-3 w-3" />
                      {pkg.region}
                    </p>
                    <h2 className="font-editorial text-xl font-semibold">{pkg.name}</h2>
                  </div>
                  <span className="rounded-full bg-[#0B1628]/90 px-3 py-1 text-xs font-semibold text-[#B89652]">
                    ~${pkg.price.toLocaleString()}
                  </span>
                </div>
              </div>
              <CardContent className="space-y-3 pt-4 text-xs">
                <p className="font-medium text-[#132033]">{pkg.resort}</p>

                {/* Dynamic Match Reasons */}
                <div className="rounded-lg border border-[#C5DAD0] bg-[#E8F0EC]/60 p-2.5 text-[11px] text-[#234B3A]">
                  <p className="font-semibold">
                    Why this matches {selectedTrip?.title || "your trip"}:
                  </p>
                  <ul className="mt-1 space-y-0.5">
                    {matchReasons.map((r) => (
                      <li key={r} className="flex items-center gap-1">
                        <CheckCircle2 className="h-3 w-3 shrink-0" />
                        <span>{r}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                <div className="flex flex-wrap gap-1.5">
                  {pkg.courses.map((c) => (
                    <Badge key={c} variant="neutral">
                      {c}
                    </Badge>
                  ))}
                </div>
                <div className="flex items-center justify-between border-t border-[#E6DFD3] pt-3">
                  <span className="truncate pr-2 text-[#526072]">{pkg.perks[0]}</span>
                  <Button size="sm" variant="primary" onClick={() => setSelectedPkg(pkg)}>
                    Inspect &amp; Shortlist
                  </Button>
                </div>
              </CardContent>
            </Card>
          );
        })}
      </div>

      {/* Derived Loyalty Status + Access & Partner Intelligence */}
      <div className="grid gap-6 md:grid-cols-3">
        <Card className="border-2 border-[#B89652]/50">
          <CardHeader>
            <Award className="h-5 w-5 text-[#234B3A]" />
            <CardTitle className="mt-2">{loyaltyTier.label}</CardTitle>
            <CardDescription>{loyaltyTier.note}</CardDescription>
          </CardHeader>
          <CardContent className="space-y-2 text-xs text-[#526072]">
            <p className="rounded-lg border border-[#DFCFA9] bg-[#F3ECDC]/60 p-2.5 text-[#6E5629]">
              {loyaltyTier.demoBenefit}
            </p>
            <p className="text-[11px] text-[#8A7344]">
              Derived strictly from archived group trips ({groupArchivedTrips.length} completed).
              Illustrative demo benefits only—not live financial entitlements.
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <Crown className="h-5 w-5 text-[#B89652]" />
            <CardTitle className="mt-2">Access &amp; Benefits (Demo)</CardTitle>
            <CardDescription>
              SQUEEZ partner packages are labeled transparently alongside external alternatives so
              groups always retain full decision freedom.
            </CardDescription>
          </CardHeader>
        </Card>

        <Card>
          <CardHeader>
            <Building2 className="h-5 w-5 text-[#0B1628]" />
            <CardTitle className="mt-2">Consented Demand Signals</CardTitle>
            <CardDescription>
              Structured group preferences (dates, budget ceiling, room mix) replace cold RFPs—no
              live supplier feeds connected in this prototype.
            </CardDescription>
          </CardHeader>
        </Card>
      </div>

      {/* Package Detail & Real Group Shortlist Modal */}
      <Modal
        open={selectedPkg !== null}
        onClose={() => setSelectedPkg(null)}
        title={selectedPkg?.name || ""}
        subtitle={
          selectedPkg?.isSqueezPartner
            ? "SQUEEZ Partner Package · Demo Inventory"
            : "External Alternative · Non-Partner Option"
        }
      >
        {selectedPkg ? (
          <div className="space-y-4 text-xs">
            <img
              src={selectedPkg.image}
              alt={selectedPkg.name}
              className="aspect-[16/9] w-full rounded-xl object-cover"
            />
            <div className="rounded-xl border border-[#E6DFD3] bg-[#F7F4EE] p-4">
              <p className="font-semibold text-[#132033]">Included Details &amp; Illustrative Perks</p>
              <ul className="mt-2 space-y-1 text-[#526072]">
                {selectedPkg.perks.map((perk) => (
                  <li key={perk} className="flex items-center gap-1.5">
                    <Sparkles className="h-3.5 w-3.5 text-[#B89652]" />
                    <span>{perk}</span>
                  </li>
                ))}
              </ul>
            </div>
            <div className="rounded-xl border border-[#C5DAD0] bg-[#E8F0EC]/70 p-4 text-[#234B3A]">
              <p className="font-semibold uppercase">Source Classification</p>
              <p className="mt-1">{selectedPkg.partnerOpportunity}</p>
            </div>

            {!canManageShortlist ? (
              <div className="flex items-center gap-2 rounded-lg border border-[#E6DFD3] bg-[#F7F4EE] p-3 text-[#526072]">
                <Lock className="h-4 w-4 shrink-0" />
                <span>
                  Golfers can browse inventory freely. Only the Group Owner or a Delegated Admin
                  can add options to the group&apos;s Step 1 decision shortlist.
                </span>
              </div>
            ) : !openDestinationDecision ? (
              <div className="flex items-center gap-2 rounded-lg border border-[#DFCFA9] bg-[#F3ECDC]/70 p-3 text-[#6E5629]">
                <AlertCircle className="h-4 w-4 shrink-0" />
                <span>
                  No open destination decision exists on{" "}
                  <strong>{selectedTrip?.title}</strong> (finalized decisions cannot be silently
                  modified). Select an active trip with an open destination vote to add options.
                </span>
              </div>
            ) : null}

            <div className="flex justify-end gap-2">
              <Button variant="secondary" onClick={() => setSelectedPkg(null)}>
                Close
              </Button>
              {canManageShortlist && openDestinationDecision ? (
                <Button
                  variant="gold"
                  loading={adding}
                  onClick={() => handleAddToShortlist(selectedPkg)}
                >
                  <Compass className="h-3.5 w-3.5" />
                  Add to Active Trip Decision
                  <ArrowRight className="h-3.5 w-3.5" />
                </Button>
              ) : null}
            </div>
          </div>
        ) : null}
      </Modal>
    </div>
  );
}
