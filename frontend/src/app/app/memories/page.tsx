"use client";

import { useCallback, useEffect, useRef, useState, type ChangeEvent } from "react";
import {
  Archive,
  Award,
  Camera,
  CheckCircle2,
  Edit3,
  FileText,
  Image as ImageIcon,
  Lock,
  RefreshCw,
  Sparkles,
  Star,
  Trash2,
  Trophy,
  Upload,
  X,
} from "lucide-react";
import {
  api,
  ApiClientError,
  getAuthorizedMediaUrl,
  type MediaAssetItem,
  type TripSummary,
} from "@/lib/api";
import { useAuth } from "@/lib/auth-context";
import { useSelectedTrip } from "@/lib/trip-context";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/Card";
import { Modal } from "@/components/ui/Modal";
import { useToast } from "@/components/ui/ToastProvider";

interface QueuedUpload {
  localId: string;
  file: File;
  previewUrl: string;
  caption: string;
  error?: string;
}

const ALLOWED_TYPES = new Set(["image/jpeg", "image/png", "image/webp"]);
const MAX_BYTES = 5 * 1024 * 1024;

export default function MemoriesAndClosePage() {
  const { user, isGuest } = useAuth();
  const { selectedTrip, selectedTripId, activeGroupRole, refreshTrips } = useSelectedTrip();
  const { pushToast } = useToast();

  const isOwner =
    activeGroupRole === "owner" || user?.platform_role === "operations";
  const canManageRecaps =
    activeGroupRole === "owner" ||
    activeGroupRole === "admin" ||
    user?.platform_role === "operations";

  const [archiveData, setArchiveData] = useState<Awaited<
    ReturnType<typeof api.getTripArchive>
  > | null>(null);
  const [albumPhotos, setAlbumPhotos] = useState<MediaAssetItem[]>([]);
  const [canManagePhotos, setCanManagePhotos] = useState(false);
  const [cacheBust, setCacheBust] = useState(0);

  const [recapDraft, setRecapDraft] = useState<{
    title: string;
    body: string;
    approved: boolean;
    approvedBy?: string | null;
    approvedAt?: string | null;
    factCitations?: Array<{ fact_id: string; category: string; statement: string }>;
  } | null>(null);
  const [approvingRecap, setApprovingRecap] = useState(false);
  const [closing, setClosing] = useState(false);

  // Add Photos modal state
  const [uploadOpen, setUploadOpen] = useState(false);
  const [queued, setQueued] = useState<QueuedUpload[]>([]);
  const [setFirstAsCover, setSetFirstAsCover] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState({ done: 0, total: 0 });
  const [uploadErrors, setUploadErrors] = useState<string[]>([]);

  // Caption edit modal state
  const [editingPhoto, setEditingPhoto] = useState<MediaAssetItem | null>(null);
  const [captionDraft, setCaptionDraft] = useState("");

  // Replace photo hidden file input ref
  const replaceInputRef = useRef<HTMLInputElement | null>(null);
  const [replaceTargetId, setReplaceTargetId] = useState<string | null>(null);

  const loadTripArchiveAndAlbum = useCallback(async (trip: TripSummary) => {
    try {
      const [arch, mediaList, groupDetail] = await Promise.all([
        api.getTripArchive(trip.id),
        api.listGroupMedia(trip.group_id, trip.id).catch(() => []),
        api.getGroup(trip.group_id).catch(() => null),
      ]);
      setArchiveData(arch);
      setAlbumPhotos(mediaList);
      const gRole = groupDetail?.viewer_group_role;
      setCanManagePhotos(gRole === "owner" || gRole === "admin");
      if (arch.approved_recap) {
        setRecapDraft({
          title: arch.approved_recap.title,
          body: arch.approved_recap.body,
          approved: true,
          approvedBy: arch.approved_recap.approved_by,
          approvedAt: arch.approved_recap.approved_at,
        });
      } else {
        setRecapDraft(null);
      }
    } catch {
      setArchiveData(null);
      setAlbumPhotos([]);
      setCanManagePhotos(false);
      setRecapDraft(null);
    }
  }, []);

  useEffect(() => {
    if (!user || !selectedTrip) return;
    loadTripArchiveAndAlbum(selectedTrip);
  }, [user, selectedTrip, loadTripArchiveAndAlbum]);

  // Clean up object URLs when closing upload modal
  const resetUploadModal = () => {
    queued.forEach((q) => URL.revokeObjectURL(q.previewUrl));
    setQueued([]);
    setSetFirstAsCover(false);
    setUploadErrors([]);
    setUploadProgress({ done: 0, total: 0 });
    setUploadOpen(false);
  };

  const handleSelectFiles = (e: ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    if (files.length === 0) return;

    const nextItems: QueuedUpload[] = files.map((file) => {
      let error: string | undefined;
      if (!ALLOWED_TYPES.has(file.type)) {
        error = "Only JPEG, PNG, and WebP images are supported.";
      } else if (file.size > MAX_BYTES) {
        error = "File exceeds the 5 MB limit.";
      }
      return {
        localId: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        file,
        previewUrl: URL.createObjectURL(file),
        caption: file.name.replace(/\.[^/.]+$/, "").replace(/[-_]/g, " "),
        error,
      };
    });
    setQueued((prev) => [...prev, ...nextItems]);
    e.target.value = "";
  };

  const handleUploadAll = async () => {
    if (!selectedTrip) return;
    const validItems = queued.filter((q) => !q.error);
    if (validItems.length === 0) {
      setUploadErrors(["Select at least one valid JPEG, PNG, or WebP image under 5 MB."]);
      return;
    }

    setUploading(true);
    setUploadErrors([]);
    setUploadProgress({ done: 0, total: validItems.length });
    const errors: string[] = [];
    let successCount = 0;

    for (let i = 0; i < validItems.length; i++) {
      const item = validItems[i];
      const fd = new FormData();
      fd.append("file", item.file);
      fd.append("asset_kind", i === 0 && setFirstAsCover ? "trip_cover" : "trip_photo");
      fd.append("trip_id", selectedTrip.id);
      if (item.caption.trim()) fd.append("caption", item.caption.trim());

      try {
        await api.uploadGroupMedia(selectedTrip.group_id, fd);
        successCount += 1;
      } catch (err) {
        const msg = err instanceof ApiClientError ? err.message : "Upload failed";
        errors.push(`${item.file.name}: ${msg}`);
      }
      setUploadProgress({ done: i + 1, total: validItems.length });
    }

    setUploading(false);
    const refreshedTrips = await refreshTrips();
    const refreshedTrip = refreshedTrips.find((t) => t.id === selectedTrip.id) || selectedTrip;
    await loadTripArchiveAndAlbum(refreshedTrip);
    setCacheBust((v) => v + 1);

    if (errors.length > 0) {
      setUploadErrors(errors);
      pushToast(
        "error",
        `Uploaded ${successCount} of ${validItems.length} photo(s)`,
        "Some files failed validation.",
      );
    } else {
      pushToast(
        "success",
        `Added ${successCount} photo${successCount === 1 ? "" : "s"} to trip album`,
      );
      resetUploadModal();
    }
  };

  const handleSaveCaption = async () => {
    if (!editingPhoto || !selectedTrip) return;
    try {
      await api.updateMediaCaption(editingPhoto.id, captionDraft);
      pushToast("success", "Caption updated");
      setEditingPhoto(null);
      await loadTripArchiveAndAlbum(selectedTrip);
    } catch (err) {
      pushToast("error", "Caption update failed", err instanceof ApiClientError ? err.message : undefined);
    }
  };

  const handleSetCover = async (assetId: string) => {
    if (!selectedTrip) return;
    try {
      await api.setMediaAsTripCover(assetId, selectedTrip.id);
      pushToast("success", "Trip cover image updated");
      const refreshedTrips = await refreshTrips();
      const refreshedTrip = refreshedTrips.find((t) => t.id === selectedTrip.id) || selectedTrip;
      await loadTripArchiveAndAlbum(refreshedTrip);
    } catch (err) {
      pushToast("error", "Cover update failed", err instanceof ApiClientError ? err.message : undefined);
    }
  };

  const handleTriggerReplace = (assetId: string) => {
    setReplaceTargetId(assetId);
    replaceInputRef.current?.click();
  };

  const handleReplaceFileSelected = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file || !replaceTargetId || !selectedTrip) return;

    const fd = new FormData();
    fd.append("file", file);
    try {
      await api.replaceMediaFile(replaceTargetId, fd);
      pushToast("success", "Photo replaced safely");
      setCacheBust((v) => v + 1);
      await loadTripArchiveAndAlbum(selectedTrip);
    } catch (err) {
      pushToast("error", "Replace failed", err instanceof ApiClientError ? err.message : undefined);
    } finally {
      setReplaceTargetId(null);
    }
  };

  const handleDeletePhoto = async (photo: MediaAssetItem) => {
    if (!selectedTrip) return;
    if (
      typeof window !== "undefined" &&
      !window.confirm(`Delete "${photo.caption || photo.original_filename}" from this trip album?`)
    ) {
      return;
    }
    try {
      await api.deleteMedia(photo.id);
      pushToast("success", "Photo deleted from album");
      const refreshedTrips = await refreshTrips();
      const refreshedTrip = refreshedTrips.find((t) => t.id === selectedTrip.id) || selectedTrip;
      await loadTripArchiveAndAlbum(refreshedTrip);
    } catch (err) {
      pushToast("error", "Delete failed", err instanceof ApiClientError ? err.message : undefined);
    }
  };

  const handleCloseTrip = async () => {
    if (!selectedTrip) return;
    setClosing(true);
    try {
      await api.closeTrip(selectedTrip.id);
      pushToast("success", "Trip Closed & Archived", "Reconciled within tolerance.");
      const refreshed = await refreshTrips();
      const updatedTrip = refreshed.find((t) => t.id === selectedTrip.id) || selectedTrip;
      await loadTripArchiveAndAlbum(updatedTrip);
    } catch (err) {
      pushToast(
        "error",
        "Trip Closure Blocked",
        err instanceof ApiClientError ? err.message : undefined,
      );
    } finally {
      setClosing(false);
    }
  };

  const handleDraftRecap = async () => {
    if (!selectedTripId) return;
    try {
      const aiRes = await api.generateAIGroundedRecap(selectedTripId);
      setRecapDraft({
        title: aiRes.draft_title,
        body: aiRes.draft_body,
        approved: false,
        factCitations: aiRes.fact_citations,
      });
      pushToast(
        "info",
        "Grounded AI Recap Draft Ready",
        "Every result traces to stored facts. Review and approve before publishing.",
      );
    } catch (err) {
      // If AI is disabled, expired, or quota-exhausted, clearly report the guardrail error
      // rather than silently inventing a fake AI response.
      pushToast(
        "error",
        "AI Recap Unavailable",
        err instanceof ApiClientError ? err.message : "Could not generate grounded AI recap.",
      );
    }
  };

  const handleApproveRecap = async () => {
    if (!selectedTrip || !recapDraft) return;
    setApprovingRecap(true);
    try {
      const saved = await api.approveTripRecap(selectedTrip.id, {
        title: recapDraft.title,
        body: recapDraft.body,
        approved: true,
      });
      setRecapDraft({
        title: saved.title,
        body: saved.body,
        approved: true,
        approvedBy: saved.approved_by,
        approvedAt: saved.approved_at,
      });
      pushToast(
        "success",
        "Recap Approved & Persisted",
        `Published to archive by ${saved.approved_by}.`,
      );
      await loadTripArchiveAndAlbum(selectedTrip);
    } catch (err) {
      pushToast("error", "Approval failed", err instanceof ApiClientError ? err.message : undefined);
    } finally {
      setApprovingRecap(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <p className="text-[11px] font-semibold tracking-[0.18em] text-[#8A7344] uppercase">
            Step 4 · Close &amp; Remember (Owner Closure, Trip Albums &amp; Persisted Recaps)
          </p>
          <h1 className="font-editorial text-3xl font-semibold text-[#132033]">
            Close, Photos &amp; Memories {selectedTrip ? `— ${selectedTrip.title}` : ""}
          </h1>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          {isOwner && archiveData && !archiveData.trip.is_archived ? (
            <Button variant="forest" size="sm" loading={closing} onClick={handleCloseTrip}>
              <Archive className="h-3.5 w-3.5 text-[#B89652]" />
              Close &amp; Archive Trip
            </Button>
          ) : null}
        </div>
      </div>

      {/* Hidden replace file input */}
      <input
        ref={replaceInputRef}
        type="file"
        accept="image/jpeg,image/png,image/webp"
        onChange={handleReplaceFileSelected}
        className="hidden"
      />

      {archiveData ? (
        <>
          {/* Hero Summary */}
          <section className="relative overflow-hidden rounded-2xl border border-[#1B3154] bg-[#0B1628] p-6 text-[#F7F4EE]">
            {selectedTrip?.cover_image_url ? (
              <img
                src={
                  getAuthorizedMediaUrl(selectedTrip.cover_image_url) ||
                  selectedTrip.cover_image_url
                }
                alt={archiveData.trip.title}
                className="pointer-events-none absolute inset-0 h-full w-full object-cover opacity-25"
              />
            ) : null}
            <div className="relative flex flex-wrap items-center justify-between gap-3">
              <div>
                <div className="flex items-center gap-2">
                  <Badge variant={archiveData.trip.is_archived ? "pine" : "gold"}>
                    {archiveData.trip.is_archived
                      ? "Archived Tradition"
                      : archiveData.trip.status.toUpperCase()}
                  </Badge>
                  <Badge variant="navy">{archiveData.trip.destination || "Destination TBD"}</Badge>
                </div>
                <h2 className="font-editorial mt-2 text-3xl font-semibold text-[#FDFCF9]">
                  {archiveData.trip.title}
                </h2>
                {archiveData.trip.notes ? (
                  <p className="mt-1 text-xs text-[#CBD5E1]">{archiveData.trip.notes}</p>
                ) : null}
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {canManagePhotos ? (
                  <Button variant="gold" size="sm" onClick={() => setUploadOpen(true)}>
                    <Camera className="h-3.5 w-3.5" />
                    Add Photos
                  </Button>
                ) : null}
                {canManageRecaps ? (
                  <Button variant="secondary" size="sm" onClick={handleDraftRecap}>
                    <Sparkles className="h-3.5 w-3.5" />
                    Generate Recap Draft
                  </Button>
                ) : null}
              </div>
            </div>
          </section>

          {/* Trip-Specific Photo Album (Full Management for Owner & Delegated Admins) */}
          <Card>
            <CardHeader>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <CardTitle className="flex items-center gap-2">
                    <ImageIcon className="h-4 w-4 text-[#B89652]" />
                    Trip Photo Album — {archiveData.trip.title} ({albumPhotos.length})
                  </CardTitle>
                  <CardDescription>
                    {canManagePhotos
                      ? "Upload multiple photos with captions, choose the trip cover image, replace files, or remove photos."
                      : "Approved trip photographs preserved by your Group Leader and Delegated Admins."}
                  </CardDescription>
                </div>
                {canManagePhotos ? (
                  <Button variant="primary" size="sm" onClick={() => setUploadOpen(true)}>
                    <Upload className="h-3.5 w-3.5 text-[#B89652]" />
                    Add Photos
                  </Button>
                ) : (
                  <Badge variant="neutral">Read-Only Album (Leader/Admin Upload)</Badge>
                )}
              </div>
            </CardHeader>
            <CardContent>
              {albumPhotos.length === 0 ? (
                <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-[#D8CEBE] bg-[#F7F4EE] px-6 py-10 text-center">
                  <Camera className="h-8 w-8 text-[#8A7344]" />
                  <p className="mt-2 text-sm font-semibold text-[#132033]">
                    No photographs in this trip album yet
                  </p>
                  <p className="mt-1 text-xs text-[#526072]">
                    {canManagePhotos
                      ? "Click 'Add Photos' to upload one or multiple JPEG, PNG, or WebP images with captions."
                      : "Your Group Leader or Delegated Admin has not uploaded photos for this trip yet."}
                  </p>
                  {canManagePhotos ? (
                    <Button
                      variant="primary"
                      size="sm"
                      className="mt-4"
                      onClick={() => setUploadOpen(true)}
                    >
                      <Upload className="h-3.5 w-3.5 text-[#B89652]" />
                      Add Photos Now
                    </Button>
                  ) : null}
                </div>
              ) : (
                <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                  {albumPhotos.map((photo) => {
                    const isCover = selectedTrip?.cover_image_url === photo.url;
                    const srcBase = getAuthorizedMediaUrl(photo.url) || photo.url;
                    const src = `${srcBase}${srcBase.includes("?") ? "&" : "?"}v=${cacheBust}`;
                    return (
                      <figure
                        key={photo.id}
                        className={`overflow-hidden rounded-xl border bg-[#FDFCF9] transition-all ${
                          isCover ? "border-2 border-[#B89652] shadow-md" : "border-[#E6DFD3]"
                        }`}
                      >
                        <div className="relative aspect-[16/10] bg-[#0B1628]">
                          <img
                            src={src}
                            alt={photo.caption || photo.original_filename}
                            className="h-full w-full object-cover"
                          />
                          {isCover ? (
                            <span className="absolute top-2.5 left-2.5 inline-flex items-center gap-1 rounded-full bg-[#B89652] px-2.5 py-0.5 text-[10px] font-bold text-[#0B1628] uppercase">
                              <Star className="h-3 w-3" />
                              Trip Cover
                            </span>
                          ) : null}
                        </div>
                        <figcaption className="space-y-2.5 p-3.5 text-xs">
                          <div>
                            <p className="font-semibold text-[#132033]">
                              {photo.caption || photo.original_filename}
                            </p>
                            <p className="mt-0.5 text-[11px] text-[#8A7344]">
                              Uploaded by {photo.uploaded_by_name} ·{" "}
                              {(photo.file_size_bytes / 1024).toFixed(0)} KB
                            </p>
                          </div>

                          {canManagePhotos ? (
                            <div className="flex flex-wrap gap-1.5 border-t border-[#E6DFD3] pt-2.5">
                              {!isCover ? (
                                <button
                                  type="button"
                                  onClick={() => handleSetCover(photo.id)}
                                  className="inline-flex items-center gap-1 rounded-md border border-[#DFCFA9] bg-[#F3ECDC] px-2 py-1 text-[11px] font-semibold text-[#7A6234] hover:bg-[#eadcc0]"
                                >
                                  <Star className="h-3 w-3" />
                                  Set Cover
                                </button>
                              ) : null}
                              <button
                                type="button"
                                onClick={() => {
                                  setEditingPhoto(photo);
                                  setCaptionDraft(photo.caption || "");
                                }}
                                className="inline-flex items-center gap-1 rounded-md border border-[#D8CEBE] bg-[#F7F4EE] px-2 py-1 text-[11px] font-semibold text-[#132033] hover:border-[#B89652]"
                              >
                                <Edit3 className="h-3 w-3" />
                                Caption
                              </button>
                              <button
                                type="button"
                                onClick={() => handleTriggerReplace(photo.id)}
                                className="inline-flex items-center gap-1 rounded-md border border-[#D8CEBE] bg-[#F7F4EE] px-2 py-1 text-[11px] font-semibold text-[#132033] hover:border-[#B89652]"
                              >
                                <RefreshCw className="h-3 w-3" />
                                Replace
                              </button>
                              <button
                                type="button"
                                onClick={() => handleDeletePhoto(photo)}
                                className="inline-flex items-center gap-1 rounded-md border border-[#F2C6C6] bg-[#FDF2F2] px-2 py-1 text-[11px] font-semibold text-[#991B1B] hover:bg-[#fae2e2]"
                              >
                                <Trash2 className="h-3 w-3" />
                                Delete
                              </button>
                            </div>
                          ) : null}
                        </figcaption>
                      </figure>
                    );
                  })}
                </div>
              )}
            </CardContent>
          </Card>

          <div className="grid gap-6 lg:grid-cols-3">
            {/* Final Financial Reconciliation Summary */}
            <Card>
              <CardHeader>
                <CardTitle>Final Expense &amp; Closure</CardTitle>
                <CardDescription>
                  Trips cannot close while unexplained payment variance exceeds $1.00.
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-3 text-xs">
                {isGuest || !archiveData.reconciliation ? (
                  <div className="flex items-center gap-2 rounded-lg border border-[#E6DFD3] bg-[#F7F4EE] p-3 text-[#526072]">
                    <Lock className="h-4 w-4" />
                    <span>Financial closure totals redacted for Spectator role.</span>
                  </div>
                ) : (
                  <dl className="space-y-2 rounded-xl border border-[#E6DFD3] bg-[#F7F4EE] p-4">
                    <div className="flex justify-between">
                      <dt className="text-[#526072]">Committed Vendor Costs</dt>
                      <dd className="font-semibold">
                        ${archiveData.reconciliation.total_committed_cost.toLocaleString()}
                      </dd>
                    </div>
                    <div className="flex justify-between">
                      <dt className="text-[#526072]">Confirmed Collected</dt>
                      <dd className="font-semibold text-[#234B3A]">
                        ${archiveData.reconciliation.total_confirmed_paid.toLocaleString()}
                      </dd>
                    </div>
                    <div className="flex justify-between">
                      <dt className="text-[#526072]">Refunds &amp; Waivers</dt>
                      <dd className="font-semibold">
                        ${archiveData.reconciliation.total_refunded_or_waived.toLocaleString()}
                      </dd>
                    </div>
                    <div className="flex justify-between border-t border-[#E6DFD3] pt-2">
                      <dt className="font-semibold">Variance</dt>
                      <dd className="font-bold text-[#0B1628]">
                        ${archiveData.reconciliation.variance_amount.toFixed(2)} (
                        {archiveData.reconciliation.within_tolerance ? "OK" : "Blocked"})
                      </dd>
                    </div>
                  </dl>
                )}
              </CardContent>
            </Card>

            {/* Trip-Aware Results & Archive Summary (No Fabricated Results on Active Trips) */}
            <Card className="lg:col-span-2">
              <CardHeader>
                <div className="flex items-center gap-2 text-[#8A7344]">
                  <Trophy className="h-4 w-4" />
                  <span className="text-xs font-semibold tracking-wider uppercase">
                    {archiveData.results_summary.is_finalized
                      ? "Archived Trip Results & Outcomes"
                      : "Active Trip — Results In Progress"}
                  </span>
                </div>
                <CardTitle className="mt-1">
                  {archiveData.results_summary.is_finalized
                    ? `${archiveData.trip.title} — Official Archive`
                    : `${archiveData.trip.title} — Not Yet Finalized`}
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-4 text-xs">
                {archiveData.results_summary.is_finalized ? (
                  <>
                    <div className="grid gap-3 sm:grid-cols-2">
                      <div className="rounded-xl border border-[#DFCFA9] bg-[#F3ECDC]/60 p-4">
                        <Award className="h-5 w-5 text-[#8A7344]" />
                        <p className="mt-2 font-semibold text-[#132033]">Finalized Host Destination</p>
                        <p className="font-editorial text-lg font-semibold text-[#0B1628]">
                          {archiveData.trip.destination || "Recorded in Archive"}
                        </p>
                        <p className="mt-1 text-[#526072]">
                          Closed:{" "}
                          {archiveData.trip.closed_at
                            ? new Date(archiveData.trip.closed_at).toLocaleDateString()
                            : "Archived"}
                        </p>
                      </div>
                      <div className="rounded-xl border border-[#E6DFD3] bg-[#F7F4EE] p-4">
                        <Award className="h-5 w-5 text-[#234B3A]" />
                        <p className="mt-2 font-semibold text-[#132033]">Decision Record &amp; Notes</p>
                        <p className="mt-1 text-[#526072]">
                          {archiveData.decision_records[0]?.organizer_rationale ||
                            archiveData.results_summary.status_note}
                        </p>
                      </div>
                    </div>
                    {archiveData.results_summary.recorded_leaders.length > 0 ? (
                      <div className="grid gap-3 sm:grid-cols-3">
                        {archiveData.results_summary.recorded_leaders.map((ldr, idx) => (
                          <div
                            key={ldr.player_name}
                            className="rounded-xl border border-[#E6DFD3] bg-[#FDFCF9] p-3.5"
                          >
                            <p className="text-[11px] font-semibold text-[#8A7344]">#{idx + 1} Recorded Leader</p>
                            <p className="font-editorial text-lg font-semibold text-[#132033]">
                              {ldr.player_name}
                            </p>
                            <p className="text-[#526072]">
                              {ldr.gross_strokes} gross ({ldr.holes_recorded} holes logged)
                            </p>
                          </div>
                        ))}
                      </div>
                    ) : (
                      <p className="rounded-lg border border-[#E6DFD3] bg-[#F7F4EE] p-3 text-[#526072]">
                        {archiveData.results_summary.status_note}
                      </p>
                    )}
                  </>
                ) : (
                  <div className="rounded-xl border border-[#DFCFA9] bg-[#F3ECDC]/50 p-4 text-[#6E5629]">
                    <p className="font-semibold text-[#132033]">
                      Current Lifecycle Status: {archiveData.trip.status.toUpperCase()}
                    </p>
                    <p className="mt-1.5 leading-relaxed">
                      {archiveData.results_summary.status_note}
                    </p>
                    <p className="mt-2 text-[11px] text-[#526072]">
                      Recorded score events so far:{" "}
                      <strong>{archiveData.results_summary.recorded_score_events_count}</strong> ·
                      Finalized decisions: <strong>{archiveData.decision_records.length}</strong>
                    </p>
                  </div>
                )}
              </CardContent>
            </Card>
          </div>

          {/* Grounded Recap Draft (MEM-002 / BR-15) */}
          {recapDraft ? (
            <Card className="border-2 border-[#B89652]">
              <CardHeader>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <FileText className="h-4 w-4 text-[#8A7344]" />
                    <CardTitle>{recapDraft.title}</CardTitle>
                  </div>
                  <Badge variant={recapDraft.approved ? "pine" : "gold"}>
                    {recapDraft.approved
                      ? `Approved & Persisted${recapDraft.approvedBy ? ` by ${recapDraft.approvedBy}` : ""}`
                      : "Draft — Needs Owner or Admin Approval"}
                  </Badge>
                </div>
              </CardHeader>
              <CardContent className="space-y-4">
                <textarea
                  rows={6}
                  readOnly={!canManageRecaps}
                  value={recapDraft.body}
                  onChange={(e) =>
                    setRecapDraft((prev) =>
                      prev ? { ...prev, body: e.target.value, approved: false } : prev,
                    )
                  }
                  className="w-full rounded-xl border border-[#D8CEBE] bg-[#F7F4EE] p-4 text-xs leading-relaxed"
                />
                {recapDraft.factCitations && recapDraft.factCitations.length > 0 ? (
                  <div className="rounded-xl border border-[#DFCFA9] bg-[#F3ECDC]/50 p-3.5 text-xs">
                    <p className="font-semibold text-[#0B1628]">
                      Verified Stored Fact Citations ({recapDraft.factCitations.length})
                    </p>
                    <ul className="mt-1.5 space-y-1 text-[#526072]">
                      {recapDraft.factCitations.map((fc) => (
                        <li key={fc.fact_id}>
                          <span className="font-semibold text-[#234B3A] uppercase">
                            [{fc.category}]
                          </span>{" "}
                          {fc.statement}
                        </li>
                      ))}
                    </ul>
                  </div>
                ) : null}
                {canManageRecaps ? (
                  <div className="flex justify-end">
                    <Button
                      variant="forest"
                      size="sm"
                      loading={approvingRecap}
                      onClick={handleApproveRecap}
                    >
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      {recapDraft.approved ? "Save Updated Recap" : "Approve Recap for Archive"}
                    </Button>
                  </div>
                ) : null}
              </CardContent>
            </Card>
          ) : null}

          {/* Trip Audit Timeline */}
          <Card>
            <CardHeader>
              <CardTitle>Trip Audit Timeline</CardTitle>
              <CardDescription>
                Immutable record of decisions, allocations, photo uploads, and closure.
              </CardDescription>
            </CardHeader>
            <CardContent className="max-h-72 space-y-2.5 overflow-y-auto text-xs">
              {isGuest ? (
                <p className="text-[#526072]">Audit timeline hidden for Spectator role.</p>
              ) : archiveData.timeline.length === 0 ? (
                <p className="text-[#526072]">No timeline events recorded yet.</p>
              ) : (
                archiveData.timeline.map((ev) => (
                  <div
                    key={ev.id}
                    className="rounded-lg border border-[#E6DFD3] bg-[#F7F4EE] p-3"
                  >
                    <p className="font-semibold text-[#132033]">{ev.summary}</p>
                    <p className="mt-1 text-[11px] text-[#8A7344]">
                      {ev.actor_name} · {new Date(ev.created_at).toLocaleString()}
                    </p>
                  </div>
                ))
              )}
            </CardContent>
          </Card>
        </>
      ) : null}

      {/* Modal: Multi-Photo Upload with Previews, Captions & Progress */}
      <Modal
        open={uploadOpen}
        onClose={() => !uploading && resetUploadModal()}
        title={`Add Photos — ${selectedTrip?.title || "Trip Album"}`}
      >
        <div className="space-y-4 text-xs">
          <label className="flex cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed border-[#B89652]/70 bg-[#F7F4EE] px-4 py-6 text-center transition-colors hover:bg-[#F3ECDC]/60">
            <Upload className="h-6 w-6 text-[#8A7344]" />
            <span className="mt-2 font-semibold text-[#132033]">
              Click to select one or multiple photographs
            </span>
            <span className="mt-0.5 text-[11px] text-[#526072]">
              JPEG, PNG, or WebP · Max 5 MB per image · Preview &amp; caption before saving
            </span>
            <input
              type="file"
              multiple
              accept="image/jpeg,image/png,image/webp"
              onChange={handleSelectFiles}
              disabled={uploading}
              className="hidden"
            />
          </label>

          {queued.length > 0 ? (
            <div className="space-y-3">
              <label className="flex items-center gap-2 font-medium text-[#132033]">
                <input
                  type="checkbox"
                  checked={setFirstAsCover}
                  onChange={(e) => setSetFirstAsCover(e.target.checked)}
                  disabled={uploading}
                  className="rounded border-[#D8CEBE]"
                />
                Set the first photo as this trip&apos;s cover image
              </label>

              <div className="max-h-72 space-y-2.5 overflow-y-auto pr-1">
                {queued.map((item) => (
                  <div
                    key={item.localId}
                    className={`flex items-start gap-3 rounded-xl border p-2.5 ${
                      item.error
                        ? "border-[#F2C6C6] bg-[#FDF2F2]"
                        : "border-[#E6DFD3] bg-[#FDFCF9]"
                    }`}
                  >
                    <img
                      src={item.previewUrl}
                      alt={item.file.name}
                      className="h-16 w-20 shrink-0 rounded-lg object-cover"
                    />
                    <div className="min-w-0 flex-1 space-y-1.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="truncate font-semibold text-[#132033]">
                          {item.file.name}
                        </span>
                        <span className="shrink-0 text-[10px] text-[#526072]">
                          {(item.file.size / 1024).toFixed(0)} KB
                        </span>
                      </div>
                      {item.error ? (
                        <p className="font-medium text-[#991B1B]">{item.error}</p>
                      ) : (
                        <input
                          type="text"
                          value={item.caption}
                          disabled={uploading}
                          onChange={(e) =>
                            setQueued((prev) =>
                              prev.map((q) =>
                                q.localId === item.localId
                                  ? { ...q, caption: e.target.value }
                                  : q,
                              ),
                            )
                          }
                          placeholder="Add a caption..."
                          className="w-full rounded-lg border border-[#D8CEBE] bg-[#F7F4EE] px-2.5 py-1.5 text-xs"
                        />
                      )}
                    </div>
                    <button
                      type="button"
                      disabled={uploading}
                      onClick={() => {
                        URL.revokeObjectURL(item.previewUrl);
                        setQueued((prev) => prev.filter((q) => q.localId !== item.localId));
                      }}
                      aria-label="Remove photo from queue"
                      className="rounded-md p-1 text-[#526072] hover:bg-[#F7F4EE] hover:text-[#991B1B]"
                    >
                      <X className="h-4 w-4" />
                    </button>
                  </div>
                ))}
              </div>
            </div>
          ) : null}

          {uploading ? (
            <div className="space-y-1.5">
              <div className="flex justify-between text-[11px] font-semibold text-[#132033]">
                <span>Uploading photos...</span>
                <span>
                  {uploadProgress.done} / {uploadProgress.total}
                </span>
              </div>
              <div className="h-2 w-full overflow-hidden rounded-full bg-[#E6DFD3]">
                <div
                  className="h-full bg-[#B89652] transition-all"
                  style={{
                    width: `${
                      uploadProgress.total > 0
                        ? Math.round((uploadProgress.done / uploadProgress.total) * 100)
                        : 0
                    }%`,
                  }}
                />
              </div>
            </div>
          ) : null}

          {uploadErrors.length > 0 ? (
            <div className="rounded-xl border border-[#F2C6C6] bg-[#FDF2F2] p-3 text-[#991B1B]">
              <p className="font-semibold">Upload issues:</p>
              <ul className="mt-1 list-disc pl-4">
                {uploadErrors.map((err, i) => (
                  <li key={i}>{err}</li>
                ))}
              </ul>
            </div>
          ) : null}

          <div className="flex justify-end gap-2">
            <Button variant="secondary" disabled={uploading} onClick={resetUploadModal}>
              Cancel
            </Button>
            <Button
              variant="primary"
              loading={uploading}
              disabled={queued.filter((q) => !q.error).length === 0}
              onClick={handleUploadAll}
            >
              Upload {queued.filter((q) => !q.error).length || ""} Photo
              {queued.filter((q) => !q.error).length === 1 ? "" : "s"}
            </Button>
          </div>
        </div>
      </Modal>

      {/* Modal: Edit Caption */}
      <Modal
        open={Boolean(editingPhoto)}
        onClose={() => setEditingPhoto(null)}
        title="Edit Photo Caption"
      >
        <div className="space-y-4">
          <input
            type="text"
            value={captionDraft}
            onChange={(e) => setCaptionDraft(e.target.value)}
            placeholder="Describe this trip memory..."
            className="w-full rounded-lg border border-[#D8CEBE] bg-[#FDFCF9] px-3 py-2 text-sm"
          />
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setEditingPhoto(null)}>
              Cancel
            </Button>
            <Button variant="primary" onClick={handleSaveCaption}>
              Save Caption
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
