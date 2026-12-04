// @vitest-environment jsdom

/**
 * Who sees what on /kids (Mulu, 2 Dec): a teacher (kids.checkin only) gets
 * Live with "Still here" for their own room(s) and nothing else; not serving
 * yet, they get the station's room picker; a leader's page is unchanged.
 */

import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import "@testing-library/jest-dom/vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

const caps = vi.fn<() => string[]>();
const currentForDesk = vi.fn();
const sessionRooms = vi.fn();

vi.mock("@/shared/hooks/useCapabilities", () => ({
  useCapabilities: () => ({ loading: false, can: (c: string) => caps().includes(c) }),
}));
vi.mock("@/shared/contexts/OrganizationContext", () => ({
  useOrganization: () => ({ currentOrganization: { id: "o1", name: "Silver Spring", timezone: "America/New_York" } }),
}));
vi.mock("@/shared/components/layout/DashboardLayout", () => ({
  default: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
}));
vi.mock("../services/kidsSessionService", () => ({
  kidsSessionService: { currentForDesk: (...a: unknown[]) => currentForDesk(...a), openToday: vi.fn() },
}));
vi.mock("../services/kidsStationService", () => ({
  kidsStationService: { sessionRooms: (...a: unknown[]) => sessionRooms(...a) },
}));
vi.mock("../hooks/useKidsLeader", () => ({
  kidsLeaderKeys: { stillHere: (o: string) => ["still-here", o] },
  useLiveBoard: () => ({
    data: [
      {
        kids_session_id: "s1", session_label: "Second Service", session_date: "2026-12-06",
        room_id: "r1", room_name: "Blossom 3rd Grade", label_room_name: null, grade_name: "Grade 3",
        age_band_code: null, age_band_name: null, capacity: 12, ratio_children_per_volunteer: 8,
        checked_in_count: 4, checked_out_count: 0, volunteer_count: 1, allergy_count: 0,
        restriction_count: 0, misplaced_count: 0, over_capacity: false, over_ratio: false,
      },
    ],
    isLoading: false, refetch: vi.fn(), isFetching: false,
  }),
  useKidsRealtime: () => {},
}));
vi.mock("../hooks/useChildrenSms", () => ({
  childrenSmsKeys: { all: ["sms"] },
  useClassroomScope: () => ({ data: { scope_kind: "all", room_ids: null } }),
}));
vi.mock("../components/StillHerePanel", () => ({
  StillHerePanel: (p: { title?: (n: number) => string; checkoutPath?: string }) => (
    <div data-testid="still-here">{p.title ? p.title(4) : "Still here (all)"} {p.checkoutPath ?? ""}</div>
  ),
}));
vi.mock("../components/StationRoomsPanel", () => ({
  StationRoomsPanel: () => <div data-testid="room-picker">Choose your room</div>,
}));
vi.mock("../components/LiveBoardCard", () => ({ LiveBoardCard: () => <div data-testid="room-tile" /> }));
vi.mock("../components/RoomRosterSheet", () => ({ RoomRosterSheet: () => null }));
vi.mock("../components/ClassroomsTab", () => ({ ClassroomsTab: () => null }));
vi.mock("../components/VolunteersTab", () => ({ VolunteersTab: () => null }));
vi.mock("../components/KidsReportsTab", () => ({ KidsReportsTab: () => null }));
vi.mock("../components/FamilyMessagesTab", () => ({ FamilyMessagesTab: () => null }));
vi.mock("../components/IncidentsTab", () => ({ IncidentsTab: () => null }));

import KidsDashboardPage from "./KidsDashboardPage";

const renderPage = () =>
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <MemoryRouter>
        <KidsDashboardPage />
      </MemoryRouter>
    </QueryClientProvider>
  );

beforeEach(() => {
  vi.clearAllMocks();
  currentForDesk.mockResolvedValue({ id: "s1", status: "open" });
});
afterEach(cleanup);

describe("a teacher on /kids", () => {
  beforeEach(() => caps.mockReturnValue(["kids.checkin"]));

  it("sees only Live, with Still here for their own room", async () => {
    sessionRooms.mockResolvedValue([{ room_id: "r1", room_name: "Blossom 3rd Grade" }]);
    renderPage();
    expect(await screen.findByTestId("still-here")).toHaveTextContent(
      "Still here in Blossom 3rd Grade (4) /checkout"
    );
    expect(sessionRooms).toHaveBeenCalledWith("s1", null, true);
    expect(screen.getAllByRole("tab").map((t) => t.textContent)).toEqual(["Live"]);
    expect(screen.queryByText("In our care")).not.toBeInTheDocument();
    expect(screen.queryByTestId("room-tile")).not.toBeInTheDocument();
    expect(screen.queryByRole("tab", { name: /reports|volunteers|classrooms|incidents|messages/i })).toBeNull();
  });

  it("gets the room picker when not serving anywhere yet", async () => {
    sessionRooms.mockResolvedValue([]);
    renderPage();
    expect(await screen.findByTestId("room-picker")).toBeInTheDocument();
    expect(screen.queryByTestId("still-here")).not.toBeInTheDocument();
  });
});

describe("a leader on /kids", () => {
  it("still sees the full Live tab", async () => {
    caps.mockReturnValue(["kids.read", "kids.write", "kids.checkin"]);
    renderPage();
    expect(screen.getByText("In our care")).toBeInTheDocument();
    expect(screen.getByTestId("still-here")).toHaveTextContent("Still here (all)");
    expect(screen.getByTestId("room-tile")).toBeInTheDocument();
    expect(screen.getAllByRole("tab").map((t) => t.textContent)).toEqual(
      expect.arrayContaining(["Live", "Classrooms", "Volunteers", "Reports"])
    );
    expect(sessionRooms).not.toHaveBeenCalled();
  });
});
