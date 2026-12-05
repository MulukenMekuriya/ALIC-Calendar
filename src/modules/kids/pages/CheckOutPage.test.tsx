// @vitest-environment jsdom
// /checkout: "Scan parent's pass" leads the Collect a child card; the pickup code stays below as the fallback.
import { afterEach, describe, expect, it, vi } from "vitest";
import "@testing-library/jest-dom/vitest";
import { cleanup, render, screen } from "@testing-library/react";
afterEach(() => cleanup());

let session: { id: string } | null = { id: "s1" };
vi.mock("@/shared/components/layout/DashboardLayout", () => ({
  default: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
}));
vi.mock("@/shared/contexts/OrganizationContext", () => ({
  useOrganization: () => ({ currentOrganization: { id: "org" } }),
}));
vi.mock("../services", () => ({
  kidsSessionService: { currentForDesk: async () => session },
  kidsStationService: { resolvePickup: vi.fn(), checkOut: vi.fn() },
}));
vi.mock("../components/ScanToRelease", () => ({
  ScanToReleaseButton: ({ sessionId, label }: { sessionId?: string; label?: string }) =>
    sessionId ? <button data-session={sessionId}>{label}</button> : null,
}));

import CheckOutPage from "./CheckOutPage";

describe("CheckOutPage — Collect a child", () => {
  it("puts Scan parent's pass first, for today's session, with the code below", async () => {
    session = { id: "s1" };
    render(<CheckOutPage />);
    const scan = await screen.findByRole("button", { name: "Scan parent's pass" });
    expect(scan).toHaveAttribute("data-session", "s1");
    const code = screen.getByLabelText("Or type the pickup code");
    expect(scan.compareDocumentPosition(code) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(screen.getByRole("button", { name: "Find" })).toBeInTheDocument();
  });

  it("offers no scanning when no session is open", async () => {
    session = null;
    render(<CheckOutPage />);
    expect(await screen.findByText(/No session today/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Scan parent's pass" })).not.toBeInTheDocument();
  });
});
