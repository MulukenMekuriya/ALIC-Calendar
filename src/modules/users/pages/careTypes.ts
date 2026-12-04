/**
 * The care-type select on Administration > Ministries (My Ministry).
 *
 * budget.ministries.care_type is checked by chk_ministries_care_type. Children
 * Ministry is never a care type: it keeps its own module, so it is not offered.
 * The labels are My Ministry's own, so the two screens cannot drift apart.
 */
import { CARE_TYPE_LABELS, CARE_TYPE_OPTIONS } from "@/modules/ministry/utils/labels";
import type { CareType } from "@/shared/hooks/useCareWorkspaces";

export type CareTypeValue = CareType;

export const CARE_TYPE_CHOICES: { value: CareTypeValue | null; label: string }[] = [
  { value: null, label: "—" },
  ...CARE_TYPE_OPTIONS.map((value) => ({ value, label: CARE_TYPE_LABELS[value] })),
];

/** My Ministry's query keys all start here (Impact, groups, …). */
export const careTypeKeys = { all: ["ministry"] as const };
