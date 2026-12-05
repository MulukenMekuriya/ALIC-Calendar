// @vitest-environment jsdom

/**
 * The lobby kiosk with a QR pass (20260322442900), end to end through the
 * screen: the camera is stood in for by a button that "scans" a fixed text.
 *
 *   pre-checked on the phone   -> checked in and printed with NO tap
 *   nothing in the way         -> "Printing in 5..." then checked in and printed
 *   any stop reason            -> nothing printed, the stop screen
 *   revoked / unknown pass     -> nothing printed, says so
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import "@testing-library/jest-dom/vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";

const TOKEN = "ALICPASS1." + "Zz9_-".repeat(6) + "Qq";
const bootstrap = vi.fn();
const sessionRooms = vi.fn();
const kioskScan = vi.fn();
const kioskCheckIn = vi.fn();
const printLabels = vi.fn();

vi.mock("../services/kioskService", () => ({
  kioskService: {
    bootstrap: (...a: unknown[]) => bootstrap(...a),
    findByPhone: vi.fn(),
    sessionRooms: (...a: unknown[]) => sessionRooms(...a),
  },
}));
vi.mock("../services/kidsStationService", () => ({ kidsStationService: { checkIn: vi.fn() } }));
vi.mock("../services/passService", () => ({
  passService: {
    kioskScan: (...a: unknown[]) => kioskScan(...a),
    kioskCheckIn: (...a: unknown[]) => kioskCheckIn(...a),
  },
}));
vi.mock("../services/labelPrintService", () => ({
  printLabels: (...a: unknown[]) => printLabels(...a),
  renderQrSvg: () => Promise.resolve("<svg/>"),
}));
vi.mock("@/shared/constants/branding", () => ({ getLogoSrc: () => "/logo.png" }));
vi.mock("../components/QrScannerView", () => ({
  QrScannerView: ({ onScan, active }: { onScan: (t: string) => void; active?: boolean }) =>
    active ? <button onClick={() => onScan((globalThis as { __scan?: string }).__scan ?? TOKEN)}>fake camera</button> : null,
}));

import KioskPage from "./KioskPage";

const SESSION = "11111111-1111-1111-1111-111111111111";
const row = (id: string, name: string, extra: Record<string, unknown> = {}) => ({
  pass_status: "ok", holder_name: "Selam", household_name: "Bekele", child_person_id: id, child_name: name,
  grade_name: "Grade 1", relation: "household", already_checked_in: false, pre_checked: false, fit: "in",
  allergy_label: null, room_id: "r1", room_name: "Joy 1st Grade", consent_state: "covered", stop_reason: null, ...extra,
});
const accepted = (id: string, name: string) => ({
  batch_id: "b1", pickup_code: "K4T9", pickup_token: "tok", check_in_id: "c-" + id, child_person_id: id,
  child_name: name, room_id: "r1", room_name: "Joy 1st Grade", tag_number: 11, allergy_label: null,
  has_restriction: false, refused: false,
});

beforeEach(() => {
  vi.clearAllMocks();
  delete (globalThis as { __scan?: string }).__scan;
  bootstrap.mockResolvedValue({
    kids_session_id: SESSION, session_label: "Second Service", session_date: "2026-12-13", status: "open",
    station_name: "Lobby tablet", station_known: true, open_room_count: 3,
  });
  sessionRooms.mockResolvedValue([{ room_id: "r1", room_name: "Joy 1st Grade", grade_name: "Grade 1", is_full: false }]);
  printLabels.mockResolvedValue({ submitted: true });
});
afterEach(() => cleanup());

async function scan() {
  render(<KioskPage />);
  fireEvent.click(await screen.findByText("fake camera"));
}

describe("the kiosk and the pass", () => {
  it("pre-checked on the phone: checked in and printed with no tap at all", async () => {
    kioskScan.mockResolvedValue([row("a", "Hana Bekele", { pre_checked: true }), row("b", "Abel Bekele")]);
    kioskCheckIn.mockResolvedValue([accepted("a", "Hana Bekele")]);
    await scan();
    await waitFor(() => expect(printLabels).toHaveBeenCalledTimes(1));
    expect(kioskCheckIn).toHaveBeenCalledWith(expect.objectContaining({ token: TOKEN, childIds: ["a"], sessionId: SESSION }));
    expect(screen.getByText("K4T9")).toBeInTheDocument();
  });

  it("checked in by the QR pass: the children's labels print, the parent slip does not", async () => {
    kioskScan.mockResolvedValue([row("a", "Hana Bekele", { pre_checked: true }), row("b", "Abel Bekele", { pre_checked: true })]);
    kioskCheckIn.mockResolvedValue([accepted("a", "Hana Bekele"), accepted("b", "Abel Bekele")]);
    await scan();
    await waitFor(() => expect(printLabels).toHaveBeenCalledTimes(1));
    const [childLabels, parentSlip] = printLabels.mock.calls[0];
    expect(childLabels.map((c: { childName: string }) => c.childName)).toEqual(["Hana Bekele", "Abel Bekele"]);
    expect(parentSlip).toBeNull();
    // The code is still on screen: the text and the desk can use it.
    expect(screen.getByText("K4T9")).toBeInTheDocument();
  });

  it("nothing in the way: prints by itself when the 5-second countdown ends", async () => {
    kioskScan.mockResolvedValue([row("a", "Hana Bekele"), row("b", "Abel Bekele")]);
    kioskCheckIn.mockResolvedValue([accepted("a", "Hana Bekele"), accepted("b", "Abel Bekele")]);
    await scan();
    expect(await screen.findByTestId("countdown")).toHaveTextContent("Printing in 5");
    expect(kioskCheckIn).not.toHaveBeenCalled();
    await waitFor(() => expect(printLabels).toHaveBeenCalledTimes(1), { timeout: 8000 });
    expect(kioskCheckIn).toHaveBeenCalledWith(expect.objectContaining({ childIds: ["a", "b"] }));
  }, 12_000);

  it.each(["pickup_restriction", "consent_required", "allergy_confirm", "needs_grade", "room_full", "check_in_held"])(
    "%s: the stop screen, and nothing is checked in or printed",
    async (reason) => {
      kioskScan.mockResolvedValue([row("a", "Hana Bekele", { stop_reason: reason, allergy_label: "PEANUT" })]);
      await scan();
      expect(await screen.findByText("Nothing has been printed yet.")).toBeInTheDocument();
      expect(screen.queryByTestId("countdown")).toBeNull();
      await new Promise((r) => setTimeout(r, 300));
      expect(kioskCheckIn).not.toHaveBeenCalled();
      expect(printLabels).not.toHaveBeenCalled();
    },
  );

  it.each([
    ["revoked", /replaced or cancelled/],
    ["unknown", /don't recognise this pass/],
  ])("a %s pass prints nothing and offers the phone number", async (status, text) => {
    kioskScan.mockResolvedValue([{ ...row("x", "x"), pass_status: status, child_person_id: null }]);
    await scan();
    expect(await screen.findByText(text)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Use my phone number" })).toBeInTheDocument();
    expect(kioskCheckIn).not.toHaveBeenCalled();
    expect(printLabels).not.toHaveBeenCalled();
  });

  it("a pickup slip held up at the kiosk is not sent to the database", async () => {
    (globalThis as { __scan?: string }).__scan = "q83vEjRWeJq83vEjRWeJqw==";
    await scan();
    expect(await screen.findByText("That's a pickup slip")).toBeInTheDocument();
    expect(kioskScan).not.toHaveBeenCalled();
  });

  it("the pass was revoked between the scan and the print: nothing prints", async () => {
    kioskScan.mockResolvedValue([row("a", "Hana Bekele", { pre_checked: true })]);
    kioskCheckIn.mockRejectedValue(new Error("pass_not_valid"));
    await scan();
    expect(await screen.findByText(/replaced or cancelled/)).toBeInTheDocument();
    expect(printLabels).not.toHaveBeenCalled();
  });
});
