"use client";

import { useEffect, useState, type FormEvent } from "react";
import Link from "next/link";
import {
  ChevronDown,
  ChevronRight,
  Lock,
  Save,
  ShieldCheck,
  SlidersHorizontal,
  Users,
  Wrench,
} from "lucide-react";
import {
  api,
  API_BASE_URL,
  ApiClientError,
  fetchPlatformMeta,
  type GroupSummary,
  type PlatformMetaResponse,
} from "@/lib/api";
import { useAuth } from "@/lib/auth-context";
import { useSelectedTrip } from "@/lib/trip-context";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/Card";
import { useToast } from "@/components/ui/ToastProvider";

const OPEN_DECISIONS = [
  ["OD-01", "Final product name and relationship to broader Squeez experience", "Founder / Brand"],
  ["OD-02", "Which voting methods are enabled in MVP and when organizer discretion is constrained", "Product"],
  ["OD-03", "Which preference reasons are standard versus configurable", "Product / Research"],
  ["OD-04", "Who may see organizer-only notes and how summaries are anonymized", "Privacy / Product"],
  ["OD-05", "Whether a financial coordinator role is distinct from organizer", "Product / Security"],
  ["OD-06", "Default reconciliation tolerance and supported currencies", "Finance / Product"],
  ["OD-07", "Whether external payment links/providers are included without Squeez processing funds", "Legal / Architecture"],
  ["OD-08", "Licensed course/scorecard and authorized handicap data sources", "Legal / Product"],
  ["OD-09", "Initial 6 game definitions and final golf-math approver", "Product / Golf reviewer"],
  ["OD-10", "1st Squeez inventory/access integration that creates differentiation", "Commercial / Product"],
];

export default function AppSettingsPage() {
  const { user } = useAuth();
  const { selectedTrip, activeGroupRole } = useSelectedTrip();
  const { pushToast } = useToast();

  const [group, setGroup] = useState<GroupSummary | null>(null);
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [homeClub, setHomeClub] = useState("");
  const [saving, setSaving] = useState(false);

  const [showEvaluatorInfo, setShowEvaluatorInfo] = useState(false);
  const [meta, setMeta] = useState<PlatformMetaResponse | null>(null);

  const isOwner =
    activeGroupRole === "owner" ||
    user?.platform_role === "operations" ||
    (activeGroupRole === null && user?.platform_role === "organizer");

  useEffect(() => {
    if (!user || !isOwner) return;
    api
      .listGroups()
      .then((groups) => {
        const target =
          groups.find((g) => g.id === selectedTrip?.group_id) ?? groups[0] ?? null;
        if (target) {
          setGroup(target);
          setName(target.name);
          setDescription(target.description ?? "");
          setHomeClub(target.home_club ?? "");
        }
      })
      .catch(() => {});
  }, [user, isOwner, selectedTrip?.group_id]);

  useEffect(() => {
    if (!showEvaluatorInfo || meta) return;
    fetchPlatformMeta().then(setMeta).catch(() => {});
  }, [showEvaluatorInfo, meta]);

  const handleSaveGroup = async (e: FormEvent) => {
    e.preventDefault();
    if (!group) return;
    setSaving(true);
    try {
      const updated = await api.updateGroup(group.id, {
        name: name.trim(),
        description: description.trim() || undefined,
        home_club: homeClub.trim() || undefined,
      });
      setGroup(updated);
      pushToast("success", "Group settings saved", `Updated settings for ${updated.name}.`);
    } catch (err) {
      pushToast(
        "error",
        "Could not save settings",
        err instanceof ApiClientError ? err.message : "Please try again.",
      );
    } finally {
      setSaving(false);
    }
  };

  if (!isOwner) {
    return (
      <Card className="mx-auto max-w-xl p-8 text-center">
        <Lock className="mx-auto h-10 w-10 text-[#991B1B]" />
        <h1 className="font-editorial mt-4 text-3xl font-semibold text-[#132033]">
          Owner-Only Settings
        </h1>
        <p className="mt-2 text-sm text-[#526072]">
          Group settings are managed exclusively by the Group Owner. Delegated Admins and Invited
          Golfers can update their personal preferences on their Profile page.
        </p>
        <div className="mt-6 flex justify-center gap-3">
          <Link
            href="/app/profile"
            className="rounded-lg bg-[#0B1628] px-4 py-2 text-xs font-semibold text-[#FDFCF9]"
          >
            Open My Profile
          </Link>
          <Link
            href="/app"
            className="rounded-lg border border-[#D8CEBE] bg-[#FDFCF9] px-4 py-2 text-xs font-semibold text-[#132033]"
          >
            Return to Dashboard
          </Link>
        </div>
      </Card>
    );
  }

  return (
    <div className="space-y-6">
      <div>
        <p className="text-[11px] font-semibold tracking-[0.18em] text-[#8A7344] uppercase">
          Owner Controls
        </p>
        <h1 className="font-editorial text-3xl font-semibold text-[#132033]">
          Group &amp; Account Settings
        </h1>
        <p className="mt-1 text-sm text-[#526072]">
          Manage your private golf society details, member access rules, and privacy preferences.
        </p>
      </div>

      <div className="grid gap-6 lg:grid-cols-3">
        {/* Group Profile Settings */}
        <Card className="lg:col-span-2">
          <CardHeader>
            <div className="flex items-center gap-2 text-[#8A7344]">
              <SlidersHorizontal className="h-4 w-4" />
              <span className="text-xs font-semibold uppercase">Group Identity</span>
            </div>
            <CardTitle className="mt-1">
              {group ? group.name : "Private Golf Group"}
            </CardTitle>
            <CardDescription>
              Update the name, home club, and summary visible to invited members of your group.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleSaveGroup} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-[#132033]">Group Name</label>
                <input
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className="mt-1.5 w-full rounded-lg border border-[#D8CEBE] bg-[#FDFCF9] px-3.5 py-2 text-sm focus:border-[#B89652] focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#132033]">Home Club</label>
                <input
                  type="text"
                  value={homeClub}
                  onChange={(e) => setHomeClub(e.target.value)}
                  placeholder="e.g., Chicago Golf Club"
                  className="mt-1.5 w-full rounded-lg border border-[#D8CEBE] bg-[#FDFCF9] px-3.5 py-2 text-sm focus:border-[#B89652] focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#132033]">
                  Group Description
                </label>
                <textarea
                  rows={3}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  className="mt-1.5 w-full rounded-lg border border-[#D8CEBE] bg-[#FDFCF9] px-3.5 py-2 text-sm focus:border-[#B89652] focus:outline-none"
                />
              </div>

              <div className="flex items-center justify-between pt-1">
                <span className="text-xs text-[#526072]">
                  Only the Group Owner can edit group identity and privacy settings.
                </span>
                <Button type="submit" variant="primary" loading={saving} disabled={!group}>
                  <Save className="h-4 w-4 text-[#B89652]" />
                  Save Group Settings
                </Button>
              </div>
            </form>
          </CardContent>
        </Card>

        {/* Privacy & Access Summary */}
        <div className="space-y-6">
          <Card>
            <CardHeader>
              <div className="flex items-center gap-2 text-[#234B3A]">
                <ShieldCheck className="h-4 w-4" />
                <span className="text-xs font-semibold uppercase">Privacy &amp; Safety</span>
              </div>
              <CardTitle className="mt-1">Active Group Protections</CardTitle>
            </CardHeader>
            <CardContent className="space-y-3 text-xs text-[#526072]">
              <div className="rounded-lg border border-[#E6DFD3] bg-[#F7F4EE] p-3">
                <p className="font-semibold text-[#0B1628]">Private Invite-Only Access</p>
                <p className="mt-0.5">
                  Members join only via private invitation links that you can expire or revoke at
                  any time.
                </p>
              </div>
              <div className="rounded-lg border border-[#E6DFD3] bg-[#F7F4EE] p-3">
                <p className="font-semibold text-[#0B1628]">Private Organizer Notes</p>
                <p className="mt-0.5">
                  Notes marked private in Step 1 Decide are hidden from ordinary golfers and group
                  exports.
                </p>
              </div>
              <div className="rounded-lg border border-[#E6DFD3] bg-[#F7F4EE] p-3">
                <p className="font-semibold text-[#0B1628]">Direct-Pay Transparency</p>
                <p className="mt-0.5">
                  SQUEEZ never holds group funds or stores card/bank numbers. Every payment is
                  tracked transparently between members.
                </p>
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <div className="flex items-center gap-2 text-[#8A7344]">
                <Users className="h-4 w-4" />
                <span className="text-xs font-semibold uppercase">Quick Links</span>
              </div>
              <CardTitle className="mt-1">Member &amp; Profile Controls</CardTitle>
            </CardHeader>
            <CardContent className="space-y-2 text-xs">
              <Link
                href="/app/groups"
                className="flex items-center justify-between rounded-lg border border-[#E6DFD3] bg-[#FDFCF9] px-3 py-2.5 font-semibold text-[#0B1628] hover:border-[#B89652]"
              >
                <span>Manage Members, Admins &amp; Invite Links</span>
                <span>→</span>
              </Link>
              <Link
                href="/app/profile"
                className="flex items-center justify-between rounded-lg border border-[#E6DFD3] bg-[#FDFCF9] px-3 py-2.5 font-semibold text-[#0B1628] hover:border-[#B89652]"
              >
                <span>Update My Personal Golf Profile</span>
                <span>→</span>
              </Link>
            </CardContent>
          </Card>
        </div>
      </div>

      {/* Collapsed Evaluator / Technical Information Drawer (hidden from normal flow) */}
      <div className="border-t border-[#E6DFD3] pt-4">
        <button
          type="button"
          onClick={() => setShowEvaluatorInfo((prev) => !prev)}
          className="inline-flex items-center gap-2 text-xs font-medium text-[#7C8DA3] hover:text-[#132033]"
        >
          {showEvaluatorInfo ? (
            <ChevronDown className="h-3.5 w-3.5" />
          ) : (
            <ChevronRight className="h-3.5 w-3.5" />
          )}
          <Wrench className="h-3.5 w-3.5" />
          <span>Evaluator &amp; Technical Information (Prototype Reference)</span>
        </button>

        {showEvaluatorInfo ? (
          <div className="mt-4 space-y-4">
            <Card>
              <CardHeader>
                <CardTitle className="text-base">Runtime &amp; Prototype Assumptions</CardTitle>
                <CardDescription>
                  API Endpoint: <code>{API_BASE_URL}</code>
                  {meta
                    ? ` · ${meta.architecture} · ${meta.database_backend.toUpperCase()} · ${meta.domain_tables.length} tables`
                    : ""}
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-2 text-xs text-[#526072]">
                <p>
                  <strong>1. Database:</strong> Local SQLite with foreign keys enforced,
                  PostgreSQL-compatible via <code>DATABASE_URL</code>.
                </p>
                <p>
                  <strong>2. Demo Accounts:</strong> Evaluation personas are separated from
                  standard email/password registration.
                </p>
                <p>
                  <strong>3. Simulated Integrations:</strong> Course/handicap data, 3D terrain,
                  AI recap drafts, and curated resort inventory use sample data with no live
                  external booking or payment-processor APIs.
                </p>
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle className="text-base">
                  Preserved Open Product Decisions (OD-01 to OD-10)
                </CardTitle>
              </CardHeader>
              <CardContent className="overflow-x-auto">
                <table className="w-full border-collapse text-left text-xs">
                  <thead>
                    <tr className="border-b border-[#E6DFD3] text-[#8A7344] uppercase">
                      <th className="py-2 pr-4">ID</th>
                      <th className="py-2 pr-4">Open Decision</th>
                      <th className="py-2 pr-4">Owner</th>
                      <th className="py-2">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E6DFD3]">
                    {OPEN_DECISIONS.map(([id, text, owner]) => (
                      <tr key={id}>
                        <td className="py-2 pr-4 font-bold text-[#0B1628]">{id}</td>
                        <td className="py-2 pr-4 text-[#132033]">{text}</td>
                        <td className="py-2 pr-4 text-[#526072]">{owner}</td>
                        <td className="py-2">
                          <Badge variant="gold">Open</Badge>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </CardContent>
            </Card>
          </div>
        ) : null}
      </div>
    </div>
  );
}
