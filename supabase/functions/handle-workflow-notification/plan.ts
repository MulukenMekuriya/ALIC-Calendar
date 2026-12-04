/**
 * Who is written to for each budget event, by email and (for 11 of the 12
 * approved events) by text.
 *
 * The email part is index.ts's recipient logic moved here unchanged, so it
 * can be tested: the same contents (content.ts), the same people, the same
 * skips. What is new is that an email entry may carry a text, and ONLY an
 * email entry can: a text exists only beside the email it goes with, to the
 * same login, and index.ts queues it only once that email was sent. Whether
 * the login may be texted is decided in the database
 * (church.queue_budget_sms / sms_can_text_budget, 20260322442700).
 *
 * The 12th budget text, the request reminder, is decided in
 * send-budget-reminders, where that email is.
 *
 * No Deno imports, so vitest tests this file itself.
 */

import type { FinanceMessage } from "../_shared/financeEmail.ts";
import {
  type BudgetText,
  smsBoardReturned,
  smsExpenseDenied,
  smsExpenseLeaderApproved,
  smsExpenseSubmitted,
  smsExpenseTreasuryApproved,
  smsPaymentComplete,
  smsPaymentDenied,
  smsRequestApproved,
  smsRequestDenied,
  smsRequestSubmitted,
  smsSentToBoard,
} from "../_shared/budgetSms.ts";
import {
  type AllocationRecord,
  type ExpenseRecord,
  getAllocationNotificationContent,
  getBoardDecisionDigestContent,
  getBoardDigestContent,
  getExpenseNotificationContent,
  splitOf,
} from "./content.ts";

/** A login written to: getUsersByRole's row. id is the login (profiles.id). */
export interface Recipient {
  id: string | null;
  email: string;
  name: string;
}

/** A text riding on an email: the same event, to the logins that email went to. */
export interface PlannedText extends BudgetText {
  organizationId: string;
  userIds: string[];
}

export interface PlannedEmail {
  to: string;
  name: string | null;
  content: FinanceMessage;
  text: PlannedText | null;
}

interface TextPlan {
  requester: BudgetText | null;
  reviewers: BudgetText | null;
}

const NO_TEXT: TextPlan = { requester: null, reviewers: null };

// ---------------------------------------------------------------- the texts

/** Which of the approved texts a status change sends, if any. */
export function expenseTexts(oldStatus: string, newStatus: string, r: ExpenseRecord): TextPlan {
  // A recalled approval is email only.
  if (oldStatus === "leader_approved" && newStatus === "pending_leader") return NO_TEXT;
  const base = { title: r.title, amount: r.amount };
  switch (newStatus) {
    case "pending_leader":
      return { requester: null, reviewers: { kind: "budget_expense_submitted",
        body: smsExpenseSubmitted({ ...base, requesterName: r.requesterName, ministryName: r.ministryName }) } };
    case "leader_approved":
      return { requester: null, reviewers: { kind: "budget_expense_leader_approved",
        body: smsExpenseLeaderApproved({ ...base, ministryName: r.ministryName, approverName: r.reviewerName }) } };
    case "treasury_approved":
      return { requester: null, reviewers: { kind: "budget_expense_treasury_approved",
        body: smsExpenseTreasuryApproved({ ...base, ministryName: r.ministryName }) } };
    case "leader_denied":
      return { reviewers: null, requester: { kind: "budget_expense_denied",
        body: smsExpenseDenied({ ...base, hasNotes: !!r.reviewerNotes }) } };
    case "treasury_denied":
      return { reviewers: null, requester: { kind: "budget_payment_denied",
        body: smsPaymentDenied({ ...base, hasNotes: !!r.reviewerNotes }) } };
    case "completed":
      return { reviewers: null, requester: { kind: "budget_payment_complete",
        body: smsPaymentComplete({ ...base, paymentReference: r.paymentReference }) } };
    default:
      return NO_TEXT;
  }
}

export function allocationTexts(oldStatus: string, newStatus: string, r: AllocationRecord): TextPlan {
  if (oldStatus === "approved" && newStatus === "pending") return NO_TEXT;
  switch (newStatus) {
    case "pending":
      return { requester: null, reviewers: { kind: "budget_request_submitted",
        body: smsRequestSubmitted({ requesterName: r.requesterName, ministryName: r.ministryName,
                                    fiscalYear: r.fiscalYear, amount: r.requestedAmount }) } };
    case "approved":
    case "partially_approved": {
      // What the email calls approved: Green when there is a split, else the
      // approved amount, "of" the request only when it is approved in part.
      const split = splitOf(r);
      let approved: number;
      let of: number;
      if (split) {
        approved = split.green;
        of = r.requestedAmount;
      } else {
        approved = r.approvedAmount ?? r.requestedAmount;
        const partly = newStatus === "partially_approved" && r.approvedAmount != null
          && r.approvedAmount < r.requestedAmount;
        of = partly ? r.requestedAmount : approved;
      }
      // All of it Yellow: nothing is approved yet, and the email says it is
      // "waiting on giving". No text until some of it is Green.
      if (approved <= 0) return NO_TEXT;
      return { reviewers: null, requester: { kind: "budget_request_approved",
        body: smsRequestApproved({ ministryName: r.ministryName, fiscalYear: r.fiscalYear,
                                   approvedAmount: approved, requestedAmount: of }) } };
    }
    case "denied":
      return { reviewers: null, requester: { kind: "budget_request_denied",
        body: smsRequestDenied({ ministryName: r.ministryName, fiscalYear: r.fiscalYear,
                                 hasNotes: !!r.adminNotes }) } };
    default:
      return NO_TEXT;
  }
}

// ------------------------------------------------- emails, each with its text

function withText(t: BudgetText | null, organizationId: string, userId: string | null | undefined): PlannedText | null {
  return t && userId ? { ...t, organizationId, userIds: [userId] } : null;
}

/**
 * A status change of one request: the requester's email, then one per
 * reviewer in the role that acts next, skipping the requester's own address.
 * Exactly as index.ts did it. `reviewers` is getUsersByRole(reviewerRole),
 * fetched only when there is a reviewer email to send.
 */
export function planStatusChange(
  table: "expense_requests" | "allocation_requests",
  oldStatus: string,
  newStatus: string,
  record: ExpenseRecord | AllocationRecord,
  reviewers: Recipient[],
): PlannedEmail[] {
  const { requesterContent, reviewerContent, reviewerRole } = table === "expense_requests"
    ? getExpenseNotificationContent(oldStatus, newStatus, record as ExpenseRecord)
    : getAllocationNotificationContent(oldStatus, newStatus, record as AllocationRecord);
  const texts = table === "expense_requests"
    ? expenseTexts(oldStatus, newStatus, record as ExpenseRecord)
    : allocationTexts(oldStatus, newStatus, record as AllocationRecord);

  const out: PlannedEmail[] = [];
  if (requesterContent && record.requesterEmail) {
    out.push({
      to: record.requesterEmail, name: record.requesterName, content: requesterContent,
      text: withText(texts.requester, record.organizationId, record.requesterId),
    });
  }
  if (reviewerContent && reviewerRole) {
    for (const reviewer of reviewers) {
      if (reviewer.email === record.requesterEmail) continue;
      out.push({
        to: reviewer.email, name: reviewer.name, content: reviewerContent,
        text: withText(texts.reviewers, record.organizationId, reviewer.id),
      });
    }
  }
  return out;
}

/** Whether planStatusChange needs the reviewers fetched, and in which role. */
export function reviewerRoleFor(
  table: "expense_requests" | "allocation_requests",
  oldStatus: string,
  newStatus: string,
  record: ExpenseRecord | AllocationRecord,
): string | null {
  const plan = table === "expense_requests"
    ? getExpenseNotificationContent(oldStatus, newStatus, record as ExpenseRecord)
    : getAllocationNotificationContent(oldStatus, newStatus, record as AllocationRecord);
  return plan.reviewerContent && plan.reviewerRole ? plan.reviewerRole : null;
}

/**
 * A batch sent to the Board: one email to the Board's inbox (BOARD_EMAIL),
 * and its text to the login(s) with that address.
 */
export function planBoardDigest(
  records: AllocationRecord[],
  boardEmail: string,
  boardLoginIds: string[],
): PlannedEmail[] {
  const content = getBoardDigestContent(records);
  if (!content) return [];
  const years = [...new Set(records.map((r) => r.fiscalYear).filter((y): y is number => y != null))];
  const ids = boardLoginIds.filter(Boolean);
  return [{
    to: boardEmail, name: "Board", content,
    text: ids.length > 0
      ? { kind: "budget_sent_to_board", body: smsSentToBoard({ count: records.length, fiscalYear: years.length === 1 ? years[0] : null }),
          organizationId: records[0].organizationId, userIds: ids }
      : null,
  }];
}

/**
 * The Board decided a batch, for one branch: an email to each of its admins.
 * A batch sent back is also texted to them; a final approval is email only
 * (each ministry hears about its own request).
 */
export function planBoardDecision(
  kind: "board_returned" | "board_approved",
  group: AllocationRecord[],
  note: string | null,
  admins: Recipient[],
): PlannedEmail[] {
  const content = getBoardDecisionDigestContent(kind, group, note);
  if (!content) return [];
  const text: BudgetText | null = kind === "board_returned"
    ? { kind: "budget_board_returned", body: smsBoardReturned({ count: group.length }) }
    : null;
  return admins.map((admin) => ({
    to: admin.email, name: admin.name, content,
    text: withText(text, group[0].organizationId, admin.id),
  }));
}

/**
 * The texts to queue once the emails have gone: only those whose email was
 * sent, grouped so each event is one call per branch.
 */
export function textsToQueue(planned: PlannedEmail[], sent: string[]): PlannedText[] {
  const delivered = new Set(sent);
  const groups = new Map<string, PlannedText>();
  for (const p of planned) {
    if (!p.text || !delivered.has(p.to)) continue;
    const key = `${p.text.kind}|${p.text.organizationId}|${p.text.body}`;
    const g = groups.get(key);
    if (g) {
      for (const id of p.text.userIds) if (!g.userIds.includes(id)) g.userIds.push(id);
    } else {
      groups.set(key, { ...p.text, userIds: [...p.text.userIds] });
    }
  }
  return [...groups.values()];
}
