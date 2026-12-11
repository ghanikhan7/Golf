"use client";

import { useEffect, useState, type FormEvent } from "react";
import { Save, UserCircle } from "lucide-react";
import { api, ApiClientError } from "@/lib/api";
import { useAuth } from "@/lib/auth-context";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/Card";
import { useToast } from "@/components/ui/ToastProvider";
import { GolferPreferencesManager } from "@/components/ai/GolferPreferencesManager";

export default function ProfilePage() {
  const { user, refreshUser } = useAuth();
  const { pushToast } = useToast();

  const [fullName, setFullName] = useState("");
  const [handicap, setHandicap] = useState("");
  const [experience, setExperience] = useState("Mid Handicap");
  const [airport, setAirport] = useState("");
  const [budget, setBudget] = useState("$2,000 - $3,000");
  const [destinations, setDestinations] = useState("");
  const [bio, setBio] = useState("");
  const [consent, setConsent] = useState(true);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!user) return;
    setFullName(user.full_name);
    setHandicap(user.handicap_index !== null ? String(user.handicap_index) : "");
    setExperience(user.golf_experience || "Mid Handicap");
    setAirport(user.home_airport || "");
    setBudget(user.budget_range || "$2,000 - $3,000");
    setDestinations((user.preferred_destinations_json || []).join(", "));
    setBio(user.bio || "");
    setConsent(user.preference_reuse_consent);
  }, [user]);

  const handleSave = async (e: FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await api.updateMe({
        full_name: fullName,
        handicap_index: handicap ? Number(handicap) : null,
        golf_experience: experience,
        home_airport: airport.toUpperCase() || null,
        budget_range: budget,
        preferred_destinations_json: destinations
          .split(",")
          .map((s) => s.trim())
          .filter(Boolean),
        bio: bio || null,
        preference_reuse_consent: consent,
      });
      await refreshUser();
      pushToast("success", "Profile updated");
    } catch (err) {
      pushToast("error", "Save failed", err instanceof ApiClientError ? err.message : undefined);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <p className="text-[11px] font-semibold tracking-[0.18em] text-[#8A7344] uppercase">
          Identity &amp; Reusable Preferences (DEC-012)
        </p>
        <h1 className="font-editorial text-3xl font-semibold text-[#132033]">
          Golfer Profile
        </h1>
      </div>

      <Card>
        <CardHeader>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <span className="flex h-11 w-11 items-center justify-center rounded-full bg-[#0B1628] text-[#B89652]">
                <UserCircle className="h-6 w-6" />
              </span>
              <div>
                <CardTitle>{user?.full_name}</CardTitle>
                <CardDescription>
                  {user?.email} · Role: {user?.platform_role}
                </CardDescription>
              </div>
            </div>
            <Badge variant={user?.is_demo_account ? "gold" : "pine"}>
              {user?.is_demo_account ? "Demo Persona" : "Registered Account"}
            </Badge>
          </div>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleSave} className="space-y-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label className="block text-xs font-semibold">Full Name</label>
                <input
                  type="text"
                  required
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-[#D8CEBE] bg-[#FDFCF9] px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold">Handicap Index</label>
                <input
                  type="number"
                  step="0.1"
                  value={handicap}
                  onChange={(e) => setHandicap(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-[#D8CEBE] bg-[#FDFCF9] px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold">Golf Experience</label>
                <select
                  value={experience}
                  onChange={(e) => setExperience(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-[#D8CEBE] bg-[#FDFCF9] px-3 py-2 text-sm"
                >
                  <option>Scratch / Low Single</option>
                  <option>Single Digit</option>
                  <option>Mid Handicap</option>
                  <option>Recreational</option>
                  <option>Spectator</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold">Home Airport</label>
                <input
                  type="text"
                  value={airport}
                  onChange={(e) => setAirport(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-[#D8CEBE] bg-[#FDFCF9] px-3 py-2 text-sm uppercase"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold">Budget Range</label>
                <input
                  type="text"
                  value={budget}
                  onChange={(e) => setBudget(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-[#D8CEBE] bg-[#FDFCF9] px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold">
                  Preferred Destinations (comma-separated)
                </label>
                <input
                  type="text"
                  value={destinations}
                  onChange={(e) => setDestinations(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-[#D8CEBE] bg-[#FDFCF9] px-3 py-2 text-sm"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold">Golfer Bio</label>
              <textarea
                rows={2}
                value={bio}
                onChange={(e) => setBio(e.target.value)}
                className="mt-1 w-full rounded-lg border border-[#D8CEBE] bg-[#FDFCF9] px-3 py-2 text-sm"
              />
            </div>

            <label className="flex items-center gap-2 text-xs text-[#234B3A]">
              <input
                type="checkbox"
                checked={consent}
                onChange={(e) => setConsent(e.target.checked)}
                className="h-4 w-4 accent-[#234B3A]"
              />
              <span>Allow SQUEEZ to retain stable golfer preferences across annual trips</span>
            </label>

            <div className="flex justify-end">
              <Button type="submit" variant="primary" loading={saving}>
                <Save className="h-4 w-4 text-[#B89652]" />
                Save Profile
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>

      <GolferPreferencesManager consentEnabled={consent} />
    </div>
  );
}
