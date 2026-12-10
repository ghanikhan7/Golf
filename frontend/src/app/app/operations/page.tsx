"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import { Activity, AlertCircle, Lock, Plus, Shield, Users } from "lucide-react";
import { api, ApiClientError, type GroupSummary, type TripSummary } from "@/lib/api";
import { useAuth } from "@/lib/auth-context";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/Card";
import { Modal } from "@/components/ui/Modal";
import { Tabs } from "@/components/ui/Tabs";
import { useToast } from "@/components/ui/ToastProvider";

const ALL_ROLES = [
  "organizer",
  "co_organizer",
  "treasurer",
  "captain",
  "golfer",
  "guest",
  "operations",
];

export default function OperationsAdminPage() {
  const { user, isOperations } = useAuth();
  const { pushToast } = useToast();

  const [activeTab, setActiveTab] = useState("overview");
  const [overview, setOverview] = useState<Awaited<
    ReturnType<typeof api.getOperationsOverview>
  > | null>(null);
  const [users, setUsers] = useState<Awaited<ReturnType<typeof api.listOpsUsers>>>([]);
  const [groups, setGroups] = useState<GroupSummary[]>([]);
  const [trips, setTrips] = useState<TripSummary[]>([]);
  const [audit, setAudit] = useState<Awaited<ReturnType<typeof api.listOpsAudit>>>([]);
  const [issues, setIssues] = useState<Awaited<ReturnType<typeof api.listOpsIssues>>>([]);

  const [issueOpen, setIssueOpen] = useState(false);
  const [issueTitle, setIssueTitle] = useState("");
  const [issueDesc, setIssueDesc] = useState("");
  const [issueSeverity, setIssueSeverity] = useState("medium");

  const loadAll = useCallback(async () => {
    if (!isOperations) return;
    try {
      const [ov, uList, gList, tList, aud, iss] = await Promise.all([
        api.getOperationsOverview(),
        api.listOpsUsers(),
        api.listGroups(),
        api.listTrips(),
        api.listOpsAudit(),
        api.listOpsIssues(),
      ]);
      setOverview(ov);
      setUsers(uList);
      setGroups(gList);
      setTrips(tList);
      setAudit(aud);
      setIssues(iss);
    } catch {
      pushToast("error", "Operations load failed");
    }
  }, [isOperations, pushToast]);

  useEffect(() => {
    if (user && isOperations) loadAll();
  }, [user, isOperations, loadAll]);

  if (!isOperations) {
    return (
      <Card className="mx-auto max-w-xl p-8 text-center">
        <Lock className="mx-auto h-10 w-10 text-[#991B1B]" />
        <h1 className="font-editorial mt-4 text-3xl font-semibold text-[#132033]">
          Operations Access Restricted (403)
        </h1>
        <p className="mt-2 text-sm text-[#526072]">
          This console is strictly restricted to the <code>operations</code> role.
          Switch to <strong>Nadia Thorne (Ops)</strong> in the TopBar Demo Role switcher
          to inspect Operations controls.
        </p>
      </Card>
    );
  }

  const handleRoleChange = async (userId: string, nextRole: string) => {
    try {
      await api.updateOpsUserRole(userId, {
        platform_role: nextRole,
        reason: "Updated via Operations Admin Console",
      });
      pushToast("success", "Role updated", "Action recorded in immutable audit trail.");
      await loadAll();
    } catch (err) {
      pushToast("error", "Update failed", err instanceof ApiClientError ? err.message : undefined);
    }
  };

  const handleCreateIssue = async (e: FormEvent) => {
    e.preventDefault();
    await api.createOpsIssue({
      title: issueTitle,
      description: issueDesc,
      severity: issueSeverity,
      category: "support",
    });
    setIssueOpen(false);
    setIssueTitle("");
    setIssueDesc("");
    pushToast("success", "Support issue logged");
    await loadAll();
  };

  const handleResolveIssue = async (id: string) => {
    await api.updateOpsIssue(id, "resolved", "Verified and resolved by Operations.");
    pushToast("success", "Issue resolved");
    await loadAll();
  };

  return (
    <div className="space-y-6">
      <section className="rounded-2xl border border-[#1B3154] bg-[#0B1628] p-6 text-[#F7F4EE]">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <Shield className="h-4 w-4 text-[#B89652]" />
              <span className="text-[11px] font-semibold tracking-[0.18em] text-[#B89652] uppercase">
                Part 10 · SQUEEZ Operations Console
              </span>
            </div>
            <h1 className="font-editorial mt-2 text-3xl font-semibold text-[#FDFCF9]">
              Platform Administration &amp; Support Audit
            </h1>
          </div>
          <Badge variant="pine">Authorized: Operations Role</Badge>
        </div>
      </section>

      {overview ? (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {Object.entries(overview.metrics).map(([k, v]) => (
            <Card key={k} className="p-4">
              <p className="text-[11px] font-semibold text-[#8A7344] uppercase">
                {k.replace(/_/g, " ")}
              </p>
              <p className="font-editorial mt-1 text-3xl font-semibold text-[#132033]">{v}</p>
            </Card>
          ))}
        </div>
      ) : null}

      <Tabs
        activeTab={activeTab}
        onChange={setActiveTab}
        tabs={[
          { id: "overview", label: "Users & Roles", badge: users.length },
          { id: "groups_trips", label: "Groups & Trips", badge: trips.length },
          { id: "issues", label: "Support & Issues", badge: issues.filter((i) => i.status !== "resolved").length },
          { id: "audit", label: "Platform Audit Log", badge: audit.length },
        ]}
      />

      {activeTab === "overview" ? (
        <Card>
          <CardHeader>
            <div className="flex items-center gap-2">
              <Users className="h-4 w-4 text-[#8A7344]" />
              <CardTitle>User &amp; Role Management</CardTitle>
            </div>
            <CardDescription>
              Every role modification creates a mandatory AuditEvent without mutating financial
              or competitive records.
            </CardDescription>
          </CardHeader>
          <CardContent className="divide-y divide-[#E6DFD3]">
            {users.map((u) => (
              <div key={u.id} className="flex flex-wrap items-center justify-between gap-3 py-3 text-xs">
                <div>
                  <p className="font-semibold text-[#132033]">
                    {u.full_name}{" "}
                    {u.is_demo_account ? <Badge variant="gold">Demo</Badge> : null}
                  </p>
                  <p className="text-[#526072]">{u.email}</p>
                </div>
                <select
                  value={u.platform_role}
                  onChange={(e) => handleRoleChange(u.id, e.target.value)}
                  className="rounded-md border border-[#D8CEBE] bg-[#F7F4EE] px-2.5 py-1 text-xs font-semibold"
                >
                  {ALL_ROLES.map((r) => (
                    <option key={r} value={r}>
                      {r}
                    </option>
                  ))}
                </select>
              </div>
            ))}
          </CardContent>
        </Card>
      ) : null}

      {activeTab === "groups_trips" ? (
        <div className="grid gap-6 md:grid-cols-2">
          <Card>
            <CardHeader>
              <CardTitle>Groups ({groups.length})</CardTitle>
            </CardHeader>
            <CardContent className="space-y-2 text-xs">
              {groups.map((g) => (
                <div key={g.id} className="rounded-lg border border-[#E6DFD3] bg-[#F7F4EE] p-3">
                  <p className="font-semibold text-[#132033]">{g.name}</p>
                  <p className="text-[#526072]">
                    {g.member_count} members · {g.trip_count} trips · Captain: {g.captain_name}
                  </p>
                </div>
              ))}
            </CardContent>
          </Card>
          <Card>
            <CardHeader>
              <CardTitle>Trips ({trips.length})</CardTitle>
            </CardHeader>
            <CardContent className="space-y-2 text-xs">
              {trips.map((t) => (
                <div key={t.id} className="rounded-lg border border-[#E6DFD3] bg-[#F7F4EE] p-3">
                  <div className="flex justify-between">
                    <span className="font-semibold text-[#132033]">{t.title}</span>
                    <Badge variant="navy">{t.status}</Badge>
                  </div>
                  <p className="text-[#526072]">
                    {t.group_name} · {t.confirmed_count}/{t.participant_count} confirmed
                  </p>
                </div>
              ))}
            </CardContent>
          </Card>
        </div>
      ) : null}

      {activeTab === "issues" ? (
        <Card>
          <CardHeader>
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <AlertCircle className="h-4 w-4 text-[#8A7344]" />
                <CardTitle>Reported Issues &amp; Support Actions</CardTitle>
              </div>
              <Button size="sm" variant="primary" onClick={() => setIssueOpen(true)}>
                <Plus className="h-3.5 w-3.5 text-[#B89652]" />
                Log Issue
              </Button>
            </div>
          </CardHeader>
          <CardContent className="space-y-3 text-xs">
            {issues.map((iss) => (
              <div
                key={iss.id}
                className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#E6DFD3] bg-[#F7F4EE] p-4"
              >
                <div>
                  <div className="flex items-center gap-2">
                    <span className="font-semibold text-[#132033]">{iss.title}</span>
                    <Badge variant={iss.status === "resolved" ? "pine" : "gold"}>
                      {iss.status}
                    </Badge>
                    <Badge variant="neutral">{iss.severity}</Badge>
                  </div>
                  <p className="mt-1 text-[#526072]">{iss.description}</p>
                  {iss.resolution_note ? (
                    <p className="mt-1 text-[#234B3A]">Resolution: {iss.resolution_note}</p>
                  ) : null}
                </div>
                {iss.status !== "resolved" ? (
                  <Button size="sm" variant="forest" onClick={() => handleResolveIssue(iss.id)}>
                    Mark Resolved
                  </Button>
                ) : null}
              </div>
            ))}
          </CardContent>
        </Card>
      ) : null}

      {activeTab === "audit" ? (
        <Card>
          <CardHeader>
            <div className="flex items-center gap-2">
              <Activity className="h-4 w-4 text-[#8A7344]" />
              <CardTitle>Platform Audit Trail</CardTitle>
            </div>
          </CardHeader>
          <CardContent className="max-h-96 space-y-2 overflow-y-auto text-xs">
            {audit.map((ev) => (
              <div
                key={ev.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#E6DFD3] bg-[#F7F4EE] px-3 py-2"
              >
                <div>
                  <Badge variant="navy">{ev.event_type}</Badge>{" "}
                  <span className="ml-1 font-semibold">{ev.actor_name}</span> — {ev.summary}
                </div>
                <span className="text-[11px] text-[#8A7344]">
                  {new Date(ev.created_at).toLocaleString()}
                </span>
              </div>
            ))}
          </CardContent>
        </Card>
      ) : null}

      <Modal open={issueOpen} onClose={() => setIssueOpen(false)} title="Log Operations Support Issue">
        <form onSubmit={handleCreateIssue} className="space-y-4">
          <input
            type="text"
            required
            value={issueTitle}
            onChange={(e) => setIssueTitle(e.target.value)}
            placeholder="Issue title"
            className="w-full rounded-lg border border-[#D8CEBE] px-3 py-2 text-sm"
          />
          <select
            value={issueSeverity}
            onChange={(e) => setIssueSeverity(e.target.value)}
            className="w-full rounded-lg border border-[#D8CEBE] px-3 py-2 text-sm"
          >
            <option value="low">Low</option>
            <option value="medium">Medium</option>
            <option value="high">High</option>
          </select>
          <textarea
            rows={3}
            required
            value={issueDesc}
            onChange={(e) => setIssueDesc(e.target.value)}
            placeholder="Description..."
            className="w-full rounded-lg border border-[#D8CEBE] px-3 py-2 text-sm"
          />
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setIssueOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" variant="primary">
              Log Issue
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
