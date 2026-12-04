/**
 * Who is written to, by email and by text, for every budget status change.
 *
 * THE EMAILS ARE UNCHANGED: each case lists every email the old index.ts sent
 * (requester first, then each reviewer in the next role, skipping the
 * requester's own address; one to the Board's inbox per batch; one per admin
 * per branch for a Board decision) and its subject. THE TEXTS: only the 12
 * approved events, only beside an email, to that email's login.
 */
import { describe, expect, it } from "vitest";
import { SMS_STOP } from "../_shared/budgetSms.ts";
import {
  type AllocationRecord,
  type ExpenseRecord,
  getAllocationNotificationContent,
  getBoardDecisionDigestContent,
  getBoardDigestContent,
  getExpenseNotificationContent,
} from "./content.ts";
import {
  type PlannedEmail,
  planBoardDecision,
  planBoardDigest,
  planStatusChange,
  type Recipient,
  reviewerRoleFor,
  textsToQueue,
} from "./plan.ts";

const ORG = "org-md";
const expense: ExpenseRecord = {
  id: "exp-1", title: "Office Supplies", amount: 250, ministryName: "Worship", organizationId: ORG,
  requesterName: "Abel Tesfaye", requesterEmail: "abel@example.test", requesterId: "u-abel",
  reviewerName: "Selam Bekele", reviewerNotes: "Please attach the receipt.", paymentReference: "CHK-1042",
};
const allocation: AllocationRecord = {
  id: "al-1", ministryName: "Worship", organizationId: ORG, requesterName: "Abel Tesfaye",
  requesterEmail: "abel@example.test", requesterId: "u-abel", requestedAmount: 12000, approvedAmount: 10500,
  adminNotes: "Trimmed the travel line.", fiscalYear: 2027, reviewerName: "Selam Bekele",
};

const ROLE: Record<string, Recipient[]> = {
  admin: [
    { id: "u-selam", email: "selam@example.test", name: "Selam Bekele" },
    // The requester is also an admin: no email (as before), so no text.
    { id: "u-abel", email: "abel@example.test", name: "Abel Tesfaye" },
    { id: "u-marta", email: "marta@example.test", name: "Marta" },
  ],
  treasury: [{ id: "u-tes", email: "treasury@example.test", name: "Tesfa" }],
  finance: [{ id: "u-fin", email: "finance@example.test", name: "Finance" }],
};

function run(table: "expense_requests" | "allocation_requests", from: string, to: string,
             record: ExpenseRecord | AllocationRecord = table === "expense_requests" ? expense : allocation) {
  const role = reviewerRoleFor(table, from, to, record);
  return planStatusChange(table, from, to, record, role ? ROLE[role] : []);
}

/** [to, subject, text kind or null, text userIds] for each email. */
const shape = (planned: PlannedEmail[]) =>
  planned.map((p) => [p.to, p.content.subject, p.text?.kind ?? null, p.text?.userIds ?? null]);

describe("expenses: every email as before, and the texts beside them", () => {
  it("submitted: requester confirmation (no text); each admin but the requester (text #1)", () => {
    const p = run("expense_requests", "draft", "pending_leader");
    expect(shape(p)).toEqual([
      ["abel@example.test", "Expense submitted: Office Supplies", null, null],
      ["selam@example.test", "New expense request: Office Supplies", "budget_expense_submitted", ["u-selam"]],
      ["marta@example.test", "New expense request: Office Supplies", "budget_expense_submitted", ["u-marta"]],
    ]);
    expect(p[1].text?.body).toBe(
      'ALIC Budget: Abel (Worship) submitted an expense: "Office Supplies" $250.00. Please review: alic.org/budget' + SMS_STOP);
  });

  it("leader approved: requester email only; treasury email + text #2", () => {
    const p = run("expense_requests", "pending_leader", "leader_approved");
    expect(shape(p)).toEqual([
      ["abel@example.test", "Expense approved: Office Supplies", null, null],
      ["treasury@example.test", "Expense awaiting payment approval: Office Supplies", "budget_expense_leader_approved", ["u-tes"]],
    ]);
    expect(p[1].text?.body).toBe(
      'ALIC Budget: "Office Supplies" $250.00 (Worship) was approved by Selam and needs your payment approval: alic.org/budget' + SMS_STOP);
  });

  it("treasury approved: requester email only; finance email + text #3", () => {
    const p = run("expense_requests", "leader_approved", "treasury_approved");
    expect(shape(p)).toEqual([
      ["abel@example.test", "Payment approved: Office Supplies", null, null],
      ["finance@example.test", "Payment ready to process: Office Supplies", "budget_expense_treasury_approved", ["u-fin"]],
    ]);
    expect(p[1].text?.body).toBe(
      'ALIC Budget: Payment for "Office Supplies" $250.00 (Worship) is approved and ready to process: alic.org/budget' + SMS_STOP);
  });

  it("leader denied: requester email + text #8", () => {
    const p = run("expense_requests", "pending_leader", "leader_denied");
    expect(shape(p)).toEqual([["abel@example.test", "Expense not approved: Office Supplies", "budget_expense_denied", ["u-abel"]]]);
    expect(p[0].text?.body).toBe(
      'ALIC Budget: Your expense "Office Supplies" $250.00 was not approved. See the notes: alic.org/budget' + SMS_STOP);
  });

  it("treasury denied: requester email + text #9", () => {
    const p = run("expense_requests", "leader_approved", "treasury_denied");
    expect(shape(p)).toEqual([["abel@example.test", "Payment not approved: Office Supplies", "budget_payment_denied", ["u-abel"]]]);
    expect(p[0].text?.body).toBe(
      'ALIC Budget: Payment for "Office Supplies" $250.00 was not approved. See the notes: alic.org/budget' + SMS_STOP);
  });

  it("completed: requester email + text #10", () => {
    const p = run("expense_requests", "treasury_approved", "completed");
    expect(shape(p)).toEqual([["abel@example.test", "Payment complete: Office Supplies", "budget_payment_complete", ["u-abel"]]]);
    expect(p[0].text?.body).toBe('ALIC Budget: Payment for "Office Supplies" $250.00 is complete. Ref: CHK-1042.' + SMS_STOP);
  });

  it("recalled, cancelled, unknown: emails as before, never a text", () => {
    expect(shape(run("expense_requests", "leader_approved", "pending_leader"))).toEqual([
      ["abel@example.test", "Expense approval recalled: Office Supplies", null, null]]);
    expect(shape(run("expense_requests", "pending_leader", "cancelled"))).toEqual([
      ["abel@example.test", "Expense cancelled: Office Supplies", null, null]]);
    expect(run("expense_requests", "pending_leader", "something_else")).toEqual([]);
  });

  it("no requester email: no requester email, so no requester text", () => {
    const p = run("expense_requests", "pending_leader", "leader_denied", { ...expense, requesterEmail: null });
    expect(p).toEqual([]);
  });

  it("an admin with no login id still gets the email, and no text", () => {
    const p = planStatusChange("expense_requests", "draft", "pending_leader", expense,
      [{ id: null, email: "old@example.test", name: "Old" }]);
    expect(shape(p)).toEqual([
      ["abel@example.test", "Expense submitted: Office Supplies", null, null],
      ["old@example.test", "New expense request: Office Supplies", null, null],
    ]);
  });
});

describe("yearly budget requests", () => {
  it("submitted: each admin but the requester, email + text #4", () => {
    const p = run("allocation_requests", "draft", "pending");
    expect(shape(p)).toEqual([
      ["selam@example.test", "New budget request: Worship", "budget_request_submitted", ["u-selam"]],
      ["marta@example.test", "New budget request: Worship", "budget_request_submitted", ["u-marta"]],
    ]);
    expect(p[0].text?.body).toBe(
      "ALIC Budget: Abel (Worship) submitted a 2027 budget request for $12,000. Please review: alic.org/budget" + SMS_STOP);
  });

  it("partly approved: requester email + text #11", () => {
    const p = run("allocation_requests", "board_review", "partially_approved");
    expect(shape(p)).toEqual([["abel@example.test", "Budget request approved: Worship", "budget_request_approved", ["u-abel"]]]);
    expect(p[0].text?.body).toBe(
      "ALIC Budget: Worship's 2027 budget is approved: $10,500 of $12,000. Details: alic.org/budget" + SMS_STOP);
  });

  it("approved in full", () => {
    const p = run("allocation_requests", "board_review", "approved", { ...allocation, approvedAmount: 12000 });
    expect(p[0].text?.body).toBe("ALIC Budget: Worship's 2027 budget is approved: $12,000. Details: alic.org/budget" + SMS_STOP);
  });

  it("Green / Yellow: the Green amount; all Yellow is email only", () => {
    const split = { ...allocation, greenAmount: 8000, yellowAmount: 2000, yellowReason: "Waiting on giving", approvedAmount: 8000 };
    const p = run("allocation_requests", "board_review", "partially_approved", split);
    expect(shape(p)).toEqual([["abel@example.test", "Budget request approved in part: Worship", "budget_request_approved", ["u-abel"]]]);
    expect(p[0].text?.body).toBe("ALIC Budget: Worship's 2027 budget is approved: $8,000 of $12,000. Details: alic.org/budget" + SMS_STOP);

    const allYellow = { ...split, greenAmount: 0, yellowAmount: 12000, approvedAmount: 0 };
    expect(shape(run("allocation_requests", "board_review", "partially_approved", allYellow))).toEqual([
      ["abel@example.test", "Budget request justified, waiting on giving: Worship", null, null]]);
  });

  it("denied: requester email + text #12", () => {
    const p = run("allocation_requests", "under_review", "denied");
    expect(shape(p)).toEqual([["abel@example.test", "Budget request not approved: Worship", "budget_request_denied", ["u-abel"]]]);
    expect(p[0].text?.body).toBe(
      "ALIC Budget: Worship's 2027 budget request was not approved. See the notes: alic.org/budget" + SMS_STOP);
  });

  it("conditionally approved, recalled, cancelled, board_review, under_review: as before, never a text", () => {
    expect(shape(run("allocation_requests", "under_review", "conditionally_approved"))).toEqual([
      ["abel@example.test", "Budget request conditionally approved: Worship", null, null]]);
    expect(shape(run("allocation_requests", "approved", "pending"))).toEqual([
      ["abel@example.test", "Budget request approval recalled: Worship", null, null]]);
    expect(shape(run("allocation_requests", "pending", "cancelled"))).toEqual([
      ["abel@example.test", "Budget request cancelled: Worship", null, null]]);
    expect(run("allocation_requests", "conditionally_approved", "board_review")).toEqual([]);
    expect(run("allocation_requests", "board_review", "under_review")).toEqual([]);
  });
});

describe("the Board", () => {
  const two = [allocation, { ...allocation, id: "al-2", ministryName: "Youth", requestedAmount: 3000 }];

  it("sent to the Board: one email to the inbox; text #5 to the login with that address", () => {
    const p = planBoardDigest(two, "board@alic.org", ["u-board"]);
    expect(shape(p)).toEqual([["board@alic.org", "2027 budget: 2 requests sent for Board review", "budget_sent_to_board", ["u-board"]]]);
    expect(p[0].text?.body).toBe(
      "ALIC Budget: 2 budget requests for 2027 are ready for Board review: alic.org/budget" + SMS_STOP);
    expect(p[0].text?.organizationId).toBe(ORG);
    // No login with the inbox's address: the email still goes, no text.
    expect(shape(planBoardDigest(two, "board@alic.org", []))).toEqual([
      ["board@alic.org", "2027 budget: 2 requests sent for Board review", null, null]]);
    expect(planBoardDigest([], "board@alic.org", ["u-board"])).toEqual([]);
  });

  it("sent back: each admin of the branch, email + text #6", () => {
    const p = planBoardDecision("board_returned", two, "Please trim travel.", ROLE.admin);
    expect(shape(p)).toEqual([
      ["selam@example.test", "Board sent 2 budget requests back", "budget_board_returned", ["u-selam"]],
      ["abel@example.test", "Board sent 2 budget requests back", "budget_board_returned", ["u-abel"]],
      ["marta@example.test", "Board sent 2 budget requests back", "budget_board_returned", ["u-marta"]],
    ]);
    expect(p[0].text?.body).toBe("ALIC Budget: The Board sent 2 budget requests back with comments: alic.org/budget" + SMS_STOP);
  });

  it("final approval digest: emails as before, no text", () => {
    expect(shape(planBoardDecision("board_approved", two, null, ROLE.admin))).toEqual([
      ["selam@example.test", "Board approved 2 budget requests", null, null],
      ["abel@example.test", "Board approved 2 budget requests", null, null],
      ["marta@example.test", "Board approved 2 budget requests", null, null],
    ]);
  });
});

describe("a text is queued only for an email that was sent", () => {
  it("drops texts whose email failed; one call per event per branch", () => {
    const p = run("expense_requests", "draft", "pending_leader");
    expect(textsToQueue(p, [])).toEqual([]);
    const q = textsToQueue(p, p.map((e) => e.to));
    expect(q).toHaveLength(1);
    expect(q[0]).toMatchObject({ kind: "budget_expense_submitted", organizationId: ORG, userIds: ["u-selam", "u-marta"] });
    expect(textsToQueue(p, ["selam@example.test"])[0].userIds).toEqual(["u-selam"]);
  });
});

/**
 * The old index.ts recipient code, copied verbatim from main (31b6ee4) with
 * only `addressed(...)` replaced by a plain record, run against plan.ts for
 * every status pair: the same emails, to the same people, with the same
 * content, in the same order.
 */

type Old = { to: string; name: string | null; content: unknown };
const addressed = (to: string, name: string | null, content: unknown): Old => ({ to, name, content });
const getUsersByRole = (_org: string, role: string) => ROLE[role] ?? [];

function oldStatusChange(table: string, old_status: string, new_status: string, record: ExpenseRecord & AllocationRecord): Old[] {
  const pendingEmails: Old[] = [];
  if (table === "expense_requests") {
    const { requesterContent, reviewerContent, reviewerRole } =
      getExpenseNotificationContent(old_status, new_status, record);
    if (requesterContent && record.requesterEmail) {
      pendingEmails.push(addressed(record.requesterEmail, record.requesterName, requesterContent));
    }
    if (reviewerContent && reviewerRole) {
      const reviewers = getUsersByRole(record.organizationId, reviewerRole);
      for (const reviewer of reviewers) {
        if (reviewer.email === record.requesterEmail) continue;
        pendingEmails.push(addressed(reviewer.email, reviewer.name, reviewerContent));
      }
    }
  } else if (table === "allocation_requests") {
    const { requesterContent, reviewerContent, reviewerRole } =
      getAllocationNotificationContent(old_status, new_status, record);
    if (requesterContent && record.requesterEmail) {
      pendingEmails.push(addressed(record.requesterEmail, record.requesterName, requesterContent));
    }
    if (reviewerContent && reviewerRole) {
      const reviewers = getUsersByRole(record.organizationId, reviewerRole);
      for (const reviewer of reviewers) {
        if (reviewer.email === record.requesterEmail) continue;
        pendingEmails.push(addressed(reviewer.email, reviewer.name, reviewerContent));
      }
    }
  }
  return pendingEmails;
}

const strip = (p: PlannedEmail[]): Old[] => p.map(({ to, name, content }) => ({ to, name, content }));

describe("the emails are exactly what the old code sent", () => {
  const EXPENSE = ["draft", "pending_leader", "leader_approved", "leader_denied", "treasury_approved",
    "treasury_denied", "completed", "cancelled", "something_else"];
  const ALLOCATION = ["draft", "pending", "under_review", "conditionally_approved", "board_review",
    "approved", "partially_approved", "denied", "cancelled"];
  const records = [
    { ...expense, ...allocation },
    { ...expense, ...allocation, requesterEmail: null },
    { ...expense, ...allocation, reviewerNotes: null, adminNotes: null, paymentReference: null, fiscalYear: null },
    { ...expense, ...allocation, greenAmount: 0, yellowAmount: 12000, yellowReason: "Giving" },
  ] as Array<ExpenseRecord & AllocationRecord>;

  it("every expense and budget request status change", () => {
    let pairs = 0;
    for (const r of records) {
      for (const [table, statuses] of [["expense_requests", EXPENSE], ["allocation_requests", ALLOCATION]] as const) {
        for (const from of statuses) for (const to of statuses) {
          if (from === to) continue;
          expect(strip(run(table, from, to, r)), `${table} ${from}->${to}`).toEqual(oldStatusChange(table, from, to, r));
          pairs++;
        }
      }
    }
    expect(pairs).toBeGreaterThan(500);
  });

  it("the Board's digests", () => {
    const two = [allocation, { ...allocation, id: "al-2", ministryName: "Youth" }];
    expect(strip(planBoardDigest(two, "board@alic.org", ["u-board"]))).toEqual(
      [addressed("board@alic.org", "Board", getBoardDigestContent(two))]);
    for (const kind of ["board_returned", "board_approved"] as const) {
      expect(strip(planBoardDecision(kind, two, "note", ROLE.admin))).toEqual(
        ROLE.admin.map((a) => addressed(a.email, a.name, getBoardDecisionDigestContent(kind, two, "note"))));
    }
  });
});
