import { Toaster } from "@/shared/components/ui/toaster";
import { KIDS_PAGE_REQUIRES } from "@/shared/components/layout/navigation";
import { Toaster as Sonner } from "@/shared/components/ui/sonner";
import { TooltipProvider } from "@/shared/components/ui/tooltip";
import { PageLoader } from "@/shared/components/ui/loading";
import { Suspense, useEffect } from "react";
import { ErrorBoundary } from "@/shared/components/ErrorBoundary";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  BrowserRouter,
  Routes,
  Route,
  Navigate,
  useLocation,
} from "react-router-dom";
import {
  AuthProvider,
  useAuth,
  OrganizationProvider,
  useOrganization,
} from "@/shared/contexts";
import { SearchProvider } from "@/shared/contexts/SearchContext";
import { useIsKiosk } from "@/shared/hooks/useIsKiosk";
import { signInFor } from "@/modules/auth/utils/safeNext";
import { useCapabilities } from "@/shared/hooks/useCapabilities";
import type { Capability } from "@/shared/lib/capabilities";
import { rememberReturnTo, rememberSignedInUser } from "@/shared/lib/returnTo";
import { RoleHomeRedirect } from "@/shared/components/RoleHomeRedirect";

// Module page imports
import {
  LandingPage,
  AboutPage,
  LocationsPage,
  MinistriesPage,
  MissionPage,
  ConnectPage,
  GivePage,
} from "@/modules/landing";
import { Dashboard, PublicCalendar } from "@/modules/calendar";
import { Admin } from "@/modules/admin";
import { Auth, ForgotPassword, ResetPassword, WelcomePage } from "@/modules/auth";
import { Rooms } from "@/modules/rooms";
import { Users, BranchMinistries } from "@/modules/users";
import { InventoryDashboard } from "@/modules/inventory";
import { BudgetDashboard } from "@/modules/budget";
import {
  MembersDashboard,
  MemberRegistrationPage,
  MemberProfilePage,
  MemberImportPage,
  HouseholdsPage,
} from "@/modules/members";
import {
  CheckInStationPage,
  KioskPage,
  CheckOutPage,
  IncidentsPage,
  KidsDashboardPage,
} from "@/modules/kids";
import { GivingDashboard, GivingImportPage } from "@/modules/giving";
import { WorkflowsPage } from "@/modules/workflows";
import { MyChurchPage } from "@/modules/portal";
import { AddFamilyPage, MyMinistryPage } from "@/modules/ministry";
import NotFound from "./pages/NotFound";

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      // Prevent background refetches on window focus / reconnect from
      // triggering re-renders that unmount open dialogs & forms.
      refetchOnWindowFocus: false,
      refetchOnReconnect: false,
    },
  },
});

/**
 * Watches for a newer build from inside the router, so it knows which screen
 * it is on: an unattended station reloads itself when nothing is happening, a
 * desk is offered the choice. See buildVersion.ts for why this exists at all.
 */
function StaleBuildWatch() {
  const { pathname } = useLocation();
  return <UpdateAvailableBanner pathname={pathname} />;
}

function ScrollToTop() {
  const { pathname, hash } = useLocation();
  useEffect(() => {
    if (hash) return;
    window.scrollTo({ top: 0, left: 0, behavior: "auto" });
  }, [pathname, hash]);
  return null;
}

import { UpdateAvailableBanner } from "@/shared/components/UpdateAvailableBanner";
import { usePasswordChangeRequired } from "@/shared/hooks/usePasswordChangeRequired";
import { ForcePasswordChange } from "@/shared/components/ForcePasswordChange";

/**
 * Keeps each account on its own check-in screen.
 *
 * The ministry types one shared login into every lobby tablet, and the same
 * URL has to land a parent on the kiosk and a volunteer on the staffed desk.
 * Doing it here rather than inside either page means neither has to know the
 * other exists.
 *
 * ROUTING ONLY. The security boundary is church.resolve_actor.
 */
const KioskRedirect = ({
  children,
  to,
  whenNotKiosk = false,
}: {
  children: React.ReactNode;
  to: string;
  whenNotKiosk?: boolean;
}) => {
  const { isKiosk, loading } = useIsKiosk();
  if (loading) return <PageLoader message="Loading..." />;
  if (whenNotKiosk ? !isKiosk : isKiosk) return <Navigate to={to} replace />;
  return <>{children}</>;
};

const ProtectedRoute = ({
  children,
  adminOnly = false,
  staffOnly = false,
  requireAny,
  // Their role home, never an empty page for a module they cannot use.
  fallbackTo = "/home",
}: {
  children: React.ReactNode;
  adminOnly?: boolean;
  /**
   * Require a staff app_role tier — admin, contributor, treasury or finance.
   *
   * Everything internal carries this. Without it these routes were gated on
   * authentication alone, so anyone holding the 'member' floor tier could open
   * the budget, the inventory and the approval agenda. The RESTRICTIVE policies
   * in 20260321001600 are what actually deny the data; this stops the app
   * rendering a shell full of empty tables on top of them.
   */
  staffOnly?: boolean;
  /**
   * Module capabilities, any one of which admits the user. Omit for routes
   * gated only by authentication (or by `adminOnly`). Existing call sites are
   * unaffected.
   */
  requireAny?: Capability[];
  /** Where to send an authenticated user who lacks the capability. */
  fallbackTo?: string;
}) => {
  const { user, loading, isAdmin, isStaff } = useAuth();
  const { isKiosk, loading: kioskLoading } = useIsKiosk();
  const location = useLocation();
  const {
    loading: orgLoading,
    currentOrganization,
    error: orgError,
  } = useOrganization();
  const { canAny, loading: capabilitiesLoading } = useCapabilities();
  const {
    required: mustChangePassword,
    loading: passwordCheckLoading,
    recheck: recheckPassword,
  } = usePasswordChangeRequired();

  // Only block on capability loading for routes that actually gate on them,
  // so existing routes keep their current timing.
  if (loading || orgLoading || kioskLoading || (requireAny && capabilitiesLoading)) {
    return <PageLoader message="Authenticating..." />;
  }

  if (!user) {
    // Carry the page through sign-in: a parent opening the consent form from
    // an email lands back on it, not on the dashboard. safeNext checks it,
    // and returnTo records WHOSE page it was: after a sign-out it belongs to
    // the person who just left, not to whoever signs in next.
    rememberReturnTo(location.pathname + location.search);
    return <Navigate to={signInFor(location.pathname + location.search)} replace />;
  }
  rememberSignedInUser(user.id);

  /*
   * A KIOSK BELONGS ON ONE SCREEN AND NOWHERE ELSE.
   *
   * Here rather than on individual routes, because the problem is not that
   * the kiosk can reach /checkin — it is that it can reach EVERYTHING that
   * only requires a login. The lobby account is 'member' tier with no
   * capability, so every staffOnly route bounced it to /my and it sat in the
   * member portal with a sidebar, which is exactly the "nowhere to wander"
   * property the kiosk is supposed to have.
   *
   * One check, before adminOnly, staffOnly and requireAny, so no route can be
   * added later that forgets about it.
   *
   * This is routing, not security. The database already refuses a kiosk
   * everything that matters — it reads one profile row out of 678 and zero
   * people — so what this fixes is a tablet showing a parent the wrong
   * screen, not a leak.
   */
  if (isKiosk && location.pathname !== "/kiosk") {
    return <Navigate to="/kiosk" replace />;
  }

  // Before ANY other check, including the organization ones below.
  //
  // Someone handed a temporary password must replace it before they reach the
  // app, and they must not be shown "No Organization Found" first — that reads
  // as a broken account and sends them to an administrator instead of to the
  // one screen that would fix it. Placed inside ProtectedRoute so it covers
  // every authenticated route at once, with no URL to skip past.
  if (!passwordCheckLoading && mustChangePassword) {
    return <ForcePasswordChange onChanged={() => void recheckPassword()} />;
  }

  if (orgError) {
    return (
      <div className="flex flex-col items-center justify-center min-h-screen p-4">
        <h1 className="text-xl font-semibold text-red-600 mb-2">
          Organization Error
        </h1>
        <p className="text-gray-600 mb-4">{orgError}</p>
        <button
          onClick={() => window.location.reload()}
          className="px-4 py-2 bg-blue-600 text-white rounded hover:bg-blue-700"
        >
          Retry
        </button>
      </div>
    );
  }

  if (!currentOrganization) {
    return (
      <div className="flex flex-col items-center justify-center min-h-screen p-4">
        <h1 className="text-xl font-semibold mb-2">No Organization Found</h1>
        <p className="text-gray-600">
          You are not a member of any organization. Please contact an
          administrator.
        </p>
      </div>
    );
  }

  // Before adminOnly and requireAny. Not to "/" — that would dump somebody
  // back on the public site for the crime of being a member. /my is the
  // portal: their household, their giving, their children's check-ins and
  // their own contact details. It used to be /members, which rendered a
  // self-only panel inside a screen built for the directory.
  // /home sends a plain member to /my as before, and a Children Ministry
  // volunteer or ministry team member to the module they actually use.
  if (staffOnly && !isStaff) {
    return <Navigate to="/home" replace />;
  }

  if (adminOnly && !isAdmin) {
    return <Navigate to="/home" replace />;
  }

  if (requireAny && !canAny(requireAny)) {
    return <Navigate to={fallbackTo} replace />;
  }

  // A second net per routed screen. A failure inside one page then shows a
  // panel in place of that page, and the sidebar still works, so somebody can
  // navigate away instead of reloading blind.
  return <ErrorBoundary what="this page">{children}</ErrorBoundary>;
};

const App = () => (
  // The outermost net. Without it, any render-time exception anywhere in the
  // tree unmounts the whole root and leaves a white page with no way back.
  <ErrorBoundary>
    <QueryClientProvider client={queryClient}>
    <TooltipProvider>
      <Toaster />
      <Sonner />
      <BrowserRouter
        future={{
          v7_startTransition: true,
          v7_relativeSplatPath: true,
        }}
      >
        <AuthProvider>
          <OrganizationProvider>
            <SearchProvider>
              <ScrollToTop />
              <StaleBuildWatch />
              <Suspense fallback={<PageLoader message="Loading…" />}>
              <Routes>
                {/* Public routes */}
                <Route path="/" element={<LandingPage />} />
                <Route path="/about" element={<AboutPage />} />
                <Route path="/locations" element={<LocationsPage />} />
                <Route path="/ministries" element={<MinistriesPage />} />
                <Route path="/mission" element={<MissionPage />} />
                <Route path="/connect" element={<ConnectPage />} />
                <Route path="/give" element={<GivePage />} />
                <Route path="/auth" element={<Auth />} />
                {/* Where the QR code on the sanctuary screen leads. Public by
                    necessity: whoever scans it has no account yet, which is
                    the whole reason they are here. ?b=md / ?b=va picks the
                    branch, so each campus can have its own code. */}
                <Route path="/welcome" element={<WelcomePage />} />
                {/* The full registration form, reached after somebody with no
                    record sets a password on /welcome. ProtectedRoute only —
                    they hold no grant, and church.registering_themselves is
                    what actually bounds the write. */}
                <Route
                  path="/welcome/register"
                  element={
                    <ProtectedRoute>
                      <MemberRegistrationPage selfService />
                    </ProtectedRoute>
                  }
                />
                <Route path="/forgot-password" element={<ForgotPassword />} />
                <Route path="/reset-password" element={<ResetPassword />} />
                <Route path="/public" element={<PublicCalendar />} />
                <Route path="/public/:slug" element={<PublicCalendar />} />

                {/* Calendar module routes */}
                <Route
                  path="/dashboard"
                  element={
                    <ProtectedRoute staffOnly>
                      <Dashboard />
                    </ProtectedRoute>
                  }
                />

                {/* Admin module routes - staff tiers only */}
                <Route
                  path="/admin"
                  element={
                    <ProtectedRoute staffOnly>
                      <Admin />
                    </ProtectedRoute>
                  }
                />

                {/* Event Review route - staff tiers only */}
                <Route
                  path="/event-reviews"
                  element={
                    <ProtectedRoute staffOnly>
                      <Admin />
                    </ProtectedRoute>
                  }
                />

                {/* Users module routes */}
                <Route
                  path="/users"
                  element={
                    <ProtectedRoute adminOnly>
                      <Users />
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="/branch-ministries"
                  element={
                    <ProtectedRoute adminOnly>
                      <BranchMinistries />
                    </ProtectedRoute>
                  }
                />

                {/* Rooms module routes */}
                <Route
                  path="/rooms"
                  element={
                    <ProtectedRoute adminOnly>
                      <Rooms />
                    </ProtectedRoute>
                  }
                />

                {/* Inventory module routes (Coming Soon) - staff tiers only */}
                <Route
                  path="/inventory"
                  element={
                    <ProtectedRoute staffOnly>
                      <InventoryDashboard />
                    </ProtectedRoute>
                  }
                />

                {/* Budget module routes (Coming Soon) - staff tiers only */}
                <Route
                  path="/budget"
                  element={
                    <ProtectedRoute staffOnly>
                      <BudgetDashboard />
                    </ProtectedRoute>
                  }
                />

                {/* Members module. Deliberately NOT staffOnly — this is the
                    one internal route a 'member' may open, because the page
                    renders the full directory for admins and grant holders and
                    a self-only "My Information" view for everyone else. It is
                    where staffOnly redirects a member to. */}
                <Route
                  path="/members"
                  element={
                    <ProtectedRoute>
                      <MembersDashboard />
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="/members/new"
                  element={
                    <ProtectedRoute requireAny={["members.write"]}>
                      <MemberRegistrationPage />
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="/members/import"
                  element={
                    <ProtectedRoute requireAny={["members.import", "members.write"]}>
                      <MemberImportPage />
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="/members/households"
                  element={
                    <ProtectedRoute requireAny={["members.read"]}>
                      <HouseholdsPage />
                    </ProtectedRoute>
                  }
                />

                {/* Declared AFTER the literal /members/* paths so they win
                    over the :memberId parameter. */}
                <Route
                  path="/members/:memberId"
                  element={
                    <ProtectedRoute requireAny={["members.read"]}>
                      <MemberProfilePage />
                    </ProtectedRoute>
                  }
                />

                {/* The signed-in person's role home (roleHome): where sign-in and
                    every "not for you" redirect land. */}
                <Route
                  path="/home"
                  element={
                    <ProtectedRoute>
                      <RoleHomeRedirect />
                    </ProtectedRoute>
                  }
                />

                {/* Kids Ministry. Leaders (kids.read / kids.write) get the
                    live board, classrooms, volunteers and reports. A teacher
                    (kids_volunteer: kids.checkin only) is let in too, and the
                    page shows them ONLY "Still here" for their own room(s):
                    church.kids_still_here scopes it in the database, and they
                    still cannot browse the ministry's records. */}
                <Route
                  path="/kids"
                  element={
                    <ProtectedRoute requireAny={[...KIDS_PAGE_REQUIRES]}>
                      <KidsDashboardPage />
                    </ProtectedRoute>
                  }
                />

                {/* Kids check-in station — full-screen kiosk, deliberately
                    OUTSIDE DashboardLayout so there is no nav to wander into.

                    A KIOSK SESSION IS SENT TO /kiosk INSTEAD. The lobby
                    account holds no capability at all, so it would otherwise
                    be bounced to /dashboard by requireAny and a parent would
                    be looking at the church's admin shell. */}
                <Route
                  path="/checkin"
                  element={
                    <ProtectedRoute requireAny={["kids.checkin", "kids.write"]}>
                      <CheckInStationPage />
                    </ProtectedRoute>
                  }
                />

                {/* The self-service kiosk. Its own route rather than a branch
                    inside the staffed desk, so a staff control cannot render
                    here by construction — and so the Sunday path for the
                    existing volunteers is untouched.

                    Gated on authentication alone: the kiosk account holds no
                    capability by design, and everything it can actually do is
                    decided by church.resolve_actor, which gives it
                    can_check_out = false. A volunteer who lands here is sent
                    back to the staffed desk, which has the tools they need. */}
                <Route
                  path="/kiosk"
                  element={
                    <KioskRedirect to="/checkin" whenNotKiosk>
                      <ProtectedRoute>
                        <KioskPage />
                      </ProtectedRoute>
                    </KioskRedirect>
                  }
                />

                {/* Check-out gets its own door, inside the layout. The
                    station is heading towards being a self-service kiosk a
                    parent operates, and releasing a child must never be
                    reachable from there. resolve_actor decides can_check_out;
                    this route is the door, the database is the lock. */}
                <Route
                  path="/checkout"
                  element={
                    <ProtectedRoute requireAny={["kids.checkin", "kids.write"]}>
                      <CheckOutPage />
                    </ProtectedRoute>
                  }
                />

                {/* Incident reports. Gated on kids.checkin, NOT kids.read: a
                    teacher holds kids_volunteer and cannot open /kids at all,
                    and they are exactly who writes these. */}
                <Route
                  path="/incidents"
                  element={
                    <ProtectedRoute requireAny={["kids.checkin", "kids.write"]}>
                      <IncidentsPage />
                    </ProtectedRoute>
                  }
                />

                {/* 404 */}
                {/* Giving module routes.
                    Gated on the giving capability rather than a staff tier: a
                    counter who is otherwise a plain member holds giving_admin
                    additively, exactly as a check-in volunteer holds
                    kids_volunteer, and staffOnly would lock out the people
                    these screens are for. */}
                <Route
                  path="/giving"
                  element={
                    <ProtectedRoute requireAny={["giving.read"]} fallbackTo="/my">
                      <GivingDashboard />
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="/giving/import"
                  element={
                    <ProtectedRoute requireAny={["giving.write"]} fallbackTo="/giving">
                      <GivingImportPage />
                    </ProtectedRoute>
                  }
                />

                {/* Follow-up workflows. members.read admits the connections
                    team; a volunteer holding only assigned cards sees them on
                    /my instead, because church.workflow_board narrows itself
                    to their own cards when they cannot read the module. */}
                <Route
                  path="/workflows"
                  element={
                    <ProtectedRoute requireAny={["members.read"]} fallbackTo="/my">
                      <WorkflowsPage />
                    </ProtectedRoute>
                  }
                />

                {/* My Ministry. Authentication only: which workspaces a
                    person gets is church.my_care_workspaces(), and RLS decides
                    every read and write inside them. Someone with none sees a
                    sentence saying so. */}
                <Route
                  path="/my-ministry"
                  element={
                    <ProtectedRoute>
                      <MyMinistryPage />
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="/my-ministry/:ministryId"
                  element={
                    <ProtectedRoute>
                      <MyMinistryPage />
                    </ProtectedRoute>
                  }
                />
                {/* Visitation: the full registration form, for a member the
                    team visited who is not in the directory. AddFamilyPage
                    checks the workspace; the database decides the write. */}
                <Route
                  path="/my-ministry/:ministryId/add-family"
                  element={
                    <ProtectedRoute>
                      <AddFamilyPage />
                    </ProtectedRoute>
                  }
                />

                {/* The member portal. Authentication only — this is the one
                    internal route every signed-in person is entitled to, and
                    it is where the other guards send somebody who is not. */}
                <Route
                  path="/my"
                  element={
                    <ProtectedRoute>
                      <MyChurchPage />
                    </ProtectedRoute>
                  }
                />

                <Route path="*" element={<NotFound />} />
              </Routes>
              </Suspense>
            </SearchProvider>
          </OrganizationProvider>
        </AuthProvider>
      </BrowserRouter>
    </TooltipProvider>
    </QueryClientProvider>
  </ErrorBoundary>
);

export default App;
