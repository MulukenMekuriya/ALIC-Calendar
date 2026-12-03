// @vitest-environment jsdom

/**
 * The consent Households list, with the database calls mocked: it opens on
 * member families, the Membership and Age filters narrow it, Remind is offered
 * to member families only, and a parent's name opens the household in People
 * for those who may open People.
 */

import { describe, it, expect, vi, afterEach, beforeEach, beforeAll } from "vitest";
import "@testing-library/jest-dom/vitest";
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import type { ConsentRosterRow } from "../services/consentService";

const mutateAsync = vi.fn();
let canReadPeople = true;

const row = (over: Partial<ConsentRosterRow>): ConsentRosterRow => ({
  household_id: "h",
  household_name: "Household",
  children: [],
  status: "not_signed",
  resign_due_by: null,
  signature_id: null,
  signed_at: null,
  signed_by: null,
  source: null,
  has_pdf: false,
  can_open: false,
  emailable_adults: 1,
  last_check_in: new Date().toISOString().slice(0, 10),
  last_reminded_at: null,
  family_status: "member",
  adults: [],
  ...over,
});

const ROWS: ConsentRosterRow[] = [
  row({
    household_id: "h-abeba",
    household_name: "CT Abeba",
    family_status: "member",
    adults: [
      { id: "p-abeba", name: "Abeba Memberson" },
      { id: "p-dawit", name: "Dawit Memberson" },
    ],
    children: [
      { id: "c1", name: "Liya Memberson", state: "no_signature", birth_year: 2019, birth_month: 5, grade: "Grade 1", grade_order: 30 },
    ],
  }),
  row({
    household_id: "h-rahel",
    household_name: "CT Rahel",
    family_status: "member",
    adults: [{ id: "p-rahel", name: "Rahel Teen" }],
    children: [
      { id: "c2", name: "Sami Teen", state: "no_signature", birth_year: 2012, birth_month: 11, grade: "Grade 8", grade_order: 100 },
    ],
  }),
  row({
    household_id: "h-vera",
    household_name: "CT Vera",
    family_status: "visitor",
    adults: [{ id: "p-vera", name: "Vera Visitorova" }],
    children: [{ id: "c3", name: "Yonas Visitorova", state: "no_signature", birth_year: 2021, birth_month: 2 }],
  }),
  row({
    household_id: "h-nolan",
    household_name: "CT Nolan",
    family_status: "not_recorded",
    adults: [],
    children: [{ id: "c4", name: "Mimi Nostatus", state: "no_signature" }],
  }),
];

vi.mock("../hooks/useConsent", () => ({
  useConsentRoster: () => ({ data: ROWS, isLoading: false, error: null }),
  useSendConsentReminders: () => ({ mutateAsync, isPending: false }),
}));
vi.mock("@/shared/hooks/use-toast", () => ({ useToast: () => ({ toast: vi.fn() }) }));
vi.mock("@/shared/hooks/useCapabilities", () => ({
  useCapabilities: () => ({ can: (c: string) => c === "members.read" && canReadPeople }),
}));

import { ConsentFamiliesPanel } from "./ConsentFamiliesPanel";

beforeAll(() => {
  // Radix Select measures and scrolls; jsdom does neither.
  Element.prototype.hasPointerCapture ??= () => false;
  Element.prototype.releasePointerCapture ??= () => {};
  Element.prototype.scrollIntoView ??= () => {};
});
beforeEach(() => {
  mutateAsync.mockReset();
  mutateAsync.mockResolvedValue({ households: 1, emails: 2 });
  canReadPeople = true;
});
afterEach(cleanup);

const renderPanel = () =>
  render(
    <MemoryRouter>
      <ConsentFamiliesPanel organizationId="org" canRemind />
    </MemoryRouter>,
  );

async function choose(label: string, option: string) {
  await userEvent.click(screen.getByRole("combobox", { name: label }));
  await userEvent.click(await screen.findByRole("option", { name: option }));
}

describe("ConsentFamiliesPanel", () => {
  it("opens on member families only", () => {
    renderPanel();
    expect(screen.getByText("Abeba Memberson")).toBeInTheDocument();
    expect(screen.getByText("Rahel Teen")).toBeInTheDocument();
    expect(screen.queryByText("Vera Visitorova")).not.toBeInTheDocument();
    expect(screen.queryByText("CT Nolan")).not.toBeInTheDocument();
    expect(screen.getByRole("tab", { name: "Still needed (2)" })).toBeInTheDocument();
  });

  it("links each parent's name to the household in People", () => {
    renderPanel();
    const link = screen.getByRole("link", { name: "Abeba Memberson" });
    expect(link).toHaveAttribute("href", "/members/households?household=h-abeba");
    expect(screen.getByRole("link", { name: "Dawit Memberson" })).toHaveAttribute(
      "href",
      "/members/households?household=h-abeba",
    );
  });

  it("shows the names without links to someone who cannot open People", () => {
    canReadPeople = false;
    renderPanel();
    expect(screen.getByText("Abeba Memberson")).toBeInTheDocument();
    expect(screen.queryByRole("link")).not.toBeInTheDocument();
  });

  it("shows visitors under the Membership filter, with no Remind button", async () => {
    renderPanel();
    await choose("Membership", "Visitor families");
    expect(screen.getByText("Vera Visitorova")).toBeInTheDocument();
    expect(screen.queryByText("Abeba Memberson")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /^Remind$/ })).not.toBeInTheDocument();
    expect(screen.getByText(/Only member families are sent requests/)).toBeInTheDocument();
  });

  it("falls back to the household name when no adult is on file", async () => {
    renderPanel();
    await choose("Membership", "Families with no status");
    expect(screen.getByText("CT Nolan")).toBeInTheDocument();
  });

  it("narrows by age range and by grade", async () => {
    renderPanel();
    await choose("Age", "Ages 6–8");
    expect(screen.getByText("Abeba Memberson")).toBeInTheDocument();
    expect(screen.queryByText("Rahel Teen")).not.toBeInTheDocument();

    await choose("Age", "Grade 8");
    expect(screen.getByText("Rahel Teen")).toBeInTheDocument();
    expect(screen.queryByText("Abeba Memberson")).not.toBeInTheDocument();
  });

  it("offers Remind to member families and the everyone button counts members only", async () => {
    renderPanel();
    const remind = screen.getAllByRole("button", { name: /^Remind$/ });
    expect(remind).toHaveLength(2);
    await userEvent.click(remind[0]);
    expect(mutateAsync).toHaveBeenCalledWith(["h-abeba"]);

    await userEvent.click(screen.getByRole("button", { name: /Remind everyone not signed/ }));
    expect(screen.getByText(/Email 2 member families/)).toBeInTheDocument();
  });
});
