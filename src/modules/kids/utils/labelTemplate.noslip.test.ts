import { describe, expect, it } from "vitest";
import { buildLabelMarkup } from "./labelTemplate";

// 20260322443200: a QR-pass check-in prints the children's labels only.
const child = {
  childName: "Hana Bekele", roomName: "Little Lambs", tagNumber: 12, allergyLabel: null,
  pickupCode: "K3PT", serviceLabel: "Second Service", sessionDate: "Sun 7 Dec",
  checkInTime: "10:02", guardianName: null, guardianPhone: null,
};
const slip = { householdName: "Bekele", childCount: 1, pickupCode: "K3PT", qrSvg: null, serviceLabel: "Second Service", sessionDate: "Sun 7 Dec" };

describe("buildLabelMarkup", () => {
  it("phone-number check-in: child labels and the parent slip", () => {
    const html = buildLabelMarkup([child], slip);
    expect(html).toContain("Hana Bekele");
    expect(html).toContain('class="label parent"');
  });
  it("QR-pass check-in (parent null): child labels, no parent slip", () => {
    const html = buildLabelMarkup([child], null);
    expect(html).toContain("Hana Bekele");
    expect(html).not.toContain('class="label parent"');
  });
});
