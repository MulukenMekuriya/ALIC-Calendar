/**
 * The app shell's map of modules, sidebar groups and top-bar tabs.
 *
 * Visibility rules are carried over unchanged from the old sidebar:
 *   - Calendar, Budget and Inventory need a staff tier; Administration needs
 *     admin (the old STAFF_ONLY_SECTIONS + adminOnly flags).
 *   - People, Kids and Giving are gated on CAPABILITIES, never on tier. The
 *     long comments that used to live in DashboardLayout explain why (kids
 *     leaders and offering counters sit at 'member' tier); the rule is the
 *     same here.
 *   - Follow-up is shown to the contributor tier only, by request.
 *   - My Church is for everyone and lives on the user card, not in a group.
 *
 * Nav visibility is not the control: ProtectedRoute and RLS are. This file
 * only decides what is offered.
 */
import type { ComponentType } from "react";
import {
  CalendarDays,
  UsersRound,
  Smile,
  HeartHandshake,
  BarChart3,
  Package,
  ShieldCheck,
  UserCircle,
  HandHeart,
} from "lucide-react";

export type ModuleKey =
  | "calendar"
  | "people"
  | "kids"
  | "giving"
  | "budget"
  | "inventory"
  | "admin"
  | "ministry"
  | "my";

export interface RouteTab {
  label: string;
  href: string;
  isActive: (path: string) => boolean;
  /** Full page load, as the old "external" sidebar links did. */
  hardNav?: boolean;
  /** Hide this tab on these paths (e.g. when the page supplies its own tabs). */
  hideOn?: (path: string) => boolean;
}

export interface AppModule {
  key: ModuleKey;
  label: string;
  /** Shorter label for the phone bottom bar, where space is tight. */
  shortLabel?: string;
  /** Title shown in the top bar (can be longer than the sidebar label). */
  title: string;
  icon: ComponentType<{ className?: string }>;
  href: string;
  owns: (path: string) => boolean;
  tabs: RouteTab[];
  /** Detail pages: shown as "Module / Detail", tabs hidden, back arrow on phones. */
  detail?: (path: string) => string | null;
}

export interface NavGroup {
  label: string;
  modules: AppModule[];
}

/**
 * Who may open /kids. kids.checkin is in it since Mulu's 2 Dec change: a
 * teacher lands on Live and sees only "Still here" for their own room(s).
 */
export const KIDS_PAGE_REQUIRES = ["kids.read", "kids.write", "kids.checkin"] as const;

export interface NavPermissions {
  isAdmin: boolean;
  isStaff: boolean;
  isContributor: boolean;
  canViewMembers: boolean;
  canViewKids: boolean;
  canRunStation: boolean;
  canViewGiving: boolean;
  /** church.my_care_workspaces() returned at least one row in this branch. */
  hasCareWorkspace?: boolean;
}

const is = (...paths: string[]) => (p: string) => paths.includes(p);
const under = (...paths: string[]) => (p: string) =>
  paths.some((x) => p === x || p.startsWith(x + "/"));

export function buildNavigation(perm: NavPermissions): {
  groups: NavGroup[];
  modules: AppModule[];
  myChurch: AppModule;
} {
  const calendar: AppModule = {
    key: "calendar",
    label: "Calendar",
    title: "Calendar",
    icon: CalendarDays,
    href: "/dashboard",
    owns: under("/dashboard", "/event-reviews", "/admin", "/rooms"),
    tabs: [
      { label: "Calendar", href: "/dashboard", isActive: is("/dashboard") },
      {
        label: "Event requests",
        href: "/event-reviews",
        isActive: is("/event-reviews", "/admin"),
      },
      ...(perm.isAdmin
        ? [{ label: "Rooms", href: "/rooms", isActive: is("/rooms") }]
        : []),
    ],
  };

  const people: AppModule = {
    key: "people",
    label: "People",
    title: "People",
    icon: UsersRound,
    href: "/members",
    owns: under("/members", "/workflows"),
    tabs: [
      { label: "Directory", href: "/members", isActive: is("/members") },
      {
        label: "Households",
        href: "/members/households",
        isActive: is("/members/households"),
      },
      ...(perm.isContributor
        ? [{ label: "Follow-up", href: "/workflows", isActive: is("/workflows") }]
        : []),
    ],
    detail: (p) => {
      if (p === "/members/new") return "Add a person";
      if (p === "/members/import") return "Import people";
      if (p.startsWith("/members/") && p !== "/members/households")
        return "Member profile";
      return null;
    },
  };

  /*
   * A kids_volunteer holds kids.checkin and NOT kids.read. Since Mulu's 2 Dec
   * change they open /kids too, where the page shows them only "Still here"
   * for their own room(s), so it is their front door as well. The station
   * (/checkin) is full-screen on purpose.
   */
  const kids: AppModule = {
    key: "kids",
    label: "Children Ministry",
    shortLabel: "Children",
    title: "Children Ministry",
    icon: Smile,
    href: "/kids",
    owns: under("/kids", "/checkout", "/incidents"),
    tabs: [
      ...(perm.canViewKids || perm.canRunStation
        ? [
            {
              // "Live" (Mulu, 2 Dec): the first tab is the Live screen, for
              // volunteers and leaders alike, not a repeat of the module name.
              label: "Live",
              href: "/kids",
              isActive: is("/kids"),
              // On /kids the page's own Live…Messages tabs fill the row; a
              // second active "Live" tab would read as a duplicate.
              hideOn: is("/kids"),
            },
          ]
        : []),
      ...(perm.canRunStation
        ? [
            { label: "Check-in station", href: "/checkin", isActive: is("/checkin") },
            { label: "Check-out", href: "/checkout", isActive: is("/checkout") },
            { label: "Incident reports", href: "/incidents", isActive: is("/incidents") },
          ]
        : []),
    ],
  };

  /*
   * My Ministry: the workspaces of the care ministries the user serves in
   * (Home cell, Visitation, SMT, Youth, True Vine). Offered only when
   * church.my_care_workspaces() has a row for this branch; the page has its own
   * workspace switcher and section tabs.
   */
  const ministry: AppModule = {
    key: "ministry",
    label: "My Ministry",
    shortLabel: "Ministry",
    title: "My Ministry",
    icon: HandHeart,
    href: "/my-ministry",
    owns: under("/my-ministry"),
    tabs: [],
  };

  const giving: AppModule = {
    key: "giving",
    label: "Giving",
    title: "Giving",
    icon: HeartHandshake,
    href: "/giving",
    owns: under("/giving"),
    tabs: [],
    detail: (p) => (p === "/giving/import" ? "Import gifts" : null),
  };

  const budget: AppModule = {
    key: "budget",
    label: "Budget",
    title: "Budget",
    icon: BarChart3,
    href: "/budget",
    owns: under("/budget"),
    tabs: [],
  };

  const inventory: AppModule = {
    key: "inventory",
    label: "Inventory",
    title: "Inventory",
    icon: Package,
    href: "/inventory",
    owns: under("/inventory"),
    tabs: [
      { label: "Overview", href: "/inventory", isActive: is("/inventory"), hardNav: true },
      { label: "Assets", href: "/inventory/assets", isActive: is("/inventory/assets"), hardNav: true },
      { label: "Verifications", href: "/inventory/verification", isActive: is("/inventory/verification"), hardNav: true },
      { label: "Transfers", href: "/inventory/transfers", isActive: is("/inventory/transfers"), hardNav: true },
      { label: "Disposals", href: "/inventory/disposals", isActive: is("/inventory/disposals"), hardNav: true },
    ],
  };

  const admin: AppModule = {
    key: "admin",
    label: "Administration",
    title: "Administration",
    icon: ShieldCheck,
    href: "/users",
    owns: under("/users", "/branch-ministries"),
    tabs: [
      { label: "Users & roles", href: "/users", isActive: is("/users") },
      { label: "Ministries", href: "/branch-ministries", isActive: is("/branch-ministries") },
    ],
  };

  const myChurch: AppModule = {
    key: "my",
    label: "My Church",
    title: "My Church",
    icon: UserCircle,
    href: "/my",
    owns: under("/my"),
    tabs: [],
  };

  const groups: NavGroup[] = [
    {
      label: "Ministry",
      modules: [
        ...(perm.isStaff ? [calendar] : []),
        ...(perm.canViewMembers ? [people] : []),
        ...(perm.canViewKids || perm.canRunStation ? [kids] : []),
        ...(perm.hasCareWorkspace ? [ministry] : []),
      ],
    },
    {
      label: "Stewardship",
      modules: [
        ...(perm.canViewGiving ? [giving] : []),
        ...(perm.isStaff ? [budget, inventory] : []),
      ],
    },
    {
      label: "Settings",
      modules: perm.isAdmin ? [admin] : [],
    },
  ].filter((g) => g.modules.length > 0);

  /*
   * Every module the router can land in, visible or not, so a page reached
   * by URL still gets its title. /workflows is reachable with members.read
   * even for a non-contributor.
   */
  const modules = [calendar, people, kids, ministry, giving, budget, inventory, admin, myChurch];

  return { groups, modules, myChurch };
}
