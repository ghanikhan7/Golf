"use client";

import { useEffect, useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Check, Compass, Save } from "lucide-react";
import { api, ApiClientError } from "@/lib/api";
import { useAuth } from "@/lib/auth-context";
import { Button } from "@/components/ui/Button";
import { useToast } from "@/components/ui/ToastProvider";

const DESTINATION_CHOICES = [
  "Pinehurst, NC",
  "Bandon Dunes, OR",
  "Streamsong, FL",
  "Kiawah Island, SC",
  "Scottsdale, AZ",
  "St Andrews / Scotland",
];

const AVATAR_PRESETS = [
  "/images/group-social.png",
  "/images/equipment-detail.png",
  "/images/dest-pinehurst.png",
  "/images/dest-bandon.png",
];

export default function OnboardingPage() {
  const router = useRouter();
  const { user, loading, refreshUser } = useAuth();
  const { pushToast } = useToast();

  const [avatarUrl, setAvatarUrl] = useState(AVATAR_PRESETS[0]);
  const [handicap, setHandicap] = useState("12.0");
  const [experience, setExperience] = useState("Mid Handicap");
  const [airport, setAirport] = useState("ORD");
  const [budgetRange, setBudgetRange] = useState("$2,000 - $3,000");
  const [preferredDestinations, setPreferredDestinations] = useState<string[]>([
    "Pinehurst, NC",
    "Streamsong, FL",
  ]);
  const [directFlightsOnly, setDirectFlightsOnly] = useState(true);
  const [roomPref, setRoomPref] = useState("Shared Suite");
  const [walkingPref, setWalkingPref] = useState(true);
  const [reuseConsent, setReuseConsent] = useState(true);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!user) return;
    if (user.avatar_url) setAvatarUrl(user.avatar_url);
    if (user.handicap_index !== null) setHandicap(String(user.handicap_index));
    if (user.golf_experience) setExperience(user.golf_experience);
    if (user.home_airport) setAirport(user.home_airport);
    if (user.budget_range) setBudgetRange(user.budget_range);
    if (user.preferred_destinations_json) {
      setPreferredDestinations(user.preferred_destinations_json);
    }
    setReuseConsent(user.preference_reuse_consent);
  }, [user]);

  const toggleDest = (dest: string) => {
    setPreferredDestinations((prev) =>
      prev.includes(dest) ? prev.filter((d) => d !== dest) : [...prev, dest],
    );
  };

  const handleSave = async (e: FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await api.updateMe({
        avatar_url: avatarUrl,
        handicap_index: handicap ? Number(handicap) : null,
        golf_experience: experience,
        home_airport: airport.toUpperCase(),
        budget_range: budgetRange,
        preferred_destinations_json: preferredDestinations,
        travel_preferences_json: {
          direct_flight_preferred: directFlightsOnly,
          room_preference: roomPref,
        },
        golf_preferences_json: {
          walking_preferred: walkingPref,
        },
        preference_reuse_consent: reuseConsent,
      });
      await refreshUser();
      pushToast("success", "Golfer profile saved", "Entering SQUEEZ Golf Trips workspace.");
      router.push("/app");
    } catch (err) {
      pushToast(
        "error",
        "Could not save profile",
        err instanceof ApiClientError ? err.message : "Please sign in first.",
      );
    } finally {
      setSaving(false);
    }
  };

  if (!loading && !user) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#F7F4EE] px-4">
        <div className="card-elevated max-w-md rounded-2xl p-7 text-center">
          <h1 className="font-editorial text-2xl font-semibold">Sign in required</h1>
          <p className="mt-2 text-sm text-[#526072]">
            Please sign in or create an account before configuring your golfer onboarding profile.
          </p>
          <div className="mt-5 flex justify-center gap-3">
            <Link href="/login" className="rounded-lg bg-[#0B1628] px-4 py-2 text-xs font-semibold text-[#FDFCF9]">
              Go to Login
            </Link>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#F7F4EE] px-4 py-10 sm:px-6 lg:px-8">
      <div className="mx-auto max-w-3xl">
        <div className="flex items-center justify-between">
          <Link href="/" className="inline-flex items-center gap-2.5 text-[#0B1628]">
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#0B1628] text-[#B89652]">
              <Compass className="h-4 w-4" />
            </span>
            <span className="font-editorial text-xl font-semibold tracking-wider">
              SQUEEZ Onboarding
            </span>
          </Link>
          <Link href="/app" className="text-xs font-semibold text-[#526072] hover:text-[#132033]">
            Skip to Workspace →
          </Link>
        </div>

        <form onSubmit={handleSave} className="card-elevated mt-6 space-y-6 rounded-2xl p-7">
          <div>
            <p className="text-[11px] font-semibold tracking-[0.18em] text-[#8A7344] uppercase">
              Golfer Preference Intelligence (DEC-012)
            </p>
            <h1 className="font-editorial mt-1 text-3xl font-semibold text-[#132033]">
              Tailor your golf, budget, and travel defaults
            </h1>
            <p className="mt-1 text-xs text-[#526072]">
              Your profile helps groups surface compatible destinations and lodging—with explicit consent.
            </p>
          </div>

          {/* Profile Photo */}
          <div>
            <label className="block text-xs font-semibold text-[#132033]">
              Profile Photo Preset
            </label>
            <div className="mt-2 grid grid-cols-4 gap-3">
              {AVATAR_PRESETS.map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => setAvatarUrl(preset)}
                  className={`relative overflow-hidden rounded-xl border-2 transition-all ${
                    avatarUrl === preset ? "border-[#B89652] ring-2 ring-[#B89652]/30" : "border-[#E6DFD3]"
                  }`}
                >
                  <img src={preset} alt="Golfer avatar preset" className="aspect-[16/10] w-full object-cover" />
                  {avatarUrl === preset ? (
                    <span className="absolute top-1.5 right-1.5 flex h-5 w-5 items-center justify-center rounded-full bg-[#B89652] text-[#0B1628]">
                      <Check className="h-3 w-3" />
                    </span>
                  ) : null}
                </button>
              ))}
            </div>
          </div>

          {/* Golf Experience & Handicap */}
          <div className="grid gap-4 sm:grid-cols-3">
            <div>
              <label className="block text-xs font-semibold text-[#132033]">Handicap Index</label>
              <input
                type="number"
                step="0.1"
                min="-5"
                max="54"
                value={handicap}
                onChange={(e) => setHandicap(e.target.value)}
                className="mt-1.5 w-full rounded-lg border border-[#D8CEBE] bg-[#FDFCF9] px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#132033]">Golf Experience</label>
              <select
                value={experience}
                onChange={(e) => setExperience(e.target.value)}
                className="mt-1.5 w-full rounded-lg border border-[#D8CEBE] bg-[#FDFCF9] px-3 py-2 text-sm"
              >
                <option>Scratch / Low Single</option>
                <option>Single Digit</option>
                <option>Mid Handicap</option>
                <option>Recreational</option>
                <option>Spectator</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#132033]">Home Airport</label>
              <input
                type="text"
                maxLength={6}
                value={airport}
                onChange={(e) => setAirport(e.target.value)}
                placeholder="ORD"
                className="mt-1.5 w-full rounded-lg border border-[#D8CEBE] bg-[#FDFCF9] px-3 py-2 text-sm uppercase"
              />
            </div>
          </div>

          {/* Budget & Travel Preferences */}
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="block text-xs font-semibold text-[#132033]">Target Trip Budget</label>
              <select
                value={budgetRange}
                onChange={(e) => setBudgetRange(e.target.value)}
                className="mt-1.5 w-full rounded-lg border border-[#D8CEBE] bg-[#FDFCF9] px-3 py-2 text-sm"
              >
                <option>$1,200 - $2,000</option>
                <option>$2,000 - $3,000</option>
                <option>$2,500 - $4,000</option>
                <option>$4,000+</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#132033]">Room Preference</label>
              <select
                value={roomPref}
                onChange={(e) => setRoomPref(e.target.value)}
                className="mt-1.5 w-full rounded-lg border border-[#D8CEBE] bg-[#FDFCF9] px-3 py-2 text-sm"
              >
                <option>Single King Room</option>
                <option>Shared Suite</option>
                <option>Double Queen</option>
                <option>Cottage Group</option>
              </select>
            </div>
          </div>

          {/* Preferred Destinations */}
          <div>
            <label className="block text-xs font-semibold text-[#132033]">
              Preferred Golf Destinations
            </label>
            <div className="mt-2 flex flex-wrap gap-2">
              {DESTINATION_CHOICES.map((dest) => {
                const selected = preferredDestinations.includes(dest);
                return (
                  <button
                    key={dest}
                    type="button"
                    onClick={() => toggleDest(dest)}
                    className={`rounded-full border px-3.5 py-1.5 text-xs font-medium transition-colors ${
                      selected
                        ? "border-[#0B1628] bg-[#0B1628] text-[#FDFCF9]"
                        : "border-[#D8CEBE] bg-[#FDFCF9] text-[#526072] hover:border-[#B89652]"
                    }`}
                  >
                    {dest}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="space-y-2.5 rounded-xl border border-[#E6DFD3] bg-[#F7F4EE] p-4 text-xs">
            <label className="flex items-center gap-2.5">
              <input
                type="checkbox"
                checked={directFlightsOnly}
                onChange={(e) => setDirectFlightsOnly(e.target.checked)}
                className="h-4 w-4 accent-[#0B1628]"
              />
              <span>Prefer direct flights when evaluating destinations</span>
            </label>
            <label className="flex items-center gap-2.5">
              <input
                type="checkbox"
                checked={walkingPref}
                onChange={(e) => setWalkingPref(e.target.checked)}
                className="h-4 w-4 accent-[#0B1628]"
              />
              <span>Prefer walking / caddie courses over cart-only resort tracks</span>
            </label>
            <label className="flex items-center gap-2.5">
              <input
                type="checkbox"
                checked={reuseConsent}
                onChange={(e) => setReuseConsent(e.target.checked)}
                className="h-4 w-4 accent-[#234B3A]"
              />
              <span className="font-medium text-[#234B3A]">
                Consent to reuse stable preferences across future group trips (editable anytime per DEC-012)
              </span>
            </label>
          </div>

          <div className="flex justify-end gap-3">
            <Button type="submit" variant="primary" loading={saving}>
              <Save className="h-4 w-4 text-[#B89652]" />
              Save Profile &amp; Enter App
            </Button>
          </div>
        </form>
      </div>
    </div>
  );
}
