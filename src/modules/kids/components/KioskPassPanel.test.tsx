// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import "@testing-library/jest-dom/vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
afterEach(() => cleanup());
import { KioskPassPanel } from "./KioskPassPanel";
import { decideKioskScan } from "../utils/kioskPassDecision";
import type { KioskPassRow } from "../services/passService";

const row = (id: string, name: string, extra: Partial<KioskPassRow> = {}): KioskPassRow => ({
  pass_status: "ok", holder_name: "Selam", household_name: "Demo", child_person_id: id, child_name: name,
  grade_name: "Grade 1", relation: "household", already_checked_in: false, pre_checked: false, fit: "in",
  allergy_label: null, room_id: "r1", room_name: "Joy", consent_state: "covered", stop_reason: null, ...extra,
});
const rooms = [
  { room_id: "r1", room_name: "Joy 1st Grade", grade_name: "Grade 1", is_full: false },
  { room_id: "r2", room_name: "Blossom 2nd Grade", grade_name: "Grade 2", is_full: true },
];

function renderPanel(rows: KioskPassRow[], onCommit = vi.fn(), extra: Partial<Parameters<typeof KioskPassPanel>[0]> = {}) {
  const d = decideKioskScan(rows);
  if (d.kind !== "countdown" && d.kind !== "stop") throw new Error("fixture is " + d.kind);
  render(<KioskPassPanel rows={rows} decision={d} rooms={rooms} busy={false} error={null} onCommit={onCommit} onCancel={vi.fn()} {...extra} />);
  return onCommit;
}

describe("the countdown", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it("counts 5, 4, 3, 2, 1 and then checks in everyone, with no tap", () => {
    const onCommit = renderPanel([row("a", "Hana Demo"), row("b", "Abel Demo")]);
    expect(screen.getByTestId("countdown")).toHaveTextContent("Printing in 5");
    const tick = () => act(() => vi.advanceTimersByTime(1000));
    tick(); tick(); tick();
    expect(screen.getByTestId("countdown")).toHaveTextContent("Printing in 2");
    expect(onCommit).not.toHaveBeenCalled();
    tick(); tick();
    expect(onCommit).toHaveBeenCalledTimes(1);
    expect(onCommit).toHaveBeenCalledWith({ childIds: ["a", "b"], roomIds: [null, null], allergyConfirmed: [] });
  });

  it("Change stops the clock for good; only a tap commits after that", () => {
    const onCommit = renderPanel([row("a", "Hana Demo"), row("b", "Abel Demo")]);
    fireEvent.click(screen.getByRole("button", { name: "Change" }));
    for (let i = 0; i < 30; i++) act(() => vi.advanceTimersByTime(1000));
    expect(onCommit).not.toHaveBeenCalled();
    // Leave Abel out, then check in Hana by tapping.
    fireEvent.click(screen.getByRole("button", { name: /Abel Demo/ }));
    fireEvent.click(screen.getByRole("button", { name: "Check in 1 child" }));
    expect(onCommit).toHaveBeenCalledWith({ childIds: ["a"], roomIds: [null], allergyConfirmed: [] });
  });

  it("Cancel leaves without checking anyone in", () => {
    const onCancel = vi.fn();
    const onCommit = renderPanel([row("a", "Hana Demo")], vi.fn(), { onCancel });
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(onCancel).toHaveBeenCalled();
    expect(onCommit).not.toHaveBeenCalled();
  });
});

describe("stop and ask", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it("never counts down and never commits by itself", () => {
    const onCommit = renderPanel([row("a", "Hana Demo"), row("b", "Noah Demo", { stop_reason: "pickup_restriction" })]);
    expect(screen.queryByTestId("countdown")).toBeNull();
    expect(screen.getByRole("alert")).toHaveTextContent("Please see a Children Ministry volunteer");
    expect(screen.getByRole("alert")).toHaveTextContent("Nothing has been printed yet");
    for (let i = 0; i < 60; i++) act(() => vi.advanceTimersByTime(1000));
    expect(onCommit).not.toHaveBeenCalled();
  });

  it("a hard stop (restriction) cannot be selected; the others can go in by tap", () => {
    const onCommit = renderPanel([row("a", "Hana Demo"), row("b", "Noah Demo", { stop_reason: "pickup_restriction" })]);
    expect(screen.getByRole("button", { name: /Noah Demo/ })).toBeDisabled();
    expect(screen.getByText(/pickup note on file/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Check in 1 child" }));
    expect(onCommit).toHaveBeenCalledWith({ childIds: ["a"], roomIds: [null], allergyConfirmed: [] });
  });

  it.each(["consent_required", "check_in_held", "no_open_classroom"] as const)("%s is a hard stop too", (reason) => {
    renderPanel([row("b", "Mimi Demo", { stop_reason: reason })]);
    expect(screen.getByRole("button", { name: /Mimi Demo/ })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Please see a volunteer" })).toBeDisabled();
  });

  it("an allergy must be confirmed before the button works, and the confirmation is sent", () => {
    const onCommit = renderPanel([row("a", "Liya Demo", { stop_reason: "allergy_confirm", allergy_label: "PEANUT" })]);
    expect(screen.getByText(/Please confirm the allergy we have on file: PEANUT/)).toBeInTheDocument();
    const go = screen.getByRole("button", { name: "Check in 1 child" });
    expect(go).toBeDisabled();
    fireEvent.click(screen.getByRole("button", { name: /Yes, PEANUT is right/ }));
    expect(go).toBeEnabled();
    fireEvent.click(go);
    expect(onCommit).toHaveBeenCalledWith({ childIds: ["a"], roomIds: [null], allergyConfirmed: ["a"] });
  });

  it("needs a grade: a classroom must be chosen, and a full one is not offered", () => {
    const onCommit = renderPanel([row("e", "Eve Demo", { stop_reason: "needs_grade", fit: "needs_grade", grade_name: null })]);
    const go = screen.getByRole("button", { name: "Check in 1 child" });
    expect(go).toBeDisabled();
    const select = screen.getByLabelText("Classroom") as HTMLSelectElement;
    expect([...select.options].map((o) => o.textContent)).toEqual(["Choose a classroom", "Joy 1st Grade (Grade 1)"]);
    fireEvent.change(select, { target: { value: "r1" } });
    fireEvent.click(go);
    expect(onCommit).toHaveBeenCalledWith({ childIds: ["e"], roomIds: ["r1"], allergyConfirmed: [] });
  });

  it("room full: asks for another classroom", () => {
    renderPanel([row("s", "Sara Demo", { stop_reason: "room_full" })]);
    expect(screen.getByText(/usual classroom is full/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Check in 1 child" })).toBeDisabled();
  });
});
