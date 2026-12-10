"use client";

import { use, useEffect, useState, type FormEvent } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  Calendar,
  CheckCircle2,
  Compass,
  DollarSign,
  Flag,
  Hotel,
  MapPin,
  Megaphone,
  Receipt,
  ShieldCheck,
  Vote,
} from "lucide-react";
import {
  api,
  ApiClientError,
  getAuthorizedMediaUrl,
  setStoredSession,
  type InvitationPreviewPayload,
} from "@/lib/api";
import { useAuth } from "@/lib/auth-context";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/Card";
import { useToast } from "@/components/ui/ToastProvider";

export default function SecureInviteParticipantPage({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  const { token } = use(params);
  const { refreshUser } = useAuth();
  const { pushToast } = useToast();

  const [preview, setPreview] = useState<InvitationPreviewPayload | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  // Identity verification form
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [handicap, setHandicap] = useState("12.0");
  const [verifying, setVerifying] = useState(false);

  // Verified state (unlocks RSVP & voting)
  const [verifiedInfo, setVerifiedInfo] = useState<{
    tripId: string | null;
    participantId: string | null;
    groupRole: string;
    rsvpStatus: string;
  } | null>(null);

  useEffect(() => {
    let active = true;
    setLoading(true);
    api
      .previewInvitation(token)
      .then((data) => {
        if (!active) return;
        setPreview(data);
        if (data.invited_name_hint) setFullName(data.invited_name_hint);
      })
      .catch((err) => {
        if (!active) return;
        setErrorMsg(
          err instanceof ApiClientError
            ? err.message
            : "This secure invitation link is invalid, expired, or revoked.",
        );
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [token]);

  const handleVerify = async (e: FormEvent) => {
    e.preventDefault();
    setVerifying(true);
    try {
      const res = await api.verifyInvitation(token, {
        email,
        full_name: fullName,
        handicap_index: handicap ? Number(handicap) : null,
      });
      setStoredSession(res.auth.access_token, false);
      await refreshUser();
      setVerifiedInfo({
        tripId: res.trip_id,
        participantId: res.participant_id,
        groupRole: res.group_role,
        rsvpStatus: "viewed",
      });
      pushToast(
        "success",
        "Identity verified",
        "You can now RSVP, cast votes, and view your personal obligations.",
      );
    } catch (err) {
      pushToast(
        "error",
        "Verification failed",
        err instanceof ApiClientError ? err.message : "Could not verify identity.",
      );
    } finally {
      setVerifying(false);
    }
  };

  const handleRsvp = async (nextStatus: string) => {
    if (!verifiedInfo?.tripId || !verifiedInfo?.participantId) return;
    try {
      await api.updateTripParticipant(verifiedInfo.tripId, verifiedInfo.participantId, {
        rsvp_status: nextStatus,
      });
      setVerifiedInfo((prev) => (prev ? { ...prev, rsvpStatus: nextStatus } : prev));
      pushToast("success", "RSVP saved", `Your response is now '${nextStatus}'.`);
    } catch (err) {
      pushToast("error", "RSVP failed", err instanceof ApiClientError ? err.message : undefined);
    }
  };

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#F7F4EE]">
        <p className="text-sm text-[#526072]">Verifying secure invitation link...</p>
      </div>
    );
  }

  if (errorMsg || !preview) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#F7F4EE] px-4">
        <Card className="max-w-md p-8 text-center">
          <AlertTriangle className="mx-auto h-10 w-10 text-[#991B1B]" />
          <h1 className="font-editorial mt-4 text-3xl font-semibold text-[#132033]">
            Invitation Unavailable
          </h1>
          <p className="mt-2 text-sm text-[#526072]">{errorMsg}</p>
          <p className="mt-2 text-xs text-[#8A7344]">
            Ask your Group Leader or Group Admin to share a fresh secure link.
          </p>
          <Link
            href="/"
            className="mt-6 inline-block rounded-lg bg-[#0B1628] px-4 py-2 text-xs font-semibold text-[#FDFCF9]"
          >
            Return to SQUEEZ Home
          </Link>
        </Card>
      </div>
    );
  }

  const heroImage =
    getAuthorizedMediaUrl(preview.trip?.cover_image_url || preview.group.cover_image_url, token) ||
    "/images/hero-links.png";

  return (
    <div className="min-h-screen bg-[#F7F4EE] text-[#132033]">
      {/* Minimal Luxury Header (no full admin dashboard required) */}
      <header className="border-b border-[#1B3154] bg-[#0B1628] text-[#FDFCF9]">
        <div className="mx-auto flex h-16 max-w-5xl items-center justify-between px-4 sm:px-6">
          <Link href="/" className="flex items-center gap-2.5">
            <span className="flex h-8 w-8 items-center justify-center rounded-md border border-[#B89652]/60 bg-[#11223D] text-[#B89652]">
              <Compass className="h-4 w-4" />
            </span>
            <span className="font-editorial text-lg font-semibold tracking-wider">
              SQUEEZ Golf Trips
            </span>
          </Link>
          <Badge variant="gold">Secure Invited Golfer Access</Badge>
        </div>
      </header>

      <main className="mx-auto max-w-5xl space-y-7 px-4 py-8 sm:px-6">
        {/* Hero Trip / Group Banner */}
        <section className="overflow-hidden rounded-2xl border border-[#1B3154] bg-[#0B1628] text-[#FDFCF9]">
          <div className="relative h-56 sm:h-68">
            <img
              src={heroImage}
              alt={preview.trip?.title || preview.group.name}
              className="h-full w-full object-cover opacity-65"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-[#0B1628] via-[#0B1628]/40 to-transparent" />
            <div className="absolute right-6 bottom-5 left-6">
              <div className="flex flex-wrap items-center gap-2">
                <Badge variant="gold">{preview.group.name}</Badge>
                {preview.trip ? <Badge variant="pine">{preview.trip.status.toUpperCase()}</Badge> : null}
              </div>
              <h1 className="font-editorial mt-2 text-3xl font-semibold sm:text-4xl">
                {preview.trip ? preview.trip.title : preview.group.name}
              </h1>
              <p className="mt-1 text-xs text-[#CBD5E1]">
                Hosted by Captain {preview.group.captain_name}
                {preview.expires_at
                  ? ` · Link valid until ${new Date(preview.expires_at).toLocaleDateString()}`
                  : ""}
              </p>
            </div>
          </div>
        </section>

        {/* Identity Verification Gate OR Unlocked Actions */}
        {!verifiedInfo ? (
          <Card className="border-2 border-[#B89652]">
            <CardHeader>
              <div className="flex items-center gap-2 text-[#8A7344]">
                <ShieldCheck className="h-4 w-4" />
                <span className="text-xs font-semibold tracking-wider uppercase">
                  Identity Verification Required for RSVP &amp; Voting
                </span>
              </div>
              <CardTitle className="mt-1">Verify Your Golfer Identity</CardTitle>
              <CardDescription>
                Preview trip details below freely. Confirm your name and email to unlock RSVP,
                structured voting, and your personal obligations—no admin setup required.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <form onSubmit={handleVerify} className="grid gap-3 sm:grid-cols-4">
                <input
                  type="text"
                  required
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder="Your Full Name *"
                  className="rounded-lg border border-[#D8CEBE] bg-[#FDFCF9] px-3 py-2 text-sm"
                />
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder={preview.email_locked ? "Invited Email *" : "Your Email *"}
                  className="rounded-lg border border-[#D8CEBE] bg-[#FDFCF9] px-3 py-2 text-sm"
                />
                <input
                  type="number"
                  step="0.1"
                  value={handicap}
                  onChange={(e) => setHandicap(e.target.value)}
                  placeholder="Handicap (Optional)"
                  className="rounded-lg border border-[#D8CEBE] bg-[#FDFCF9] px-3 py-2 text-sm"
                />
                <Button type="submit" variant="gold" loading={verifying}>
                  Verify &amp; Unlock Actions
                </Button>
              </form>
            </CardContent>
          </Card>
        ) : (
          <Card className="border-2 border-[#234B3A] bg-[#E8F0EC]/40">
            <CardHeader>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2 text-[#234B3A]">
                  <CheckCircle2 className="h-5 w-5" />
                  <CardTitle>Verified as Invited Golfer</CardTitle>
                </div>
                <Badge variant="pine">RSVP: {verifiedInfo.rsvpStatus.toUpperCase()}</Badge>
              </div>
            </CardHeader>
            <CardContent className="flex flex-wrap items-center justify-between gap-4">
              {verifiedInfo.tripId && verifiedInfo.participantId ? (
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-xs font-semibold text-[#132033]">Your RSVP:</span>
                  {(["confirmed", "interested", "declined"] as const).map((st) => (
                    <Button
                      key={st}
                      size="sm"
                      variant={verifiedInfo.rsvpStatus === st ? "forest" : "secondary"}
                      onClick={() => handleRsvp(st)}
                    >
                      {st.charAt(0).toUpperCase() + st.slice(1)}
                    </Button>
                  ))}
                </div>
              ) : null}

              <div className="flex flex-wrap gap-2">
                <Link
                  href="/app/decisions"
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#0B1628] px-3.5 py-2 text-xs font-semibold text-[#FDFCF9]"
                >
                  <Vote className="h-3.5 w-3.5 text-[#B89652]" />
                  Vote in Decisions
                </Link>
                <Link
                  href="/app/financials"
                  className="inline-flex items-center gap-1.5 rounded-lg border border-[#D8CEBE] bg-[#FDFCF9] px-3.5 py-2 text-xs font-semibold text-[#132033]"
                >
                  <Receipt className="h-3.5 w-3.5 text-[#8A7344]" />
                  My Obligations
                </Link>
              </div>
            </CardContent>
          </Card>
        )}

        {/* Trip Snapshot Grid */}
        {preview.trip ? (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <Card className="p-4 text-xs">
              <p className="flex items-center gap-1.5 font-semibold text-[#8A7344] uppercase">
                <MapPin className="h-3.5 w-3.5" />
                Destination &amp; Courses
              </p>
              <p className="mt-1.5 font-semibold text-[#132033]">
                {preview.trip.destination || "Destination Open for Vote"}
              </p>
              <p className="mt-0.5 text-[#526072]">
                {preview.trip.golf_course_summary || "Championship courses in vote shortlist"}
              </p>
            </Card>
            <Card className="p-4 text-xs">
              <p className="flex items-center gap-1.5 font-semibold text-[#8A7344] uppercase">
                <Calendar className="h-3.5 w-3.5" />
                Dates
              </p>
              <p className="mt-1.5 font-semibold text-[#132033]">
                {preview.trip.start_date
                  ? `${preview.trip.start_date} → ${preview.trip.end_date}`
                  : preview.trip.proposed_dates[0] || "Proposed dates open"}
              </p>
            </Card>
            <Card className="p-4 text-xs">
              <p className="flex items-center gap-1.5 font-semibold text-[#8A7344] uppercase">
                <Hotel className="h-3.5 w-3.5" />
                Accommodation
              </p>
              <p className="mt-1.5 text-[#132033]">
                {preview.trip.accommodation_summary || "Resort suites & cottages"}
              </p>
            </Card>
            <Card className="p-4 text-xs">
              <p className="flex items-center gap-1.5 font-semibold text-[#8A7344] uppercase">
                <DollarSign className="h-3.5 w-3.5" />
                Estimated Cost
              </p>
              <p className="font-editorial mt-1 text-2xl font-semibold text-[#132033]">
                {preview.trip.estimated_cost_per_player
                  ? `$${preview.trip.estimated_cost_per_player.toLocaleString()}`
                  : "TBD"}
              </p>
              <p className="text-[#526072]">per golfer ({preview.trip.currency})</p>
            </Card>
          </div>
        ) : null}

        {/* Itinerary, Announcements & Open Decisions */}
        <div className="grid gap-6 lg:grid-cols-2">
          <Card>
            <CardHeader>
              <div className="flex items-center gap-2 text-[#8A7344]">
                <Flag className="h-4 w-4" />
                <CardTitle>Itinerary &amp; Open Polls</CardTitle>
              </div>
            </CardHeader>
            <CardContent className="space-y-3 text-xs">
              {preview.itinerary.map((item, idx) => (
                <div key={idx} className="rounded-lg border border-[#E6DFD3] bg-[#F7F4EE] p-3">
                  <div className="flex justify-between font-semibold text-[#132033]">
                    <span>{item.title}</span>
                    <Badge variant="navy">{item.item_type}</Badge>
                  </div>
                  <p className="mt-0.5 text-[#526072]">
                    {new Date(item.starts_at).toLocaleString()} · {item.location || "TBD"}
                  </p>
                </div>
              ))}
              {preview.decisions.map((d, idx) => (
                <div
                  key={idx}
                  className="rounded-lg border border-[#DFCFA9] bg-[#F3ECDC]/60 p-3"
                >
                  <p className="font-semibold text-[#132033]">Poll: {d.title}</p>
                  <p className="text-[#6E5629]">
                    Status: {d.status} · Method: {d.voting_method} · v{d.option_set_version}
                  </p>
                </div>
              ))}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <div className="flex items-center gap-2 text-[#8A7344]">
                <Megaphone className="h-4 w-4" />
                <CardTitle>Announcements</CardTitle>
              </div>
            </CardHeader>
            <CardContent className="space-y-3 text-xs">
              {preview.announcements.length === 0 ? (
                <p className="text-[#526072]">No group announcements posted yet.</p>
              ) : (
                preview.announcements.map((a, idx) => (
                  <div key={idx} className="rounded-lg border border-[#E6DFD3] bg-[#F7F4EE] p-3">
                    <p className="font-semibold text-[#132033]">{a.title}</p>
                    <p className="mt-1 text-[#526072]">{a.body}</p>
                    <p className="mt-1 text-[11px] text-[#8A7344]">{a.author_name}</p>
                  </div>
                ))
              )}
            </CardContent>
          </Card>
        </div>

        {/* Shared Photos Gallery */}
        {preview.shared_images.length > 0 ? (
          <Card>
            <CardHeader>
              <CardTitle>Shared Group &amp; Trip Photos</CardTitle>
            </CardHeader>
            <CardContent className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {preview.shared_images.map((img) => (
                <figure
                  key={img.id}
                  className="overflow-hidden rounded-xl border border-[#E6DFD3] bg-[#F7F4EE]"
                >
                  <img
                    src={getAuthorizedMediaUrl(img.url, token) || ""}
                    alt={img.caption || "Shared trip photo"}
                    className="aspect-[16/10] w-full object-cover"
                  />
                  {img.caption ? (
                    <figcaption className="px-3 py-2 text-xs text-[#526072]">
                      {img.caption}
                    </figcaption>
                  ) : null}
                </figure>
              ))}
            </CardContent>
          </Card>
        ) : null}
      </main>
    </div>
  );
}
