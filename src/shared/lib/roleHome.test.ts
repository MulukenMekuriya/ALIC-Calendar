import { describe, expect, it } from "vitest";
import { roleHome, type RoleHomeInput } from "./roleHome";

const nobody: RoleHomeInput = {
  isKiosk: false, isAdmin: false, isStaff: false, hasCareWorkspace: false, canOpenKids: false,
};

describe("roleHome: where a signed-in person lands", () => {
  it("a plain member goes to My Church", () => {
    expect(roleHome(nobody)).toBe("/my");
  });
  it("someone on a ministry team (or a pastor) goes to My Ministry", () => {
    expect(roleHome({ ...nobody, hasCareWorkspace: true })).toBe("/my-ministry");
  });
  it("a Children Ministry volunteer or leader goes to Children Ministry", () => {
    expect(roleHome({ ...nobody, canOpenKids: true })).toBe("/kids");
  });
  it("other staff keep today's default", () => {
    expect(roleHome({ ...nobody, isStaff: true })).toBe("/dashboard");
  });
  it("an admin keeps today's default, though they see every ministry workspace", () => {
    expect(roleHome({ ...nobody, isAdmin: true, isStaff: true, hasCareWorkspace: true, canOpenKids: true })).toBe("/dashboard");
  });
  it("the kiosk always goes to the kiosk", () => {
    expect(roleHome({ ...nobody, isKiosk: true, isAdmin: true })).toBe("/kiosk");
  });
  it("a team member who also serves in Children Ministry lands on My Ministry (Mulu's order)", () => {
    expect(roleHome({ ...nobody, hasCareWorkspace: true, canOpenKids: true, isStaff: true })).toBe("/my-ministry");
  });
});
