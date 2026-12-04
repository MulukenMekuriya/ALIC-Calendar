// @vitest-environment jsdom
/**
 * Which workspaces a person sees on My Ministry (Mulu, 2 Dec).
 *
 * church.my_care_workspaces() returns only the ministries the person is on the
 * team of (pastors also get Visitation; admins get all); the local SQL tests
 * prove that. This proves the screen: a one-team person lands straight on
 * their workspace with no switcher; two or more get the switcher; nobody is
 * left on an empty page (no team = their role home).
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import "@testing-library/jest-dom/vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";

const workspaces = vi.fn();
vi.mock("@/shared/hooks/useCareWorkspaces", () => ({
  useCareWorkspaces: () => ({ workspaces: workspaces(), isLoading: false, isError: false, error: null }),
}));
vi.mock("@/shared/components/layout/DashboardLayout", () => ({
  default: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
}));
vi.mock("../components/ImpactRow", () => ({ ImpactRow: () => null }));
vi.mock("../components/workspaces/HomeCellWorkspace", () => ({ HomeCellWorkspace: () => <p>Home cell workspace</p> }));
vi.mock("../components/workspaces/VisitationWorkspace", () => ({ VisitationWorkspace: () => <p>Visitation workspace</p> }));
vi.mock("../components/workspaces/SmtWorkspace", () => ({ SmtWorkspace: () => <p>SMT workspace</p> }));
vi.mock("../components/workspaces/RosterWorkspace", () => ({
  TrueVineWorkspace: () => <p>True Vine workspace</p>,
  YouthWorkspace: () => <p>Youth workspace</p>,
}));

import MyMinistryPage from "./MyMinistryPage";

const VISITATION = { ministry_id: "vis", organization_id: "o", name: "Visitation Ministry", care_type: "visitation" };
const HOME_CELL = { ministry_id: "hc", organization_id: "o", name: "Home Cell Ministry", care_type: "home_cell" };

function renderAt(path: string) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/my-ministry" element={<MyMinistryPage />} />
        <Route path="/my-ministry/:ministryId" element={<MyMinistryPage />} />
        <Route path="/home" element={<p>Role home</p>} />
      </Routes>
    </MemoryRouter>,
  );
}

beforeEach(() => workspaces.mockReset());
afterEach(cleanup);

describe("My Ministry shows only the person's own workspaces", () => {
  it("a member of ONE team lands straight on it, with no switcher", async () => {
    workspaces.mockReturnValue([VISITATION]);
    renderAt("/my-ministry");
    expect(await screen.findByText("Visitation workspace")).toBeInTheDocument();
    expect(screen.queryByRole("combobox", { name: /switch ministry/i })).not.toBeInTheDocument();
    expect(screen.queryByText("Home cell workspace")).not.toBeInTheDocument();
  });

  it("someone else's workspace address takes a one-team member to their own", async () => {
    workspaces.mockReturnValue([VISITATION]);
    renderAt("/my-ministry/hc");
    expect(await screen.findByText("Visitation workspace")).toBeInTheDocument();
  });

  it("two or more teams (e.g. an admin) get the switcher", async () => {
    workspaces.mockReturnValue([HOME_CELL, VISITATION]);
    renderAt("/my-ministry/vis");
    expect(await screen.findByText("Visitation workspace")).toBeInTheDocument();
    expect(screen.getByRole("combobox", { name: /switch ministry/i })).toBeInTheDocument();
  });

  it("no team at all: the role home, never an empty page", async () => {
    workspaces.mockReturnValue([]);
    renderAt("/my-ministry");
    expect(await screen.findByText("Role home")).toBeInTheDocument();
  });
});
