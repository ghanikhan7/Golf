const DEFAULT_API_BASE_URL =
  process.env.NODE_ENV === "production"
    ? "https://squeez-golf-api.onrender.com"
    : "http://localhost:8000";

export const API_BASE_URL = (
  process.env.NEXT_PUBLIC_API_URL?.trim() || DEFAULT_API_BASE_URL
)
  .replace(/\/+$/, "")
  .replace(/\/api\/v1$/i, "");

const TOKEN_STORAGE_KEY = "squeez_access_token";
const DEMO_FLAG_KEY = "squeez_is_demo_session";

export function getStoredToken(): string | null {
  if (typeof window === "undefined") return null;
  return window.localStorage.getItem(TOKEN_STORAGE_KEY);
}

export function setStoredSession(token: string | null, isDemo = false): void {
  if (typeof window === "undefined") return;
  if (!token) {
    window.localStorage.removeItem(TOKEN_STORAGE_KEY);
    window.localStorage.removeItem(DEMO_FLAG_KEY);
    return;
  }
  window.localStorage.setItem(TOKEN_STORAGE_KEY, token);
  window.localStorage.setItem(DEMO_FLAG_KEY, isDemo ? "true" : "false");
}

export function getStoredDemoFlag(): boolean {
  if (typeof window === "undefined") return false;
  return window.localStorage.getItem(DEMO_FLAG_KEY) === "true";
}

export class ApiClientError extends Error {
  code: string;
  status: number;
  details: unknown;

  constructor(code: string, message: string, status: number, details?: unknown) {
    super(message);
    this.code = code;
    this.status = status;
    this.details = details;
  }
}

export function getAuthorizedMediaUrl(
  url: string | null | undefined,
  inviteToken?: string,
): string | null {
  if (!url) return null;
  if (url.startsWith("/images/") || url.startsWith("http://") || url.startsWith("https://")) {
    return url;
  }
  const full = url.startsWith("/api/") ? `${API_BASE_URL}${url}` : url;
  if (full.includes("invite_token=") || full.includes("token=")) {
    return full;
  }
  const sep = full.includes("?") ? "&" : "?";
  if (inviteToken) {
    return `${full}${sep}invite_token=${encodeURIComponent(inviteToken)}`;
  }
  const jwt = getStoredToken();
  return jwt ? `${full}${sep}token=${encodeURIComponent(jwt)}` : full;
}

async function apiRequest<T>(
  path: string,
  options: RequestInit = {},
  timeoutMs = 8000,
): Promise<T> {
  const token = getStoredToken();
  const headers = new Headers(options.headers);
  const isFormData = typeof FormData !== "undefined" && options.body instanceof FormData;
  if (!headers.has("Content-Type") && options.body && !isFormData) {
    headers.set("Content-Type", "application/json");
  }
  if (token && !headers.has("Authorization")) {
    headers.set("Authorization", `Bearer ${token}`);
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const res = await fetch(`${API_BASE_URL}${path}`, {
      ...options,
      headers,
      cache: "no-store",
      signal: controller.signal,
    });

    const text = await res.text();
    const json = text ? JSON.parse(text) : null;

    if (!res.ok) {
      const errObj = json?.error;
      throw new ApiClientError(
        errObj?.code || `HTTP_${res.status}`,
        errObj?.message || json?.detail || `Request failed (${res.status})`,
        res.status,
        errObj?.details,
      );
    }

    return json as T;
  } catch (err) {
    if (err instanceof ApiClientError) throw err;
    throw new ApiClientError(
      "NETWORK_ERROR",
      "Unable to reach the SQUEEZ backend API. Ensure FastAPI is running on port 8000.",
      0,
    );
  } finally {
    clearTimeout(timer);
  }
}

// --- Shared Types ---
export interface HealthResponse {
  status: string;
  service: string;
  environment: string;
  database_backend: string;
  prototype_mode: boolean;
}

export interface ModuleDescriptor {
  key: string;
  name: string;
  phase: string;
  route: string;
  status: string;
}

export interface PlatformMetaResponse {
  service: string;
  architecture: string;
  database_backend: string;
  prototype_mode: boolean;
  simulated_financials: boolean;
  modules: ModuleDescriptor[];
  domain_tables: string[];
  entity_counts: Record<string, number>;
}

export interface UserProfile {
  id: string;
  email: string;
  full_name: string;
  avatar_url: string | null;
  platform_role: string;
  handicap_index: number | null;
  golf_experience: string | null;
  home_airport: string | null;
  budget_range: string | null;
  preferred_destinations_json: string[] | null;
  travel_preferences_json: Record<string, unknown> | null;
  golf_preferences_json: Record<string, unknown> | null;
  preference_reuse_consent: boolean;
  is_demo_account: boolean;
  bio: string | null;
}

export interface AuthTokenResponse {
  access_token: string;
  token_type: string;
  is_demo_session: boolean;
  user: UserProfile;
}

export interface GroupSummary {
  id: string;
  name: string;
  slug: string;
  description: string | null;
  home_club: string | null;
  captain_name: string;
  owner_user_id: string | null;
  default_currency: string;
  profile_image_url: string | null;
  cover_image_url: string | null;
  allow_admins_manage_admins: boolean;
  viewer_group_role: "owner" | "admin" | "invited_golfer" | "operations" | null;
  member_count: number;
  trip_count: number;
  created_at: string;
}

export interface GroupMember {
  id: string;
  group_id: string;
  user_id: string;
  full_name: string;
  email: string | null;
  handicap_index: number | null;
  golf_experience: string | null;
  role: string;
  group_role: "owner" | "admin" | "invited_golfer";
  can_manage_admins: boolean;
  is_owner: boolean;
  status: string;
  joined_at: string;
}

export interface GroupAnnouncement {
  id: string;
  group_id: string;
  trip_id: string | null;
  author_name: string;
  title: string;
  body: string;
  is_pinned: boolean;
  created_at: string;
}

export interface SecureInvitationItem {
  id: string;
  token_preview: string;
  scope_type: "group" | "trip";
  group_id: string;
  trip_id: string | null;
  invited_email: string | null;
  invited_name: string | null;
  label: string | null;
  granted_group_role: string;
  max_uses: number | null;
  use_count: number;
  status: "active" | "expired" | "revoked" | "exhausted";
  expires_at: string | null;
  revoked_at: string | null;
  created_by_name: string;
  created_at: string;
}

export interface MediaAssetItem {
  id: string;
  group_id: string;
  trip_id: string | null;
  asset_kind: "group_profile" | "group_cover" | "trip_cover" | "group_photo" | "trip_photo";
  original_filename: string;
  content_type: string;
  file_size_bytes: number;
  caption: string | null;
  uploaded_by_name: string;
  url: string;
  created_at: string;
}

export interface InvitationPreviewPayload {
  scope_type: "group" | "trip";
  label: string | null;
  requires_identity_verification: boolean;
  email_locked: boolean;
  invited_name_hint: string | null;
  expires_at: string | null;
  group: {
    name: string;
    description: string | null;
    home_club: string | null;
    captain_name: string;
    profile_image_url: string | null;
    cover_image_url: string | null;
  };
  trip: {
    title: string;
    destination: string | null;
    status: string;
    start_date: string | null;
    end_date: string | null;
    proposed_dates: string[];
    golf_course_summary: string | null;
    accommodation_summary: string | null;
    estimated_cost_per_player: number | null;
    currency: string;
    cover_image_url: string | null;
  } | null;
  itinerary: Array<{
    item_type: string;
    title: string;
    location: string | null;
    starts_at: string;
    timezone: string;
  }>;
  announcements: Array<{
    title: string;
    body: string;
    author_name: string;
    is_pinned: boolean;
    created_at: string;
  }>;
  shared_images: Array<{
    id: string;
    asset_kind: string;
    caption: string | null;
    url: string;
  }>;
  decisions: Array<{
    title: string;
    category: string;
    status: string;
    voting_method: string;
    option_set_version: number;
  }>;
}

export interface GroupDetail extends GroupSummary {
  house_rules_json: Record<string, unknown> | null;
  members: GroupMember[];
}

export interface Participant {
  id: string;
  trip_id: string;
  user_id: string | null;
  full_name: string;
  email: string | null;
  role: string;
  rsvp_status: string;
  handicap_index: number | null;
  room_preference: string | null;
  travel_notes: string | null;
  is_waitlisted: boolean;
  financial_exempt: boolean;
  exemption_reason: string | null;
  exemption_approved_by: string | null;
}

export interface TripSummary {
  id: string;
  group_id: string;
  group_name: string;
  title: string;
  destination: string | null;
  status: string;
  start_date: string | null;
  end_date: string | null;
  proposed_dates_json: string[] | null;
  trip_character: string | null;
  target_budget_per_player: number | null;
  currency: string;
  preferences_json: Record<string, unknown> | null;
  is_archived: boolean;
  closed_at: string | null;
  cover_image_url: string | null;
  accommodation_summary: string | null;
  golf_course_summary: string | null;
  notes: string | null;
  participant_count: number;
  confirmed_count: number;
  created_at: string;
}

export interface TripDetail extends TripSummary {
  participants: Participant[];
}

export interface DecisionOption {
  id: string;
  decision_id: string;
  label: string;
  destination_region: string | null;
  summary: string | null;
  courses_json: string[];
  resort_details_json: Record<string, unknown>;
  estimated_cost: number | null;
  travel_info_json: Record<string, unknown>;
  inclusions_json: string[];
  exclusions_json: string[];
  source: string;
  added_by_name: string;
  last_verified_at: string | null;
  expires_at: string | null;
  option_version: number;
  is_late_addition: boolean;
  image_url: string | null;
  created_at: string;
}

export interface VoteItem {
  id: string;
  decision_id: string;
  participant_id: string;
  participant_name: string;
  voting_method: string;
  option_set_version: number;
  primary_option_id: string | null;
  response_payload_json: Record<string, unknown>;
  structured_reasons_json: string[];
  conditional_acceptance: string | null;
  max_budget: number | null;
  date_constraints_json: string[];
  hard_constraints_json: string[];
  is_blocked: boolean;
  group_note: string | null;
  organizer_only_note: string | null;
  has_private_note: boolean;
  revision_number: number;
  is_current: boolean;
  superseded_at: string | null;
  created_at: string;
}

export interface DecisionWorkspace {
  id: string;
  trip_id: string;
  category: string;
  title: string;
  description: string | null;
  status: string;
  voting_method: string;
  option_set_version: number;
  deadline_at: string | null;
  timezone: string;
  late_option_pending: boolean;
  late_option_action: string | null;
  late_option_justification: string | null;
  winning_option_id: string | null;
  finalized_at: string | null;
  options: DecisionOption[];
  votes: VoteItem[];
  analysis: {
    voting_method: string;
    option_set_version: number;
    tally: Array<{
      option_id: string;
      label: string;
      option_version: number;
      is_late_addition: boolean;
      score: number;
      first_choice_votes: number;
      approvals: number;
    }>;
    participation: {
      eligible_count: number;
      responded_count: number;
      stale_version_votes: number;
      blocked_count: number;
      not_responded: Array<{ participant_id: string; full_name: string }>;
    };
    reasons_breakdown: Array<{ reason: string; count: number }>;
    constraints_and_blockers: Array<{
      participant_name: string;
      is_blocked: boolean;
      max_budget: number | null;
      hard_constraints: string[];
      date_constraints: string[];
    }>;
    conditional_acceptances: Array<{ participant_name: string; condition: string }>;
  };
  decision_record: {
    id: string;
    winning_option_id: string;
    option_set_version: number;
    finalized_by_name: string;
    organizer_rationale: string;
    option_snapshot_json: DecisionOption[];
    finalized_at: string;
  } | null;
}

export interface FinancialsPayload {
  trip_id: string;
  viewer_role: string;
  scope: "organizer_exposure" | "personal_obligations_only";
  custody_notice: string;
  cost_commitments: Array<{
    id: string;
    title: string;
    vendor_name: string;
    category: string;
    total_amount: number;
    deposit_amount: number;
    currency: string;
    due_date: string | null;
    non_refundable_after: string | null;
    cancellation_terms: string | null;
    responsible_organizer: string;
    organizer_fronted_amount: number;
    sponsorship_amount: number;
    approved_unallocated_amount: number;
    allocation_method: string;
    is_allocated: boolean;
    is_at_risk: boolean;
    notes: string | null;
  }>;
  obligations: Array<{
    id: string;
    cost_commitment_id: string | null;
    participant_id: string;
    participant_name: string;
    title: string;
    category: string;
    recipient_label: string;
    amount_due: number;
    amount_paid: number;
    remaining_balance: number;
    refunded_amount: number;
    currency: string;
    status: string;
    due_date: string | null;
    is_deposit: boolean;
    allocation_basis: string;
    explanation: string | null;
    is_simulated: boolean;
  }>;
  payment_records: Array<{
    id: string;
    obligation_id: string;
    participant_id: string;
    payer_name: string;
    recipient_name: string;
    amount: number;
    currency: string;
    payment_date: string;
    method_label: string;
    external_reference: string | null;
    evidence_note: string | null;
    confirmation_status: string;
    confirmed_by: string | null;
    dispute_reason: string | null;
    squeez_processed: boolean;
  }>;
  reconciliation: {
    total_committed_cost: number;
    total_allocated_obligations: number;
    unallocated_amount?: number;
    outstanding_allocated_balance?: number;
    total_organizer_funded: number;
    total_sponsorship: number;
    total_approved_unallocated: number;
    total_confirmed_paid: number;
    total_refunded_or_waived: number;
    total_overdue: number;
    total_disputed: number;
    variance_amount: number;
    tolerance: number;
    within_tolerance: boolean;
    at_risk_bookings_count: number;
  } | null;
}

export interface NotificationItem {
  id: string;
  trip_id: string | null;
  category: string;
  title: string;
  body: string;
  action_href: string | null;
  is_read: boolean;
  created_at: string;
}

// --- Public / System Helpers ---
export async function fetchHealth(): Promise<HealthResponse | null> {
  try {
    return await apiRequest<HealthResponse>("/api/v1/health", {}, 2500);
  } catch {
    return null;
  }
}

export async function fetchPlatformMeta(): Promise<PlatformMetaResponse | null> {
  try {
    return await apiRequest<PlatformMetaResponse>("/api/v1/meta", {}, 2500);
  } catch {
    return null;
  }
}

export const api = {
  // Auth
  listDemoAccounts: () => apiRequest<UserProfile[]>("/api/v1/auth/demo-accounts"),
  demoLogin: (email: string) =>
    apiRequest<AuthTokenResponse>("/api/v1/auth/demo-login", {
      method: "POST",
      body: JSON.stringify({ email }),
    }),
  login: (email: string, password: string) =>
    apiRequest<AuthTokenResponse>("/api/v1/auth/login", {
      method: "POST",
      body: JSON.stringify({ email, password }),
    }),
  signup: (payload: {
    email: string;
    password: string;
    full_name: string;
    platform_role: string;
  }) =>
    apiRequest<AuthTokenResponse>("/api/v1/auth/signup", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  forgotPassword: (email: string) =>
    apiRequest<{
      accepted: boolean;
      simulated_delivery: boolean;
      message: string;
      dev_reset_token: string | null;
    }>("/api/v1/auth/forgot-password", {
      method: "POST",
      body: JSON.stringify({ email }),
    }),
  resetPassword: (payload: {
    email: string;
    reset_token: string;
    new_password: string;
  }) =>
    apiRequest<{ reset: boolean; message: string }>("/api/v1/auth/reset-password", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  getMe: () => apiRequest<UserProfile>("/api/v1/auth/me"),
  updateMe: (payload: Record<string, unknown>) =>
    apiRequest<UserProfile>("/api/v1/auth/me", {
      method: "PATCH",
      body: JSON.stringify(payload),
    }),

  // Groups
  listGroups: () => apiRequest<GroupSummary[]>("/api/v1/groups"),
  getGroup: (id: string) => apiRequest<GroupDetail>(`/api/v1/groups/${id}`),
  createGroup: (payload: Record<string, unknown>) =>
    apiRequest<GroupDetail>("/api/v1/groups", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  updateGroup: (id: string, payload: Record<string, unknown>) =>
    apiRequest<GroupDetail>(`/api/v1/groups/${id}`, {
      method: "PATCH",
      body: JSON.stringify(payload),
    }),
  addGroupMember: (groupId: string, payload: Record<string, unknown>) =>
    apiRequest<GroupMember>(`/api/v1/groups/${groupId}/members`, {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  updateGroupMemberRole: (groupId: string, memberId: string, role: string) =>
    apiRequest<GroupMember>(`/api/v1/groups/${groupId}/members/${memberId}`, {
      method: "PATCH",
      body: JSON.stringify({ role }),
    }),
  promoteGroupAdmin: (groupId: string, memberId: string, canManageAdmins = false) =>
    apiRequest<GroupMember>(`/api/v1/groups/${groupId}/members/${memberId}/promote-admin`, {
      method: "POST",
      body: JSON.stringify({ can_manage_admins: canManageAdmins }),
    }),
  demoteGroupAdmin: (groupId: string, memberId: string) =>
    apiRequest<GroupMember>(`/api/v1/groups/${groupId}/members/${memberId}/demote-admin`, {
      method: "POST",
    }),
  updateGroupSettings: (groupId: string, payload: Record<string, unknown>) =>
    apiRequest<GroupDetail>(`/api/v1/groups/${groupId}/settings`, {
      method: "PATCH",
      body: JSON.stringify(payload),
    }),
  removeGroupMember: (groupId: string, memberId: string) =>
    apiRequest<{ removed: boolean; access_revoked: boolean }>(
      `/api/v1/groups/${groupId}/members/${memberId}`,
      {
        method: "DELETE",
      },
    ),
  listGroupAnnouncements: (groupId: string) =>
    apiRequest<GroupAnnouncement[]>(`/api/v1/groups/${groupId}/announcements`),
  createGroupAnnouncement: (groupId: string, payload: Record<string, unknown>) =>
    apiRequest<GroupAnnouncement>(`/api/v1/groups/${groupId}/announcements`, {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  deleteGroupAnnouncement: (groupId: string, announcementId: string) =>
    apiRequest<{ deleted: boolean }>(
      `/api/v1/groups/${groupId}/announcements/${announcementId}`,
      { method: "DELETE" },
    ),

  // Secure Invitations
  createGroupInvitation: (groupId: string, payload: Record<string, unknown>) =>
    apiRequest<{
      id: string;
      scope_type: string;
      label: string;
      share_token: string;
      invite_path: string;
      expires_at: string | null;
      status: string;
    }>(`/api/v1/groups/${groupId}/invitations`, {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  listGroupInvitations: (groupId: string) =>
    apiRequest<SecureInvitationItem[]>(`/api/v1/groups/${groupId}/invitations`),
  revokeInvitation: (inviteId: string) =>
    apiRequest<{ id: string; status: string }>(`/api/v1/invitations/${inviteId}/revoke`, {
      method: "POST",
    }),
  previewInvitation: (token: string) =>
    apiRequest<InvitationPreviewPayload>(`/api/v1/invite/${encodeURIComponent(token)}`),
  verifyInvitation: (
    token: string,
    payload: { email: string; full_name: string; handicap_index?: number | null },
  ) =>
    apiRequest<{
      auth: AuthTokenResponse;
      group_id: string;
      group_role: string;
      trip_id: string | null;
      participant_id: string | null;
    }>(`/api/v1/invite/${encodeURIComponent(token)}/verify`, {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  // Authorized Media
  listGroupMedia: (groupId: string, tripId?: string) =>
    apiRequest<MediaAssetItem[]>(
      `/api/v1/groups/${groupId}/media${tripId ? `?trip_id=${encodeURIComponent(tripId)}` : ""}`,
    ),
  uploadGroupMedia: (groupId: string, formData: FormData) =>
    apiRequest<MediaAssetItem>(`/api/v1/groups/${groupId}/media`, {
      method: "POST",
      body: formData,
    }),
  updateMediaCaption: (assetId: string, caption: string) =>
    apiRequest<MediaAssetItem>(`/api/v1/media/${assetId}`, {
      method: "PATCH",
      body: JSON.stringify({ caption }),
    }),
  replaceMediaFile: (assetId: string, formData: FormData) =>
    apiRequest<MediaAssetItem>(`/api/v1/media/${assetId}/replace`, {
      method: "POST",
      body: formData,
    }),
  deleteMedia: (assetId: string) =>
    apiRequest<{ deleted: boolean }>(`/api/v1/media/${assetId}`, {
      method: "DELETE",
    }),
  setMediaAsTripCover: (assetId: string, tripId: string) =>
    apiRequest<{ trip_id: string; cover_image_url: string }>(
      `/api/v1/media/${assetId}/set-cover`,
      {
        method: "POST",
        body: JSON.stringify({ trip_id: tripId }),
      },
    ),
  getGroupActivity: (groupId: string) =>
    apiRequest<
      Array<{
        id: string;
        event_type: string;
        actor_name: string;
        actor_role: string;
        summary: string;
        reason: string | null;
        created_at: string;
      }>
    >(`/api/v1/groups/${groupId}/activity`),

  // Trips & Planning
  listTrips: () => apiRequest<TripSummary[]>("/api/v1/trips"),
  getTrip: (id: string) => apiRequest<TripDetail>(`/api/v1/trips/${id}`),
  createTrip: (payload: Record<string, unknown>) =>
    apiRequest<TripDetail>("/api/v1/trips", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  updateTrip: (id: string, payload: Record<string, unknown>) =>
    apiRequest<TripDetail>(`/api/v1/trips/${id}`, {
      method: "PATCH",
      body: JSON.stringify(payload),
    }),
  addTripParticipant: (tripId: string, payload: Record<string, unknown>) =>
    apiRequest<Participant>(`/api/v1/trips/${tripId}/participants`, {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  updateTripParticipant: (
    tripId: string,
    participantId: string,
    payload: Record<string, unknown>,
  ) =>
    apiRequest<Participant>(`/api/v1/trips/${tripId}/participants/${participantId}`, {
      method: "PATCH",
      body: JSON.stringify(payload),
    }),
  getTripPlanning: (tripId: string) =>
    apiRequest<{
      trip_id: string;
      privacy_redacted: boolean;
      itinerary: Array<{
        id: string;
        item_type: string;
        title: string;
        location: string | null;
        starts_at: string;
        ends_at: string | null;
        timezone: string;
        notes: string | null;
      }>;
      rooms: Array<{
        id: string;
        property_name: string;
        room_label: string;
        room_type: string;
        bed_capacity: number;
        occupants_json: string[];
        notes: string | null;
      }>;
      travel: Array<{
        id: string;
        participant_id: string;
        participant_name: string;
        arrival_airport: string | null;
        flight_number: string | null;
        arrives_at: string | null;
        departs_at: string | null;
        ride_group: string | null;
        notes: string | null;
      }>;
    }>(`/api/v1/trips/${tripId}/planning`),
  addItineraryItem: (tripId: string, payload: Record<string, unknown>) =>
    apiRequest<{ id: string }>(`/api/v1/trips/${tripId}/itinerary`, {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  addRoomAssignment: (tripId: string, payload: Record<string, unknown>) =>
    apiRequest<{ id: string }>(`/api/v1/trips/${tripId}/rooms`, {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  addTravelDetail: (tripId: string, payload: Record<string, unknown>) =>
    apiRequest<{ id: string }>(`/api/v1/trips/${tripId}/travel`, {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  // Decide
  listTripDecisions: (tripId: string) =>
    apiRequest<DecisionWorkspace[]>(`/api/v1/trips/${tripId}/decisions`),
  createDecision: (tripId: string, payload: Record<string, unknown>) =>
    apiRequest<DecisionWorkspace>(`/api/v1/trips/${tripId}/decisions`, {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  addDecisionOption: (tripId: string, payload: Record<string, unknown>) =>
    apiRequest<DecisionWorkspace>(`/api/v1/trips/${tripId}/decision-options`, {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  submitVote: (decisionId: string, payload: Record<string, unknown>) =>
    apiRequest<DecisionWorkspace>(`/api/v1/decisions/${decisionId}/votes`, {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  reopenDecision: (decisionId: string, payload: Record<string, unknown>) =>
    apiRequest<DecisionWorkspace>(`/api/v1/decisions/${decisionId}:reopen`, {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  finalizeDecision: (decisionId: string, payload: Record<string, unknown>) =>
    apiRequest<DecisionWorkspace>(`/api/v1/decisions/${decisionId}:finalize`, {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  getDecisionHistory: (decisionId: string) =>
    apiRequest<{
      decision_id: string;
      option_set_version: number;
      vote_revisions: VoteItem[];
    }>(`/api/v1/decisions/${decisionId}/history`),
  exportDecisionGroupSafe: (decisionId: string) =>
    apiRequest<DecisionWorkspace & { export_notice: string }>(
      `/api/v1/decisions/${decisionId}/export`,
    ),

  // Commit & Pay
  getTripFinancials: (tripId: string) =>
    apiRequest<FinancialsPayload>(`/api/v1/trips/${tripId}/financials`),
  createCostCommitment: (tripId: string, payload: Record<string, unknown>) =>
    apiRequest<{ id: string }>(`/api/v1/trips/${tripId}/cost-commitments`, {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  allocateCommitment: (commitmentId: string, payload: Record<string, unknown>) =>
    apiRequest<{
      preview_only: boolean;
      allocated_total: number;
      proposed_obligations?: Array<{
        participant_id: string;
        participant_name: string;
        amount_due: number;
        allocation_basis: string;
      }>;
    }>(`/api/v1/commitments/${commitmentId}:allocate`, {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  updateObligationStatus: (obligationId: string, payload: Record<string, unknown>) =>
    apiRequest<{ id: string; status: string }>(`/api/v1/obligations/${obligationId}/status`, {
      method: "PATCH",
      body: JSON.stringify(payload),
    }),
  recordPayment: (obligationId: string, payload: Record<string, unknown>) =>
    apiRequest<{ id: string; confirmation_status: string; squeez_processed: boolean }>(
      `/api/v1/obligations/${obligationId}/payment-records`,
      {
        method: "POST",
        body: JSON.stringify(payload),
      },
    ),
  confirmPayment: (paymentRecordId: string, payload: Record<string, unknown>) =>
    apiRequest<{ id: string; confirmation_status: string; obligation_status: string }>(
      `/api/v1/payment-records/${paymentRecordId}:confirm`,
      {
        method: "POST",
        body: JSON.stringify(payload),
      },
    ),
  reconcileFinancials: (tripId: string, notes?: string) =>
    apiRequest<NonNullable<FinancialsPayload["reconciliation"]> & { reconciliation_id: string }>(
      `/api/v1/trips/${tripId}:reconcile-financials`,
      {
        method: "POST",
        body: JSON.stringify({ notes }),
      },
    ),
  remindOverdue: (tripId: string, previewOnly: boolean) =>
    apiRequest<{
      preview_only: boolean;
      recipient_count: number;
      recipients: Array<{
        participant_name: string;
        obligation_title: string;
        remaining_amount: number;
        status: string;
      }>;
    }>(`/api/v1/trips/${tripId}/financials/remind-overdue?preview_only=${previewOnly}`, {
      method: "POST",
    }),

  // Play
  listPlayRounds: (tripId: string) =>
    apiRequest<
      Array<{
        id: string;
        trip_id: string;
        round_key: string;
        title: string;
        course_name: string;
        game_format: string;
        ruleset_version: string;
        created_by_name: string;
        created_at: string;
      }>
    >(`/api/v1/trips/${tripId}/play/rounds`),
  createPlayRound: (
    tripId: string,
    payload: {
      title: string;
      course_name: string;
      game_format: string;
      ruleset_version?: string;
    },
  ) =>
    apiRequest<{
      id: string;
      trip_id: string;
      round_key: string;
      title: string;
      course_name: string;
      game_format: string;
      ruleset_version: string;
      created_by_name: string;
      created_at: string;
    }>(`/api/v1/trips/${tripId}/play/rounds`, {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  listPlayEvents: (tripId: string) =>
    apiRequest<{
      trip_id: string;
      simulated_scoring: boolean;
      events: Array<{
        id: string;
        round_key: string;
        client_event_id: string;
        player_name: string;
        hole_number: number;
        strokes: number;
        scorer_name: string;
        device_id: string;
        recorded_at: string;
      }>;
      conflicts: Array<{
        id: string;
        round_key: string;
        player_name: string;
        hole_number: number;
        existing_strokes: number;
        competing_strokes: number;
        existing_scorer: string;
        competing_scorer: string;
        status: string;
        resolved_strokes: number | null;
        resolution_reason: string | null;
        resolved_by: string | null;
        created_at: string;
      }>;
    }>(`/api/v1/trips/${tripId}/play/score-events`),
  syncScoreEvents: (
    roundKey: string,
    events: Array<{
      trip_id: string;
      client_event_id: string;
      player_name: string;
      hole_number: number;
      strokes: number;
      device_id?: string;
    }>,
  ) =>
    apiRequest<{
      accepted: number;
      deduplicated: number;
      conflicts_created: number;
    }>(`/api/v1/rounds/${roundKey}/score-events:sync`, {
      method: "POST",
      body: JSON.stringify({ events }),
    }),
  resolveScoreConflict: (
    conflictId: string,
    resolvedStrokes: number,
    resolutionReason: string,
  ) =>
    apiRequest<{ id: string; status: string }>(
      `/api/v1/score-conflicts/${conflictId}:resolve`,
      {
        method: "POST",
        body: JSON.stringify({
          resolved_strokes: resolvedStrokes,
          resolution_reason: resolutionReason,
        }),
      },
    ),

  // Close & Remember
  closeTrip: (tripId: string) =>
    apiRequest<{ trip_id: string; status: string; is_archived: boolean }>(
      `/api/v1/trips/${tripId}/close`,
      { method: "POST" },
    ),
  getTripArchive: (tripId: string) =>
    apiRequest<{
      trip: {
        id: string;
        title: string;
        destination: string | null;
        status: string;
        is_archived: boolean;
        closed_at: string | null;
        notes: string | null;
      };
      reconciliation: FinancialsPayload["reconciliation"] | null;
      approved_recap: {
        title: string;
        body: string;
        approved_by: string | null;
        approved_at: string | null;
      } | null;
      results_summary: {
        is_finalized: boolean;
        recorded_score_events_count: number;
        recorded_leaders: Array<{
          player_name: string;
          holes_recorded: number;
          gross_strokes: number;
        }>;
        status_note: string;
      };
      decision_records: Array<{
        id: string;
        winning_option_id: string;
        organizer_rationale: string;
        finalized_by_name: string;
        finalized_at: string;
      }>;
      timeline: Array<{
        id: string;
        event_type: string;
        actor_name: string;
        summary: string;
        created_at: string;
      }>;
    }>(`/api/v1/trips/${tripId}/archive`),
  generateRecapDraft: (tripId: string) =>
    apiRequest<{
      trip_id: string;
      requires_human_approval: boolean;
      ai_modified_official_data: boolean;
      draft_title: string;
      draft_body: string;
    }>(`/api/v1/trips/${tripId}/recap-draft`, { method: "POST" }),
  approveTripRecap: (
    tripId: string,
    payload: { title: string; body: string; approved: boolean },
  ) =>
    apiRequest<{
      trip_id: string;
      title: string;
      body: string;
      approved_by: string;
      approved_at: string;
    }>(`/api/v1/trips/${tripId}/recap-approve`, {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  // Notifications
  listNotifications: () => apiRequest<NotificationItem[]>("/api/v1/notifications"),
  markNotificationRead: (id: string) =>
    apiRequest<{ id: string; is_read: boolean }>(`/api/v1/notifications/${id}/read`, {
      method: "PATCH",
    }),

  // Operations
  getOperationsOverview: () =>
    apiRequest<{
      system: {
        service: string;
        environment: string;
        database_backend: string;
        demo_auth_enabled: boolean;
      };
      metrics: Record<string, number>;
    }>("/api/v1/operations/overview"),
  listOpsUsers: () =>
    apiRequest<
      Array<{
        id: string;
        full_name: string;
        email: string;
        platform_role: string;
        is_demo_account: boolean;
        is_active: boolean;
        created_at: string;
      }>
    >("/api/v1/operations/users"),
  updateOpsUserRole: (
    userId: string,
    payload: { platform_role: string; is_active?: boolean; reason: string },
  ) =>
    apiRequest<{ id: string; platform_role: string }>(
      `/api/v1/operations/users/${userId}/role`,
      {
        method: "PATCH",
        body: JSON.stringify(payload),
      },
    ),
  listOpsAudit: () =>
    apiRequest<
      Array<{
        id: string;
        event_type: string;
        entity_type: string;
        actor_name: string;
        actor_role: string;
        summary: string;
        reason: string | null;
        created_at: string;
      }>
    >("/api/v1/operations/audit"),
  listOpsIssues: () =>
    apiRequest<
      Array<{
        id: string;
        trip_id: string | null;
        reported_by_name: string;
        category: string;
        severity: string;
        title: string;
        description: string;
        status: string;
        resolution_note: string | null;
        created_at: string;
      }>
    >("/api/v1/operations/issues"),
  createOpsIssue: (payload: Record<string, unknown>) =>
    apiRequest<{ id: string }>("/api/v1/operations/issues", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  updateOpsIssue: (issueId: string, status: string, resolutionNote?: string) =>
    apiRequest<{ id: string; status: string }>(`/api/v1/operations/issues/${issueId}`, {
      method: "PATCH",
      body: JSON.stringify({ status, resolution_note: resolutionNote }),
    }),

  // Grounded AI (BR-15, DEC-011, DEC-012, MEM-002)
  getAIStatus: () =>
    apiRequest<{
      enabled: boolean;
      available: boolean;
      provider: string;
      model: string;
      demo_expires_at: string | null;
      is_expired: boolean;
      daily_limit_global: number;
      daily_used_global: number;
      daily_limit_user: number;
      daily_used_user: number;
      reason: string | null;
    }>("/api/v1/ai/status"),
  generateAIDecisionSummary: (decisionId: string, audience: "group" | "organizer" = "group") =>
    apiRequest<{
      decision_id: string;
      audience: "group" | "organizer";
      provider: string;
      model: string;
      decision_result: string;
      participation_summary: string;
      strongest_reasons: string[];
      trade_offs: string[];
      blockers: string[];
      organizer_rationale_draft: string;
      private_notes_included: boolean;
      ai_modified_official_data: false;
      disclaimer: string;
    }>(`/api/v1/ai/decisions/${decisionId}/summary`, {
      method: "POST",
      body: JSON.stringify({ audience }),
    }, 30000),
  askAITripAssistant: (tripId: string, question: string) =>
    apiRequest<{
      trip_id: string;
      provider: string;
      model: string;
      answer: string;
      recommendations: string[];
      trade_offs: string[];
      missing_information: string[];
      tools_used: string[];
      ai_modified_official_data: false;
      disclaimer: string;
    }>(`/api/v1/ai/trips/${tripId}/assistant`, {
      method: "POST",
      body: JSON.stringify({ question }),
    }, 30000),
  generateAIGroundedRecap: (tripId: string) =>
    apiRequest<{
      trip_id: string;
      provider: string;
      model: string;
      requires_human_approval: true;
      ai_modified_official_data: false;
      draft_title: string;
      draft_body: string;
      fact_citations: Array<{ fact_id: string; category: string; statement: string }>;
      disclaimer: string;
    }>(`/api/v1/ai/trips/${tripId}/recap-draft`, { method: "POST" }, 30000),
  listMyPreferences: () =>
    apiRequest<
      Array<{
        id: string;
        category: string;
        label: string;
        value: string;
        source_type: string;
        source_trip_id: string | null;
        status: string;
        created_at: string;
        updated_at: string;
      }>
    >("/api/v1/ai/preferences"),
  createMyPreference: (payload: { category: string; label: string; value: string }) =>
    apiRequest<{
      id: string;
      category: string;
      label: string;
      value: string;
      source_type: string;
      source_trip_id: string | null;
      status: string;
      created_at: string;
      updated_at: string;
    }>("/api/v1/ai/preferences", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  extractMyPreferences: () =>
    apiRequest<{
      extracted_count: number;
      provider: string;
      model: string;
      items: Array<{
        id: string;
        category: string;
        label: string;
        value: string;
        source_type: string;
        source_trip_id: string | null;
        status: string;
        created_at: string;
        updated_at: string;
      }>;
      disclaimer: string;
    }>("/api/v1/ai/preferences/extract", { method: "POST" }, 30000),
  updateMyPreference: (
    prefId: string,
    payload: { label?: string; value?: string; status?: "active" | "suppressed" },
  ) =>
    apiRequest<{
      id: string;
      category: string;
      label: string;
      value: string;
      source_type: string;
      source_trip_id: string | null;
      status: string;
      created_at: string;
      updated_at: string;
    }>(`/api/v1/ai/preferences/${prefId}`, {
      method: "PATCH",
      body: JSON.stringify(payload),
    }),
  deleteMyPreference: (prefId: string) =>
    apiRequest<{ deleted: boolean }>(`/api/v1/ai/preferences/${prefId}`, {
      method: "DELETE",
    }),
};
