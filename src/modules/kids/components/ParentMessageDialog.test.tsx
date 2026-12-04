// @vitest-environment jsdom

/**
 * The pager is text only (20260322442500): four reasons, "Text parents", who
 * will be texted, and nothing to do when nobody can be.
 */

import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import "@testing-library/jest-dom/vitest";
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

const sendParentMessage = vi.fn();
vi.mock("../services/kidsStationService", () => ({
  kidsStationService: { sendParentMessage: (...a: unknown[]) => sendParentMessage(...a) },
}));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), warning: vi.fn(), error: vi.fn() } }));

import { ParentMessageDialog } from "./ParentMessageDialog";
import { RpcError } from "../services/rpcError";
import type { PageStatusRow } from "../utils/parentPage";

const STATUS: PageStatusRow = {
  check_in_id: "c2",
  can_page: true,
  recipients: 2,
  last_paged_at: null,
  last_paged_by: null,
  last_reason: null,
  next_allowed_at: null,
  recipient_list: [
    { name: "Selam", phone: "(301) 555-0111" },
    { name: "Dawit", phone: "(301) 555-0117" },
  ],
};

const renderDialog = (status: PageStatusRow | null = STATUS, onOpenChange = vi.fn()) =>
  render(
    <QueryClientProvider client={new QueryClient()}>
      <ParentMessageDialog
        target={{ checkInId: "c2", childName: "Abel Tesfaye" }}
        status={status}
        onOpenChange={onOpenChange}
      />
    </QueryClientProvider>
  );

beforeEach(() => vi.clearAllMocks());
afterEach(cleanup);

describe("the pager", () => {
  it("says text, never email, and has no note box", () => {
    renderDialog();
    expect(screen.getByRole("heading", { name: "Text Abel Tesfaye's parents" })).toBeInTheDocument();
    expect(
      screen.getByText("Pick a reason. We'll text the parents who can receive texts.")
    ).toBeInTheDocument();
    expect(screen.getByText("Texts Selam (301) 555-0111 and Dawit (301) 555-0117")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Text parents" })).toBeDisabled();
    expect(screen.queryByRole("textbox")).not.toBeInTheDocument();
    expect(screen.queryByText(/email/i)).not.toBeInTheDocument();
  });

  it("sends the reason and no message", async () => {
    sendParentMessage.mockResolvedValue([
      { recipient_name: "Selam", channel: "sms", destination: "x", status: "queued" },
    ]);
    const onOpenChange = vi.fn();
    const user = userEvent.setup();
    renderDialog(STATUS, onOpenChange);
    await user.click(screen.getByRole("button", { name: "Not feeling well" }));
    await user.click(screen.getByRole("button", { name: "Text parents" }));
    expect(sendParentMessage).toHaveBeenCalledWith({ checkInId: "c2", reason: "not_well", token: undefined });
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });

  it("disables everything when nobody can be texted, and says what to do", () => {
    renderDialog({ ...STATUS, can_page: false, recipients: 0, recipient_list: [] });
    expect(screen.getByText("No phone to text. Find the parent another way.")).toBeInTheDocument();
    for (const name of ["Needs you", "Not feeling well", "Restroom help", "Other", "Text parents"]) {
      expect(screen.getByRole("button", { name })).toBeDisabled();
    }
  });

  it("says the same when the database finds nobody to text", async () => {
    sendParentMessage.mockRejectedValue(new RpcError({ message: "no_phone_to_text" }));
    const user = userEvent.setup();
    renderDialog();
    await user.click(screen.getByRole("button", { name: "Needs you" }));
    await user.click(screen.getByRole("button", { name: "Text parents" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "No phone to text. Find the parent another way."
    );
  });

  it("locks the chips during a cooldown, with the countdown", () => {
    renderDialog({
      ...STATUS,
      last_paged_at: new Date(Date.now() - 48_000).toISOString(),
      last_paged_by: "Saron Mekonnen",
      next_allowed_at: new Date(Date.now() + 252_000).toISOString(),
    });
    expect(screen.getByText(/Page again in 4:1\d/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Needs you" })).toBeDisabled();
  });
});
