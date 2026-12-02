/**
 * A household named by its parents: "Selam & Dawit's household".
 *
 * Ethiopian names carry no shared family surname (given name + father's
 * name), so "the Tesfaye family" names nobody in particular. When the screen
 * already has the adults, it names the household after them; otherwise it
 * falls back to whatever the record is called.
 */
export interface HouseholdAdultLike {
  display_name: string;
  relationship?: string | null;
  is_primary_contact?: boolean | null;
}

const PARENTISH = /\b(parent|guardian|mother|father|mom|dad|head|spouse|wife|husband)\b/i;

function givenName(displayName: string): string {
  return displayName.trim().split(/\s+/)[0] ?? "";
}

export function householdLabel(
  adults: readonly HouseholdAdultLike[],
  fallback: string
): string {
  const parents = adults.filter((a) => PARENTISH.test(a.relationship ?? ""));
  const pool = (parents.length > 0 ? parents : adults)
    .slice()
    .sort((a, b) => Number(!!b.is_primary_contact) - Number(!!a.is_primary_contact));
  const names = [...new Set(pool.map((a) => givenName(a.display_name)).filter(Boolean))].slice(0, 2);
  if (names.length === 0) return fallback;
  return `${names.join(" & ")}'s household`;
}
