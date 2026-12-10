"use client";

import { Suspense, useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Compass, LockKeyhole } from "lucide-react";
import { api, ApiClientError } from "@/lib/api";
import { Button } from "@/components/ui/Button";
import { useToast } from "@/components/ui/ToastProvider";

function ResetPasswordForm() {
  const router = useRouter();
  const params = useSearchParams();
  const { pushToast } = useToast();

  const [email, setEmail] = useState(params.get("email") || "");
  const [token, setToken] = useState(params.get("token") || "");
  const [newPassword, setNewPassword] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    try {
      await api.resetPassword({ email, reset_token: token, new_password: newPassword });
      pushToast("success", "Password updated", "Sign in with your new password.");
      router.push("/login");
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : "Reset failed.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} className="mt-5 space-y-4">
      {error ? (
        <div className="rounded-lg border border-[#FCA5A5] bg-[#FEF2F2] px-3.5 py-2.5 text-xs text-[#991B1B]">
          {error}
        </div>
      ) : null}
      <div>
        <label className="block text-xs font-semibold text-[#132033]">Email</label>
        <input
          type="email"
          required
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          className="mt-1.5 w-full rounded-lg border border-[#D8CEBE] bg-[#FDFCF9] px-3.5 py-2.5 text-sm"
        />
      </div>
      <div>
        <label className="block text-xs font-semibold text-[#132033]">Reset Token</label>
        <input
          type="text"
          required
          value={token}
          onChange={(e) => setToken(e.target.value)}
          placeholder="SQZ-XXXXXXXX"
          className="mt-1.5 w-full rounded-lg border border-[#D8CEBE] bg-[#FDFCF9] px-3.5 py-2.5 text-sm"
        />
      </div>
      <div>
        <label className="block text-xs font-semibold text-[#132033]">New Password</label>
        <input
          type="password"
          required
          minLength={6}
          value={newPassword}
          onChange={(e) => setNewPassword(e.target.value)}
          className="mt-1.5 w-full rounded-lg border border-[#D8CEBE] bg-[#FDFCF9] px-3.5 py-2.5 text-sm"
        />
      </div>
      <Button type="submit" variant="primary" loading={submitting} className="w-full">
        <LockKeyhole className="h-4 w-4 text-[#B89652]" />
        Reset Password
      </Button>
    </form>
  );
}

export default function ResetPasswordPage() {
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
            Account Recovery
          </p>
          <h1 className="font-editorial mt-1 text-3xl font-semibold text-[#132033]">
            Set new password
          </h1>
          <Suspense fallback={<p className="mt-4 text-xs text-[#526072]">Loading...</p>}>
            <ResetPasswordForm />
          </Suspense>
        </div>
      </div>
    </div>
  );
}
