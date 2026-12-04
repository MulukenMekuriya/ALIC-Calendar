// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi, beforeEach } from "vitest";
import "@testing-library/jest-dom/vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
afterEach(() => cleanup());
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReleasePreviewRow } from "../services/passService";

const TOKEN = "ALICPASS1." + "a".repeat(32);
const preview = vi.fn();
const release = vi.fn();
vi.mock("../services/passService", () => ({
  passService: {
    releasePreview: (...a: unknown[]) => preview(...a),
    release: (...a: unknown[]) => release(...a),
  },
}));
// The camera is replaced by a button that "scans" a fixed text.
vi.mock("./QrScannerView", () => ({
  QrScannerView: ({ onScan }: { onScan: (t: string) => void }) => (
    <button onClick={() => onScan((globalThis as { __scan?: string }).__scan ?? TOKEN)}>fake camera</button>
  ),
}));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

import { ScanToReleaseDialog, releaseOutcome } from "./ScanToRelease";

const r = (id: string | null, name: string | null, verdict: ReleasePreviewRow["verdict"], extra: Partial<ReleasePreviewRow> = {}): ReleasePreviewRow => ({
  pass_status: "ok", holder_name: "Selam Demo", check_in_id: id, child_name: name, tag_number: 11,
  room_name: "Joy 1st Grade", verdict, has_allergy: false, ...extra,
});

describe("releaseOutcome", () => {
  it("in my room and approved: ready, all ticked", () => {
    expect(releaseOutcome([r("c1", "Hana Demo", "ok"), r("c2", "Abel Demo", "ok")])).toEqual({ kind: "ready", ids: ["c1", "c2"] });
  });
  it("a sibling in another room does not block the one in mine", () => {
    expect(releaseOutcome([r("c1", "Hana Demo", "ok"), r("c2", "Abel", "not_your_room", { room_name: "Preschool" })]))
      .toEqual({ kind: "ready", ids: ["c1"] });
  });
  it.each([
    ["revoked pass", [{ ...r(null, null, null), pass_status: "revoked" as const }], /cancelled/],
    ["unknown pass", [{ ...r(null, null, null), pass_status: "unknown" as const }], /not a valid pass/],
    ["restricted", [r("c1", "Noah", "restricted"), r("c2", "Liya", "ok")], /do not release/],
    ["not approved", [r("c1", "Hana", "not_approved")], /not on the pickup list/],
    ["only other rooms", [r("c1", "Hana", "not_your_room", { room_name: "Preschool" })], /not in your room/],
  ])("%s: STOP", (_n, rows, title) => {
    const out = releaseOutcome(rows as ReleasePreviewRow[]);
    expect(out.kind).toBe("stop");
    expect((out as { title: string }).title).toMatch(title);
  });
});

function renderDialog() {
  const qc = new QueryClient();
  render(
    <QueryClientProvider client={qc}>
      <ScanToReleaseDialog sessionId="s1" onClose={vi.fn()} />
    </QueryClientProvider>,
  );
}

describe("ScanToReleaseDialog", () => {
  beforeEach(() => {
    preview.mockReset();
    release.mockReset();
    delete (globalThis as { __scan?: string }).__scan;
  });

  it("highlights the family's children in my room; one tap releases them together", async () => {
    preview.mockResolvedValue([r("c1", "Hana Demo", "ok"), r("c2", "Abel Demo", "ok")]);
    release.mockResolvedValue([{ check_in_id: "c1", child_name: "Hana Demo" }, { check_in_id: "c2", child_name: "Abel Demo" }]);
    renderDialog();
    fireEvent.click(screen.getByText("fake camera"));
    const go = await screen.findByRole("button", { name: "Release 2 to Selam" });
    expect(screen.getByRole("button", { name: /Hana Demo/ })).toHaveAttribute("aria-pressed", "true");
    fireEvent.click(go);
    await screen.findByText("Released to Selam Demo");
    // ONE call with both ids: one statement, one text to the other parent.
    expect(release).toHaveBeenCalledTimes(1);
    expect(release).toHaveBeenCalledWith(TOKEN, ["c1", "c2"]);
  });

  it("a restricted person: big red STOP, and no release button at all", async () => {
    preview.mockResolvedValue([r("c1", "Noah Demo", "restricted")]);
    renderDialog();
    fireEvent.click(screen.getByText("fake camera"));
    expect(await screen.findByRole("alert")).toHaveTextContent(/STOP — do not release/);
    expect(screen.queryByRole("button", { name: /Release/ })).toBeNull();
    expect(release).not.toHaveBeenCalled();
  });

  it("a pickup slip is not a pass", async () => {
    (globalThis as { __scan?: string }).__scan = "q83vEjRWeJq83vEjRWeJqw==";
    renderDialog();
    fireEvent.click(screen.getByText("fake camera"));
    expect(await screen.findByRole("alert")).toHaveTextContent(/pickup slip/);
    expect(preview).not.toHaveBeenCalled();
  });

  it("the database refuses (zero rows): STOP, do not hand over", async () => {
    preview.mockResolvedValue([r("c1", "Hana Demo", "ok")]);
    release.mockResolvedValue([]);
    renderDialog();
    fireEvent.click(screen.getByText("fake camera"));
    fireEvent.click(await screen.findByRole("button", { name: "Release 1 to Selam" }));
    await waitFor(() => expect(screen.getByRole("alert")).toHaveTextContent(/nobody was released/));
  });

  it("another room (42501): STOP", async () => {
    preview.mockResolvedValue([r("c1", "Hana Demo", "ok")]);
    release.mockRejectedValue(Object.assign(new Error("not_your_classroom"), { code: "42501" }));
    renderDialog();
    fireEvent.click(screen.getByText("fake camera"));
    fireEvent.click(await screen.findByRole("button", { name: "Release 1 to Selam" }));
    await waitFor(() => expect(screen.getByRole("alert")).toHaveTextContent(/not in your room/));
  });
});
