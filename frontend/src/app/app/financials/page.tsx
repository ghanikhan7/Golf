"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";

export default function LegacyFinancialsRedirectPage() {
  const router = useRouter();

  useEffect(() => {
    router.replace("/app/commit-and-plan");
  }, [router]);

  return (
    <div className="flex min-h-[40vh] items-center justify-center text-xs text-[#526072]">
      Redirecting to Step 2 · Commit &amp; Plan...
    </div>
  );
}
