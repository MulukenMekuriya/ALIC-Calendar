// @vitest-environment jsdom

/**
 * "Choose your room" with room scope (20260322442400) and today's placement
 * kept (Mulu, option 3): every open room is listed with "I'm serving here";
 * a roster opens only for a room in the volunteer's scope.
 */

import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import "@testing-library/jest-dom/vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

const sessionRooms = vi.fn();
const classroomScope = vi.fn();

vi.mock("../services/kidsStationService", () => ({
  kidsStationService: {
    sessionRooms: (...a: unknown[]) => sessionRooms(...a),
    classroomScope: (...a: unknown[]) => classroomScope(...a),
    myCurrentShift: () => Promise.resolve(null),
    pageStatus: () => Promise.resolve([]),
  },
}));

vi.mock("@/shared/contexts/OrganizationContext", () => ({
  useOrganization: () => ({ currentOrganization: { id: "o1", timezone: "America/New_York" } }),
}));

import { StationRoomsPanel } from "./StationRoomsPanel";

const ROOM = {
  room_id: "r1",
  room_name: "Joy 1st Grade",
  grade_name: "Grade 1",
  age_band_name: null,
  capacity: 12,
  checked_in_count: 4,
  teachers: "Saron",
};

const renderPanel = () =>
  render(
    <QueryClientProvider client={new QueryClient()}>
      <StationRoomsPanel sessionId="s1" online onExit={() => {}} />
    </QueryClientProvider>
  );

beforeEach(() => vi.clearAllMocks());
afterEach(cleanup);

const ROOM_B = { ...ROOM, room_id: "r2", room_name: "Shine 4th Grade", teachers: null };

describe("Choose your room", () => {
  it("gives a volunteer serving nowhere the normal room picker, not a dead end", async () => {
    // scoped list: none; the desk's list: both rooms
    sessionRooms.mockImplementation((_s: string, _t?: unknown, forRoster?: boolean) =>
      Promise.resolve(forRoster ? [] : [ROOM, ROOM_B]));
    classroomScope.mockResolvedValue({ scope_kind: "assigned", room_ids: [] });
    renderPanel();

    expect(await screen.findByText("Joy 1st Grade")).toBeInTheDocument();
    expect(screen.getByText("Shine 4th Grade")).toBeInTheDocument();
    expect(screen.getAllByRole("button", { name: "I'm serving here" })).toHaveLength(2);
    expect(
      screen.getByText("You're not serving in a classroom yet. Choose your room to start your shift.")
    ).toBeInTheDocument();
    expect(screen.queryByText(/ask the director/i)).not.toBeInTheDocument();
    // a roster opens only after they start their shift there
    expect(screen.getByRole("button", { name: /Joy 1st Grade/ })).toBeDisabled();
    expect(sessionRooms).toHaveBeenCalledWith("s1", null, true);
    expect(sessionRooms).toHaveBeenCalledWith("s1");
  });

  it("opens the roster only for the room the volunteer is serving in", async () => {
    sessionRooms.mockImplementation((_s: string, _t?: unknown, forRoster?: boolean) =>
      Promise.resolve(forRoster ? [ROOM] : [ROOM, ROOM_B]));
    classroomScope.mockResolvedValue({ scope_kind: "assigned", room_ids: ["r1"] });
    renderPanel();

    expect(await screen.findByRole("button", { name: /Joy 1st Grade/ })).toBeEnabled();
    expect(screen.getByRole("button", { name: /Shine 4th Grade/ })).toBeDisabled();
    expect(screen.queryByText(/not serving in a classroom yet/)).not.toBeInTheDocument();
  });

  it("leaves a director's list alone", async () => {
    sessionRooms.mockResolvedValue([ROOM, ROOM_B]);
    classroomScope.mockResolvedValue({ scope_kind: "all", room_ids: null });
    renderPanel();

    expect(await screen.findByRole("button", { name: /Joy 1st Grade/ })).toBeEnabled();
    expect(screen.getByRole("button", { name: /Shine 4th Grade/ })).toBeEnabled();
  });
});
