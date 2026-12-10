"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import Link from "next/link";
import {
  ArrowRight,
  Camera,
  Check,
  Copy,
  Crown,
  ImagePlus,
  Link2,
  Megaphone,
  Pin,
  Plus,
  Search,
  Share2,
  Shield,
  ShieldOff,
  Trash2,
  Upload,
  UserPlus,
  Users,
  Vote,
} from "lucide-react";
import {
  api,
  ApiClientError,
  getAuthorizedMediaUrl,
  type DecisionWorkspace,
  type GroupAnnouncement,
  type GroupDetail,
  type GroupMember,
  type GroupSummary,
  type MediaAssetItem,
  type SecureInvitationItem,
  type TripSummary,
} from "@/lib/api";
import { useAuth } from "@/lib/auth-context";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/Card";
import { EmptyState } from "@/components/ui/EmptyState";
import { Modal } from "@/components/ui/Modal";
import { Tabs } from "@/components/ui/Tabs";
import { useToast } from "@/components/ui/ToastProvider";

const GROUP_ROLE_LABEL: Record<string, string> = {
  owner: "Group Leader / Owner",
  admin: "Group Admin",
  invited_golfer: "Invited Golfer",
  operations: "SQUEEZ Operations",
};

export default function RedesignedGroupsPage() {
  const { user, isGuest } = useAuth();
  const { pushToast } = useToast();

  const [groups, setGroups] = useState<GroupSummary[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [detail, setDetail] = useState<GroupDetail | null>(null);
  const [announcements, setAnnouncements] = useState<GroupAnnouncement[]>([]);
  const [trips, setTrips] = useState<TripSummary[]>([]);
  const [media, setMedia] = useState<MediaAssetItem[]>([]);
  const [invitations, setInvitations] = useState<SecureInvitationItem[]>([]);
  const [decisions, setDecisions] = useState<DecisionWorkspace[]>([]);
  const [activity, setActivity] = useState<
    Array<{ id: string; actor_name: string; summary: string; created_at: string }>
  >([]);

  const [activeTab, setActiveTab] = useState("overview");
  const [search, setSearch] = useState("");
  const [memberSearch, setMemberSearch] = useState("");
  const [albumFilter, setAlbumFilter] = useState("all");
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);

  // Modals
  const [createGroupOpen, setCreateGroupOpen] = useState(false);
  const [addMemberOpen, setAddMemberOpen] = useState(false);
  const [inviteModalOpen, setInviteModalOpen] = useState(false);
  const [uploadModalOpen, setUploadModalOpen] = useState(false);
  const [createTripOpen, setCreateTripOpen] = useState(false);
  const [confirmRemove, setConfirmRemove] = useState<GroupMember | null>(null);
  const [lightboxAsset, setLightboxAsset] = useState<MediaAssetItem | null>(null);
  const [replaceAsset, setReplaceAsset] = useState<MediaAssetItem | null>(null);
  const [generatedLink, setGeneratedLink] = useState<{
    label: string;
    fullUrl: string;
    expiresAt: string | null;
  } | null>(null);

  // Forms
  const [newGroupName, setNewGroupName] = useState("");
  const [newGroupClub, setNewGroupClub] = useState("");
  const [newGroupDesc, setNewGroupDesc] = useState("");

  const [annTitle, setAnnTitle] = useState("");
  const [annBody, setAnnBody] = useState("");
  const [annPinned, setAnnPinned] = useState(false);

  const [memberName, setMemberName] = useState("");
  const [memberEmail, setMemberEmail] = useState("");
  const [memberHcp, setMemberHcp] = useState("12.0");

  const [invScope, setInvScope] = useState<"group" | "trip">("group");
  const [invTripId, setInvTripId] = useState("");
  const [invLabel, setInvLabel] = useState("");
  const [invEmail, setInvEmail] = useState("");
  const [invExpiryHours, setInvExpiryHours] = useState("168");
  const [invMaxUses, setInvMaxUses] = useState("");

  const [uploadKind, setUploadKind] = useState<MediaAssetItem["asset_kind"]>("group_photo");
  const [uploadTripId, setUploadTripId] = useState("");
  const [uploadCaption, setUploadCaption] = useState("");
  const [uploadFile, setUploadFile] = useState<File | null>(null);
  const [replaceCaption, setReplaceCaption] = useState("");
  const [replaceFile, setReplaceFile] = useState<File | null>(null);

  const [tripTitle, setTripTitle] = useState("");
  const [tripBudget, setTripBudget] = useState("2500");
  const [tripDates, setTripDates] = useState("2027-10-14 to 2027-10-18");

  const [settingsName, setSettingsName] = useState("");
  const [settingsClub, setSettingsClub] = useState("");
  const [settingsDesc, setSettingsDesc] = useState("");
  const [settingsAllowAdminDelegation, setSettingsAllowAdminDelegation] = useState(false);

  const viewerRole = detail?.viewer_group_role || "invited_golfer";
  const isOwner = viewerRole === "owner" || viewerRole === "operations";
  const isAdminOrOwner = isOwner || viewerRole === "admin";
  const currentMembership = detail?.members.find((m) => m.user_id === user?.id);
  const canManageAdmins =
    isOwner ||
    Boolean(
      viewerRole === "admin" &&
        detail?.allow_admins_manage_admins &&
        currentMembership?.can_manage_admins,
    );

  const loadGroups = useCallback(
    async (keepId?: string) => {
      setLoading(true);
      try {
        const list = await api.listGroups();
        setGroups(list);
        setSelectedId(keepId || list[0]?.id || null);
      } catch {
        pushToast("error", "Failed to load groups");
      } finally {
        setLoading(false);
      }
    },
    [pushToast],
  );

  const loadGroupBundle = useCallback(async (groupId: string) => {
    try {
      const [gDetail, anns, allTrips, mediaList, act] = await Promise.all([
        api.getGroup(groupId),
        api.listGroupAnnouncements(groupId).catch(() => []),
        api.listTrips().catch(() => []),
        api.listGroupMedia(groupId).catch(() => []),
        api.getGroupActivity(groupId).catch(() => []),
      ]);
      setDetail(gDetail);
      setAnnouncements(anns);
      const groupTrips = allTrips.filter((t) => t.group_id === groupId);
      setTrips(groupTrips);
      setMedia(mediaList);
      setActivity(act);

      setSettingsName(gDetail.name);
      setSettingsClub(gDetail.home_club || "");
      setSettingsDesc(gDetail.description || "");
      setSettingsAllowAdminDelegation(gDetail.allow_admins_manage_admins);
      if (groupTrips[0]) {
        setInvTripId((prev) => prev || groupTrips[0].id);
        const decs = await api.listTripDecisions(groupTrips[0].id).catch(() => []);
        setDecisions(decs);
      } else {
        setDecisions([]);
      }

      if (
        gDetail.viewer_group_role === "owner" ||
        gDetail.viewer_group_role === "admin" ||
        gDetail.viewer_group_role === "operations"
      ) {
        const invs = await api.listGroupInvitations(groupId).catch(() => []);
        setInvitations(invs);
      } else {
        setInvitations([]);
      }
    } catch {
      setDetail(null);
    }
  }, []);

  useEffect(() => {
    if (user) loadGroups();
  }, [user, loadGroups]);

  useEffect(() => {
    if (selectedId) loadGroupBundle(selectedId);
  }, [selectedId, loadGroupBundle]);

  const handleCreateGroup = async (e: FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      const created = await api.createGroup({
        name: newGroupName,
        home_club: newGroupClub || null,
        description: newGroupDesc || null,
      });
      pushToast("success", "Private group created", `You are the Group Leader / Owner of '${created.name}'.`);
      setCreateGroupOpen(false);
      setNewGroupName("");
      setNewGroupClub("");
      setNewGroupDesc("");
      await loadGroups(created.id);
    } catch (err) {
      pushToast("error", "Create failed", err instanceof ApiClientError ? err.message : undefined);
    } finally {
      setSubmitting(false);
    }
  };

  const handlePostAnnouncement = async (e: FormEvent) => {
    e.preventDefault();
    if (!detail) return;
    setSubmitting(true);
    try {
      await api.createGroupAnnouncement(detail.id, {
        title: annTitle,
        body: annBody,
        is_pinned: annPinned,
      });
      setAnnTitle("");
      setAnnBody("");
      setAnnPinned(false);
      pushToast("success", "Update posted");
      await loadGroupBundle(detail.id);
    } catch (err) {
      pushToast("error", "Post failed", err instanceof ApiClientError ? err.message : undefined);
    } finally {
      setSubmitting(false);
    }
  };

  const handleAddMember = async (e: FormEvent) => {
    e.preventDefault();
    if (!detail) return;
    setSubmitting(true);
    try {
      await api.addGroupMember(detail.id, {
        full_name: memberName,
        email: memberEmail,
        handicap_index: memberHcp ? Number(memberHcp) : null,
        group_role: "invited_golfer",
      });
      setAddMemberOpen(false);
      setMemberName("");
      setMemberEmail("");
      pushToast("success", "Member added");
      await loadGroups(detail.id);
      await loadGroupBundle(detail.id);
    } catch (err) {
      pushToast("error", "Add member failed", err instanceof ApiClientError ? err.message : undefined);
    } finally {
      setSubmitting(false);
    }
  };

  const handlePromoteAdmin = async (member: GroupMember) => {
    if (!detail) return;
    try {
      await api.promoteGroupAdmin(detail.id, member.id, false);
      pushToast("success", "Group Admin appointed", `${member.full_name} is now a Group Admin.`);
      await loadGroupBundle(detail.id);
    } catch (err) {
      pushToast("error", "Promotion blocked", err instanceof ApiClientError ? err.message : undefined);
    }
  };

  const handleDemoteAdmin = async (member: GroupMember) => {
    if (!detail) return;
    try {
      await api.demoteGroupAdmin(detail.id, member.id);
      pushToast("info", "Admin access removed", `${member.full_name} is now an Invited Golfer.`);
      await loadGroupBundle(detail.id);
    } catch (err) {
      pushToast("error", "Demotion blocked", err instanceof ApiClientError ? err.message : undefined);
    }
  };

  const handleRemoveMember = async () => {
    if (!detail || !confirmRemove) return;
    setSubmitting(true);
    try {
      await api.removeGroupMember(detail.id, confirmRemove.id);
      pushToast("info", "Member removed & access revoked");
      setConfirmRemove(null);
      await loadGroups(detail.id);
      await loadGroupBundle(detail.id);
    } catch (err) {
      pushToast("error", "Removal blocked", err instanceof ApiClientError ? err.message : undefined);
    } finally {
      setSubmitting(false);
    }
  };

  const openShareModal = (scope: "group" | "trip", tripId?: string) => {
    setInvScope(scope);
    if (tripId) setInvTripId(tripId);
    setGeneratedLink(null);
    setInvLabel(scope === "trip" ? "WhatsApp Trip Share Link" : "WhatsApp Group Invite Link");
    setInviteModalOpen(true);
  };

  const handleCreateInvitation = async (e: FormEvent) => {
    e.preventDefault();
    if (!detail) return;
    setSubmitting(true);
    try {
      const res = await api.createGroupInvitation(detail.id, {
        scope_type: invScope,
        trip_id: invScope === "trip" ? invTripId : null,
        invited_email: invEmail || null,
        label: invLabel || null,
        expires_in_hours: invExpiryHours ? Number(invExpiryHours) : 168,
        max_uses: invMaxUses ? Number(invMaxUses) : null,
      });
      const origin = typeof window !== "undefined" ? window.location.origin : "http://localhost:3000";
      setGeneratedLink({
        label: res.label,
        fullUrl: `${origin}${res.invite_path}`,
        expiresAt: res.expires_at,
      });
      pushToast("success", "Secure invitation link created");
      await loadGroupBundle(detail.id);
    } catch (err) {
      pushToast("error", "Invite creation failed", err instanceof ApiClientError ? err.message : undefined);
    } finally {
      setSubmitting(false);
    }
  };

  const handleRevokeInvite = async (inviteId: string) => {
    if (!detail) return;
    try {
      await api.revokeInvitation(inviteId);
      pushToast("info", "Invitation revoked", "Link can no longer be used.");
      await loadGroupBundle(detail.id);
    } catch (err) {
      pushToast("error", "Revoke failed", err instanceof ApiClientError ? err.message : undefined);
    }
  };

  const handleUploadMedia = async (e: FormEvent) => {
    e.preventDefault();
    if (!detail || !uploadFile) return;
    setSubmitting(true);
    try {
      const fd = new FormData();
      fd.append("file", uploadFile);
      fd.append("asset_kind", uploadKind);
      if (uploadTripId && (uploadKind === "trip_cover" || uploadKind === "trip_photo")) {
        fd.append("trip_id", uploadTripId);
      }
      if (uploadCaption) fd.append("caption", uploadCaption);
      await api.uploadGroupMedia(detail.id, fd);
      pushToast("success", "Image uploaded");
      setUploadModalOpen(false);
      setUploadFile(null);
      setUploadCaption("");
      await loadGroupBundle(detail.id);
    } catch (err) {
      pushToast("error", "Upload failed", err instanceof ApiClientError ? err.message : undefined);
    } finally {
      setSubmitting(false);
    }
  };

  const handleReplaceMedia = async (e: FormEvent) => {
    e.preventDefault();
    if (!detail || !replaceAsset) return;
    setSubmitting(true);
    try {
      if (replaceFile) {
        const fd = new FormData();
        fd.append("file", replaceFile);
        fd.append("caption", replaceCaption);
        await api.replaceMediaFile(replaceAsset.id, fd);
      } else {
        await api.updateMediaCaption(replaceAsset.id, replaceCaption);
      }
      pushToast("success", "Image updated");
      setReplaceAsset(null);
      setReplaceFile(null);
      await loadGroupBundle(detail.id);
    } catch (err) {
      pushToast("error", "Update failed", err instanceof ApiClientError ? err.message : undefined);
    } finally {
      setSubmitting(false);
    }
  };

  const handleDeleteMedia = async (assetId: string) => {
    if (!detail) return;
    try {
      await api.deleteMedia(assetId);
      pushToast("info", "Image deleted");
      setLightboxAsset(null);
      await loadGroupBundle(detail.id);
    } catch (err) {
      pushToast("error", "Delete failed", err instanceof ApiClientError ? err.message : undefined);
    }
  };

  const handleCreateTrip = async (e: FormEvent) => {
    e.preventDefault();
    if (!detail) return;
    setSubmitting(true);
    try {
      await api.createTrip({
        group_id: detail.id,
        title: tripTitle,
        target_budget_per_player: tripBudget ? Number(tripBudget) : null,
        proposed_dates_json: [tripDates],
      });
      setCreateTripOpen(false);
      setTripTitle("");
      pushToast("success", "Trip created under group");
      await loadGroupBundle(detail.id);
    } catch (err) {
      pushToast("error", "Trip creation failed", err instanceof ApiClientError ? err.message : undefined);
    } finally {
      setSubmitting(false);
    }
  };

  const handleSaveSettings = async (e: FormEvent) => {
    e.preventDefault();
    if (!detail) return;
    setSubmitting(true);
    try {
      await api.updateGroupSettings(detail.id, {
        name: settingsName,
        home_club: settingsClub || null,
        description: settingsDesc || null,
        allow_admins_manage_admins: settingsAllowAdminDelegation,
      });
      pushToast("success", "Group settings saved");
      await loadGroups(detail.id);
      await loadGroupBundle(detail.id);
    } catch (err) {
      pushToast("error", "Settings update failed", err instanceof ApiClientError ? err.message : undefined);
    } finally {
      setSubmitting(false);
    }
  };

  const filteredGroups = groups.filter((g) =>
    g.name.toLowerCase().includes(search.toLowerCase()),
  );
  const filteredMembers = (detail?.members || []).filter(
    (m) =>
      m.full_name.toLowerCase().includes(memberSearch.toLowerCase()) ||
      m.group_role.toLowerCase().includes(memberSearch.toLowerCase()),
  );
  const filteredMedia = media.filter((a) => {
    if (albumFilter === "all") return true;
    if (albumFilter === "group") return !a.trip_id;
    return a.trip_id === albumFilter;
  });

  const coverUrl = getAuthorizedMediaUrl(detail?.cover_image_url) || "/images/dest-pinehurst.png";
  const profileUrl = getAuthorizedMediaUrl(detail?.profile_image_url) || "/images/resort-clubhouse.png";

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <p className="text-[11px] font-semibold tracking-[0.18em] text-[#8A7344] uppercase">
            Private Golf Groups · Secure-Link Access Model
          </p>
          <h1 className="font-editorial text-3xl font-semibold text-[#132033]">
            Groups Hub
          </h1>
        </div>
        {!isGuest ? (
          <Button variant="primary" onClick={() => setCreateGroupOpen(true)}>
            <Plus className="h-4 w-4 text-[#B89652]" />
            Create Private Group
          </Button>
        ) : null}
      </div>

      {loading ? (
        <div className="h-56 animate-pulse rounded-2xl border border-[#E6DFD3] bg-[#FDFCF9]" />
      ) : groups.length === 0 ? (
        <EmptyState
          title="No private groups yet"
          description="Create a private golf group as Group Leader or open a secure invitation link shared by your leader."
          action={
            !isGuest ? (
              <Button variant="primary" onClick={() => setCreateGroupOpen(true)}>
                Create Private Group
              </Button>
            ) : undefined
          }
        />
      ) : (
        <div className="grid gap-6 lg:grid-cols-12">
          {/* Left Group Switcher */}
          <div className="space-y-3 lg:col-span-3">
            <div className="relative">
              <Search className="absolute top-2.5 left-3 h-4 w-4 text-[#526072]" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search my groups..."
                className="w-full rounded-lg border border-[#D8CEBE] bg-[#FDFCF9] py-2 pr-3 pl-9 text-xs"
              />
            </div>
            {filteredGroups.map((g) => {
              const active = g.id === selectedId;
              return (
                <button
                  key={g.id}
                  type="button"
                  onClick={() => {
                    setSelectedId(g.id);
                    setActiveTab("overview");
                  }}
                  className={`w-full rounded-xl border p-3.5 text-left transition-all ${
                    active
                      ? "border-[#B89652] bg-[#0B1628] text-[#FDFCF9] shadow-md"
                      : "border-[#E6DFD3] bg-[#FDFCF9] text-[#132033] hover:border-[#B89652]"
                  }`}
                >
                  <p className="font-editorial text-lg font-semibold">{g.name}</p>
                  <div className="mt-1.5 flex items-center justify-between text-[11px]">
                    <span className={active ? "text-[#CBD5E1]" : "text-[#526072]"}>
                      {g.member_count} members · {g.trip_count} trips
                    </span>
                    <Badge variant={active ? "gold" : "neutral"}>
                      {g.viewer_group_role || "member"}
                    </Badge>
                  </div>
                </button>
              );
            })}
          </div>

          {/* Right 7-Tab Group Workspace */}
          <div className="space-y-6 lg:col-span-9">
            {detail ? (
              <>
                {/* Cover + Profile Banner */}
                <section className="overflow-hidden rounded-2xl border border-[#1B3154] bg-[#0B1628] text-[#FDFCF9]">
                  <div className="relative h-44 sm:h-52">
                    <img
                      src={coverUrl}
                      alt={`${detail.name} cover`}
                      className="h-full w-full object-cover opacity-70"
                    />
                    <div className="absolute inset-0 bg-gradient-to-t from-[#0B1628] via-[#0B1628]/40 to-transparent" />
                    {isAdminOrOwner ? (
                      <button
                        type="button"
                        onClick={() => {
                          setUploadKind("group_cover");
                          setUploadModalOpen(true);
                        }}
                        className="absolute top-3 right-3 inline-flex items-center gap-1.5 rounded-lg border border-[#F7F4EE]/30 bg-[#0B1628]/80 px-3 py-1.5 text-xs font-medium text-[#FDFCF9] hover:border-[#B89652]"
                      >
                        <Camera className="h-3.5 w-3.5 text-[#B89652]" />
                        Upload Cover Image
                      </button>
                    ) : null}
                  </div>

                  <div className="relative -mt-10 px-6 pb-6">
                    <div className="flex flex-wrap items-end justify-between gap-4">
                      <div className="flex items-end gap-4">
                        <img
                          src={profileUrl}
                          alt={`${detail.name} emblem`}
                          className="h-18 w-18 rounded-xl border-2 border-[#B89652] object-cover shadow-lg"
                        />
                        <div>
                          <div className="flex flex-wrap items-center gap-2">
                            <Badge variant="gold">
                              {GROUP_ROLE_LABEL[viewerRole] || viewerRole}
                            </Badge>
                            <Badge variant="pine">{detail.member_count} Members</Badge>
                          </div>
                          <h2 className="font-editorial mt-1 text-2xl font-semibold sm:text-3xl">
                            {detail.name}
                          </h2>
                          <p className="text-xs text-[#CBD5E1]">
                            {detail.home_club || "Private Golf Society"} · Group Owner:{" "}
                            {detail.members.find((m) => m.group_role === "owner")?.full_name ||
                              detail.captain_name}
                          </p>
                        </div>
                      </div>

                      {/* Authorized Quick Actions (strictly hidden from ordinary golfers) */}
                      {isAdminOrOwner ? (
                        <div className="flex flex-wrap gap-2">
                          <Button
                            size="sm"
                            variant="gold"
                            onClick={() => openShareModal("group")}
                          >
                            <Link2 className="h-3.5 w-3.5" />
                            Invite Members
                          </Button>
                          <Button
                            size="sm"
                            variant="secondary"
                            onClick={() => {
                              setUploadKind("group_photo");
                              setUploadModalOpen(true);
                            }}
                          >
                            <ImagePlus className="h-3.5 w-3.5" />
                            Upload Photos
                          </Button>
                          <Button
                            size="sm"
                            variant="secondary"
                            onClick={() => setCreateTripOpen(true)}
                          >
                            <Plus className="h-3.5 w-3.5" />
                            Create Trip
                          </Button>
                        </div>
                      ) : null}
                    </div>
                  </div>
                </section>

                {/* Streamlined 5-Tab Navigation (Trips & Decisions live in Trip Lifecycle sidebar) */}
                <Tabs
                  activeTab={activeTab}
                  onChange={setActiveTab}
                  tabs={[
                    { id: "overview", label: "Overview" },
                    { id: "updates", label: "Updates", badge: announcements.length },
                    { id: "members", label: "Members", badge: detail.members.length },
                    { id: "photos", label: "Photos", badge: media.length },
                    ...(isAdminOrOwner ? [{ id: "settings", label: "Settings" }] : []),
                  ]}
                />

                {/* TAB 1: Overview */}
                {activeTab === "overview" ? (
                  <div className="grid gap-6 md:grid-cols-2">
                    <Card>
                      <CardHeader>
                        <CardTitle>About This Group</CardTitle>
                      </CardHeader>
                      <CardContent className="space-y-3 text-sm text-[#526072]">
                        <p>{detail.description || "Private golf travel group."}</p>
                        <div className="grid grid-cols-3 gap-3 rounded-xl border border-[#E6DFD3] bg-[#F7F4EE] p-3 text-center text-xs">
                          <div>
                            <p className="font-editorial text-2xl font-semibold text-[#132033]">
                              {detail.member_count}
                            </p>
                            <p>Members</p>
                          </div>
                          <div>
                            <p className="font-editorial text-2xl font-semibold text-[#132033]">
                              {trips.length}
                            </p>
                            <p>Trips</p>
                          </div>
                          <div>
                            <p className="font-editorial text-2xl font-semibold text-[#132033]">
                              {media.length}
                            </p>
                            <p>Photos</p>
                          </div>
                        </div>
                      </CardContent>
                    </Card>

                    <Card>
                      <CardHeader>
                        <CardTitle>Recent Activity</CardTitle>
                      </CardHeader>
                      <CardContent className="space-y-2 text-xs">
                        {activity.slice(0, 5).map((ev) => (
                          <div
                            key={ev.id}
                            className="rounded-lg border border-[#E6DFD3] bg-[#F7F4EE] px-3 py-2"
                          >
                            <span className="font-semibold text-[#132033]">{ev.actor_name}</span>{" "}
                            <span className="text-[#526072]">— {ev.summary}</span>
                          </div>
                        ))}
                      </CardContent>
                    </Card>
                  </div>
                ) : null}

                {/* TAB 2: Updates (Announcements) */}
                {activeTab === "updates" ? (
                  <div className="space-y-5">
                    {isAdminOrOwner ? (
                      <Card>
                        <CardHeader>
                          <CardTitle>Post Group Announcement</CardTitle>
                        </CardHeader>
                        <CardContent>
                          <form onSubmit={handlePostAnnouncement} className="space-y-3">
                            <input
                              type="text"
                              required
                              value={annTitle}
                              onChange={(e) => setAnnTitle(e.target.value)}
                              placeholder="Announcement title"
                              className="w-full rounded-lg border border-[#D8CEBE] bg-[#FDFCF9] px-3 py-2 text-sm"
                            />
                            <textarea
                              rows={2}
                              required
                              value={annBody}
                              onChange={(e) => setAnnBody(e.target.value)}
                              placeholder="Share itinerary notes, tee-time reminders, or deadlines..."
                              className="w-full rounded-lg border border-[#D8CEBE] bg-[#FDFCF9] px-3 py-2 text-sm"
                            />
                            <div className="flex items-center justify-between">
                              <label className="flex items-center gap-2 text-xs text-[#526072]">
                                <input
                                  type="checkbox"
                                  checked={annPinned}
                                  onChange={(e) => setAnnPinned(e.target.checked)}
                                />
                                Pin to top
                              </label>
                              <Button type="submit" size="sm" variant="primary" loading={submitting}>
                                <Megaphone className="h-3.5 w-3.5 text-[#B89652]" />
                                Publish Update
                              </Button>
                            </div>
                          </form>
                        </CardContent>
                      </Card>
                    ) : null}

                    <div className="space-y-3">
                      {announcements.length === 0 ? (
                        <EmptyState
                          title="No group updates yet"
                          description="Group Leaders and Group Admins can post updates and reminders here."
                        />
                      ) : (
                        announcements.map((a) => (
                          <Card key={a.id} className="p-5">
                            <div className="flex items-start justify-between gap-3">
                              <div>
                                <div className="flex items-center gap-2">
                                  {a.is_pinned ? (
                                    <Badge variant="gold">
                                      <Pin className="h-3 w-3" />
                                      Pinned
                                    </Badge>
                                  ) : null}
                                  <h3 className="font-editorial text-xl font-semibold text-[#132033]">
                                    {a.title}
                                  </h3>
                                </div>
                                <p className="mt-1.5 text-sm text-[#526072]">{a.body}</p>
                                <p className="mt-2 text-[11px] text-[#8A7344]">
                                  {a.author_name} · {new Date(a.created_at).toLocaleString()}
                                </p>
                              </div>
                              {isAdminOrOwner ? (
                                <button
                                  type="button"
                                  aria-label="Delete announcement"
                                  onClick={async () => {
                                    await api.deleteGroupAnnouncement(detail.id, a.id);
                                    await loadGroupBundle(detail.id);
                                  }}
                                  className="rounded p-1.5 text-[#991B1B] hover:bg-[#FEE2E2]"
                                >
                                  <Trash2 className="h-4 w-4" />
                                </button>
                              ) : null}
                            </div>
                          </Card>
                        ))
                      )}
                    </div>
                  </div>
                ) : null}

                {/* TAB 3: Trips */}
                {activeTab === "trips" ? (
                  <div className="space-y-4">
                    <div className="flex justify-end">
                      {isAdminOrOwner ? (
                        <Button size="sm" variant="primary" onClick={() => setCreateTripOpen(true)}>
                          <Plus className="h-3.5 w-3.5 text-[#B89652]" />
                          Create Trip
                        </Button>
                      ) : null}
                    </div>
                    <div className="grid gap-5 md:grid-cols-2">
                      {trips.map((t) => (
                        <Card key={t.id} className="overflow-hidden">
                          <img
                            src={getAuthorizedMediaUrl(t.cover_image_url) || "/images/hero-links.png"}
                            alt={t.title}
                            className="aspect-[16/9] w-full object-cover"
                          />
                          <CardContent className="space-y-3 pt-4">
                            <div className="flex items-center justify-between gap-2">
                              <h3 className="font-editorial text-xl font-semibold text-[#132033]">
                                {t.title}
                              </h3>
                              <Badge variant="navy">{t.status}</Badge>
                            </div>
                            <p className="text-xs text-[#526072]">
                              {t.destination || "Destination TBD"} · {t.confirmed_count}/
                              {t.participant_count} confirmed
                            </p>
                            <div className="flex flex-wrap gap-2 pt-1">
                              <Link
                                href="/app/decisions"
                                className="rounded-lg bg-[#0B1628] px-3 py-1.5 text-xs font-semibold text-[#FDFCF9]"
                              >
                                Decisions
                              </Link>
                              {isAdminOrOwner ? (
                                <Button
                                  size="sm"
                                  variant="gold"
                                  onClick={() => openShareModal("trip", t.id)}
                                >
                                  <Share2 className="h-3.5 w-3.5" />
                                  Share Trip
                                </Button>
                              ) : null}
                            </div>
                          </CardContent>
                        </Card>
                      ))}
                    </div>
                  </div>
                ) : null}

                {/* TAB 4: Members */}
                {activeTab === "members" ? (
                  <Card>
                    <CardHeader>
                      <div className="flex flex-wrap items-center justify-between gap-3">
                        <div>
                          <CardTitle>Members &amp; Group Roles</CardTitle>
                          <CardDescription>
                            Group Leader / Owner is protected from removal or demotion.
                          </CardDescription>
                        </div>
                        <div className="flex flex-wrap gap-2">
                          <input
                            type="text"
                            value={memberSearch}
                            onChange={(e) => setMemberSearch(e.target.value)}
                            placeholder="Filter members..."
                            className="rounded-lg border border-[#D8CEBE] bg-[#F7F4EE] px-3 py-1.5 text-xs"
                          />
                          {isAdminOrOwner ? (
                            <>
                              <Button
                                size="sm"
                                variant="secondary"
                                onClick={() => setAddMemberOpen(true)}
                              >
                                <UserPlus className="h-3.5 w-3.5" />
                                Add Member
                              </Button>
                              <Button
                                size="sm"
                                variant="gold"
                                onClick={() => openShareModal("group")}
                              >
                                <Link2 className="h-3.5 w-3.5" />
                                Invite Members
                              </Button>
                            </>
                          ) : null}
                        </div>
                      </div>
                    </CardHeader>
                    <CardContent className="divide-y divide-[#E6DFD3]">
                      {filteredMembers.map((m) => (
                        <div
                          key={m.id}
                          className="flex flex-wrap items-center justify-between gap-3 py-3 text-xs"
                        >
                          <div>
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="text-sm font-semibold text-[#132033]">
                                {m.full_name}
                              </span>
                              {m.is_owner ? (
                                <Badge variant="gold">
                                  <Crown className="h-3 w-3" />
                                  Group Leader / Owner
                                </Badge>
                              ) : m.group_role === "admin" ? (
                                <Badge variant="pine">
                                  <Shield className="h-3 w-3" />
                                  Group Admin
                                </Badge>
                              ) : (
                                <Badge variant="neutral">Invited Golfer</Badge>
                              )}
                            </div>
                            <p className="mt-0.5 text-[#526072]">
                              {m.email || "Email hidden"} · HCP {m.handicap_index ?? "N/A"}
                            </p>
                          </div>

                          {isAdminOrOwner && !m.is_owner ? (
                            <div className="flex flex-wrap items-center gap-2">
                              {canManageAdmins && m.group_role !== "admin" ? (
                                <Button
                                  size="sm"
                                  variant="secondary"
                                  onClick={() => handlePromoteAdmin(m)}
                                >
                                  <Shield className="h-3.5 w-3.5 text-[#234B3A]" />
                                  Make Group Admin
                                </Button>
                              ) : null}
                              {canManageAdmins && m.group_role === "admin" ? (
                                <Button
                                  size="sm"
                                  variant="secondary"
                                  onClick={() => handleDemoteAdmin(m)}
                                >
                                  <ShieldOff className="h-3.5 w-3.5 text-[#8A7344]" />
                                  Remove Admin Access
                                </Button>
                              ) : null}
                              {(m.group_role !== "admin" || canManageAdmins) ? (
                                <Button
                                  size="sm"
                                  variant="danger"
                                  onClick={() => setConfirmRemove(m)}
                                >
                                  Remove Member
                                </Button>
                              ) : null}
                            </div>
                          ) : m.is_owner ? (
                            <span className="text-[11px] font-medium text-[#8A7344]">
                              Protected Owner
                            </span>
                          ) : null}
                        </div>
                      ))}
                    </CardContent>
                  </Card>
                ) : null}

                {/* TAB 5: Photos (Group Gallery & Trip Albums) */}
                {activeTab === "photos" ? (
                  <div className="space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <select
                        aria-label="Filter photo album"
                        value={albumFilter}
                        onChange={(e) => setAlbumFilter(e.target.value)}
                        className="rounded-lg border border-[#D8CEBE] bg-[#FDFCF9] px-3 py-2 text-xs font-semibold"
                      >
                        <option value="all">All Group &amp; Trip Photos ({media.length})</option>
                        <option value="group">Group Gallery Only</option>
                        {trips.map((t) => (
                          <option key={t.id} value={t.id}>
                            Album: {t.title}
                          </option>
                        ))}
                      </select>

                      {isAdminOrOwner ? (
                        <div className="flex flex-wrap gap-2">
                          <Button
                            size="sm"
                            variant="secondary"
                            onClick={() => {
                              setUploadKind("group_profile");
                              setUploadModalOpen(true);
                            }}
                          >
                            Upload Profile Image
                          </Button>
                          <Button
                            size="sm"
                            variant="secondary"
                            onClick={() => {
                              setUploadKind("group_cover");
                              setUploadModalOpen(true);
                            }}
                          >
                            Upload Cover Image
                          </Button>
                          <Button
                            size="sm"
                            variant="primary"
                            onClick={() => {
                              setUploadKind("group_photo");
                              setUploadModalOpen(true);
                            }}
                          >
                            <Upload className="h-3.5 w-3.5 text-[#B89652]" />
                            Upload Photos
                          </Button>
                        </div>
                      ) : null}
                    </div>

                    {filteredMedia.length === 0 ? (
                      <EmptyState
                        title="No uploaded photos in this album yet"
                        description="Leaders and Group Admins can upload JPEG, PNG, or WebP photos (up to 5 MB) with captions."
                      />
                    ) : (
                      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                        {filteredMedia.map((asset) => {
                          const src = getAuthorizedMediaUrl(asset.url) || "";
                          return (
                            <Card key={asset.id} className="overflow-hidden">
                              <button
                                type="button"
                                onClick={() => setLightboxAsset(asset)}
                                className="block w-full text-left"
                              >
                                <img
                                  src={src}
                                  alt={asset.caption || asset.original_filename}
                                  className="aspect-[16/10] w-full object-cover"
                                />
                              </button>
                              <div className="p-3.5 text-xs">
                                <div className="flex items-center justify-between gap-2">
                                  <Badge variant="navy">{asset.asset_kind}</Badge>
                                  <span className="text-[11px] text-[#8A7344]">
                                    {(asset.file_size_bytes / 1024).toFixed(0)} KB
                                  </span>
                                </div>
                                <p className="mt-1.5 font-medium text-[#132033]">
                                  {asset.caption || asset.original_filename}
                                </p>
                                {isAdminOrOwner ? (
                                  <div className="mt-2.5 flex justify-end gap-2 border-t border-[#E6DFD3] pt-2">
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setReplaceAsset(asset);
                                        setReplaceCaption(asset.caption || "");
                                      }}
                                      className="font-semibold text-[#0B1628] hover:text-[#8A7344]"
                                    >
                                      Replace / Caption
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => handleDeleteMedia(asset.id)}
                                      className="font-semibold text-[#991B1B]"
                                    >
                                      Delete
                                    </button>
                                  </div>
                                ) : null}
                              </div>
                            </Card>
                          );
                        })}
                      </div>
                    )}
                  </div>
                ) : null}

                {/* TAB 6: Polls & Decisions */}
                {activeTab === "polls" ? (
                  <Card>
                    <CardHeader>
                      <div className="flex items-center justify-between">
                        <div>
                          <CardTitle>Group Polls &amp; Decisions</CardTitle>
                          <CardDescription>
                            Structured options, ranked voting, constraints, and immutable DecisionRecords.
                          </CardDescription>
                        </div>
                        <Link
                          href="/app/decisions"
                          className="inline-flex items-center gap-1.5 rounded-lg bg-[#0B1628] px-3.5 py-2 text-xs font-semibold text-[#FDFCF9]"
                        >
                          <Vote className="h-3.5 w-3.5 text-[#B89652]" />
                          Open Decide Workspace
                          <ArrowRight className="h-3.5 w-3.5" />
                        </Link>
                      </div>
                    </CardHeader>
                    <CardContent className="space-y-3 text-xs">
                      {decisions.length === 0 ? (
                        <p className="text-[#526072]">No open polls or decisions yet.</p>
                      ) : (
                        decisions.map((d) => (
                          <div
                            key={d.id}
                            className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#E6DFD3] bg-[#F7F4EE] p-4"
                          >
                            <div>
                              <p className="text-sm font-semibold text-[#132033]">{d.title}</p>
                              <p className="mt-0.5 text-[#526072]">
                                Method: {d.voting_method} · Option Set v{d.option_set_version} ·{" "}
                                {d.analysis.participation.responded_count}/
                                {d.analysis.participation.eligible_count} responded
                              </p>
                            </div>
                            <Badge variant={d.status === "finalized" ? "pine" : "gold"}>
                              {d.status.toUpperCase()}
                            </Badge>
                          </div>
                        ))
                      )}
                    </CardContent>
                  </Card>
                ) : null}

                {/* TAB 7: Settings & Secure Invitations (Owner / Admin Only) */}
                {activeTab === "settings" && isAdminOrOwner ? (
                  <div className="space-y-6">
                    {isOwner ? (
                      <Card>
                        <CardHeader>
                          <CardTitle>Owner Settings &amp; Delegation</CardTitle>
                          <CardDescription>
                            Only the Group Leader / Owner can modify ownership-protected permissions.
                          </CardDescription>
                        </CardHeader>
                        <CardContent>
                          <form onSubmit={handleSaveSettings} className="space-y-4">
                            <div className="grid gap-3 sm:grid-cols-2">
                              <div>
                                <label className="block text-xs font-semibold">Group Name</label>
                                <input
                                  type="text"
                                  required
                                  value={settingsName}
                                  onChange={(e) => setSettingsName(e.target.value)}
                                  className="mt-1 w-full rounded-lg border border-[#D8CEBE] px-3 py-2 text-sm"
                                />
                              </div>
                              <div>
                                <label className="block text-xs font-semibold">Home Club</label>
                                <input
                                  type="text"
                                  value={settingsClub}
                                  onChange={(e) => setSettingsClub(e.target.value)}
                                  className="mt-1 w-full rounded-lg border border-[#D8CEBE] px-3 py-2 text-sm"
                                />
                              </div>
                            </div>
                            <textarea
                              rows={2}
                              value={settingsDesc}
                              onChange={(e) => setSettingsDesc(e.target.value)}
                              className="w-full rounded-lg border border-[#D8CEBE] px-3 py-2 text-sm"
                            />
                            <label className="flex items-center gap-2.5 rounded-xl border border-[#DFCFA9] bg-[#F3ECDC]/60 p-3 text-xs text-[#6E5629]">
                              <input
                                type="checkbox"
                                checked={settingsAllowAdminDelegation}
                                onChange={(e) =>
                                  setSettingsAllowAdminDelegation(e.target.checked)
                                }
                                className="h-4 w-4 accent-[#0B1628]"
                              />
                              <span>
                                Allow explicitly delegated Group Admins to appoint or remove other
                                Group Admins (Owner always remains protected).
                              </span>
                            </label>
                            <div className="flex justify-end">
                              <Button type="submit" variant="primary" loading={submitting}>
                                Save Group Settings
                              </Button>
                            </div>
                          </form>
                        </CardContent>
                      </Card>
                    ) : null}

                    <Card>
                      <CardHeader>
                        <div className="flex items-center justify-between">
                          <div>
                            <CardTitle>Secure Invitation Links</CardTitle>
                            <CardDescription>
                              Opaque tokens only; revoke any active link immediately.
                            </CardDescription>
                          </div>
                          <Button size="sm" variant="gold" onClick={() => openShareModal("group")}>
                            <Plus className="h-3.5 w-3.5" />
                            New Secure Link
                          </Button>
                        </div>
                      </CardHeader>
                      <CardContent className="space-y-2.5 text-xs">
                        {invitations.length === 0 ? (
                          <p className="text-[#526072]">No secure links generated yet.</p>
                        ) : (
                          invitations.map((inv) => (
                            <div
                              key={inv.id}
                              className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#E6DFD3] bg-[#F7F4EE] p-3.5"
                            >
                              <div>
                                <div className="flex items-center gap-2">
                                  <span className="font-semibold text-[#132033]">
                                    {inv.label || `${inv.scope_type} link`}
                                  </span>
                                  <Badge
                                    variant={
                                      inv.status === "active"
                                        ? "pine"
                                        : inv.status === "revoked"
                                          ? "gold"
                                          : "neutral"
                                    }
                                  >
                                    {inv.status.toUpperCase()}
                                  </Badge>
                                  <Badge variant="navy">{inv.scope_type}</Badge>
                                </div>
                                <p className="mt-1 text-[#526072]">
                                  Token: <code>{inv.token_preview}</code> · Uses: {inv.use_count}
                                  {inv.max_uses ? `/${inv.max_uses}` : ""} · Expires:{" "}
                                  {inv.expires_at
                                    ? new Date(inv.expires_at).toLocaleDateString()
                                    : "Never"}
                                </p>
                              </div>
                              {inv.status === "active" ? (
                                <Button
                                  size="sm"
                                  variant="danger"
                                  onClick={() => handleRevokeInvite(inv.id)}
                                >
                                  Revoke Link
                                </Button>
                              ) : null}
                            </div>
                          ))
                        )}
                      </CardContent>
                    </Card>
                  </div>
                ) : null}
              </>
            ) : null}
          </div>
        </div>
      )}

      {/* Create Group Modal */}
      <Modal open={createGroupOpen} onClose={() => setCreateGroupOpen(false)} title="Create Private Group">
        <form onSubmit={handleCreateGroup} className="space-y-4">
          <input
            type="text"
            required
            value={newGroupName}
            onChange={(e) => setNewGroupName(e.target.value)}
            placeholder="Group Name *"
            className="w-full rounded-lg border border-[#D8CEBE] px-3 py-2 text-sm"
          />
          <input
            type="text"
            value={newGroupClub}
            onChange={(e) => setNewGroupClub(e.target.value)}
            placeholder="Home Club"
            className="w-full rounded-lg border border-[#D8CEBE] px-3 py-2 text-sm"
          />
          <textarea
            rows={2}
            value={newGroupDesc}
            onChange={(e) => setNewGroupDesc(e.target.value)}
            placeholder="Description"
            className="w-full rounded-lg border border-[#D8CEBE] px-3 py-2 text-sm"
          />
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setCreateGroupOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" variant="primary" loading={submitting}>
              Create Private Group
            </Button>
          </div>
        </form>
      </Modal>

      {/* Add Member Modal */}
      <Modal open={addMemberOpen} onClose={() => setAddMemberOpen(false)} title="Add Golfer to Group">
        <form onSubmit={handleAddMember} className="space-y-4">
          <input
            type="text"
            required
            value={memberName}
            onChange={(e) => setMemberName(e.target.value)}
            placeholder="Full Name *"
            className="w-full rounded-lg border border-[#D8CEBE] px-3 py-2 text-sm"
          />
          <input
            type="email"
            required
            value={memberEmail}
            onChange={(e) => setMemberEmail(e.target.value)}
            placeholder="Email *"
            className="w-full rounded-lg border border-[#D8CEBE] px-3 py-2 text-sm"
          />
          <input
            type="number"
            step="0.1"
            value={memberHcp}
            onChange={(e) => setMemberHcp(e.target.value)}
            placeholder="Handicap Index"
            className="w-full rounded-lg border border-[#D8CEBE] px-3 py-2 text-sm"
          />
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setAddMemberOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" variant="primary" loading={submitting}>
              Add as Invited Golfer
            </Button>
          </div>
        </form>
      </Modal>

      {/* Secure Invitation / Share Trip Modal */}
      <Modal
        open={inviteModalOpen}
        onClose={() => setInviteModalOpen(false)}
        title={invScope === "trip" ? "Share Trip via Secure Link" : "Create Secure Group Invitation"}
        subtitle="Generates an opaque, expiring, revocable link granting Invited Golfer access only."
      >
        {generatedLink ? (
          <div className="space-y-4 text-xs">
            <div className="rounded-xl border border-[#C5DAD0] bg-[#E8F0EC] p-4 text-[#234B3A]">
              <p className="flex items-center gap-1.5 font-semibold">
                <Check className="h-4 w-4" />
                Secure Link Ready ({generatedLink.label})
              </p>
              <code className="mt-2 block break-all rounded-lg bg-[#FDFCF9] p-2.5 text-[#0B1628]">
                {generatedLink.fullUrl}
              </code>
            </div>
            <div className="flex flex-wrap gap-2">
              <Button
                size="sm"
                variant="primary"
                onClick={() => {
                  navigator.clipboard?.writeText(generatedLink.fullUrl);
                  pushToast("success", "Link copied to clipboard");
                }}
              >
                <Copy className="h-3.5 w-3.5 text-[#B89652]" />
                Copy Secure Link
              </Button>
              <a
                href={`https://wa.me/?text=${encodeURIComponent(`You're invited to ${detail?.name} on SQUEEZ Golf Trips: ${generatedLink.fullUrl}`)}`}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#163326] px-3.5 py-2 text-xs font-semibold text-[#FDFCF9]"
              >
                Share on WhatsApp
              </a>
              <Link
                href={generatedLink.fullUrl.replace(/^https?:\/\/[^/]+/, "")}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[#D8CEBE] px-3.5 py-2 text-xs font-semibold text-[#132033]"
              >
                Preview Link →
              </Link>
            </div>
          </div>
        ) : (
          <form onSubmit={handleCreateInvitation} className="space-y-4">
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label className="block text-xs font-semibold">Scope</label>
                <select
                  value={invScope}
                  onChange={(e) => setInvScope(e.target.value as "group" | "trip")}
                  className="mt-1 w-full rounded-lg border border-[#D8CEBE] px-3 py-2 text-sm"
                >
                  <option value="group">Group Invitation</option>
                  <option value="trip" disabled={trips.length === 0}>
                    Specific Trip Share
                  </option>
                </select>
              </div>
              {invScope === "trip" ? (
                <div>
                  <label className="block text-xs font-semibold">Trip</label>
                  <select
                    value={invTripId}
                    onChange={(e) => setInvTripId(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-[#D8CEBE] px-3 py-2 text-sm"
                  >
                    {trips.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.title}
                      </option>
                    ))}
                  </select>
                </div>
              ) : null}
            </div>
            <input
              type="text"
              value={invLabel}
              onChange={(e) => setInvLabel(e.target.value)}
              placeholder="Label (e.g., WhatsApp Foursome Invite)"
              className="w-full rounded-lg border border-[#D8CEBE] px-3 py-2 text-sm"
            />
            <input
              type="email"
              value={invEmail}
              onChange={(e) => setInvEmail(e.target.value)}
              placeholder="Optional: Lock to specific golfer email"
              className="w-full rounded-lg border border-[#D8CEBE] px-3 py-2 text-sm"
            />
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold">Expires In (Hours)</label>
                <input
                  type="number"
                  min={1}
                  max={2160}
                  value={invExpiryHours}
                  onChange={(e) => setInvExpiryHours(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-[#D8CEBE] px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold">Max Uses (Optional)</label>
                <input
                  type="number"
                  min={1}
                  value={invMaxUses}
                  onChange={(e) => setInvMaxUses(e.target.value)}
                  placeholder="Unlimited"
                  className="mt-1 w-full rounded-lg border border-[#D8CEBE] px-3 py-2 text-sm"
                />
              </div>
            </div>
            <div className="flex justify-end gap-2">
              <Button variant="secondary" onClick={() => setInviteModalOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" variant="gold" loading={submitting}>
                Generate Secure Link
              </Button>
            </div>
          </form>
        )}
      </Modal>

      {/* Upload Image Modal */}
      <Modal
        open={uploadModalOpen}
        onClose={() => setUploadModalOpen(false)}
        title="Upload Group or Trip Image"
        subtitle="Accepted: JPEG, PNG, WebP · Max 5 MB · Enforced server-side."
      >
        <form onSubmit={handleUploadMedia} className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="block text-xs font-semibold">Image Purpose</label>
              <select
                value={uploadKind}
                onChange={(e) => setUploadKind(e.target.value as MediaAssetItem["asset_kind"])}
                className="mt-1 w-full rounded-lg border border-[#D8CEBE] px-3 py-2 text-sm"
              >
                <option value="group_cover">Group Cover Image</option>
                <option value="group_profile">Group Profile Image</option>
                <option value="group_photo">Group Photo Gallery</option>
                <option value="trip_cover" disabled={trips.length === 0}>
                  Trip Cover Image
                </option>
                <option value="trip_photo" disabled={trips.length === 0}>
                  Trip Album Photo
                </option>
              </select>
            </div>
            {uploadKind === "trip_cover" || uploadKind === "trip_photo" ? (
              <div>
                <label className="block text-xs font-semibold">Target Trip</label>
                <select
                  required
                  value={uploadTripId || trips[0]?.id || ""}
                  onChange={(e) => setUploadTripId(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-[#D8CEBE] px-3 py-2 text-sm"
                >
                  {trips.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.title}
                    </option>
                  ))}
                </select>
              </div>
            ) : null}
          </div>
          <input
            type="file"
            required
            accept="image/jpeg,image/png,image/webp"
            onChange={(e) => setUploadFile(e.target.files?.[0] || null)}
            className="w-full rounded-lg border border-[#D8CEBE] bg-[#F7F4EE] px-3 py-2 text-xs"
          />
          <input
            type="text"
            value={uploadCaption}
            onChange={(e) => setUploadCaption(e.target.value)}
            placeholder="Optional caption"
            className="w-full rounded-lg border border-[#D8CEBE] px-3 py-2 text-sm"
          />
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setUploadModalOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" variant="primary" loading={submitting}>
              Upload Image
            </Button>
          </div>
        </form>
      </Modal>

      {/* Replace / Edit Caption Modal */}
      <Modal
        open={replaceAsset !== null}
        onClose={() => setReplaceAsset(null)}
        title="Replace Image or Edit Caption"
      >
        <form onSubmit={handleReplaceMedia} className="space-y-4">
          <input
            type="text"
            value={replaceCaption}
            onChange={(e) => setReplaceCaption(e.target.value)}
            placeholder="Caption"
            className="w-full rounded-lg border border-[#D8CEBE] px-3 py-2 text-sm"
          />
          <div>
            <label className="block text-xs font-semibold">
              Optional Replacement File (JPEG/PNG/WebP, max 5 MB)
            </label>
            <input
              type="file"
              accept="image/jpeg,image/png,image/webp"
              onChange={(e) => setReplaceFile(e.target.files?.[0] || null)}
              className="mt-1 w-full rounded-lg border border-[#D8CEBE] bg-[#F7F4EE] px-3 py-2 text-xs"
            />
          </div>
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setReplaceAsset(null)}>
              Cancel
            </Button>
            <Button type="submit" variant="primary" loading={submitting}>
              Save Changes
            </Button>
          </div>
        </form>
      </Modal>

      {/* Photo Lightbox Modal */}
      <Modal
        open={lightboxAsset !== null}
        onClose={() => setLightboxAsset(null)}
        title={lightboxAsset?.caption || lightboxAsset?.original_filename || "Photo Preview"}
        subtitle={`Uploaded by ${lightboxAsset?.uploaded_by_name || ""}`}
        maxWidthClass="max-w-3xl"
      >
        {lightboxAsset ? (
          <img
            src={getAuthorizedMediaUrl(lightboxAsset.url) || ""}
            alt={lightboxAsset.caption || "Preview"}
            className="max-h-[70vh] w-full rounded-xl object-contain"
          />
        ) : null}
      </Modal>

      {/* Create Trip Modal */}
      <Modal open={createTripOpen} onClose={() => setCreateTripOpen(false)} title="Create Group Trip">
        <form onSubmit={handleCreateTrip} className="space-y-4">
          <input
            type="text"
            required
            value={tripTitle}
            onChange={(e) => setTripTitle(e.target.value)}
            placeholder="Trip Title *"
            className="w-full rounded-lg border border-[#D8CEBE] px-3 py-2 text-sm"
          />
          <div className="grid grid-cols-2 gap-3">
            <input
              type="text"
              value={tripDates}
              onChange={(e) => setTripDates(e.target.value)}
              placeholder="Proposed dates"
              className="rounded-lg border border-[#D8CEBE] px-3 py-2 text-sm"
            />
            <input
              type="number"
              value={tripBudget}
              onChange={(e) => setTripBudget(e.target.value)}
              placeholder="Est. budget ($)"
              className="rounded-lg border border-[#D8CEBE] px-3 py-2 text-sm"
            />
          </div>
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setCreateTripOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" variant="primary" loading={submitting}>
              Create Trip
            </Button>
          </div>
        </form>
      </Modal>

      {/* Remove Member Confirmation Modal */}
      <Modal
        open={confirmRemove !== null}
        onClose={() => setConfirmRemove(null)}
        title="Remove Member & Revoke Access"
      >
        <p className="text-sm text-[#526072]">
          Removing <strong>{confirmRemove?.full_name}</strong> immediately revokes their private
          group and photo access. This action is audited.
        </p>
        <div className="mt-5 flex justify-end gap-2">
          <Button variant="secondary" onClick={() => setConfirmRemove(null)}>
            Cancel
          </Button>
          <Button variant="danger" loading={submitting} onClick={handleRemoveMember}>
            <Users className="h-3.5 w-3.5" />
            Remove &amp; Revoke
          </Button>
        </div>
      </Modal>
    </div>
  );
}
