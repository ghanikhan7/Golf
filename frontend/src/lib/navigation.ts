export type ModuleIconKey =
  | "overview"
  | "groups"
  | "trips"
  | "decisions"
  | "commit_plan"
  | "golf"
  | "memories"
  | "discover"
  | "notifications"
  | "profile"
  | "settings"
  | "operations";

export type NavGroup = "Workspace" | "Trip Lifecycle" | "Account & Admin";

export interface AppNavItem {
  key: ModuleIconKey;
  title: string;
  href: string;
  group: NavGroup;
  phase: string;
  hideForGuest?: boolean;
  operationsOnly?: boolean;
}

export const APP_NAV_ITEMS: AppNavItem[] = [
  {
    key: "overview",
    title: "Overview",
    href: "/app",
    group: "Workspace",
    phase: "Command View",
  },
  {
    key: "groups",
    title: "My Groups",
    href: "/app/groups",
    group: "Workspace",
    phase: "Private Golf Societies",
  },
  {
    key: "trips",
    title: "My Trips",
    href: "/app/trips",
    group: "Workspace",
    phase: "Trip Hub",
  },
  {
    key: "decisions",
    title: "Step 1: Decide",
    href: "/app/decisions",
    group: "Trip Lifecycle",
    phase: "Options, Voting & Results",
  },
  {
    key: "commit_plan",
    title: "Step 2: Commit & Plan",
    href: "/app/commit-and-plan",
    group: "Trip Lifecycle",
    phase: "Roster, Itinerary, Obligations & Pay",
    hideForGuest: true,
  },
  {
    key: "golf",
    title: "Step 3: Play",
    href: "/app/golf",
    group: "Trip Lifecycle",
    phase: "Offline Scoring, Games & 3D Course",
  },
  {
    key: "memories",
    title: "Step 4: Close & Remember",
    href: "/app/memories",
    group: "Trip Lifecycle",
    phase: "Closure, Photos, Champions & Recaps",
  },
  {
    key: "discover",
    title: "Step 5: Discover & Perks",
    href: "/app/discover",
    group: "Trip Lifecycle",
    phase: "Curated Packages, Access & Loyalty",
  },
  {
    key: "notifications",
    title: "Notifications",
    href: "/app/notifications",
    group: "Account & Admin",
    phase: "Inbox",
  },
  {
    key: "profile",
    title: "Profile",
    href: "/app/profile",
    group: "Account & Admin",
    phase: "Preferences",
  },
  {
    key: "settings",
    title: "Settings",
    href: "/app/settings",
    group: "Account & Admin",
    phase: "Group & Account Preferences",
  },
  {
    key: "operations",
    title: "Operations",
    href: "/app/operations",
    group: "Account & Admin",
    phase: "Admin Console",
    operationsOnly: true,
  },
];

export function getNavItemByPath(pathname: string): AppNavItem {
  if (
    pathname === "/app/commit-and-plan" ||
    pathname === "/app/financials" ||
    pathname === "/app/plan" ||
    pathname === "/app/commit" ||
    pathname === "/app/pay"
  ) {
    return APP_NAV_ITEMS.find((i) => i.key === "commit_plan") ?? APP_NAV_ITEMS[0];
  }
  return APP_NAV_ITEMS.find((i) => i.href === pathname) ?? APP_NAV_ITEMS[0];
}
