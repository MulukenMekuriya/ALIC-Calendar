// @vitest-environment jsdom

/**
 * Nursery to Grade 8 (20260322442600): the consent card says how many
 * children cannot be placed for want of a grade, and lists them.
 */

import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import "@testing-library/jest-dom/vitest";
import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

const coverage = vi.fn();
const needsGradeList = vi.fn();
const canRead = vi.fn();

vi.mock("../services/consentService", () => ({
  consentService: {
    coverage: (...a: unknown[]) => coverage(...a),
    needsGradeList: (...a: unknown[]) => needsGradeList(...a),
  },
}));

vi.mock("@/shared/hooks/useCapabilities", () => ({
  useCapabilities: () => ({ can: (c: string) => c === "members.read" && canRead() }),
}));

import { ConsentCoverageCard, NEEDS_GRADE_EXPLANATION } from "./ConsentCoverageCard";

const BASE = {
  children_total: 412,
  children_covered: 298,
  children_uncovered: 114,
  children_no_household: 0,
  households_total: 180,
  households_signed: 131,
  signatures_unreviewed: 0,
};

const renderCard = () =>
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <MemoryRouter>
        <ConsentCoverageCard organizationId="o1" />
      </MemoryRouter>
    </QueryClientProvider>,
  );

beforeEach(() => {
  vi.clearAllMocks();
  canRead.mockReturnValue(true);
  needsGradeList.mockResolvedValue([
    { person_id: "p1", child_name: "Hana Bekele", household_id: "h1", household_name: "Bekele", last_check_in: "2026-11-29" },
    { person_id: "p2", child_name: "Abel Tesfaye", household_id: null, household_name: null, last_check_in: null },
  ]);
});
afterEach(cleanup);

describe("Needs a grade", () => {
  it("shows the count, the explanation and that the counts are nursery to Grade 8", async () => {
    coverage.mockResolvedValue({ ...BASE, children_needs_grade: 3 });
    renderCard();
    const line = await screen.findByRole("button", { name: /needs a grade: 3/i });
    expect(line).toBeEnabled();
    expect(screen.getByText(NEEDS_GRADE_EXPLANATION)).toBeInTheDocument();
    expect(screen.getByText(/nursery to Grade 8/)).toBeInTheDocument();
    expect(needsGradeList).not.toHaveBeenCalled();
  });

  it("opens the list: name linked to the record, family, last check-in", async () => {
    coverage.mockResolvedValue({ ...BASE, children_needs_grade: 2 });
    const user = userEvent.setup();
    renderCard();
    await user.click(await screen.findByRole("button", { name: /needs a grade: 2/i }));

    const dialog = await screen.findByRole("dialog");
    const hana = await within(dialog).findByRole("link", { name: "Hana Bekele" });
    expect(hana).toHaveAttribute("href", "/members/p1");
    expect(within(dialog).getByText("Bekele")).toBeInTheDocument();
    expect(within(dialog).getByText("Last here Nov 29, 2026")).toBeInTheDocument();
    expect(within(dialog).getByText("No family on file")).toBeInTheDocument();
    expect(within(dialog).getByText("Never checked in")).toBeInTheDocument();
    expect(needsGradeList).toHaveBeenCalledWith("o1");
  });

  it("names without a link for someone who cannot open member records", async () => {
    canRead.mockReturnValue(false);
    coverage.mockResolvedValue({ ...BASE, children_needs_grade: 2 });
    const user = userEvent.setup();
    renderCard();
    await user.click(await screen.findByRole("button", { name: /needs a grade: 2/i }));
    const dialog = await screen.findByRole("dialog");
    await within(dialog).findByText("Hana Bekele");
    expect(within(dialog).queryByRole("link")).not.toBeInTheDocument();
  });

  it("is a plain zero, not a button to nowhere, when nobody needs one", async () => {
    coverage.mockResolvedValue({ ...BASE, children_needs_grade: 0 });
    renderCard();
    expect(await screen.findByRole("button", { name: /needs a grade: 0/i })).toBeDisabled();
  });

  it("is absent against a database without the column", async () => {
    coverage.mockResolvedValue(BASE);
    renderCard();
    await screen.findByText(/Children covered/);
    expect(screen.queryByText(/needs a grade/i)).not.toBeInTheDocument();
  });
});
