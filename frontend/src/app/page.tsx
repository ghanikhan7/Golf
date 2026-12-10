"use client";

import { useState } from "react";
import Link from "next/link";
import {
  ArrowRight,
  Award,
  CalendarCheck2,
  Check,
  Compass,
  Flag,
  Lock,
  MapPin,
  Receipt,
  ShieldCheck,
  SlidersHorizontal,
  Trophy,
  Users,
  Vote,
} from "lucide-react";
import { PublicNavbar } from "@/components/public/PublicNavbar";
import { PublicFooter } from "@/components/public/PublicFooter";
import { Badge } from "@/components/ui/Badge";
import { Modal } from "@/components/ui/Modal";
import { GolfCourse3DViewer } from "@/components/golf/GolfCourse3DViewer";

const SIX_STAGES = [
  {
    step: "01",
    name: "Decide",
    icon: Vote,
    summary:
      "Compare curated options side by side, capture ranked votes with structured reasons, private organizer notes, and hard constraints—never a naive poll.",
  },
  {
    step: "02",
    name: "Plan",
    icon: CalendarCheck2,
    summary:
      "Turn your finalized group decision into one shared itinerary covering rounds, tee times, room assignments, flights, and ground rides.",
  },
  {
    step: "03",
    name: "Commit",
    icon: Users,
    summary:
      "Convert invited players into a confirmed roster with waitlist tracking, itemized obligation schedules, and clear deposit deadlines.",
  },
  {
    step: "04",
    name: "Play",
    icon: Flag,
    summary:
      "Lock handicaps and rulesets before round one, run deterministic games, and enter scores via an offline-capable queue with conflict review.",
  },
  {
    step: "05",
    name: "Pay",
    icon: Receipt,
    summary:
      "Track external payment assertions, partial installments, disputes, and organizer cash exposure—without SQUEEZ ever holding or moving funds.",
  },
  {
    step: "06",
    name: "Remember",
    icon: Trophy,
    summary:
      "Reconcile variances within $1.00, archive champions and photos, and draft grounded trip recaps that make next year's kickoff effortless.",
  },
];

interface DestinationPreview {
  name: string;
  region: string;
  image: string;
  priceRange: string;
  rounds: string;
  airport: string;
  courses: string[];
  description: string;
  highlights: string[];
}

const FEATURED_DESTINATIONS: DestinationPreview[] = [
  {
    name: "Pinehurst & Sandhills",
    region: "North Carolina, USA",
    image: "/images/dest-pinehurst.png",
    priceRange: "$2,400 – $3,100 / player",
    rounds: "4–5 Championship Rounds",
    airport: "RDU (70 min transfer)",
    courses: ["Pinehurst No. 2", "Pinehurst No. 4", "Pinehurst No. 10", "The Cradle"],
    description:
      "Classic Donald Ross sandhills architecture paired with historic manor lodging and effortless East Coast airlift.",
    highlights: [
      "Walking caddie program & evening short-course matches",
      "Double-queen suites & private manor cottages",
      "Strong direct flight availability into Raleigh-Durham",
    ],
  },
  {
    name: "Bandon Dunes",
    region: "Oregon Coast, USA",
    image: "/images/dest-bandon.png",
    priceRange: "$2,700 – $3,400 / player",
    rounds: "4–6 Walking Links Rounds",
    airport: "OTH / EUG (Regional / 2.5h)",
    courses: ["Pacific Dunes", "Bandon Dunes", "Bandon Trails", "Sheep Ranch"],
    description:
      "Pure coastal links golf perched above Pacific headlands—built for serious match play and foursome camaraderie.",
    highlights: [
      "100% walking links golf with experienced caddies",
      "Four-bedroom Chrome Lake & Lily Pond cottages",
      "The Punchbowl & Shorty's evening putting traditions",
    ],
  },
  {
    name: "Streamsong Resort",
    region: "Central Florida, USA",
    image: "/images/dest-streamsong.png",
    priceRange: "$2,150 – $2,750 / player",
    rounds: "4 Modern Links Rounds",
    airport: "TPA / MCO (75 min shuttle)",
    courses: ["Streamsong Red", "Streamsong Blue", "Streamsong Black"],
    description:
      "Sculpted sand-dune fairways designed by Coore & Crenshaw, Tom Doak, and Gil Hanse with modern lakeside lodge rooms.",
    highlights: [
      "High direct-flight convenience via Tampa & Orlando",
      "Private king rooms ideal for executive groups",
      "Rooftop lounge & sporting clays off-course options",
    ],
  },
  {
    name: "Kiawah Island",
    region: "South Carolina, USA",
    image: "/images/dest-kiawah.png",
    priceRange: "$2,350 – $3,050 / player",
    rounds: "4 Coastal Championship Rounds",
    airport: "CHS (45 min transfer)",
    courses: ["The Ocean Course", "Osprey Point", "Oak Point", "Turtle Point"],
    description:
      "Atlantic oceanfront championship holes paired with private coastal villas and Charleston culinary culture.",
    highlights: [
      "Ryder Cup & PGA Championship Ocean Course finale",
      "45-minute transfer from Charleston International",
      "Four-bedroom oceanfront villas & Ryder Cup Bar",
    ],
  },
];

const BENEFITS = [
  {
    icon: Vote,
    title: "Group decision-making",
    body: "Capture ranked preferences, budget ceilings, and conditional acceptance—and handle late-arriving options transparently without silent revotes.",
  },
  {
    icon: SlidersHorizontal,
    title: "Preference-based planning",
    body: "Understand why golfers vote the way they do. Separate group-visible notes from private organizer constraints.",
  },
  {
    icon: ShieldCheck,
    title: "Transparent financial accountability",
    body: "Itemized player obligations, external payment evidence, partial installments, and organizer cash-exposure tracking with zero fund custody.",
  },
  {
    icon: CalendarCheck2,
    title: "Golf trip management",
    body: "One permission-filtered source of truth for RSVPs, waitlists, room capacities, flights, rides, and tee times.",
  },
  {
    icon: Award,
    title: "Scoring and competition",
    body: "Versioned rulesets, handicap snapshots, offline-queued scorecards, conflict resolution, and deterministic game summaries.",
  },
  {
    icon: Compass,
    title: "Trip memories",
    body: "Close the books within $1.00 variance, archive champions and photography, and carry house rules into next year's kickoff.",
  },
];

export default function PublicLandingPage() {
  const [selectedDest, setSelectedDest] = useState<DestinationPreview | null>(null);

  return (
    <div className="min-h-screen bg-[#F7F4EE] text-[#132033]">
      <PublicNavbar />

      {/* 1. Full-Screen Cinematic Hero Section */}
      <section className="relative isolate flex min-h-[calc(100vh-4.5rem)] items-center overflow-hidden bg-[#0B1628] text-[#FDFCF9]">
        <div className="absolute inset-0">
          <img
            src="/images/hero-links.png"
            alt="Golfers walking a golden-hour coastal championship links fairway"
            className="h-full w-full object-cover object-center opacity-60"
          />
          <div className="absolute inset-0 bg-gradient-to-r from-[#0B1628]/95 via-[#0B1628]/72 to-[#0F241B]/40" />
          <div className="absolute inset-0 bg-gradient-to-t from-[#0B1628]/85 via-transparent to-[#0B1628]/30" />
        </div>

        <div className="relative mx-auto w-full max-w-7xl px-4 py-20 sm:px-6 lg:px-8">
          <div className="max-w-2xl">
            <span className="inline-flex items-center gap-2 rounded-full border border-[#B89652]/50 bg-[#0B1628]/75 px-3.5 py-1.5 text-[11px] font-semibold tracking-[0.2em] text-[#E5C98B] uppercase backdrop-blur-sm">
              SQUEEZ Golf Trips · Private Golf Travel Clubhouse
            </span>
            <h1 className="font-editorial mt-6 text-5xl leading-[1.04] font-semibold tracking-tight text-[#FDFCF9] sm:text-6xl lg:text-7xl">
              Decide, plan, commit, play, and remember—{" "}
              <span className="italic text-[#E5C98B]">together.</span>
            </h1>
            <p className="mt-6 max-w-xl text-base leading-relaxed text-[#E2E8F0] sm:text-lg">
              A golf trip is not an organizer spreadsheet. SQUEEZ gives every golfer
              a consequential voice, explains why decisions were made, clarifies what
              each player owes, and protects the game from group-chat chaos.
            </p>
            <div className="mt-9 flex flex-wrap items-center gap-4">
              <Link
                href="/signup"
                className="inline-flex items-center gap-2 rounded-lg bg-[#B89652] px-6 py-3.5 text-sm font-semibold text-[#0B1628] shadow-lg transition-colors hover:bg-[#C6A562]"
              >
                Get Started
                <ArrowRight className="h-4 w-4" />
              </Link>
              <Link
                href="/#discover"
                className="inline-flex items-center gap-2 rounded-lg border border-[#F7F4EE]/35 bg-[#0B1628]/70 px-6 py-3.5 text-sm font-medium text-[#FDFCF9] backdrop-blur-sm transition-colors hover:border-[#B89652] hover:bg-[#11223D]"
              >
                Explore Trips
              </Link>
              <Link
                href="/login"
                className="inline-flex items-center gap-1.5 text-xs font-semibold tracking-wider text-[#E5C98B] uppercase underline-offset-4 hover:underline"
              >
                Try Demo Clubhouse →
              </Link>
            </div>

            <div className="mt-12 grid max-w-xl grid-cols-3 gap-6 border-t border-white/15 pt-6 text-xs">
              <div>
                <p className="font-editorial text-2xl font-semibold text-[#E5C98B]">6 Stages</p>
                <p className="mt-0.5 text-[#CBD5E1]">Decide to Remember</p>
              </div>
              <div>
                <p className="font-editorial text-2xl font-semibold text-[#E5C98B]">Zero Custody</p>
                <p className="mt-0.5 text-[#CBD5E1]">Transparent Ledgers</p>
              </div>
              <div>
                <p className="font-editorial text-2xl font-semibold text-[#E5C98B]">Secure Links</p>
                <p className="mt-0.5 text-[#CBD5E1]">Private Group Access</p>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* 2. How SQUEEZ Works (6 Stages) */}
      <section id="how-it-works" className="mx-auto max-w-7xl px-4 py-20 sm:px-6 lg:px-8">
        <div className="max-w-2xl">
          <p className="text-[11px] font-semibold tracking-[0.2em] text-[#8A7344] uppercase">
            How SQUEEZ Works
          </p>
          <h2 className="font-editorial mt-2 text-3xl font-semibold text-[#132033] sm:text-4xl">
            Six disciplined stages from first group idea to final champion.
          </h2>
          <p className="mt-3 text-sm leading-relaxed text-[#526072]">
            Built in strict dependency order so group consensus and financial clarity
            always precede tee-time logistics and competition.
          </p>
        </div>

        <div className="mt-10 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {SIX_STAGES.map((stage) => {
            const Icon = stage.icon;
            return (
              <div
                key={stage.step}
                className="card-elevated rounded-2xl p-6 hover:border-[#B89652]"
              >
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold tracking-[0.18em] text-[#8A7344] uppercase">
                    Stage {stage.step}
                  </span>
                  <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-[#0B1628] text-[#B89652]">
                    <Icon className="h-4 w-4" />
                  </span>
                </div>
                <h3 className="font-editorial mt-4 text-2xl font-semibold text-[#132033]">
                  {stage.name}
                </h3>
                <p className="mt-2 text-sm leading-relaxed text-[#526072]">
                  {stage.summary}
                </p>
              </div>
            );
          })}
        </div>
      </section>

      {/* 3. Featured Golf Destinations */}
      <section
        id="discover"
        className="border-y border-[#E6DFD3] bg-[#FDFCF9] py-20"
      >
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div>
              <p className="text-[11px] font-semibold tracking-[0.2em] text-[#8A7344] uppercase">
                Featured Golf Destinations · Curated Sample Set
              </p>
              <h2 className="font-editorial mt-2 text-3xl font-semibold text-[#132033] sm:text-4xl">
                Comparable option cards ready for group voting.
              </h2>
            </div>
            <Link
              href="/app/decisions"
              className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#163326] hover:text-[#8A7344]"
            >
              Inspect live comparison in Decide Workspace
              <ArrowRight className="h-4 w-4" />
            </Link>
          </div>

          <div className="mt-10 grid gap-6 md:grid-cols-2">
            {FEATURED_DESTINATIONS.map((dest) => (
              <article
                key={dest.name}
                className="card-elevated overflow-hidden rounded-2xl hover:border-[#B89652]"
              >
                <div className="relative aspect-[16/9] overflow-hidden bg-[#0B1628]">
                  <img
                    src={dest.image}
                    alt={`${dest.name} championship golf landscape`}
                    className="h-full w-full object-cover transition-transform duration-500 hover:scale-103"
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-[#0B1628]/80 via-transparent to-transparent" />
                  <div className="absolute right-4 bottom-4 left-4 flex items-end justify-between text-[#FDFCF9]">
                    <div>
                      <p className="flex items-center gap-1 text-[11px] font-medium tracking-wider text-[#E5C98B] uppercase">
                        <MapPin className="h-3 w-3" />
                        {dest.region}
                      </p>
                      <h3 className="font-editorial text-2xl font-semibold">
                        {dest.name}
                      </h3>
                    </div>
                    <span className="rounded-full border border-[#B89652]/50 bg-[#0B1628]/85 px-3 py-1 text-xs font-medium text-[#FDFCF9]">
                      {dest.priceRange}
                    </span>
                  </div>
                </div>
                <div className="p-6">
                  <p className="text-sm leading-relaxed text-[#526072]">
                    {dest.description}
                  </p>
                  <div className="mt-4 flex flex-wrap gap-2">
                    {dest.courses.map((course) => (
                      <Badge key={course} variant="neutral">
                        {course}
                      </Badge>
                    ))}
                  </div>
                  <div className="mt-5 flex items-center justify-between border-t border-[#E6DFD3] pt-4 text-xs text-[#526072]">
                    <span>
                      {dest.rounds} · {dest.airport}
                    </span>
                    <button
                      type="button"
                      onClick={() => setSelectedDest(dest)}
                      className="font-semibold text-[#0B1628] hover:text-[#8A7344]"
                    >
                      Inspect details →
                    </button>
                  </div>
                </div>
              </article>
            ))}
          </div>
        </div>
      </section>

      {/* 3B. Interactive 3D Golf-Course Experience Showcase */}
      <section className="border-t border-[#1E334B] bg-[#0B1628] py-20 text-[#F7F4EE]">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="mb-8 flex flex-wrap items-end justify-between gap-4">
            <div className="max-w-2xl">
              <p className="text-[11px] font-semibold tracking-[0.2em] text-[#E5C98B] uppercase">
                Golf-Course Experiences · Interactive 3D Preview
              </p>
              <h2 className="font-editorial mt-2 text-3xl font-semibold text-[#FDFCF9] sm:text-4xl">
                Explore championship terrain before the group locks a destination.
              </h2>
              <p className="mt-2.5 text-sm leading-relaxed text-[#CBD5E1]">
                Orbit 360°, switch tee boxes, and inspect shot-strategy arcs across sample 3D
                terrain models for Pinehurst No. 2, Pacific Dunes, and Kiawah Ocean Course.
              </p>
            </div>
            <div className="flex flex-wrap gap-2.5">
              <Link
                href="/invite/squeez-founders-2027-autumn-demo-invite"
                className="inline-flex items-center gap-2 rounded-lg border border-[#B89652]/50 bg-[#B89652]/15 px-4 py-2 text-xs font-semibold text-[#E5C98B] hover:bg-[#B89652]/25"
              >
                Preview Invited Golfer Link
                <ArrowRight className="h-3.5 w-3.5" />
              </Link>
              <Link
                href="/login"
                className="inline-flex items-center gap-2 rounded-lg bg-[#B89652] px-4 py-2 text-xs font-semibold text-[#0B1628] hover:bg-[#C6A562]"
              >
                Open Full Clubhouse
              </Link>
            </div>
          </div>

          <GolfCourse3DViewer compact />
        </div>
      </section>

      {/* 4. Product Benefits & Visual Story */}
      <section id="experiences" className="mx-auto max-w-7xl px-4 py-20 sm:px-6 lg:px-8">
        <div className="grid items-center gap-10 lg:grid-cols-12">
          <div className="lg:col-span-5">
            <p className="text-[11px] font-semibold tracking-[0.2em] text-[#8A7344] uppercase">
              Product Benefits
            </p>
            <h2 className="font-editorial mt-2 text-3xl font-semibold text-[#132033] sm:text-4xl">
              Every aspect of a golf trip, designed around social trust.
            </h2>
            <p className="mt-3 text-sm leading-relaxed text-[#526072]">
              A $24,000 trip does not divide cleanly across 12 golfers. Some fly
              direct, take single rooms, skip a round, or need private budget
              flexibility. SQUEEZ models real complexity without burdening the
              organizer.
            </p>
            <div className="mt-6 grid grid-cols-2 gap-4">
              <div className="overflow-hidden rounded-xl border border-[#E6DFD3]">
                <img
                  src="/images/group-social.png"
                  alt="Four golfers walking down a sunlit fairway"
                  className="aspect-[16/10] w-full object-cover"
                />
              </div>
              <div className="overflow-hidden rounded-xl border border-[#E6DFD3]">
                <img
                  src="/images/equipment-detail.png"
                  alt="Classic leather golf bag and irons beside a putting green"
                  className="aspect-[16/10] w-full object-cover"
                />
              </div>
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-2 lg:col-span-7">
            {BENEFITS.map((item) => {
              const Icon = item.icon;
              return (
                <div
                  key={item.title}
                  className="card-elevated rounded-xl p-5 hover:border-[#B89652]"
                >
                  <div className="flex items-center gap-3">
                    <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#163326] text-[#F7F4EE]">
                      <Icon className="h-4 w-4" />
                    </span>
                    <h3 className="font-editorial text-lg font-semibold text-[#132033]">
                      {item.title}
                    </h3>
                  </div>
                  <p className="mt-2.5 text-xs leading-relaxed text-[#526072]">
                    {item.body}
                  </p>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* 5. Why SQUEEZ */}
      <section
        id="about"
        className="border-t border-[#E6DFD3] bg-[#163326] py-20 text-[#F7F4EE]"
      >
        <div className="mx-auto grid max-w-7xl items-center gap-12 px-4 sm:px-6 lg:grid-cols-12 lg:px-8">
          <div className="lg:col-span-6">
            <p className="text-[11px] font-semibold tracking-[0.2em] text-[#B89652] uppercase">
              Why SQUEEZ
            </p>
            <h2 className="font-editorial mt-2 text-3xl font-semibold text-[#FDFCF9] sm:text-4xl">
              Built so the organizer stops being the unpaid operations manager and debt collector.
            </h2>
            <p className="mt-4 text-sm leading-relaxed text-[#D2DDD7]">
              Traditional group chats lose context the moment a new course option
              arrives. Generic polls hide who is blocked by price or travel dates.
              SQUEEZ preserves option versions, separates private notes from public
              tallies, and keeps competition math deterministic.
            </p>
            <ul className="mt-6 space-y-3 text-sm text-[#EDF3EF]">
              <li className="flex items-start gap-2.5">
                <Lock className="mt-0.5 h-4 w-4 shrink-0 text-[#B89652]" />
                <span>
                  Late-arriving options never silently overwrite earlier votes—organizers
                  reopen, extend, or publish a written justification.
                </span>
              </li>
              <li className="flex items-start gap-2.5">
                <Check className="mt-0.5 h-4 w-4 shrink-0 text-[#B89652]" />
                <span>
                  Organizer-only notes stay strictly invisible to ordinary golfers,
                  spectators, and group exports.
                </span>
              </li>
              <li className="flex items-start gap-2.5">
                <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-[#B89652]" />
                <span>
                  Direct-pay transparency: SQUEEZ tracks what everyone owes and has paid externally without holding your group&apos;s money.
                  without holding trip funds or card numbers.
                </span>
              </li>
            </ul>
          </div>

          <div className="lg:col-span-6">
            <div className="overflow-hidden rounded-2xl border border-[#B89652]/30 shadow-2xl">
              <img
                src="/images/resort-clubhouse.png"
                alt="Golf resort clubhouse terrace overlooking the 18th green at dusk"
                className="aspect-[16/10] w-full object-cover"
              />
            </div>
          </div>
        </div>
      </section>

      {/* 6. Final CTA */}
      <section className="mx-auto max-w-5xl px-4 py-20 text-center sm:px-6 lg:px-8">
        <p className="text-[11px] font-semibold tracking-[0.2em] text-[#8A7344] uppercase">
          Ready for Tee Off
        </p>
        <h2 className="font-editorial mt-2 text-3xl font-semibold text-[#132033] sm:text-5xl">
          Run your next 12-golfer trip with total clarity.
        </h2>
        <p className="mx-auto mt-4 max-w-2xl text-sm leading-relaxed text-[#526072]">
          Sign up as an organizer or jump straight into our seeded 12-golfer
          evaluation demo to test live voting, late destination handling,
          private note redaction, and financial allocation.
        </p>
        <div className="mt-8 flex flex-wrap justify-center gap-4">
          <Link
            href="/signup"
            className="inline-flex items-center gap-2 rounded-lg bg-[#0B1628] px-6 py-3 text-sm font-semibold text-[#FDFCF9] transition-colors hover:bg-[#11223D]"
          >
            Get Started Free
            <ArrowRight className="h-4 w-4 text-[#B89652]" />
          </Link>
          <Link
            href="/login"
            className="inline-flex items-center gap-2 rounded-lg border border-[#D8CEBE] bg-[#FDFCF9] px-6 py-3 text-sm font-semibold text-[#132033] transition-colors hover:border-[#B89652]"
          >
            Launch Demo Session
          </Link>
        </div>
      </section>

      <PublicFooter />

      <Modal
        open={selectedDest !== null}
        onClose={() => setSelectedDest(null)}
        title={selectedDest?.name || ""}
        subtitle={`${selectedDest?.region || ""} · ${selectedDest?.priceRange || ""}`}
      >
        {selectedDest ? (
          <div className="space-y-4">
            <img
              src={selectedDest.image}
              alt={selectedDest.name}
              className="aspect-[16/9] w-full rounded-xl object-cover"
            />
            <p className="text-sm leading-relaxed text-[#526072]">
              {selectedDest.description}
            </p>
            <div className="rounded-xl border border-[#E6DFD3] bg-[#F7F4EE] p-4">
              <p className="text-xs font-semibold tracking-wider text-[#8A7344] uppercase">
                Sample Package Details (Demo Inventory)
              </p>
              <ul className="mt-2 space-y-1.5 text-xs text-[#132033]">
                {selectedDest.highlights.map((h) => (
                  <li key={h} className="flex items-center gap-2">
                    <Check className="h-3.5 w-3.5 text-[#234B3A]" />
                    <span>{h}</span>
                  </li>
                ))}
              </ul>
            </div>
            <div className="flex justify-end gap-3 pt-2">
              <Link
                href="/login"
                className="rounded-lg bg-[#0B1628] px-4 py-2 text-xs font-semibold text-[#FDFCF9] hover:bg-[#11223D]"
              >
                Use in Decision Workspace →
              </Link>
            </div>
          </div>
        ) : null}
      </Modal>
    </div>
  );
}
