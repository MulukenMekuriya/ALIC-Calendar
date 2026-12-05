/**
 * The personal QR pass (20260322442800), scanning it at the kiosk
 * (20260322442900) and at the classroom door (20260322443000).
 *
 * Every call is a SECURITY DEFINER function; nothing reads a table. The raw
 * token only ever comes back to its owner, to a household adult for the
 * household's pickup people, or to the office on a reissue.
 */
import { supabase } from "@/integrations/supabase/client";
import { throwRpc } from "./rpcError";
import type { CheckInResultRow } from "../types";

// The functions are new (20260322442800-443000) and not in the generated
// types until they are applied and types.ts is regenerated.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const rpc = (fn: string, args: Record<string, unknown>) => (supabase.schema("church") as any).rpc(fn, args);

export interface PickupPass {
  pass_id: string;
  person_id: string;
  holder_name: string;
  token: string;
  issued_at: string;
  kind: "household_adult" | "pickup_person";
  children?: string[];
}

export interface HouseholdPickupPerson {
  person_id: string;
  display_name: string;
  children: string[];
  has_pass: boolean;
  issued_at: string | null;
  last_used_at: string | null;
}

export interface OfficePassStatus {
  has_pass: boolean;
  pass_id: string | null;
  kind: string | null;
  issued_at: string | null;
  issued_by_name: string | null;
  issued_via: string | null;
  last_used_at: string | null;
  use_count: number;
  last_revoked_at: string | null;
  last_revoked_by_name: string | null;
  last_revoked_reason: string | null;
  eligible: boolean;
}

export type StopReason =
  | "check_in_held"
  | "consent_required"
  | "pickup_restriction"
  | "needs_grade"
  | "no_open_classroom"
  | "room_full"
  | "allergy_confirm";

export interface KioskPassRow {
  pass_status: "ok" | "unknown" | "revoked" | "no_children";
  holder_name: string | null;
  household_name: string | null;
  child_person_id: string | null;
  child_name: string | null;
  grade_name: string | null;
  relation: "household" | "authorized" | null;
  already_checked_in: boolean | null;
  pre_checked: boolean | null;
  fit: "in" | "needs_grade" | null;
  allergy_label: string | null;
  room_id: string | null;
  room_name: string | null;
  consent_state: string | null;
  stop_reason: StopReason | null;
}

export interface PreCheckInChild {
  child_person_id: string;
  child_name: string;
  grade_name: string | null;
  fit: string;
  allergy_label: string | null;
  already_checked_in: boolean;
  pre_checked: boolean;
  allergy_confirmed: boolean;
}

export type ReleaseVerdict = "ok" | "restricted" | "not_approved" | "not_your_room";

export interface ReleasePreviewRow {
  pass_status: "ok" | "unknown" | "revoked";
  holder_name: string | null;
  check_in_id: string | null;
  child_name: string | null;
  tag_number: number | null;
  room_name: string | null;
  verdict: ReleaseVerdict | null;
  has_allergy: boolean | null;
}

/** The phone's own date, as the kiosk sends it (current_date is UTC). */
export function localToday(now = new Date()): string {
  return [
    now.getFullYear(),
    String(now.getMonth() + 1).padStart(2, "0"),
    String(now.getDate()).padStart(2, "0"),
  ].join("-");
}

async function call<T>(fn: string, args: Record<string, unknown>): Promise<T> {
  const { data, error } = await rpc(fn, args);
  throwRpc(error);
  return data as T;
}

export const passService = {
  // --- My Church ----------------------------------------------------------
  async myPass(reissue = false): Promise<PickupPass | null> {
    const rows = await call<PickupPass[] | null>("my_pickup_pass", { _reissue: reissue });
    return rows?.[0] ?? null;
  },
  async householdPickupPeople(): Promise<HouseholdPickupPerson[]> {
    return (await call<HouseholdPickupPerson[] | null>("my_household_pickup_people", {})) ?? [];
  },
  async householdPass(personId: string, reissue = false): Promise<PickupPass | null> {
    const rows = await call<PickupPass[] | null>("household_pickup_pass", {
      _person_id: personId,
      _reissue: reissue,
    });
    return rows?.[0] ?? null;
  },
  async householdRevoke(personId: string): Promise<boolean> {
    return !!(await call<boolean>("household_revoke_pickup_pass", { _person_id: personId }));
  },
  async myKidsSessionToday(): Promise<{ kids_session_id: string; session_label: string; session_date: string } | null> {
    const rows = await call<Array<{ kids_session_id: string; session_label: string; session_date: string }> | null>(
      "my_kids_session_today",
      { _today: localToday() },
    );
    return rows?.[0] ?? null;
  },
  async myPreCheckInChildren(sessionId: string): Promise<PreCheckInChild[]> {
    return (await call<PreCheckInChild[] | null>("my_pre_check_in_children", { _kids_session_id: sessionId })) ?? [];
  },
  async setPreCheckIn(sessionId: string, childIds: string[], allergyConfirmed: string[]): Promise<number> {
    return (await call<number>("my_set_pre_check_in", {
      _kids_session_id: sessionId,
      _child_ids: childIds,
      _allergy_confirmed: allergyConfirmed,
    })) ?? 0;
  },

  // --- The office ---------------------------------------------------------
  async officeStatus(personId: string): Promise<OfficePassStatus | null> {
    const rows = await call<OfficePassStatus[] | null>("office_pickup_pass_status", { _person_id: personId });
    return rows?.[0] ?? null;
  },
  async officeReissue(personId: string): Promise<PickupPass | null> {
    const rows = await call<PickupPass[] | null>("office_reissue_pickup_pass", { _person_id: personId });
    return rows?.[0] ?? null;
  },
  async officeRevoke(personId: string, reason?: string): Promise<boolean> {
    return !!(await call<boolean>("office_revoke_pickup_pass", { _person_id: personId, _reason: reason ?? null }));
  },

  // --- The lobby kiosk ----------------------------------------------------
  async kioskScan(sessionId: string, token: string, stationId: string | null): Promise<KioskPassRow[]> {
    return (await call<KioskPassRow[] | null>("kiosk_scan_pass", {
      _kids_session_id: sessionId,
      _token: token,
      _station_id: stationId,
    })) ?? [];
  },
  async kioskCheckIn(p: {
    sessionId: string;
    token: string;
    childIds: string[];
    roomIds: (string | null)[];
    stationId: string | null;
    clientBatchKey: string;
    allergyConfirmed: string[];
  }): Promise<CheckInResultRow[]> {
    return (await call<CheckInResultRow[] | null>("kiosk_check_in_by_pass", {
      _kids_session_id: p.sessionId,
      _token: p.token,
      _child_person_ids: p.childIds,
      _room_ids: p.roomIds,
      _station_id: p.stationId,
      _client_batch_key: p.clientBatchKey,
      _allergy_confirmed: p.allergyConfirmed,
    })) ?? [];
  },

  // --- The classroom door -------------------------------------------------
  /** Was this batch checked in by scanning a pass? Then a reprint has no parent slip (20260322443200). */
  async batchCheckedInByPass(batchId: string): Promise<boolean> {
    return (await call<boolean | null>("kids_batch_checked_in_by_pass", { _batch_id: batchId })) === true;
  },

  async releasePreview(sessionId: string, token: string): Promise<ReleasePreviewRow[]> {
    return (await call<ReleasePreviewRow[] | null>("release_preview_by_pass", {
      _kids_session_id: sessionId,
      _token: token,
      _shift_token: null,
    })) ?? [];
  },
  async release(token: string, checkInIds: string[]): Promise<Array<{ check_in_id: string; child_name: string }>> {
    return (await call<Array<{ check_in_id: string; child_name: string }> | null>("release_by_pass", {
      _token: token,
      _check_in_ids: checkInIds,
      _shift_token: null,
    })) ?? [];
  },
};
