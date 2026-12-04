/**
 * The 12 budget texts, word for word as Mulu approved them, and the rule that
 * every one is a single plain GSM-7 segment however long the names are.
 */
import { describe, expect, it } from "vitest";
import {
  isGsm7,
  isOneSegment,
  SMS_STOP,
  smsBoardReturned,
  smsExpenseDenied,
  smsExpenseLeaderApproved,
  smsExpenseSubmitted,
  smsExpenseTreasuryApproved,
  smsFirstName,
  smsMoney,
  smsMonthDay,
  smsPaymentComplete,
  smsPaymentDenied,
  smsRequestApproved,
  smsRequestDenied,
  smsRequestReminder,
  smsRequestSubmitted,
  smsSafeName,
  smsSentToBoard,
} from "./budgetSms.ts";

const S = SMS_STOP;

describe("the 12 approved texts, word for word", () => {
  const cases: Array<[string, string, string]> = [
    ["1 expense submitted",
      smsExpenseSubmitted({ requesterName: "Abel Tesfaye", ministryName: "Worship", title: "Office Supplies", amount: 250 }),
      'ALIC Budget: Abel (Worship) submitted an expense: "Office Supplies" $250.00. Please review: alic.org/budget'],
    ["2 leader approved",
      smsExpenseLeaderApproved({ title: "Office Supplies", amount: 250, ministryName: "Worship", approverName: "Selam Bekele" }),
      'ALIC Budget: "Office Supplies" $250.00 (Worship) was approved by Selam and needs your payment approval: alic.org/budget'],
    ["3 treasury approved",
      smsExpenseTreasuryApproved({ title: "Office Supplies", amount: 250, ministryName: "Worship" }),
      'ALIC Budget: Payment for "Office Supplies" $250.00 (Worship) is approved and ready to process: alic.org/budget'],
    ["4 yearly request submitted",
      smsRequestSubmitted({ requesterName: "Abel Tesfaye", ministryName: "Worship", fiscalYear: 2027, amount: 12000 }),
      "ALIC Budget: Abel (Worship) submitted a 2027 budget request for $12,000. Please review: alic.org/budget"],
    ["5 sent to the Board",
      smsSentToBoard({ count: 2, fiscalYear: 2027 }),
      "ALIC Budget: 2 budget requests for 2027 are ready for Board review: alic.org/budget"],
    ["6 Board sent back",
      smsBoardReturned({ count: 2 }),
      "ALIC Budget: The Board sent 2 budget requests back with comments: alic.org/budget"],
    ["7 deadline reminder",
      smsRequestReminder({ ministryNames: ["Worship"], fiscalYear: 2027, lastDay: "2027-01-31" }),
      "ALIC Budget: Worship's 2027 budget request is due Jan 31. Submit at alic.org/budget"],
    ["8 expense not approved",
      smsExpenseDenied({ title: "Office Supplies", amount: 250, hasNotes: true }),
      'ALIC Budget: Your expense "Office Supplies" $250.00 was not approved. See the notes: alic.org/budget'],
    ["9 payment not approved",
      smsPaymentDenied({ title: "Office Supplies", amount: 250, hasNotes: true }),
      'ALIC Budget: Payment for "Office Supplies" $250.00 was not approved. See the notes: alic.org/budget'],
    ["10 payment complete",
      smsPaymentComplete({ title: "Office Supplies", amount: 250, paymentReference: "CHK-1042" }),
      'ALIC Budget: Payment for "Office Supplies" $250.00 is complete. Ref: CHK-1042.'],
    ["11 yearly approved in part",
      smsRequestApproved({ ministryName: "Worship", fiscalYear: 2027, approvedAmount: 10500, requestedAmount: 12000 }),
      "ALIC Budget: Worship's 2027 budget is approved: $10,500 of $12,000. Details: alic.org/budget"],
    ["12 yearly not approved",
      smsRequestDenied({ ministryName: "Worship", fiscalYear: 2027, hasNotes: true }),
      "ALIC Budget: Worship's 2027 budget request was not approved. See the notes: alic.org/budget"],
  ];
  for (const [name, got, sentence] of cases) {
    it(name, () => {
      expect(got).toBe(sentence + S);
      expect(got.endsWith("\n\nReply STOP to opt out.")).toBe(true);
      expect(isOneSegment(got)).toBe(true);
    });
  }
});

describe("the variants the table does not show", () => {
  it("one request, and a batch with no single year", () => {
    expect(smsSentToBoard({ count: 1, fiscalYear: 2027 })).toBe(
      "ALIC Budget: 1 budget request for 2027 is ready for Board review: alic.org/budget" + S);
    expect(smsSentToBoard({ count: 3, fiscalYear: null })).toBe(
      "ALIC Budget: 3 budget requests are ready for Board review: alic.org/budget" + S);
    expect(smsBoardReturned({ count: 1 })).toBe(
      "ALIC Budget: The Board sent 1 budget request back with comments: alic.org/budget" + S);
  });

  it("approved in full says the one amount", () => {
    expect(smsRequestApproved({ ministryName: "Worship", fiscalYear: 2027, approvedAmount: 12000, requestedAmount: 12000 }))
      .toBe("ALIC Budget: Worship's 2027 budget is approved: $12,000. Details: alic.org/budget" + S);
    expect(smsRequestApproved({ ministryName: "Missions", fiscalYear: 2027, approvedAmount: 999.5, requestedAmount: 1200 }))
      .toBe("ALIC Budget: Missions' 2027 budget is approved: $999.50 of $1,200. Details: alic.org/budget" + S);
  });

  it("no notes: 'Details' rather than 'See the notes'", () => {
    expect(smsExpenseDenied({ title: "Chairs", amount: 80, hasNotes: false })).toBe(
      'ALIC Budget: Your expense "Chairs" $80.00 was not approved. Details: alic.org/budget' + S);
    expect(smsRequestDenied({ ministryName: "Youth", fiscalYear: 2027, hasNotes: false })).toBe(
      "ALIC Budget: Youth's 2027 budget request was not approved. Details: alic.org/budget" + S);
  });

  it("no payment reference: no Ref", () => {
    expect(smsPaymentComplete({ title: "Chairs", amount: 80, paymentReference: null })).toBe(
      'ALIC Budget: Payment for "Chairs" $80.00 is complete.' + S);
  });

  it("the reminder for several ministries, or none, says Your", () => {
    expect(smsRequestReminder({ ministryNames: ["Worship", "Youth"], fiscalYear: 2027, lastDay: "2026-11-01" })).toBe(
      "ALIC Budget: Your 2027 budget requests are due Nov 1. Submit at alic.org/budget" + S);
    expect(smsRequestReminder({ ministryNames: [], fiscalYear: 2027, lastDay: "2026-11-01" })).toBe(
      "ALIC Budget: Your 2027 budget request is due Nov 1. Submit at alic.org/budget" + S);
  });

  it("a name with no plain letters", () => {
    expect(smsExpenseSubmitted({ requesterName: "አበበ ከበደ", ministryName: "Worship", title: "Chairs", amount: 80 })).toBe(
      'ALIC Budget: Worship submitted an expense: "Chairs" $80.00. Please review: alic.org/budget' + S);
    expect(smsExpenseSubmitted({ requesterName: "አበበ", ministryName: "ዝማሬ", title: "ወንበር", amount: 80 })).toBe(
      "ALIC Budget: A ministry submitted an expense of $80.00. Please review: alic.org/budget" + S);
    expect(smsRequestApproved({ ministryName: "ዝማሬ", fiscalYear: 2027, approvedAmount: 5, requestedAmount: 5 })).toBe(
      "ALIC Budget: Your 2027 budget is approved: $5. Details: alic.org/budget" + S);
  });
});

describe("shrink, never split", () => {
  const longTitle = "Replacement wireless microphones, stands, cables and a mixing desk for the sanctuary";
  const longMinistry = "Women's Fellowship and Prayer Ministry of Greater Washington";
  const longName = "Maximilianus-Alexander Wolde-Giorgis";

  it("a long title is cut with ... and the sentence stays whole", () => {
    const t = smsExpenseLeaderApproved({ title: longTitle, amount: 12345.67, ministryName: "Worship", approverName: "Selam" });
    expect(t).toBe('ALIC Budget: "Replacement wireless..." $12,345.67 (Worship) was approved by Selam and needs your payment approval: alic.org/budget' + S);
    expect(t.length).toBeLessThanOrEqual(160);
  });

  it("the worst case of every text is one segment", () => {
    const amount = 9_999_999.99;
    const all = [
      smsExpenseSubmitted({ requesterName: longName, ministryName: longMinistry, title: longTitle, amount }),
      smsExpenseLeaderApproved({ title: longTitle, amount, ministryName: longMinistry, approverName: longName }),
      smsExpenseTreasuryApproved({ title: longTitle, amount, ministryName: longMinistry }),
      smsRequestSubmitted({ requesterName: longName, ministryName: longMinistry, fiscalYear: 2027, amount }),
      smsSentToBoard({ count: 999, fiscalYear: 2027 }),
      smsBoardReturned({ count: 999 }),
      smsRequestReminder({ ministryNames: [longMinistry], fiscalYear: 2027, lastDay: "2026-11-01" }),
      smsExpenseDenied({ title: longTitle, amount, hasNotes: true }),
      smsPaymentDenied({ title: longTitle, amount, hasNotes: true }),
      smsPaymentComplete({ title: longTitle, amount, paymentReference: "WIRE-2026-11-0000123456789" }),
      smsRequestApproved({ ministryName: longMinistry, fiscalYear: 2027, approvedAmount: amount - 1, requestedAmount: amount }),
      smsRequestDenied({ ministryName: longMinistry, fiscalYear: 2027, hasNotes: true }),
    ];
    for (const t of all) {
      expect(t.length, t).toBeLessThanOrEqual(160);
      expect(isGsm7(t), t).toBe(true);
      expect(t.startsWith("ALIC Budget: ")).toBe(true);
      expect(t.endsWith(S)).toBe(true);
    }
  });

  it("every combination of long and short is one segment (sweep)", () => {
    const titles = [null, "", "A", "Office Supplies", longTitle, "“Curly” — quotes ‘n’ dashes", "ወንበር", "x".repeat(200)];
    const names = [null, "Abel", longName, "Ábel Ñúñez", "አበበ", "y".repeat(100)];
    const ministries = [null, "Worship", longMinistry, "z".repeat(100), "ዝማሬ"];
    const amounts = [0, 0.5, 250, 12000, 9_999_999.99, 123_456_789.01];
    let n = 0;
    for (const title of titles) for (const who of names) for (const m of ministries) for (const amount of amounts) {
      for (const t of [
        smsExpenseSubmitted({ requesterName: who, ministryName: m, title, amount }),
        smsExpenseLeaderApproved({ title, amount, ministryName: m, approverName: who }),
        smsExpenseTreasuryApproved({ title, amount, ministryName: m }),
        smsRequestSubmitted({ requesterName: who, ministryName: m, fiscalYear: 2027, amount }),
        smsRequestReminder({ ministryNames: m ? [m] : [], fiscalYear: 2027, lastDay: "2026-11-01" }),
        smsExpenseDenied({ title, amount, hasNotes: !!who }),
        smsPaymentDenied({ title, amount, hasNotes: !!who }),
        smsPaymentComplete({ title, amount, paymentReference: who }),
        smsRequestApproved({ ministryName: m, fiscalYear: 2027, approvedAmount: amount / 2, requestedAmount: amount }),
        smsRequestDenied({ ministryName: m, fiscalYear: 2027, hasNotes: !!who }),
      ]) {
        expect(isOneSegment(t), t).toBe(true);
        n++;
      }
    }
    expect(n).toBeGreaterThan(10_000);
  });
});

describe("plain characters: the port of church.sms_safe_name", () => {
  it("folds accents, straightens quotes and dashes, drops the rest", () => {
    expect(smsSafeName("Ábel Ñúñez")).toBe("Abel Nunez");
    expect(smsSafeName("“Office” – ‘Supplies’", 40)).toBe("Office - 'Supplies'");
    expect(smsSafeName("አበበ")).toBeNull();
    expect(smsSafeName("  Selam   Bekele  ")).toBe("Selam Bekele");
    expect(smsSafeName("Chairs & tables (x20) / 2026", 40)).toBe("Chairs & tables (x20) / 2026");
    expect(smsSafeName("Emoji 🎉 gone")).toBe("Emoji gone");
    expect(smsSafeName("abcdefghijklmnopqrstuvwxyz")).toBe("abcdefghijklmnopqrst");
    expect(smsSafeName(null)).toBeNull();
  });
  it("first names", () => {
    expect(smsFirstName("Abel Tesfaye")).toBe("Abel");
    expect(smsFirstName("Ábel")).toBe("Abel");
    expect(smsFirstName("አበበ ከበደ")).toBeNull();
    expect(smsFirstName(null)).toBeNull();
  });
  it("money and days", () => {
    expect(smsMoney(250)).toBe("$250.00");
    expect(smsMoney(1250.5)).toBe("$1,250.50");
    expect(smsMoney(12000, true)).toBe("$12,000");
    expect(smsMoney(12000.25, true)).toBe("$12,000.25");
    expect(smsMoney(1234567.891)).toBe("$1,234,567.89");
    expect(smsMonthDay("2026-11-01")).toBe("Nov 1");
    expect(smsMonthDay("2027-01-31")).toBe("Jan 31");
  });
  it("GSM-7: plain text yes, curly quotes / emoji / Amharic / escape characters no", () => {
    expect(isGsm7('ALIC Budget: "a" $1.\n\nReply STOP to opt out.')).toBe(true);
    for (const bad of ["“", "—", "🎉", "አ", "€", "[", "{", "~", "^", "|", "\\"]) expect(isGsm7(bad), bad).toBe(false);
  });
});
