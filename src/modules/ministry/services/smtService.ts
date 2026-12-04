/**
 * SMT (servant / ministry training): batches, who took part, and where they
 * serve now. A participant's current status moves with each follow-up
 * (church.smt_record_follow_up), and smt_follow_ups keeps the history.
 */
import { church, inChunks, peopleByIds } from "./base";
import type {
  PersonLite,
  ServiceStatus,
  SmtBatchReportRow,
  SmtFollowUpRow,
  SmtParticipantRow,
  SmtServingWhereRow,
} from "../types";

export interface ParticipantView extends SmtParticipantRow {
  person: PersonLite | null;
}

export interface BatchInput {
  batch_number: number;
  name: string | null;
  starts_on: string | null;
  ends_on: string | null;
}

export interface FollowUpInput {
  participant_id: string;
  service_status: ServiceStatus;
  serving_ministry_id: string | null;
  serving_elsewhere: string | null;
  notes: string;
  followed_up_on: string;
  next_follow_up_on: string | null;
  created_by_name: string;
}

export const smtService = {
  async batches(ministryId: string): Promise<SmtBatchReportRow[]> {
    const { data, error } = await church()
      .from("smt_batch_report")
      .select("*")
      .eq("ministry_id", ministryId)
      .order("batch_number", { ascending: false });
    if (error) throw error;
    return (data ?? []) as SmtBatchReportRow[];
  },

  async createBatch(organizationId: string, ministryId: string, b: BatchInput): Promise<void> {
    const { error } = await church()
      .from("smt_batches")
      .insert({ organization_id: organizationId, ministry_id: ministryId, ...b });
    if (error) throw error;
  },

  async updateBatch(id: string, b: BatchInput): Promise<void> {
    const { data, error } = await church().from("smt_batches").update(b).eq("id", id).select("id");
    if (error) throw error;
    if (!data?.length) throw new Error("Nothing changed. You may not have access to this batch.");
  },

  async participants(batchId: string): Promise<ParticipantView[]> {
    const { data, error } = await church().from("smt_participants").select("*").eq("batch_id", batchId);
    if (error) throw error;
    const rows = (data ?? []) as SmtParticipantRow[];
    const people = await peopleByIds(rows.map((r) => r.person_id));
    return rows
      .map((r) => ({ ...r, person: people.get(r.person_id) ?? null }))
      .sort((a, b) => (a.person?.last_name ?? "").localeCompare(b.person?.last_name ?? ""));
  },

  async addParticipant(organizationId: string, batchId: string, personId: string, preferredMinistryId: string | null) {
    const { error } = await church().from("smt_participants").insert({
      organization_id: organizationId,
      batch_id: batchId,
      person_id: personId,
      preferred_ministry_id: preferredMinistryId,
    });
    if (error) throw error;
  },

  async setPreferred(participantId: string, ministryId: string | null): Promise<void> {
    const { data, error } = await church()
      .from("smt_participants")
      .update({ preferred_ministry_id: ministryId })
      .eq("id", participantId)
      .select("id");
    if (error) throw error;
    if (!data?.length) throw new Error("Nothing changed.");
  },

  async recordFollowUp(input: FollowUpInput): Promise<void> {
    const { error } = await church().rpc("smt_record_follow_up", { _payload: { ...input } });
    if (error) throw error;
  },

  async followUps(participantId: string): Promise<SmtFollowUpRow[]> {
    const { data, error } = await church()
      .from("smt_follow_ups")
      .select("*")
      .eq("participant_id", participantId)
      .order("followed_up_on", { ascending: false })
      .order("created_at", { ascending: false });
    if (error) throw error;
    return (data ?? []) as SmtFollowUpRow[];
  },

  async servingWhere(batchIds: string[]): Promise<SmtServingWhereRow[]> {
    return inChunks<SmtServingWhereRow>(batchIds, (chunk) =>
      church().from("smt_serving_where").select("*").in("batch_id", chunk),
    );
  },
};
