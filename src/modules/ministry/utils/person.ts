import type { PersonLite } from "../types";

/** "Selam Bekele", honouring a preferred name. */
export const personLabel = (p: Pick<PersonLite, "first_name" | "last_name" | "preferred_name">) =>
  `${p.preferred_name?.trim() || p.first_name} ${p.last_name}`.trim();
