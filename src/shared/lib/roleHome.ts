/**
 * Where a signed-in person belongs when nothing more specific applies: after
 * sign-in, and whenever they open a page they cannot use.
 *
 * Mulu, 2 Dec 2026: signing out as an admin who was on /my-ministry/<id> and
 * signing in as a volunteer reopened that page for the volunteer, who saw
 * "You are not on the team…" for a module their sidebar does not even show.
 * A person lands on THEIR home, never on the previous person's page.
 *
 * In order:
 *   the lobby kiosk                       -> /kiosk
 *   an admin                              -> /dashboard (today's default)
 *   on a ministry team, or a pastor       -> /my-ministry (their workspace)
 *   Children Ministry volunteer or leader -> /kids (Live)
 *   other staff                           -> /dashboard (today's default)
 *   everyone else                         -> /my (My Church)
 *
 * An admin is checked before the ministry teams because an admin sees every
 * tagged ministry without being on any team; their default is unchanged.
 *
 * Every destination is a page that person can open, so a redirect here can
 * never bounce again: /kids is chosen only with the same capabilities its
 * route requires (KIDS_ROUTE_CAPS), /my-ministry only with a workspace,
 * /dashboard only for staff.
 */
import type { Capability } from "./capabilities";

/** What the /kids route requires. The route and roleHome share it. */
export const KIDS_ROUTE_CAPS: Capability[] = ["kids.read", "kids.write"];

export interface RoleHomeInput {
  isKiosk: boolean;
  isAdmin: boolean;
  isStaff: boolean;
  /** church.my_care_workspaces() returned a row in this branch. */
  hasCareWorkspace: boolean;
  /** Holds any of KIDS_ROUTE_CAPS. */
  canOpenKids: boolean;
}

export function roleHome(who: RoleHomeInput): string {
  if (who.isKiosk) return "/kiosk";
  if (who.isAdmin) return "/dashboard";
  if (who.hasCareWorkspace) return "/my-ministry";
  if (who.canOpenKids) return "/kids";
  if (who.isStaff) return "/dashboard";
  return "/my";
}
