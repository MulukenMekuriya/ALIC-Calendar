// @vitest-environment jsdom
/**
 * Simple Visitation (Mulu, 2 Dec): top tabs, "Who needs a visit" first and
 * open by default; Assign and "I made a visit" as one inline form each, with
 * the TEAM as buttons; and every old view still reachable under "More".
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import "@testing-library/jest-dom/vitest";
import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router-dom";
import type { CoverageRow, PersonLite } from "../../types";
import { quickWindow } from "../../utils/simpleVisit";

vi.mock("@/integrations/supabase/client", () => ({ supabase: { schema: () => ({}), from: () => ({}) } }));

const person = (id: string, first: string, last: string): PersonLite => ({
  id,
  first_name: first,
  last_name: last,
  preferred_name: null,
  email: null,
  phone: null,
  is_child: false,
  birth_year: null,
});
const ME = person("me", "Vera", "Visitation");
const TSION = person("t1", "Tsion", "Teamer");
const YONATAN = person("t2", "Yonatan", "Helper");

const row = (over: Partial<CoverageRow>): CoverageRow => ({
  person_id: "p",
  organization_id: "org",
  first_name: "A",
  last_name: "B",
  is_child: false,
  membership_status_id: null,
  household_id: null,
  household_name: null,
  city: null,
  postal_code: null,
  last_visit_id: null,
  last_visited_on: null,
  last_visit_type: null,
  last_visited_by: null,
  open_assignment_id: null,
  open_assignment_status: null,
  open_window_start: null,
  open_window_end: null,
  open_assignment_count: 0,
  ...over,
});

const COVERAGE = [
  row({ person_id: "recent", first_name: "Rita", last_name: "Recent", last_visited_on: "2000-01-01" }),
  row({ person_id: "abel", first_name: "Abel", last_name: "Never" }),
  row({ person_id: "kid", first_name: "Kiddo", last_name: "Never", is_child: true }),
];
const week = quickWindow("this_week");
const ASSIGNMENTS = [
  { id: "a1", status: "assigned", person_id: "abel", household_id: null, ...week, visitors: [TSION], target_name: "Abel Never" },
];

const logVisit = vi.fn();
const createAssignment = vi.fn();

vi.mock("../../hooks/useVisitation", () => ({
  useTeam: () => ({ data: [TSION, YONATAN, ME], isLoading: false }),
  useAssignments: () => ({ data: ASSIGNMENTS, isLoading: false }),
  useCoverage: () => ({ data: COVERAGE, isLoading: false, error: null }),
}));
vi.mock("../../hooks/useMinistryData", () => ({
  useMe: () => ({ data: { person: ME, name: "Vera Visitation" }, isLoading: false }),
  useRefresh: () => () => {},
}));
vi.mock("../../services/visitationService", () => ({
  visitationService: {
    logVisit: (...a: unknown[]) => logVisit(...a),
    createAssignment: (...a: unknown[]) => createAssignment(...a),
  },
}));

// The office views are unchanged; stand-ins show which one is open.
vi.mock("../visitation/CoverageBoard", () => ({ CoverageBoard: () => <p>OFFICE: coverage board</p> }));
vi.mock("../visitation/AssignmentsPanel", () => ({
  AssignmentsPanel: ({ mine }: { mine?: boolean }) => <p>{mine ? "OFFICE: my visits" : "OFFICE: assignments"}</p>,
}));
vi.mock("../visitation/VisitsPanel", () => ({ VisitsPanel: () => <p>OFFICE: visits and follow-ups</p> }));
vi.mock("../visitation/PrayerPanel", () => ({ PrayerPanel: () => <p>OFFICE: prayer requests</p> }));
vi.mock("../visitation/PersonCareSheet", () => ({ PersonCareSheet: () => null }));
vi.mock("../visitation/AssignmentDialog", () => ({ AssignmentDialog: () => null }));
vi.mock("../visitation/LogVisitDialog", () => ({ LogVisitDialog: () => null }));

import { VisitationWorkspace, OFFICE_TABS } from "./VisitationWorkspace";

const WS = {
  ministry_id: "min",
  organization_id: "org",
  name: "Visitation Ministry",
  care_type: "visitation",
} as never;

function renderWorkspace() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <MemoryRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
        <VisitationWorkspace workspace={WS} />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

// jsdom lacks these; Radix's Switch measures itself, the workspace scrolls up.
class ResizeObserverStub {
  observe() {}
  unobserve() {}
  disconnect() {}
}
globalThis.ResizeObserver ??= ResizeObserverStub as unknown as typeof ResizeObserver;
window.scrollTo = (() => {}) as typeof window.scrollTo;
// Radix's dropdown menu uses pointer capture and scrolling, which jsdom lacks.
Element.prototype.hasPointerCapture ??= () => false;
Element.prototype.releasePointerCapture ??= () => {};
Element.prototype.scrollIntoView ??= () => {};

beforeEach(() => {
  logVisit.mockReset().mockResolvedValue("v1");
  createAssignment.mockReset().mockResolvedValue("a2");
});
afterEach(cleanup);

describe("the tabs", () => {
  it("are Who needs a visit (open by default), Assign a visit, I made a visit, and More", () => {
    renderWorkspace();
    expect(screen.getAllByRole("tab").map((t) => t.textContent)).toEqual([
      "Who needs a visit",
      "Assign a visit",
      "I made a visit",
    ]);
    expect(screen.getByRole("tab", { name: "Who needs a visit" })).toHaveAttribute("aria-selected", "true");
    expect(screen.getByRole("list", { name: "People who need a visit" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "More" })).toBeInTheDocument();
    // No big-button start screen any more.
    expect(screen.queryByRole("button", { name: "Who needs a visit" })).not.toBeInTheDocument();
  });

  it("each More item still opens its old view", async () => {
    renderWorkspace();
    const expected: Record<string, string> = {
      "Coverage board": "OFFICE: coverage board",
      Assignments: "OFFICE: assignments",
      "My visits": "OFFICE: my visits",
      "Visits & follow-ups": "OFFICE: visits and follow-ups",
      "Prayer requests": "OFFICE: prayer requests",
    };
    expect(OFFICE_TABS.map((t) => t.label)).toEqual(Object.keys(expected));
    for (const [label, text] of Object.entries(expected)) {
      await userEvent.click(screen.getByRole("button", { name: /^More/ }));
      const menu = await screen.findByRole("menu");
      expect(within(menu).getAllByRole("menuitem").map((m) => m.textContent)).toEqual(Object.keys(expected));
      await userEvent.click(within(menu).getByRole("menuitem", { name: label }));
      expect(await screen.findByText(text)).toBeInTheDocument();
      expect(screen.getByRole("button", { name: `More: ${label}` })).toBeInTheDocument();
    }
    // And back to the list, from its tab.
    await userEvent.click(screen.getByRole("tab", { name: "Who needs a visit" }));
    expect(screen.getByRole("list", { name: "People who need a visit" })).toBeInTheDocument();
  });
});

describe("Who needs a visit", () => {
  it("lists the longest wait first, in plain words, without children", async () => {
    renderWorkspace();
    const items = within(screen.getByRole("list", { name: "People who need a visit" })).getAllByRole("listitem");
    expect(items).toHaveLength(2);
    expect(items[0]).toHaveTextContent("Abel Never");
    expect(items[0]).toHaveTextContent("Never visited");
    expect(items[0]).toHaveTextContent("Tsion is already going.");
    expect(items[1]).toHaveTextContent("Rita Recent");
    expect(items[1]).toHaveTextContent(/Not visited in \d+ months/);
    expect(screen.queryByText(/Kiddo/)).not.toBeInTheDocument();
  });

  it("Assign switches to the Assign tab, prefilled, with the duplicate as a sentence", async () => {
    renderWorkspace();
    const first = within(screen.getByRole("list", { name: "People who need a visit" })).getAllByRole("listitem")[0];
    await userEvent.click(within(first).getByRole("button", { name: "Assign" }));

    expect(screen.getByRole("tab", { name: "Assign a visit" })).toHaveAttribute("aria-selected", "true");
    expect(screen.getByRole("heading", { name: "Assign a visit" })).toBeInTheDocument();
    expect(screen.getByText("Abel Never")).toBeInTheDocument();
    expect(screen.getByRole("status")).toHaveTextContent("Tsion is already going (this week). You can still assign another visit.");

    // Who will go: the team as buttons, and no search of the whole church.
    const team = screen.getByRole("group", { name: "Visitation team" });
    expect(within(team).getAllByRole("button").map((b) => b.textContent)).toEqual([
      "Tsion Teamer",
      "Yonatan Helper",
      "Vera Visitation (me)",
    ]);
    expect(screen.queryByLabelText("Search the directory")).not.toBeInTheDocument();

    // "Scheduled for" and "Note" are tucked under More options.
    expect(screen.queryByText("Scheduled for (optional)")).not.toBeInTheDocument();

    await userEvent.click(within(team).getByRole("button", { name: "Yonatan Helper" }));
    await userEvent.click(screen.getByRole("button", { name: "Next 2 weeks" }));
    await userEvent.click(screen.getByRole("button", { name: "Assign" }));

    // Warned, not blocked.
    expect(createAssignment).toHaveBeenCalledWith(
      expect.objectContaining({ person_id: "abel", household_id: null, ...quickWindow("next_2_weeks") }),
      ["t2"],
    );
  });
});

describe("I made a visit", () => {
  it("starts with me chosen; prayer Yes shows the text and the private switch", async () => {
    renderWorkspace();
    const first = within(screen.getByRole("list", { name: "People who need a visit" })).getAllByRole("listitem")[0];
    await userEvent.click(within(first).getByRole("button", { name: "Visited" }));

    expect(screen.getByRole("tab", { name: "I made a visit" })).toHaveAttribute("aria-selected", "true");
    expect(screen.getByRole("heading", { name: "I made a visit" })).toBeInTheDocument();
    const team = screen.getByRole("group", { name: "Visitation team" });
    expect(within(team).getByRole("button", { name: "Vera Visitation (me)" })).toHaveAttribute("aria-pressed", "true");
    expect(within(team).getByRole("button", { name: "Tsion Teamer" })).toHaveAttribute("aria-pressed", "false");

    // No is the default: no text box, no switch.
    expect(screen.getByRole("button", { name: "No" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.queryByLabelText("Prayer request")).not.toBeInTheDocument();
    expect(screen.queryByRole("switch")).not.toBeInTheDocument();

    await userEvent.click(screen.getByRole("button", { name: "Yes" }));
    await userEvent.type(screen.getByLabelText("Prayer request"), "Healing for her knee");
    const priv = screen.getByRole("switch", { name: "Private, pastors only" });
    await userEvent.click(priv);
    expect(priv).toHaveAttribute("aria-checked", "true");

    await userEvent.click(within(team).getByRole("button", { name: "Tsion Teamer" }));
    await userEvent.click(screen.getByRole("button", { name: "At church" }));
    await userEvent.click(screen.getByRole("button", { name: "Save" }));

    expect(logVisit).toHaveBeenCalledWith(
      expect.objectContaining({
        person_id: "abel",
        visit_type: "other",
        notes: "At church",
        visitor_ids: ["me", "t1"],
        prayer_request: "Healing for her knee",
        prayer_private: true,
        assignment_id: null,
      }),
    );
  });

  it("No after Yes saves no prayer request", async () => {
    renderWorkspace();
    const first = within(screen.getByRole("list", { name: "People who need a visit" })).getAllByRole("listitem")[0];
    await userEvent.click(within(first).getByRole("button", { name: "Visited" }));
    await userEvent.click(screen.getByRole("button", { name: "Yes" }));
    await userEvent.type(screen.getByLabelText("Prayer request"), "Something");
    await userEvent.click(screen.getByRole("button", { name: "No" }));
    await userEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(logVisit).toHaveBeenCalledWith(
      expect.objectContaining({ visit_type: "home", visitor_ids: ["me"], prayer_request: "", prayer_private: false }),
    );
  });
});
