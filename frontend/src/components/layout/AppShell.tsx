"use client";

import { useState, type ReactNode } from "react";
import Link from "next/link";
import { Compass, ShieldAlert } from "lucide-react";
import { useAuth } from "@/lib/auth-context";
import { TripProvider } from "@/lib/trip-context";
import { Sidebar } from "@/components/layout/Sidebar";
import { TopBar } from "@/components/layout/TopBar";
import { Button } from "@/components/ui/Button";

interface AppShellProps {
  children: ReactNode;
}

export function AppShell({ children }: AppShellProps) {
  const [mobileOpen, setMobileOpen] = useState(false);
  const { user, loading, demoLogin } = useAuth();
  const [launchingDemo, setLaunchingDemo] = useState(false);

  const launchOrganizerDemo = async () => {
    setLaunchingDemo(true);
    try {
      await demoLogin("graham@squeez.demo");
    } finally {
      setLaunchingDemo(false);
    }
  };

  return (
    <TripProvider>
      <div className="min-h-screen bg-[#F7F4EE] text-[#132033]">
      <Sidebar mobileOpen={mobileOpen} onClose={() => setMobileOpen(false)} />
      <div className="flex min-h-screen min-w-0 flex-col overflow-x-clip lg:pl-68">
        <TopBar onOpenMenu={() => setMobileOpen(true)} />
        <main className="min-w-0 flex-1 px-4 py-6 sm:px-6 lg:px-8 lg:py-9">
          <div className="mx-auto min-w-0 max-w-6xl">
            {!loading && !user ? (
              <div className="card-elevated mx-auto max-w-lg rounded-2xl p-8 text-center">
                <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl bg-[#0B1628] text-[#B89652]">
                  <Compass className="h-6 w-6" />
                </div>
                <h1 className="font-editorial mt-4 text-3xl font-semibold text-[#132033]">
                  Sign in to access the SQUEEZ workspace
                </h1>
                <p className="mt-2 text-sm text-[#526072]">
                  All trip decisions, private notes, and financial ledgers are
                  role-scoped. Sign in with your account or launch an evaluation
                  demo session.
                </p>
                <div className="mt-4 flex items-center justify-center gap-2 rounded-lg border border-[#DFCFA9] bg-[#F3ECDC]/70 px-3 py-2 text-xs text-[#6E5629]">
                  <ShieldAlert className="h-4 w-4 shrink-0" />
                  <span>Demo login is separated from production authentication.</span>
                </div>
                <div className="mt-6 flex flex-wrap justify-center gap-3">
                  <Button
                    variant="gold"
                    loading={launchingDemo}
                    onClick={launchOrganizerDemo}
                  >
                    Launch Demo as Organizer (Graham)
                  </Button>
                  <Link
                    href="/login"
                    className="inline-flex items-center rounded-lg border border-[#D8CEBE] bg-[#FDFCF9] px-4 py-2 text-sm font-medium text-[#132033] hover:border-[#B89652]"
                  >
                    Choose Role / Sign In
                  </Link>
                </div>
              </div>
            ) : (
              children
            )}
          </div>
        </main>
      </div>
    </div>
    </TripProvider>
  );
}
