// @vitest-environment jsdom
// Scan to release opens on the BACK camera, and the switch flips to the front and back again.
import { afterEach, describe, expect, it, vi } from "vitest";
import "@testing-library/jest-dom/vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
afterEach(() => cleanup());

vi.mock("../services/passService", () => ({ passService: { releasePreview: vi.fn(), release: vi.fn() } }));
vi.mock("./QrScannerView", () => ({
  QrScannerView: ({ facingMode, mirror }: { facingMode: string; mirror?: boolean }) => (
    <div data-testid="camera" data-facing={facingMode} data-mirror={String(!!mirror)} />
  ),
}));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

import { ScanToReleaseButton } from "./ScanToRelease";

describe("Scan to release camera", () => {
  it("opens on the back camera and switches between back and front", () => {
    render(
      <QueryClientProvider client={new QueryClient()}>
        <ScanToReleaseButton sessionId="s1" size="lg" label="Scan parent's pass" />
      </QueryClientProvider>,
    );
    fireEvent.click(screen.getByRole("button", { name: "Scan parent's pass" }));
    expect(screen.getByTestId("camera")).toHaveAttribute("data-facing", "environment");
    expect(screen.getByTestId("camera")).toHaveAttribute("data-mirror", "false");
    fireEvent.click(screen.getByRole("button", { name: "Use the front camera" }));
    expect(screen.getByTestId("camera")).toHaveAttribute("data-facing", "user");
    expect(screen.getByTestId("camera")).toHaveAttribute("data-mirror", "true");
    fireEvent.click(screen.getByRole("button", { name: "Use the back camera" }));
    expect(screen.getByTestId("camera")).toHaveAttribute("data-facing", "environment");
  });

  it("shows nothing without a session", () => {
    render(<ScanToReleaseButton sessionId={undefined} label="Scan parent's pass" />);
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
  });
});
