// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("jsqr", () => ({ default: vi.fn(() => ({ data: "ALICPASS1.from-jsqr" })) }));
import jsQR from "jsqr";
import {
  classifyScan,
  createQrDecoder,
  describeScannerError,
  startQrScanner,
  type QrDecoder,
} from "./qrScanner";

const TOKEN = "ALICPASS1." + "Ab3_-".repeat(6) + "xy"; // 32 chars after the dot

describe("classifyScan", () => {
  it("knows a pass, trimming a scanner's newline", () => {
    expect(classifyScan(`  ${TOKEN}\n`)).toEqual({ kind: "pass", value: TOKEN });
  });
  it("knows the pickup slip's own QR and refuses to call it a pass", () => {
    expect(classifyScan("q83vEjRWeJq83vEjRWeJqw==").kind).toBe("pickup_slip");
  });
  it("anything else is other: a phone number, a URL, a short token", () => {
    for (const x of ["3015550101", "https://alic.org", "ALICPASS1.short", TOKEN + "x"]) {
      expect(classifyScan(x).kind).toBe("other");
    }
  });
});

describe("createQrDecoder", () => {
  afterEach(() => {
    delete (globalThis as { BarcodeDetector?: unknown }).BarcodeDetector;
    vi.restoreAllMocks();
  });

  it("uses the native BarcodeDetector when it reads qr_code", async () => {
    const detect = vi.fn(async () => [{ rawValue: TOKEN }]);
    class FakeDetector {
      static getSupportedFormats = async () => ["qr_code", "ean_13"];
      constructor(public opts: unknown) {}
      detect = detect;
    }
    (globalThis as { BarcodeDetector?: unknown }).BarcodeDetector = FakeDetector;
    const d = await createQrDecoder();
    expect(d.kind).toBe("native");
    expect(await d.decode(document.createElement("canvas"))).toBe(TOKEN);
    expect(detect).toHaveBeenCalledTimes(1);
  });

  it("falls back to jsQR when BarcodeDetector exists but cannot read QR", async () => {
    class NoQr {
      static getSupportedFormats = async () => ["ean_13"];
      detect = vi.fn();
    }
    (globalThis as { BarcodeDetector?: unknown }).BarcodeDetector = NoQr;
    expect((await createQrDecoder()).kind).toBe("jsqr");
  });

  it("falls back to jsQR when there is no BarcodeDetector (iPhone Safari)", async () => {
    const d = await createQrDecoder();
    expect(d.kind).toBe("jsqr");
    // A canvas with a 2D context: the frame is drawn and handed to jsQR.
    const ctx = {
      drawImage: vi.fn(),
      getImageData: vi.fn(() => ({ data: new Uint8ClampedArray(4 * 4 * 4), width: 4, height: 4 })),
    };
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(ctx as never);
    const src = document.createElement("canvas");
    src.width = 4;
    src.height = 4;
    expect(await d.decode(src)).toBe("ALICPASS1.from-jsqr");
    expect(ctx.drawImage).toHaveBeenCalled();
    expect(jsQR).toHaveBeenCalled();
  });

  it("jsQR on an empty frame reads nothing and does not throw", async () => {
    const d = await createQrDecoder();
    const src = document.createElement("canvas");
    src.width = 0;
    src.height = 0;
    expect(await d.decode(src)).toBeNull();
  });
});

describe("startQrScanner", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  const fakeStream = () => {
    const track = { stop: vi.fn() };
    return { stream: { getTracks: () => [track] } as unknown as MediaStream, track };
  };

  it("asks for the requested camera, reports a pass once, and stop() turns the camera off", async () => {
    const { stream, track } = fakeStream();
    const gum = vi.fn(async () => stream);
    const decoder: QrDecoder = { kind: "native", decode: vi.fn(async () => TOKEN) };
    const onResult = vi.fn();
    const video = document.createElement("video");
    vi.spyOn(video, "play").mockResolvedValue(undefined);
    const stop = await startQrScanner({ video, facingMode: "user", onResult, decoder, getUserMedia: gum, intervalMs: 100 });
    expect(gum).toHaveBeenCalledWith({ video: { facingMode: { ideal: "user" } }, audio: false });
    await vi.advanceTimersByTimeAsync(1000);
    // Ten frames of the same pass within 3 seconds: reported once.
    expect(onResult).toHaveBeenCalledTimes(1);
    expect(onResult).toHaveBeenCalledWith(TOKEN);
    stop();
    expect(track.stop).toHaveBeenCalled();
    const calls = (decoder.decode as ReturnType<typeof vi.fn>).mock.calls.length;
    await vi.advanceTimersByTimeAsync(1000);
    expect((decoder.decode as ReturnType<typeof vi.fn>).mock.calls.length).toBe(calls);
  });

  it("the back camera for a teacher's phone", async () => {
    const gum = vi.fn(async () => fakeStream().stream);
    const video = document.createElement("video");
    vi.spyOn(video, "play").mockResolvedValue(undefined);
    const stop = await startQrScanner({
      video, facingMode: "environment", onResult: vi.fn(), getUserMedia: gum,
      decoder: { kind: "jsqr", decode: async () => null },
    });
    expect(gum).toHaveBeenCalledWith({ video: { facingMode: { ideal: "environment" } }, audio: false });
    stop();
  });

  it("a blocked camera is reported as denied, in words a person can act on", async () => {
    const onError = vi.fn();
    const err = Object.assign(new Error("no"), { name: "NotAllowedError" });
    await startQrScanner({
      video: document.createElement("video"), facingMode: "user", onResult: vi.fn(), onError,
      getUserMedia: async () => { throw err; },
    });
    expect(onError).toHaveBeenCalledWith("denied");
    expect(describeScannerError("denied")).toMatch(/Allow the camera/);
  });

  it("no camera API at all (jsdom, an old browser) is no_camera, not a crash", async () => {
    const onError = vi.fn();
    await startQrScanner({ video: document.createElement("video"), facingMode: "user", onResult: vi.fn(), onError });
    expect(onError).toHaveBeenCalledWith("no_camera");
  });

  it("a frame that fails to decode is skipped, and scanning goes on", async () => {
    const decode = vi.fn().mockRejectedValueOnce(new Error("bad frame")).mockResolvedValue(TOKEN);
    const onResult = vi.fn();
    const video = document.createElement("video");
    vi.spyOn(video, "play").mockResolvedValue(undefined);
    const stop = await startQrScanner({
      video, facingMode: "user", onResult, getUserMedia: async () => fakeStream().stream,
      decoder: { kind: "native", decode }, intervalMs: 50,
    });
    await vi.advanceTimersByTimeAsync(200);
    expect(onResult).toHaveBeenCalledWith(TOKEN);
    stop();
  });

  it("the dev-only fake scan reports its value without touching a camera", async () => {
    (window as { __ALIC_FAKE_SCAN__?: string }).__ALIC_FAKE_SCAN__ = TOKEN;
    const gum = vi.fn();
    const onResult = vi.fn();
    const stop = await startQrScanner({ video: document.createElement("video"), facingMode: "user", onResult, getUserMedia: gum });
    await vi.advanceTimersByTimeAsync(700);
    expect(onResult).toHaveBeenCalledWith(TOKEN);
    expect(gum).not.toHaveBeenCalled();
    stop();
    delete (window as { __ALIC_FAKE_SCAN__?: string }).__ALIC_FAKE_SCAN__;
  });
});
