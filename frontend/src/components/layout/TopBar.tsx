"use client";

import { usePathname } from "next/navigation";
import { Menu } from "lucide-react";
import { getNavItemByPath } from "@/lib/navigation";
import { useAuth } from "@/lib/auth-context";
import { useSelectedTrip } from "@/lib/trip-context";
import { Badge } from "@/components/ui/Badge";
import { useToast } from "@/components/ui/ToastProvider";

const DEMO_ROLE_SWITCHES = [
  { label: "Owner (Graham)", email: "graham@squeez.demo" },
  { label: "Admin (Claire)", email: "claire@squeez.demo" },
  { label: "Golfer (Jordan)", email: "jordan@squeez.demo" },
];

function displayRoleLabel(groupRole: string | null, platformRole: string): string {
  if (groupRole === "owner") return "Owner";
  if (groupRole === "admin") return "Admin";
  if (groupRole === "invited_golfer") return "Golfer";
  if (platformRole === "organizer") return "Owner";
  if (platformRole === "co_organizer") return "Admin";
  return "Golfer";
}

interface TopBarProps {
  onOpenMenu: () => void;
}

export function TopBar({ onOpenMenu }: TopBarProps) {
  const pathname = usePathname();
  const activeItem = getNavItemByPath(pathname);
  const { user, isDemoSession, demoLogin } = useAuth();
  const { trips, selectedTripId, setSelectedTripId, activeGroupRole } = useSelectedTrip();
  const { pushToast } = useToast();

  const handleRoleSwitch = async (email: string) => {
    try {
      const switched = await demoLogin(email);
      pushToast(
        "info",
        `Switched to ${switched.full_name}`,
        `Now viewing SQUEEZ as ${displayRoleLabel(null, switched.platform_role)}.`,
      );
    } catch {
      pushToast("error", "Role switch failed", "Ensure FastAPI backend is running.");
    }
  };

  return (
    <header className="sticky top-0 z-20 border-b border-[#E6DFD3] bg-[#FDFCF9]/95 backdrop-blur-xs">
      <div className="mx-auto flex min-h-14 max-w-6xl flex-wrap items-center justify-between gap-2 px-4 py-2 sm:min-h-16 sm:gap-3 sm:px-6 lg:px-8">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={onOpenMenu}
            aria-label="Open navigation menu"
            className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-[#E6DFD3] bg-[#F7F4EE] text-[#132033] hover:border-[#B89652] lg:hidden"
          >
            <Menu className="h-4 w-4" />
          </button>

          <div className="min-w-0">
            <p className="text-[10px] font-semibold tracking-[0.18em] text-[#8A7344] uppercase">
              {activeItem.group} · {activeItem.phase}
            </p>
            <p className="font-editorial truncate text-lg font-semibold text-[#132033]">
              {activeItem.title}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {user && trips.length > 0 ? (
            <label className="flex items-center gap-1.5 rounded-lg border border-[#D8CEBE] bg-[#F7F4EE] px-2.5 py-1 text-xs">
              <span className="hidden font-semibold text-[#526072] md:inline">
                Trip:
              </span>
              <select
                aria-label="Select Active Trip Across All Steps"
                value={selectedTripId}
                onChange={(e) => setSelectedTripId(e.target.value)}
                className="max-w-[165px] truncate bg-transparent text-xs font-semibold text-[#0B1628] focus:outline-none sm:max-w-[200px]"
              >
                {trips.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.title} {t.is_archived ? "(Archived)" : ""}
                  </option>
                ))}
              </select>
            </label>
          ) : null}

          {user && isDemoSession ? (
            <label className="flex items-center gap-1.5 rounded-lg border border-[#DFCFA9] bg-[#F3ECDC]/70 px-2.5 py-1 text-xs">
              <span className="hidden font-semibold text-[#7A6234] md:inline">
                View as:
              </span>
              <select
                aria-label="Switch Demo Role"
                value={user.email}
                onChange={(e) => handleRoleSwitch(e.target.value)}
                className="bg-transparent text-xs font-semibold text-[#0B1628] focus:outline-none"
              >
                {DEMO_ROLE_SWITCHES.map((opt) => (
                  <option key={opt.email} value={opt.email}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </label>
          ) : user ? (
            <Badge variant="neutral" className="hidden sm:inline-flex">
              {displayRoleLabel(activeGroupRole, user.platform_role)}
            </Badge>
          ) : null}
        </div>
      </div>
    </header>
  );
}
