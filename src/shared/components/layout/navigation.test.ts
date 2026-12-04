import { describe, it, expect } from "vitest";
import { KIDS_PAGE_REQUIRES, buildNavigation, type NavPermissions } from "./navigation";

const VOLUNTEER: NavPermissions = {
  isAdmin: false,
  isStaff: false,
  isContributor: false,
  canViewMembers: false,
  canViewKids: false,
  canRunStation: true,
  canViewGiving: false,
};

describe("a teacher's way into Children Ministry (Mulu, 2 Dec)", () => {
  it("the /kids route lets kids.checkin in", () => {
    expect(KIDS_PAGE_REQUIRES).toContain("kids.checkin");
    expect(KIDS_PAGE_REQUIRES).toContain("kids.read");
  });

  it("the nav item takes a volunteer to /kids", () => {
    const kids = buildNavigation(VOLUNTEER).modules.find((m) => m.key === "kids");
    expect(kids?.href).toBe("/kids");
    expect(kids?.tabs.map((t) => t.href)).toContain("/kids");
  });

  it("the first Children Ministry tab reads Live, not the module name again", () => {
    const kids = buildNavigation(VOLUNTEER).modules.find((m) => m.key === "kids");
    expect(kids?.tabs[0]).toMatchObject({ label: "Live", href: "/kids" });
    expect(kids?.tabs.map((t) => t.label)).not.toContain("Children Ministry");
  });
});
