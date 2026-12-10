"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowRight,
  Compass,
  Crown,
  KeyRound,
  ShieldAlert,
  ShieldCheck,
  UserCheck,
} from "lucide-react";
import { ApiClientError } from "@/lib/api";
import { useAuth } from "@/lib/auth-context";
import { Button } from "@/components/ui/Button";
import { Badge } from "@/components/ui/Badge";
import { useToast } from "@/components/ui/ToastProvider";

const THREE_ROLE_DEMOS = [
  {
    roleLabel: "Owner",
    name: "Graham Mercer",
    email: "graham@squeez.demo",
    icon: Crown,
    summary:
      "Full group & trip management: invite/remove members, appoint/remove delegated Admins, manage decisions, financial exposure, and trip photos.",
  },
  {
    roleLabel: "Admin",
    name: "Claire Vance",
    email: "claire@squeez.demo",
    icon: ShieldCheck,
    summary:
      "Delegated group admin: assist with member management, trip planning, announcements, trip photos, and decisions (cannot remove Owner or transfer ownership).",
  },
  {
    roleLabel: "Golfer",
    name: "Jordan Brooks",
    email: "jordan@squeez.demo",
    icon: UserCheck,
    summary:
      "Invited golfer experience: vote with preferences, RSVP, view itinerary, see only your own itemized bill & payment history, score golf, and view approved photos.",
  },
] as const;

export default function LoginPage() {
  const router = useRouter();
  const { login, demoLogin } = useAuth();
  const { pushToast } = useToast();

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleLogin = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      await login(email, password);
      pushToast("success", "Signed in", "Welcome back to SQUEEZ Golf Trips.");
      router.push("/app");
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : "Sign-in failed.");
    } finally {
      setSubmitting(false);
    }
  };

  const handleDemoLogin = async (demoEmail: string, roleLabel: string) => {
    setError(null);
    setSubmitting(true);
    try {
      const user = await demoLogin(demoEmail);
      pushToast(
        "info",
        `Demo Session: ${user.full_name}`,
        `Viewing SQUEEZ as ${roleLabel} (Evaluation Demo Mode)`,
      );
      router.push("/app");
    } catch (err) {
      setError(
        err instanceof ApiClientError
          ? err.message
          : "Unable to start demo session. Ensure FastAPI is running on port 8000.",
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#F7F4EE] text-[#132033]">
      <div className="mx-auto grid min-h-screen max-w-6xl items-center gap-10 px-4 py-12 sm:px-6 lg:grid-cols-12 lg:px-8">
        {/* Left: Standard Email & Password Login */}
        <div className="lg:col-span-5">
          <Link href="/" className="inline-flex items-center gap-2.5 text-[#0B1628]">
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#0B1628] text-[#B89652]">
              <Compass className="h-4 w-4" />
            </span>
            <span className="font-editorial text-xl font-semibold tracking-wider">
              SQUEEZ Golf Trips
            </span>
          </Link>

          <div className="card-elevated mt-6 rounded-2xl p-7">
            <p className="text-[11px] font-semibold tracking-[0.18em] text-[#8A7344] uppercase">
              Account Sign In
            </p>
            <h1 className="font-editorial mt-1 text-3xl font-semibold text-[#132033]">
              Welcome back
            </h1>
            <p className="mt-1 text-xs text-[#526072]">
              Sign in with your email and password, or launch one of the three group-role
              evaluation accounts on the right.
            </p>

            {error ? (
              <div className="mt-4 rounded-lg border border-[#FCA5A5] bg-[#FEF2F2] px-3.5 py-2.5 text-xs text-[#991B1B]">
                {error}
              </div>
            ) : null}

            <form onSubmit={handleLogin} className="mt-5 space-y-4">
              <div>
                <label className="block text-xs font-semibold text-[#132033]">
                  Email address
                </label>
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@example.com"
                  className="mt-1.5 w-full rounded-lg border border-[#D8CEBE] bg-[#FDFCF9] px-3.5 py-2.5 text-sm focus:border-[#B89652] focus:outline-none"
                />
              </div>
              <div>
                <div className="flex items-center justify-between">
                  <label className="block text-xs font-semibold text-[#132033]">
                    Password
                  </label>
                  <Link
                    href="/forgot-password"
                    className="text-xs font-medium text-[#8A7344] hover:underline"
                  >
                    Forgot password?
                  </Link>
                </div>
                <input
                  type="password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                  className="mt-1.5 w-full rounded-lg border border-[#D8CEBE] bg-[#FDFCF9] px-3.5 py-2.5 text-sm focus:border-[#B89652] focus:outline-none"
                />
              </div>
              <Button type="submit" variant="primary" loading={submitting} className="w-full">
                <KeyRound className="h-4 w-4 text-[#B89652]" />
                Sign In
              </Button>
            </form>

            <p className="mt-5 text-center text-xs text-[#526072]">
              New to SQUEEZ?{" "}
              <Link href="/signup" className="font-semibold text-[#0B1628] hover:underline">
                Create an account
              </Link>
            </p>
          </div>
        </div>

        {/* Right: Three Group-Role Demo Logins (Owner, Admin, Golfer) */}
        <div className="lg:col-span-7">
          <div className="rounded-2xl border border-[#1B3154] bg-[#0B1628] p-7 text-[#F7F4EE]">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <ShieldAlert className="h-4 w-4 text-[#B89652]" />
                <span className="text-[11px] font-semibold tracking-[0.18em] text-[#B89652] uppercase">
                  Evaluation Demo Login (3 Group Roles)
                </span>
              </div>
              <Badge variant="gold">Demo Auth Mode</Badge>
            </div>
            <h2 className="font-editorial mt-2 text-2xl font-semibold text-[#FDFCF9]">
              Experience SQUEEZ as Owner, Admin, or Golfer
            </h2>
            <p className="mt-1.5 text-xs leading-relaxed text-[#CBD5E1]">
              Permissions are enforced in both backend APIs and UI components on{" "}
              <strong>Pinehurst &amp; Links Founders Club</strong>. Standard password for all demo
              accounts: <code className="text-[#E5C98B]">SqueezDemo2026!</code>
            </p>

            <div className="mt-6 space-y-3">
              {THREE_ROLE_DEMOS.map((demo) => {
                const Icon = demo.icon;
                return (
                  <button
                    key={demo.email}
                    type="button"
                    disabled={submitting}
                    onClick={() => handleDemoLogin(demo.email, demo.roleLabel)}
                    className="group flex w-full items-start justify-between gap-4 rounded-xl border border-[#1B3154] bg-[#11223D]/80 p-4 text-left transition-all hover:border-[#B89652] hover:bg-[#162C4E] disabled:opacity-60"
                  >
                    <div className="flex items-start gap-3">
                      <span className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-[#B89652]/50 bg-[#0B1628] text-[#B89652]">
                        <Icon className="h-4 w-4" />
                      </span>
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-sm font-semibold text-[#FDFCF9]">
                            {demo.roleLabel} — {demo.name}
                          </span>
                          <span className="text-[11px] text-[#94A3B8]">{demo.email}</span>
                        </div>
                        <p className="mt-1 text-xs leading-relaxed text-[#CBD5E1]">
                          {demo.summary}
                        </p>
                      </div>
                    </div>
                    <ArrowRight className="mt-1 h-4 w-4 shrink-0 text-[#B89652] transition-transform group-hover:translate-x-0.5" />
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
