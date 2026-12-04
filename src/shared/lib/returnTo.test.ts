// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from "vitest";
import { mayReturnTo, rememberReturnTo, rememberSignedInUser, takeReturnTo } from "./returnTo";

beforeEach(() => window.sessionStorage.clear());

describe("returnTo: the page belongs to whoever was signed in", () => {
  it("Mulu's bug: an admin signs out on /my-ministry/x; a volunteer signs in -> not taken there", () => {
    rememberSignedInUser("admin-id");
    rememberReturnTo("/my-ministry/visitation-id");          // the admin's tab, now signed out
    const recorded = takeReturnTo();
    expect(recorded).toEqual({ path: "/my-ministry/visitation-id", owner: "admin-id" });
    expect(mayReturnTo("/my-ministry/visitation-id", recorded, "volunteer-id")).toBe(false);
  });

  it("the same person signing back in returns to their page", () => {
    rememberSignedInUser("admin-id");
    rememberReturnTo("/my-ministry/visitation-id");
    expect(mayReturnTo("/my-ministry/visitation-id", takeReturnTo(), "admin-id")).toBe(true);
  });

  it("a fresh visitor from an email link (nobody signed in on this tab) is taken to the page", () => {
    rememberReturnTo("/my?tab=children&consent=1");
    const recorded = takeReturnTo();
    expect(recorded?.owner).toBeNull();
    expect(mayReturnTo("/my?tab=children&consent=1", recorded, "parent-id")).toBe(true);
  });

  it("is good for one sign-in only", () => {
    rememberSignedInUser("admin-id");
    rememberReturnTo("/budget");
    takeReturnTo();
    expect(takeReturnTo()).toBeNull();
  });

  it("a next with no record (a typed /auth?next=) is allowed; the page's own guard checks access", () => {
    expect(mayReturnTo("/kids", null, "someone")).toBe(true);
    expect(mayReturnTo("/kids", { path: "/budget", owner: "x" }, "someone")).toBe(true);
  });
});
