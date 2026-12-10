"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  CheckCircle2,
  Compass,
  Crown,
  Info,
  ShieldCheck,
  UserCheck,
  UserPlus,
} from "lucide-react";
import { ApiClientError } from "@/lib/api";
import { useAuth } from "@/lib/auth-context";
import { Button } from "@/components/ui/Button";
import { useToast } from "@/components/ui/ToastProvider";

type SignupRoleChoice = "owner" | "admin" | "golfer";

const ROLE_OPTIONS: Array<{
  id: SignupRoleChoice;
  title: string;
  subtitle: string;
  bullets: string[];
  icon: typeof Crown;
  noticeTitle: string;
  noticeBody: string;
  submitLabel: string;
}> = [
  {
    id: "owner",
    title: "Owner",
    subtitle: "Start a new golf group",
    bullets: [
      "Create your own private golf group.",
      "Manage members, trips, decisions and group settings.",
    ],
    icon: Crown,
    noticeTitle: "Starting your own group",
    noticeBody:
      "After creating your account, you will be taken to Groups where you can create your new private golf group and become its Owner.",
    submitLabel: "Create Owner Account",
  },
  {
    id: "admin",
    title: "Admin",
    subtitle: "Help manage an existing group",
    bullets: [
      "Manage an existing golf group.",
      "Requires appointment or invitation by the Group Owner.",
    ],
    icon: ShieldCheck,
    noticeTitle: "Owner approval required for Admin access",
    noticeBody:
      "Selecting Admin does not automatically grant Admin permissions to any group. Your account will be created as a standard member until a Group Owner invites you and assigns Admin access.",
    submitLabel: "Create Account (Pending Owner Approval)",
  },
  {
    id: "golfer",
    title: "Golfer",
    subtitle: "Join a friend's golf trip",
    bullets: [
      "Join an existing golf group.",
      "Requires a private invitation link from the Group Owner/Admin.",
    ],
    icon: UserCheck,
    noticeTitle: "Joining via private invitation link",
    noticeBody:
      "Ask your Group Owner or Admin for your private invite link (sent via WhatsApp, text, or email). Opening that link after signing in connects you to your group's trip to RSVP and vote.",
    submitLabel: "Create Golfer Account",
  },
];

export default function SignupPage() {
  const router = useRouter();
  const { signup } = useAuth();
  const { pushToast } = useToast();

  const [selectedRole, setSelectedRole] = useState<SignupRoleChoice>("owner");
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const activeRoleMeta =
    ROLE_OPTIONS.find((r) => r.id === selectedRole) ?? ROLE_OPTIONS[0];

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      // Security rule: Never grant Admin automatically on signup.
      // Admin and Golfer registrations start with standard "golfer" platform role;
      // Owner starts as "organizer" and only becomes Owner of a NEW group they create.
      const backendRole = selectedRole === "owner" ? "organizer" : "golfer";
      await signup({
        full_name: fullName,
        email,
        password,
        platform_role: backendRole,
      });

      if (selectedRole === "owner") {
        pushToast(
          "success",
          "Account created — ready to start your group",
          "Create your private golf group now to become its Owner.",
        );
        router.push("/app/groups");
      } else if (selectedRole === "admin") {
        pushToast(
          "info",
          "Account created — Admin approval required",
          "Join your group via the Owner's invite link; the Group Owner will assign your Admin role.",
        );
        router.push("/app");
      } else {
        pushToast(
          "success",
          "Golfer account created",
          "Open the private invitation link from your Group Owner or Admin to join your trip.",
        );
        router.push("/app");
      }
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : "Sign-up failed.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-[#F7F4EE] px-4 py-10 sm:py-12">
      <div className="w-full max-w-2xl">
        <Link href="/" className="inline-flex items-center gap-2.5 text-[#0B1628]">
          <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#0B1628] text-[#B89652]">
            <Compass className="h-4 w-4" />
          </span>
          <span className="font-editorial text-xl font-semibold tracking-wider">
            SQUEEZ Golf Trips
          </span>
        </Link>

        <div className="card-elevated mt-6 rounded-2xl p-6 sm:p-8">
          <p className="text-[11px] font-semibold tracking-[0.18em] text-[#8A7344] uppercase">
            Get Started
          </p>
          <h1 className="font-editorial mt-1 text-3xl font-semibold text-[#132033]">
            Create your SQUEEZ account
          </h1>
          <p className="mt-1 text-xs text-[#526072]">
            Choose how you plan to use SQUEEZ, then enter your details below.
          </p>

          {error ? (
            <div className="mt-4 rounded-lg border border-[#FCA5A5] bg-[#FEF2F2] px-3.5 py-2.5 text-xs text-[#991B1B]">
              {error}
            </div>
          ) : null}

          <form onSubmit={handleSubmit} className="mt-6 space-y-6">
            {/* Select Your Role */}
            <div>
              <label className="block text-xs font-semibold tracking-[0.12em] text-[#132033] uppercase">
                Select Your Role
              </label>
              <div
                className="mt-2.5 grid gap-3 sm:grid-cols-3"
                role="radiogroup"
                aria-label="Select Your Role"
              >
                {ROLE_OPTIONS.map((role) => {
                  const Icon = role.icon;
                  const isSelected = selectedRole === role.id;
                  return (
                    <button
                      key={role.id}
                      type="button"
                      role="radio"
                      aria-checked={isSelected}
                      onClick={() => setSelectedRole(role.id)}
                      className={`group relative flex flex-col rounded-xl border p-4 text-left transition-all ${
                        isSelected
                          ? "border-[#B89652] bg-[#0B1628] text-[#FDFCF9] shadow-md ring-2 ring-[#B89652]/30"
                          : "border-[#D8CEBE] bg-[#FDFCF9] text-[#132033] hover:border-[#B89652]"
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span
                          className={`flex h-8 w-8 items-center justify-center rounded-lg ${
                            isSelected
                              ? "bg-[#152847] text-[#B89652]"
                              : "bg-[#F3ECDC] text-[#7A6234]"
                          }`}
                        >
                          <Icon className="h-4 w-4" />
                        </span>
                        {isSelected ? (
                          <CheckCircle2 className="h-4 w-4 text-[#B89652]" />
                        ) : (
                          <span className="h-4 w-4 rounded-full border border-[#D8CEBE]" />
                        )}
                      </div>
                      <p className="font-editorial mt-3 text-lg font-semibold">{role.title}</p>
                      <p
                        className={`text-[11px] font-medium ${
                          isSelected ? "text-[#E5C98B]" : "text-[#8A7344]"
                        }`}
                      >
                        {role.subtitle}
                      </p>
                      <ul
                        className={`mt-2.5 space-y-1 text-[11px] leading-snug ${
                          isSelected ? "text-[#CBD5E1]" : "text-[#526072]"
                        }`}
                      >
                        {role.bullets.map((b) => (
                          <li key={b}>• {b}</li>
                        ))}
                      </ul>
                    </button>
                  );
                })}
              </div>

              {/* Role-specific guidance callout */}
              <div
                className={`mt-3 flex items-start gap-2.5 rounded-xl border px-3.5 py-2.5 text-xs ${
                  selectedRole === "admin"
                    ? "border-[#D9A75A] bg-[#FEF8EC] text-[#6E4F1D]"
                    : "border-[#DFCFA9] bg-[#F3ECDC]/60 text-[#5C4A26]"
                }`}
              >
                <Info className="mt-0.5 h-4 w-4 shrink-0 text-[#8A7344]" />
                <div>
                  <p className="font-semibold text-[#0B1628]">{activeRoleMeta.noticeTitle}</p>
                  <p className="mt-0.5 leading-relaxed">{activeRoleMeta.noticeBody}</p>
                </div>
              </div>
            </div>

            {/* Account Credentials */}
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="sm:col-span-2">
                <label className="block text-xs font-semibold text-[#132033]">Full Name</label>
                <input
                  type="text"
                  required
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder="Jordan Palmer"
                  className="mt-1.5 w-full rounded-lg border border-[#D8CEBE] bg-[#FDFCF9] px-3.5 py-2.5 text-sm focus:border-[#B89652] focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#132033]">Email</label>
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="jordan@example.com"
                  className="mt-1.5 w-full rounded-lg border border-[#D8CEBE] bg-[#FDFCF9] px-3.5 py-2.5 text-sm focus:border-[#B89652] focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#132033]">Password</label>
                <input
                  type="password"
                  required
                  minLength={6}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="At least 6 characters"
                  className="mt-1.5 w-full rounded-lg border border-[#D8CEBE] bg-[#FDFCF9] px-3.5 py-2.5 text-sm focus:border-[#B89652] focus:outline-none"
                />
              </div>
            </div>

            <Button type="submit" variant="primary" loading={submitting} className="w-full">
              <UserPlus className="h-4 w-4 text-[#B89652]" />
              {activeRoleMeta.submitLabel}
            </Button>
          </form>

          <p className="mt-5 text-center text-xs text-[#526072]">
            Already registered?{" "}
            <Link href="/login" className="font-semibold text-[#0B1628] hover:underline">
              Sign in or try 3-Role Demo Login
            </Link>
          </p>
        </div>
      </div>
    </div>
  );
}
