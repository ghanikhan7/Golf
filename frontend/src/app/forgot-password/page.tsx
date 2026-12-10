"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";
import { Compass, MailCheck } from "lucide-react";
import { api, ApiClientError } from "@/lib/api";
import { Button } from "@/components/ui/Button";

export default function ForgotPasswordPage() {
  const [email, setEmail] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [devToken, setDevToken] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    try {
      const res = await api.forgotPassword(email);
      setStatusMsg(res.message);
      setDevToken(res.dev_reset_token);
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : "Request failed.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-[#F7F4EE] px-4 py-12">
      <div className="w-full max-w-md">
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
            Account Recovery (Simulated Prototype)
          </p>
          <h1 className="font-editorial mt-1 text-3xl font-semibold text-[#132033]">
            Forgot password
          </h1>
          <p className="mt-1 text-xs text-[#526072]">
            Enter your account email to generate a prototype password reset token.
          </p>

          {error ? (
            <div className="mt-4 rounded-lg border border-[#FCA5A5] bg-[#FEF2F2] px-3.5 py-2.5 text-xs text-[#991B1B]">
              {error}
            </div>
          ) : null}

          {statusMsg ? (
            <div className="mt-4 space-y-2 rounded-xl border border-[#C5DAD0] bg-[#E8F0EC] p-4 text-xs text-[#234B3A]">
              <p className="font-semibold">{statusMsg}</p>
              {devToken ? (
                <p>
                  Prototype reset token:{" "}
                  <code className="rounded bg-[#FDFCF9] px-2 py-0.5 font-bold text-[#0B1628]">
                    {devToken}
                  </code>
                </p>
              ) : null}
              <Link
                href={`/reset-password?email=${encodeURIComponent(email)}${devToken ? `&token=${encodeURIComponent(devToken)}` : ""}`}
                className="inline-block pt-1 font-semibold underline"
              >
                Continue to Reset Password →
              </Link>
            </div>
          ) : null}

          <form onSubmit={handleSubmit} className="mt-5 space-y-4">
            <div>
              <label className="block text-xs font-semibold text-[#132033]">Email</label>
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@example.com"
                className="mt-1.5 w-full rounded-lg border border-[#D8CEBE] bg-[#FDFCF9] px-3.5 py-2.5 text-sm focus:border-[#B89652] focus:outline-none"
              />
            </div>
            <Button type="submit" variant="primary" loading={submitting} className="w-full">
              <MailCheck className="h-4 w-4 text-[#B89652]" />
              Generate Reset Token
            </Button>
          </form>

          <p className="mt-5 text-center text-xs text-[#526072]">
            <Link href="/login" className="font-semibold text-[#0B1628] hover:underline">
              Back to Sign In
            </Link>
          </p>
        </div>
      </div>
    </div>
  );
}
