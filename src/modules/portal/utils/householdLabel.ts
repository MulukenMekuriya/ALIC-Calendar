/**
 * What to call a household on screen.
 *
 * Households are labelled by the adults in them ("Selam & Dawit's household"),
 * never "the X family": surnames differ inside one Ethiopian household, and a
 * household is the people who live together, not a family name. When the page
 * has no adult names to go on it says "Household".
 */
export function householdLabel(adultNames: (string | null | undefined)[]): string {
  const firsts: string[] = [];
  for (const full of adultNames) {
    const first = (full ?? "").trim().split(/\s+/)[0];
    if (first && !firsts.includes(first)) firsts.push(first);
  }
  if (firsts.length === 0) return "Household";
  if (firsts.length === 1) return `${firsts[0]}'s household`;
  const last = firsts[firsts.length - 1];
  return `${firsts.slice(0, -1).join(", ")} & ${last}'s household`;
}
