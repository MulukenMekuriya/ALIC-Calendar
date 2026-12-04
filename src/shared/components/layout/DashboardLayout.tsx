/**
 * The church-office shell: navy module rail, top bar with the module's tabs,
 * and on phones (< 768px) a drawer plus a bottom tab bar.
 *
 * Which modules appear, and to whom, is decided in ./navigation.ts — the
 * permission rules there are the ones this file used to hold, unchanged.
 */
import { ReactNode, useState, useEffect, useMemo } from "react";
import { Link, useLocation } from "react-router-dom";
import {
  Bell,
  BookOpen,
  ChevronLeft,
  LogOut,
  Menu,
  MoreHorizontal,
  PanelLeft,
  Search,
  Settings,
  Users,
  X,
} from "lucide-react";
import { useAuth } from "@/shared/contexts/AuthContext";
import { useOrganization } from "@/shared/contexts/OrganizationContext";
import { useSearch } from "@/shared/contexts/SearchContext";
import { useCapabilities } from "@/shared/hooks/useCapabilities";
import { useMyAvatar } from "@/shared/hooks/useMyAvatar";
import { useCareWorkspaces } from "@/shared/hooks/useCareWorkspaces";
import { getLogoSrc } from "@/shared/constants/branding";
import { BranchSwitcher } from "@/shared/components/BranchSwitcher";
import { Avatar, AvatarFallback, AvatarImage } from "@/shared/components/ui/avatar";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/shared/components/ui/dropdown-menu";
import { cn } from "@/shared/lib/utils";
import { buildNavigation, type AppModule } from "./navigation";
import { TOP_TAB_CLASS, TopBarTabsSlotContext } from "./PageTabs";

interface DashboardLayoutProps {
  children: ReactNode;
}

const SIDEBAR_KEY = "alic.sidebar.hidden";

function readHidden(): boolean {
  try {
    return window.localStorage.getItem(SIDEBAR_KEY) === "1";
  } catch {
    return false;
  }
}

const DashboardLayout = ({ children }: DashboardLayoutProps) => {
  const { user, isAdmin, isContributor, isStaff, signOut } = useAuth();
  // The member's own photograph where the initials would be. Null for anyone
  // without one, which falls back to initials.
  const { data: myAvatarUrl } = useMyAvatar(user?.id);
  const { can } = useCapabilities();
  const { workspaces: careWorkspaces } = useCareWorkspaces();
  const hasCareWorkspace = careWorkspaces.length > 0;
  const { currentOrganization } = useOrganization();
  const { searchQuery, setSearchQuery, clearSearch, setIsSearchOpen } = useSearch();
  const location = useLocation();
  const path = location.pathname;

  const [drawerOpen, setDrawerOpen] = useState(false);
  const [railHidden, setRailHidden] = useState<boolean>(readHidden);
  const [mobileSearch, setMobileSearch] = useState(false);
  const [tabSlot, setTabSlot] = useState<HTMLElement | null>(null);

  const nav = useMemo(
    () =>
      buildNavigation({
        isAdmin,
        isStaff,
        isContributor,
        canViewMembers: can("members.read"),
        canViewKids: can("kids.read") || can("kids.write"),
        canRunStation: can("kids.checkin"),
        canViewGiving: can("giving.read"),
        hasCareWorkspace,
      }),
    [isAdmin, isStaff, isContributor, can, hasCareWorkspace]
  );

  const current: AppModule | undefined = nav.modules.find((m) => m.owns(path));
  const detail = current?.detail?.(path) ?? null;
  const routeTabs = detail ? [] : (current?.tabs ?? []).filter((t) => !t.hideOn?.(path));

  const toggleRail = () => {
    setRailHidden((h) => {
      const next = !h;
      try {
        window.localStorage.setItem(SIDEBAR_KEY, next ? "1" : "0");
      } catch {
        /* private window: the choice just won't persist */
      }
      return next;
    });
  };

  // Close the drawer and clear search on route change (as before).
  useEffect(() => {
    setDrawerOpen(false);
    setMobileSearch(false);
    clearSearch();
    setIsSearchOpen(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [path]);

  const displayName = user?.email?.split("@")[0] || "User";
  const roleLabel = isAdmin ? "Admin" : isContributor ? "Contributor" : isStaff ? "Staff" : "Member";
  const initials = (user?.email?.charAt(0) || "U").toUpperCase();
  const logo = getLogoSrc(currentOrganization?.logo_url);
  const orgLine = currentOrganization?.name ? `ALIC · ${currentOrganization.name}` : "Church Office";

  const accountMenu = (trigger: ReactNode, align: "start" | "end" = "end") => (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>{trigger}</DropdownMenuTrigger>
      <DropdownMenuContent align={align} className="w-56">
        <DropdownMenuLabel className="font-normal">
          <div className="text-sm font-semibold">{displayName}</div>
          <div className="truncate text-xs text-muted-foreground">{user?.email}</div>
        </DropdownMenuLabel>
        <DropdownMenuSeparator />
        <DropdownMenuItem>
          <Users className="mr-2 h-4 w-4" />
          Profile Settings
        </DropdownMenuItem>
        <DropdownMenuItem>
          <Settings className="mr-2 h-4 w-4" />
          Preferences
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem onClick={signOut} className="text-destructive">
          <LogOut className="mr-2 h-4 w-4" />
          Sign Out
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );

  const avatar = (size: string) => (
    <Avatar className={size}>
      {myAvatarUrl && <AvatarImage src={myAvatarUrl} alt="Your photo" />}
      <AvatarFallback className="bg-[#DCE6F8] text-[13px] font-bold text-[hsl(var(--primary-hover))]">
        {initials}
      </AvatarFallback>
    </Avatar>
  );

  /* ---------------------------------------------------------------- rail */

  const railItem = (m: AppModule, big = false) => {
    const Icon = m.icon;
    const on = current?.key === m.key;
    return (
      <Link
        key={m.key}
        to={m.href}
        aria-current={on ? "page" : undefined}
        className={cn(
          "flex items-center gap-3 rounded-lg px-3 font-medium transition-colors",
          big ? "py-[11px] text-[15px]" : "py-[9px] text-sm",
          on ? "bg-primary text-white" : "text-[#C3CBDA] hover:bg-white/[.06] hover:text-white"
        )}
      >
        <Icon className="h-5 w-5 shrink-0" />
        <span className="flex-1">{m.label}</span>
      </Link>
    );
  };

  const railBody = (big = false) => (
    <>
      {nav.groups.map((g) => (
        <div key={g.label} className="flex flex-col gap-0.5">
          <span className="px-3 pb-1.5 pt-3.5 text-[11px] font-semibold uppercase tracking-[.06em] text-[#7C8AA5]">
            {g.label}
          </span>
          {g.modules.map((m) => railItem(m, big))}
        </div>
      ))}
    </>
  );

  // My Church sits on its own row above the user card (as in the mockup rail),
  // so the user's name is not squeezed by it.
  const userCard = (inDrawer = false) => (
    <div className="mt-auto flex flex-col gap-2">
      <div className="flex flex-col">{railItem(nav.myChurch, inDrawer)}</div>
      <div className="flex items-center gap-2.5 border-t border-white/[.12] pt-3">
      {accountMenu(
        <button
          type="button"
          className="flex min-w-0 flex-1 items-center gap-2.5 rounded-lg p-1 text-left hover:bg-white/[.06]"
          aria-label="Account menu"
        >
          {avatar("h-[34px] w-[34px]")}
          <span className="flex min-w-0 flex-col leading-tight">
            <span className="truncate text-sm font-semibold text-white">{displayName}</span>
            <span className="text-xs text-[#AEB8CC]">{roleLabel}</span>
          </span>
        </button>,
        "start"
      )}
      </div>
    </div>
  );

  const brand = (sub: string) => (
    <Link to="/dashboard" aria-label="ALIC home" className="flex min-w-0 flex-1 items-center gap-2.5">
      <img
        src={logo}
        alt="ALIC logo"
        className="h-[34px] w-[34px] shrink-0 rounded-full bg-white object-contain shadow-[0_0_0_2px_rgba(255,255,255,.16)]"
        onError={(e) => {
          (e.target as HTMLImageElement).style.visibility = "hidden";
        }}
      />
      <span className="flex min-w-0 flex-col leading-tight">
        <span className="text-[15px] font-bold text-white">ALIC</span>
        <span className="truncate text-xs text-[#AEB8CC]">{sub}</span>
      </span>
    </Link>
  );

  /* ------------------------------------------------------- bottom bar */

  const bottomItems: AppModule[] = useMemo(() => {
    const ministry = nav.groups.find((g) => g.label === "Ministry")?.modules ?? [];
    return ministry.length > 0 ? ministry : [nav.myChurch];
  }, [nav]);

  /* ------------------------------------------------------------ render */

  return (
    <TopBarTabsSlotContext.Provider value={tabSlot}>
      <div className="min-h-screen bg-page">
        {/* Desktop rail */}
        {railHidden ? (
          <div className="fixed inset-y-0 left-0 z-40 hidden w-14 flex-col items-center border-r bg-white py-4 md:flex">
            <button
              type="button"
              onClick={toggleRail}
              aria-label="Show sidebar"
              title="Show sidebar"
              className="flex h-9 w-9 items-center justify-center rounded-lg border border-input bg-white text-body hover:bg-muted"
            >
              <PanelLeft className="h-[18px] w-[18px]" />
            </button>
          </div>
        ) : (
          <nav
            aria-label="Modules"
            className="fixed inset-y-0 left-0 z-40 hidden w-[232px] flex-col gap-0.5 overflow-y-auto bg-navy px-3 py-3.5 md:flex"
          >
            <div className="flex items-center gap-2.5 pb-2.5 pl-1">
              {brand("Church Office")}
              <button
                type="button"
                onClick={toggleRail}
                aria-label="Hide sidebar"
                title="Hide sidebar"
                className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-[#AEB8CC] hover:bg-white/[.08] hover:text-white"
              >
                <PanelLeft className="h-[18px] w-[18px]" />
              </button>
            </div>
            {railBody()}
            {userCard()}
          </nav>
        )}

        {/* Phone drawer */}
        {drawerOpen && (
          <div className="fixed inset-0 z-50 md:hidden" role="dialog" aria-modal="true" aria-label="Menu">
            <div className="absolute inset-0 bg-[rgba(16,24,40,.45)]" onClick={() => setDrawerOpen(false)} />
            <nav
              aria-label="Modules"
              className="absolute inset-y-0 left-0 flex w-[312px] max-w-[85vw] flex-col gap-0.5 overflow-y-auto bg-navy px-3.5 py-[18px] shadow-[8px_0_24px_rgba(0,0,0,.25)]"
            >
              <div className="flex items-center gap-2.5 px-1 pb-3.5">
                {brand(orgLine)}
                <button
                  type="button"
                  onClick={() => setDrawerOpen(false)}
                  aria-label="Close menu"
                  className="flex h-9 w-9 items-center justify-center rounded-lg text-[#AEB8CC] hover:text-white"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>
              {railBody(true)}
              {/* The user guide was in the phone header before; keep it reachable. */}
              <a
                href="/ALIC_User_Guide.docx"
                download
                title="Download User Guide"
                className="mt-3 flex items-center gap-3 rounded-lg px-3 py-[11px] text-[15px] font-medium text-[#C3CBDA] hover:bg-white/[.06] hover:text-white"
              >
                <BookOpen className="h-5 w-5 shrink-0" />
                <span className="flex-1">User guide</span>
              </a>
              {userCard(true)}
            </nav>
          </div>
        )}

        {/* Main column */}
        <div className={cn("flex min-h-screen flex-col", railHidden ? "md:ml-14" : "md:ml-[232px]")}>
          <header className="sticky top-0 z-30 border-b bg-white">
            {/* Phone app bar */}
            <div className="flex min-h-[44px] items-center gap-1.5 px-3 py-2.5 md:hidden">
              {detail && current ? (
                <Link
                  to={current.href}
                  aria-label="Back"
                  className="flex h-10 w-10 items-center justify-center rounded-[10px] text-body"
                >
                  <ChevronLeft className="h-[22px] w-[22px]" />
                </Link>
              ) : (
                <button
                  type="button"
                  onClick={() => setDrawerOpen(true)}
                  aria-label="Open menu"
                  className="flex h-10 w-10 items-center justify-center rounded-[10px] text-body"
                >
                  <Menu className="h-[22px] w-[22px]" />
                </button>
              )}
              <img src={logo} alt="" className="h-[26px] w-[26px] rounded-full bg-white object-contain" />
              <span className="flex min-w-0 flex-1 flex-col leading-tight">
                <span className="truncate text-base font-bold text-foreground">
                  {detail || current?.title || "ALIC"}
                </span>
                <span className="truncate text-[11px] text-muted-foreground">
                  {detail ? current?.title : orgLine}
                </span>
              </span>
              {/* As before: the branch switcher shows on phones too (renders
                  nothing for anyone with a single branch). */}
              <BranchSwitcher />
              <button
                type="button"
                aria-label="Search"
                onClick={() => setMobileSearch((s) => !s)}
                className={cn(
                  "flex h-10 w-10 items-center justify-center rounded-[10px]",
                  searchQuery ? "text-primary" : "text-text-secondary"
                )}
              >
                <Search className="h-5 w-5" />
              </button>
              <button
                type="button"
                aria-label="Notifications"
                className="relative flex h-10 w-10 items-center justify-center rounded-[10px] text-text-secondary"
              >
                <Bell className="h-5 w-5" />
                <span className="absolute right-[9px] top-2 h-2 w-2 rounded-full bg-cross shadow-[0_0_0_2px_#fff]" />
              </button>
            </div>
            {mobileSearch && (
              <div className="px-3 pb-2.5 md:hidden">
                <SearchField
                  value={searchQuery}
                  onChange={setSearchQuery}
                  onClear={clearSearch}
                  onEscape={() => setMobileSearch(false)}
                  autoFocus
                />
              </div>
            )}

            {/* Desktop top bar */}
            <div className="hidden min-h-16 flex-wrap items-center gap-x-5 gap-y-3 px-8 md:flex">
              <nav aria-label="Breadcrumb" className="flex min-w-[200px] flex-1 items-center gap-2 text-lg font-semibold tracking-[-.01em] text-foreground">
                <span>{current?.title ?? "ALIC"}</span>
                {detail && (
                  <>
                    <span aria-hidden="true" className="font-normal text-[#D0D5DD]">/</span>
                    <span className="text-base font-medium text-text-secondary">{detail}</span>
                  </>
                )}
              </nav>
              <div className="w-full max-w-[360px] flex-[0_1_360px]">
                <SearchField value={searchQuery} onChange={setSearchQuery} onClear={clearSearch} />
              </div>
              <div className="flex items-center gap-1.5">
                <BranchSwitcher />
                <a
                  href="/ALIC_User_Guide.docx"
                  download
                  title="Download User Guide"
                  aria-label="Help: download the user guide"
                  className="flex h-9 w-9 items-center justify-center rounded-lg text-text-secondary hover:bg-muted"
                >
                  <BookOpen className="h-[18px] w-[18px]" />
                </a>
                <button
                  type="button"
                  aria-label="Notifications"
                  className="relative flex h-9 w-9 items-center justify-center rounded-lg text-text-secondary hover:bg-muted"
                >
                  <Bell className="h-5 w-5" />
                  <span className="absolute right-1.5 top-[5px] h-2 w-2 rounded-full bg-cross shadow-[0_0_0_2px_#fff]" />
                </button>
                {accountMenu(
                  <button type="button" aria-label="Account" className="ml-1 rounded-full">
                    {avatar("h-[34px] w-[34px]")}
                  </button>
                )}
              </div>
            </div>

            {/* Tab row: any tabs the page portals in, then the module's route tabs. */}
            <nav
              aria-label={current ? `${current.title} pages` : "Pages"}
              className={cn(
                "flex gap-2 overflow-x-auto px-3 pb-2.5 [scrollbar-width:none] md:-mt-1 md:gap-6 md:overflow-visible md:px-8 md:pb-0 md:flex-wrap",
                "[&:not(:has(a,[role=tab]))]:hidden"
              )}
            >
              {/* Page tabs first (e.g. Kids' Live…Messages), then the module's
                  route links. Pages whose module also has route tabs render
                  their own tabs in-page instead (TopBarTabsList inPage). */}
              {!detail && <span ref={setTabSlot} className="contents" />}
              {routeTabs.map((t) => {
                const on = t.isActive(path);
                const props = {
                  className: TOP_TAB_CLASS,
                  "data-state": on ? "active" : "inactive",
                  "aria-current": on ? ("page" as const) : undefined,
                };
                return t.hardNav ? (
                  <a key={t.href} href={t.href} {...props}>
                    {t.label}
                  </a>
                ) : (
                  <Link key={t.href} to={t.href} {...props}>
                    {t.label}
                  </Link>
                );
              })}
            </nav>
          </header>

          <main className="flex-1 p-4 pb-24 sm:p-6 md:pb-8 lg:px-8 lg:pb-10 lg:pt-7">
            <div className="mx-auto max-w-[1400px]">{children}</div>
          </main>
        </div>

        {/* Phone bottom tab bar */}
        <nav
          aria-label="Main"
          className="fixed inset-x-0 bottom-0 z-30 grid border-t bg-white px-1 pb-[max(env(safe-area-inset-bottom),12px)] pt-1.5 md:hidden"
          style={{ gridTemplateColumns: `repeat(${bottomItems.length + 1}, minmax(0, 1fr))` }}
        >
          {bottomItems.map((m) => {
            const Icon = m.icon;
            const on = current?.key === m.key;
            return (
              <Link
                key={m.key}
                to={m.href}
                aria-current={on ? "page" : undefined}
                className={cn(
                  "flex flex-col items-center gap-[3px] py-1.5 text-[11px] font-semibold",
                  on ? "text-primary" : "text-muted-foreground"
                )}
              >
                <Icon className="h-[22px] w-[22px]" />
                <span>{m.shortLabel ?? m.label}</span>
              </Link>
            );
          })}
          <button
            type="button"
            onClick={() => setDrawerOpen(true)}
            className={cn(
              "flex flex-col items-center gap-[3px] py-1.5 text-[11px] font-semibold",
              current && !bottomItems.some((m) => m.key === current.key) ? "text-primary" : "text-muted-foreground"
            )}
          >
            <MoreHorizontal className="h-[22px] w-[22px]" />
            <span>More</span>
          </button>
        </nav>
      </div>
    </TopBarTabsSlotContext.Provider>
  );
};

function SearchField({
  value,
  onChange,
  onClear,
  onEscape,
  autoFocus,
}: {
  value: string;
  onChange: (v: string) => void;
  onClear: () => void;
  onEscape?: () => void;
  autoFocus?: boolean;
}) {
  return (
    <label className="flex items-center gap-2 rounded-lg border border-input bg-table-head px-2.5 py-[7px] text-muted-foreground focus-within:border-primary focus-within:bg-white">
      <Search className="h-4 w-4 shrink-0" />
      <input
        aria-label="Search events and budget"
        placeholder="Search events and budget…"
        value={value}
        autoFocus={autoFocus}
        onChange={(e) => onChange(e.target.value)}
        onKeyDown={(e) => {
          // As before, Escape closes the search box and KEEPS the query;
          // only the X clears it.
          if (e.key === "Escape") {
            e.currentTarget.blur();
            onEscape?.();
          }
        }}
        className="min-w-0 flex-1 border-0 bg-transparent text-sm text-foreground outline-none placeholder:text-muted-foreground focus-visible:ring-0 focus-visible:ring-offset-0"
      />
      {value && (
        <button type="button" onClick={onClear} aria-label="Clear search" className="rounded p-0.5 hover:text-foreground">
          <X className="h-4 w-4" />
        </button>
      )}
    </label>
  );
}

export default DashboardLayout;
