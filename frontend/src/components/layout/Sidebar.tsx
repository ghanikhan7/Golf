"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  Award,
  Bell,
  Compass,
  Flag,
  LayoutDashboard,
  LogOut,
  Map,
  Plane,
  Receipt,
  Settings,
  Shield,
  UserCircle,
  Users,
  Vote,
  X,
} from "lucide-react";
import { useAuth } from "@/lib/auth-context";
import { useSelectedTrip } from "@/lib/trip-context";
import { type ModuleIconKey } from "@/lib/navigation";

const ICON_MAP: Record<ModuleIconKey, React.ComponentType<{ className?: string }>> = {
  overview: LayoutDashboard,
  groups: Users,
  trips: Plane,
  decisions: Vote,
  commit_plan: Receipt,
  golf: Flag,
  memories: Award,
  discover: Map,
  notifications: Bell,
  profile: UserCircle,
  settings: Settings,
  operations: Shield,
};

interface NavSection {
  heading: string;
  items: Array<{
    key: ModuleIconKey;
    title: string;
    href: string;
  }>;
}

function getSectionsForRole(effectiveRole: "owner" | "admin" | "golfer"): NavSection[] {
  if (effectiveRole === "owner") {
    return [
      {
        heading: "Owner Workspace",
        items: [
          { key: "overview", title: "Owner Dashboard", href: "/app" },
          { key: "groups", title: "Group Administration", href: "/app/groups" },
          { key: "trips", title: "Trip Management", href: "/app/trips" },
        ],
      },
      {
        heading: "Trip Lifecycle",
        items: [
          { key: "decisions", title: "Step 1: Decide", href: "/app/decisions" },
          { key: "commit_plan", title: "Step 2: Commit & Plan", href: "/app/commit-and-plan" },
          { key: "golf", title: "Step 3: Play", href: "/app/golf" },
          { key: "memories", title: "Step 4: Close & Remember", href: "/app/memories" },
          { key: "discover", title: "Step 5: Discover & Perks", href: "/app/discover" },
        ],
      },
      {
        heading: "Account & Controls",
        items: [
          { key: "notifications", title: "Notifications", href: "/app/notifications" },
          { key: "profile", title: "Profile", href: "/app/profile" },
          { key: "settings", title: "Group & System Settings", href: "/app/settings" },
        ],
      },
    ];
  }

  if (effectiveRole === "admin") {
    return [
      {
        heading: "Delegated Admin",
        items: [
          { key: "overview", title: "Admin Dashboard", href: "/app" },
          { key: "groups", title: "Members & Announcements", href: "/app/groups" },
          { key: "trips", title: "Trip Overview", href: "/app/trips" },
        ],
      },
      {
        heading: "Trip Lifecycle",
        items: [
          { key: "decisions", title: "Step 1: Decide", href: "/app/decisions" },
          { key: "commit_plan", title: "Step 2: Plan & My Bill", href: "/app/commit-and-plan" },
          { key: "golf", title: "Step 3: Play", href: "/app/golf" },
          { key: "memories", title: "Step 4: Photos & Memories", href: "/app/memories" },
          { key: "discover", title: "Step 5: Discover & Perks", href: "/app/discover" },
        ],
      },
      {
        heading: "Account",
        items: [
          { key: "notifications", title: "Notifications", href: "/app/notifications" },
          { key: "profile", title: "Profile", href: "/app/profile" },
        ],
      },
    ];
  }

  // Golfer — clean participant-focused navigation (no group admin, no exposure, no settings)
  return [
    {
      heading: "My Golf Trip",
      items: [
        { key: "overview", title: "My Dashboard", href: "/app" },
        { key: "decisions", title: "Step 1: Decide & Vote", href: "/app/decisions" },
        { key: "commit_plan", title: "Step 2: My Plan & Bill", href: "/app/commit-and-plan" },
        { key: "golf", title: "Step 3: Play & Scorecard", href: "/app/golf" },
        { key: "memories", title: "Step 4: Photos & Memories", href: "/app/memories" },
      ],
    },
    {
      heading: "Account",
      items: [
        { key: "notifications", title: "Notifications", href: "/app/notifications" },
        { key: "profile", title: "My Profile", href: "/app/profile" },
      ],
    },
  ];
}

interface SidebarProps {
  mobileOpen: boolean;
  onClose: () => void;
}

export function Sidebar({ mobileOpen, onClose }: SidebarProps) {
  const pathname = usePathname();
  const { user, isDemoSession, logout } = useAuth();
  const { activeGroupRole } = useSelectedTrip();

  const effectiveRole: "owner" | "admin" | "golfer" =
    activeGroupRole === "owner"
      ? "owner"
      : activeGroupRole === "admin"
        ? "admin"
        : activeGroupRole === "invited_golfer"
          ? "golfer"
          : user?.platform_role === "organizer"
            ? "owner"
            : user?.platform_role === "co_organizer"
              ? "admin"
              : "golfer";

  const sections = getSectionsForRole(effectiveRole);
  const roleBadgeLabel =
    effectiveRole === "owner" ? "Owner" : effectiveRole === "admin" ? "Admin" : "Golfer";

  const navContent = (
    <div className="flex h-full flex-col bg-[#0B1628] text-[#F7F4EE]">
      <div className="flex items-center justify-between border-b border-[#1B3154] px-6 py-5">
        <Link href="/" onClick={onClose} className="group block">
          <div className="flex items-center gap-2.5">
            <span className="flex h-8 w-8 items-center justify-center rounded-md border border-[#B89652]/50 bg-[#11223D] text-[#B89652]">
              <Compass className="h-4 w-4" />
            </span>
            <div>
              <span className="font-editorial block text-xl font-semibold tracking-wider text-[#FDFCF9]">
                SQUEEZ
              </span>
              <span className="block text-[10px] font-medium tracking-[0.22em] text-[#B89652] uppercase">
                Golf Trips
              </span>
            </div>
          </div>
        </Link>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close navigation menu"
          className="rounded-md p-1.5 text-[#94A3B8] hover:bg-[#11223D] hover:text-[#F7F4EE] lg:hidden"
        >
          <X className="h-5 w-5" />
        </button>
      </div>

      <nav
        aria-label="Application Navigation"
        className="flex-1 space-y-5 overflow-y-auto px-3 py-5"
      >
        {sections.map((section) => (
          <div key={section.heading}>
            <p className="px-3 pb-1.5 text-[10px] font-semibold tracking-[0.2em] text-[#8A99AE] uppercase">
              {section.heading}
            </p>
            <ul className="space-y-0.5">
              {section.items.map((item) => {
                const Icon = ICON_MAP[item.key];
                const isActive =
                  pathname === item.href ||
                  (item.key === "commit_plan" &&
                    (pathname === "/app/commit-and-plan" ||
                      pathname === "/app/plan" ||
                      pathname === "/app/commit" ||
                      pathname === "/app/pay" ||
                      pathname === "/app/financials"));
                return (
                  <li key={item.key}>
                    <Link
                      href={item.href}
                      onClick={onClose}
                      className={`relative flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-colors ${
                        isActive
                          ? "bg-[#11223D] text-[#FDFCF9]"
                          : "text-[#B6C2D1] hover:bg-[#11223D]/60 hover:text-[#FDFCF9]"
                      }`}
                    >
                      {isActive ? (
                        <span className="absolute top-1.5 bottom-1.5 left-0 w-0.5 rounded-full bg-[#B89652]" />
                      ) : null}
                      <Icon
                        className={`h-4 w-4 shrink-0 ${
                          isActive ? "text-[#B89652]" : "text-[#7C8DA3]"
                        }`}
                      />
                      <span className="truncate">{item.title}</span>
                    </Link>
                  </li>
                );
              })}
            </ul>
          </div>
        ))}
      </nav>

      <div className="border-t border-[#1B3154] px-4 py-4">
        {user ? (
          <div className="rounded-lg border border-[#1B3154] bg-[#11223D]/80 p-3">
            <div className="flex items-center justify-between gap-2">
              <div className="min-w-0">
                <p className="truncate text-xs font-semibold text-[#FDFCF9]">{user.full_name}</p>
                <p className="truncate text-[10px] tracking-wider text-[#B89652] uppercase">
                  {roleBadgeLabel} {isDemoSession ? "· Demo" : ""}
                </p>
              </div>
              <button
                type="button"
                onClick={logout}
                title="Sign out"
                aria-label="Sign out"
                className="rounded-md p-1.5 text-[#9FB0C4] hover:bg-[#1B3154] hover:text-[#FDFCF9]"
              >
                <LogOut className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        ) : (
          <Link
            href="/login"
            className="block rounded-lg bg-[#B89652] px-3 py-2 text-center text-xs font-semibold text-[#0B1628]"
          >
            Sign In / 3-Role Demo
          </Link>
        )}
      </div>
    </div>
  );

  return (
    <>
      <aside className="hidden lg:fixed lg:inset-y-0 lg:left-0 lg:z-30 lg:block lg:w-68 lg:border-r lg:border-[#1B3154]">
        {navContent}
      </aside>

      {mobileOpen ? (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div
            className="fixed inset-0 bg-[#0B1628]/60 backdrop-blur-xs"
            onClick={onClose}
            aria-hidden="true"
          />
          <div className="relative z-10 w-72 max-w-[85vw]">{navContent}</div>
        </div>
      ) : null}
    </>
  );
}
