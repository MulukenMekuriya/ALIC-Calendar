/**
 * My Ministry types.
 *
 * Row types come from the (hand-added) generated types; the shapes below are
 * what the screens hold after joining names onto them.
 */
import type { Tables } from "@/integrations/supabase/types";
import type { CareType, CareWorkspace } from "@/shared/hooks/useCareWorkspaces";

export type { CareType, CareWorkspace };

type Church = { schema: "church" };

export type GroupRow = Tables<Church, "groups">;
export type GroupMembershipRow = Tables<Church, "group_memberships">;
export type VisitRow = Tables<Church, "visits">;
export type PrayerRequestRow = Tables<Church, "prayer_requests">;
export type AssignmentStatusRow = Tables<Church, "visit_assignment_status">;
export type CoverageRow = Tables<Church, "visitation_coverage">;
export type MinistryMemberRow = Tables<Church, "ministry_members">;
export type SmtBatchRow = Tables<Church, "smt_batches">;
export type SmtBatchReportRow = Tables<Church, "smt_batch_report">;
export type SmtParticipantRow = Tables<Church, "smt_participants">;
export type SmtFollowUpRow = Tables<Church, "smt_follow_ups">;
export type SmtServingWhereRow = Tables<Church, "smt_serving_where">;
export type PeopleHistoryRow = Tables<Church, "people_history">;
export type HouseholdHistoryRow = Tables<Church, "household_history">;

/** A person as the directory search returns them. */
export interface PersonLite {
  id: string;
  first_name: string;
  last_name: string;
  preferred_name: string | null;
  email: string | null;
  phone: string | null;
  is_child: boolean;
  birth_year: number | null;
  household_id?: string | null;
  household_name?: string | null;
}

export interface HouseholdLite {
  id: string;
  name: string;
  city: string | null;
  postal_code: string | null;
  members: PersonLite[];
}

/** Who or what a visit / assignment / prayer request is for. */
export type CareTarget =
  | { kind: "person"; person: PersonLite }
  | { kind: "household"; household: HouseholdLite };

export interface GroupType {
  id: string;
  code: string;
  display_name: string;
}

export interface RoleRef {
  id: string;
  code: string;
  display_name: string;
  is_leadership_role: boolean;
}

export interface MinistryRef {
  id: string;
  name: string;
}

export interface RoomRef {
  id: string;
  name: string;
}

export interface GroupWithPeople extends GroupRow {
  type_code: string;
  type_name: string;
  host: PersonLite | null;
  /** Current memberships only (no end date, or one in the future). */
  memberships: (GroupMembershipRow & { person: PersonLite | null; role: RoleRef | null })[];
}

export type VisitType = "home" | "hospital" | "phone" | "other";
export type WindowKind = "on" | "between" | "week" | "month";
export type AssignmentStatus =
  | "unassigned"
  | "assigned"
  | "scheduled"
  | "visited"
  | "overdue"
  | "cancelled";

export interface AssignmentView extends AssignmentStatusRow {
  visitors: PersonLite[];
  target_name: string;
}

export type RosterStatus = "member" | "regular" | "visitor" | "inactive";
export type ServiceStatus = "serving" | "not_yet" | "serving_elsewhere";

export interface RosterEntry extends MinistryMemberRow {
  person: PersonLite | null;
}

/** ministry_impact(), per care type. Every key optional: the shape varies. */
export interface MinistryImpact {
  ministry_id: string;
  name: string;
  care_type: CareType;
  // visitation
  visits_this_month?: number;
  people_in_scope?: number;
  visited_recently?: number;
  coverage_pct?: number | null;
  coverage_months?: number;
  follow_ups_due?: number;
  open_assignments?: number;
  overdue_assignments?: number;
  // groups
  groups?: { id: string; name: string; type: string; members: number; teachers: number }[];
  people_in_groups?: number;
  adults_not_in_any_group?: number;
  headcount?: number;
  by_status?: Partial<Record<RosterStatus, number>>;
  joined_this_month?: number;
  not_in_any_group?: number;
  // smt
  batches?: {
    batch_number: number;
    participants: number;
    pct_serving_here: number | null;
    pct_serving_any: number | null;
  }[];
  participants?: number;
  pct_serving_any?: number | null;
}
