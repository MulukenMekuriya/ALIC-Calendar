// @vitest-environment jsdom

/**
 * The row actions (Mulu, 2 Dec): [Page parent] [call icon] [Check out], with
 * Call in a "⋯" menu under 640px.
 */

import { describe, it, expect, vi, afterEach } from "vitest";
import "@testing-library/jest-dom/vitest";
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { CallButton, PageParentButton, RowOverflowMenu, callMenuItem } from "./ChildRowActions";
import { callLabel, pageButtonLabel, type PageStatusRow } from "../utils/parentPage";

const STATUS: PageStatusRow = {
  check_in_id: "c1",
  can_page: true,
  recipients: 1,
  last_paged_at: null,
  last_paged_by: null,
  last_reason: null,
  next_allowed_at: null,
  recipient_list: [{ name: "Nebiyu", phone: "(301) 675-0779" }],
};

afterEach(cleanup);

describe("the label helpers", () => {
  it("Page parent, then the countdown", () => {
    expect(pageButtonLabel(0)).toBe("Page parent");
    expect(pageButtonLabel(244_000)).toBe("Page again in 4:04");
  });

  it("Call with the first name and the formatted number", () => {
    expect(callLabel("Nebiyu Alemu", "3016750779")).toBe("Call Nebiyu · (301) 675-0779");
    expect(callLabel("Nebiyu", "+1 (301) 675-0779")).toBe("Call Nebiyu · (301) 675-0779");
    expect(callLabel(null, "301-675-0779")).toBe("Call · (301) 675-0779");
    expect(callLabel("Nebiyu", "x123")).toBe("Call Nebiyu · x123");
  });
});

describe("Page parent", () => {
  it("is labeled and opens the dialog", async () => {
    const onClick = vi.fn();
    const user = userEvent.setup();
    render(<PageParentButton status={STATUS} childName="Hana Bekele" onClick={onClick} />);
    const b = screen.getByRole("button", { name: "Page Hana Bekele's parent" });
    expect(b).toHaveTextContent(/^Page parent$/);
    await user.click(b);
    expect(onClick).toHaveBeenCalled();
  });

  it("is disabled with a 'No phone to text' tooltip when nobody can be texted", () => {
    render(
      <PageParentButton status={{ ...STATUS, can_page: false }} childName="Abel" onClick={() => {}} />
    );
    const b = screen.getByRole("button", { name: "Page Abel's parent" });
    expect(b).toBeDisabled();
    expect(b.parentElement).toHaveAttribute("title", "No phone to text");
  });

  it("counts down through the cooldown, disabled", () => {
    render(
      <PageParentButton
        status={{ ...STATUS, next_allowed_at: new Date(Date.now() + 244_500).toISOString() }}
        childName="Hana"
        onClick={() => {}}
      />
    );
    const b = screen.getByRole("button", { name: /Page again in 4:0\d/ });
    expect(screen.getByTestId("page-label")).toHaveTextContent(/^Page again in 4:0\d$/);
    expect(b.parentElement?.getAttribute("title")).toMatch(/^Page again in 4:0\d$/);
    expect(b).toBeDisabled();
  });
});

describe("Call", () => {
  it("is icon-only, named by its tooltip and aria-label", () => {
    render(<CallButton name="Nebiyu Alemu" phone="(301) 675-0779" />);
    const link = screen.getByRole("link", { name: "Call Nebiyu · (301) 675-0779" });
    expect(link).toHaveAttribute("title", "Call Nebiyu · (301) 675-0779");
    expect(link).toHaveAttribute("href", "tel:(301) 675-0779");
    expect(link).toHaveTextContent("");
    // Hidden under sm: the ⋯ menu carries it there.
    expect(link.className).toContain("hidden");
    expect(link.className).toContain("sm:inline-flex");
  });

  it("keeps No number, icon-sized", () => {
    render(<CallButton name="Abel" phone={null} />);
    expect(screen.getByRole("button", { name: "No number" })).toBeDisabled();
  });

  it("is in the ⋯ menu at phone width", async () => {
    const user = userEvent.setup();
    render(
      <RowOverflowMenu label="More for Hana" items={[callMenuItem("Nebiyu", "(301) 675-0779")]} />
    );
    const trigger = screen.getByRole("button", { name: "More for Hana" });
    expect(trigger.className).toContain("sm:hidden");
    await user.click(trigger);
    expect(await screen.findByRole("menuitem", { name: "Call Nebiyu · (301) 675-0779" })).toHaveAttribute(
      "href",
      "tel:(301) 675-0779"
    );
  });
});
