/**
 * Shared plumbing for the My Ministry services.
 *
 * PostgREST returns at most 1,000 rows a call (supabase/config.toml max_rows),
 * so whole-branch reads go in slices, and `in (...)` lists go in chunks so a
 * long list of ids cannot overflow the request URL.
 */
import { supabase } from "@/integrations/supabase/client";
import type { PersonLite } from "../types";

export const church = () => supabase.schema("church");

const SLICE = 1000;
const CHUNK = 150;

export async function everyRow<T>(
  read: (from: number, to: number) => PromiseLike<{ data: unknown; error: unknown }>,
): Promise<T[]> {
  const rows: T[] = [];
  for (let from = 0; ; from += SLICE) {
    const { data, error } = await read(from, from + SLICE - 1);
    if (error) throw error;
    const slice = (data ?? []) as T[];
    rows.push(...slice);
    if (slice.length < SLICE) return rows;
  }
}

export async function inChunks<T>(
  ids: readonly string[],
  read: (chunk: string[]) => PromiseLike<{ data: unknown; error: unknown }>,
): Promise<T[]> {
  const unique = [...new Set(ids.filter(Boolean))];
  const out: T[] = [];
  for (let i = 0; i < unique.length; i += CHUNK) {
    const { data, error } = await read(unique.slice(i, i + CHUNK));
    if (error) throw error;
    out.push(...((data ?? []) as T[]));
  }
  return out;
}

export const PERSON_COLUMNS =
  "id, first_name, last_name, preferred_name, email, phone, is_child, birth_year";

export async function peopleByIds(ids: readonly string[]): Promise<Map<string, PersonLite>> {
  const rows = await inChunks<PersonLite>(ids, (chunk) =>
    church().from("people").select(PERSON_COLUMNS).in("id", chunk),
  );
  return new Map(rows.map((p) => [p.id, p]));
}

/** "YYYY-MM-DD" for today, in the browser's calendar. */
export function isoToday(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

/** The signed-in user's name, for the created_by_name columns. */
export async function myName(userId: string, fallback: string): Promise<string> {
  const { data } = await supabase.from("profiles").select("full_name").eq("id", userId).maybeSingle();
  return (data?.full_name as string | undefined)?.trim() || fallback;
}
