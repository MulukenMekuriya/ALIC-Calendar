/**
 * The camera and the QR decoder behind the lobby kiosk's "scan your pass" and
 * the teacher's "Scan to release".
 *
 * TWO DECODERS, ONE SHAPE. Chrome on Android (the Galaxy kiosk tablet, most
 * Android phones) has the native BarcodeDetector, which is fast and costs
 * nothing to ship. Safari on an iPhone does not, and a teacher's phone is as
 * likely to be an iPhone as not, so jsQR (pure JavaScript, no dependencies)
 * reads the same video frames off a canvas instead. Which one is used is
 * decided once, by feature detection, never by user agent.
 *
 * WHAT A PASS LOOKS LIKE. 'ALICPASS1.' + 32 base64url characters
 * (20260322442800). Anything else is reported as what it is: the pickup
 * slip's own QR (a different credential, scanned at /checkout) or something
 * else entirely. Nothing here decides whether a pass is valid; the database
 * does, by hash.
 *
 * A DEV-ONLY FAKE. A headless browser has no camera, so the screenshots use
 * `?fakeScan=<text>` (or window.__ALIC_FAKE_SCAN__), which "scans" that text
 * once, shortly after the camera would have started. It is compiled out of a
 * production build by the import.meta.env.DEV guard.
 */
import jsQR from "jsqr";

export type QrDecoder = {
  kind: "native" | "jsqr";
  decode: (source: HTMLVideoElement | HTMLCanvasElement) => Promise<string | null>;
};

/** The pass token, trimmed, or null. */
export const PASS_PATTERN = /^ALICPASS1\.[A-Za-z0-9_-]{32}$/;

export type ScannedKind = "pass" | "pickup_slip" | "other";

export function classifyScan(raw: string): { kind: ScannedKind; value: string } {
  const value = (raw ?? "").trim();
  if (PASS_PATTERN.test(value)) return { kind: "pass", value };
  // The slip's QR is the batch's pickup token: 16 random bytes, base64.
  if (/^[A-Za-z0-9+/]{22}==$/.test(value)) return { kind: "pickup_slip", value };
  return { kind: "other", value };
}

type BarcodeDetectorLike = {
  detect: (source: CanvasImageSource) => Promise<Array<{ rawValue: string }>>;
};
type BarcodeDetectorCtor = {
  new (opts?: { formats?: string[] }): BarcodeDetectorLike;
  getSupportedFormats?: () => Promise<string[]>;
};

function nativeCtor(): BarcodeDetectorCtor | null {
  const g = globalThis as unknown as { BarcodeDetector?: BarcodeDetectorCtor };
  return typeof g.BarcodeDetector === "function" ? g.BarcodeDetector : null;
}

/** jsQR on one frame, drawn to a canvas first. */
function jsqrDecoder(): QrDecoder {
  let canvas: HTMLCanvasElement | null = null;
  return {
    kind: "jsqr",
    async decode(source) {
      const w = source instanceof HTMLVideoElement ? source.videoWidth : source.width;
      const h = source instanceof HTMLVideoElement ? source.videoHeight : source.height;
      if (!w || !h) return null;
      canvas ??= document.createElement("canvas");
      // Big enough to read, small enough to do four times a second on a
      // three-year-old phone.
      const scale = Math.min(1, 640 / Math.max(w, h));
      canvas.width = Math.round(w * scale);
      canvas.height = Math.round(h * scale);
      const ctx = canvas.getContext("2d", { willReadFrequently: true });
      if (!ctx) return null;
      ctx.drawImage(source, 0, 0, canvas.width, canvas.height);
      const img = ctx.getImageData(0, 0, canvas.width, canvas.height);
      const hit = jsQR(img.data, img.width, img.height, { inversionAttempts: "dontInvert" });
      return hit?.data ?? null;
    },
  };
}

/**
 * The best decoder this browser has. BarcodeDetector only when it exists AND
 * says it reads qr_code (some builds expose the class with no formats).
 */
export async function createQrDecoder(): Promise<QrDecoder> {
  const Ctor = nativeCtor();
  if (Ctor) {
    try {
      const formats = Ctor.getSupportedFormats ? await Ctor.getSupportedFormats() : ["qr_code"];
      if (formats.includes("qr_code")) {
        const detector = new Ctor({ formats: ["qr_code"] });
        return {
          kind: "native",
          async decode(source) {
            const found = await detector.detect(source);
            return found[0]?.rawValue ?? null;
          },
        };
      }
    } catch {
      // fall through to jsQR
    }
  }
  return jsqrDecoder();
}

export type ScannerError = "no_camera" | "denied" | "insecure" | "failed";

export function describeScannerError(e: ScannerError): string {
  switch (e) {
    case "denied":
      return "The camera is blocked. Allow the camera for this site in the browser's settings, then try again.";
    case "insecure":
      return "The camera only works on the secure (https) address of this app.";
    case "no_camera":
      return "No camera was found on this device.";
    default:
      return "The camera could not be started.";
  }
}

function errorKind(err: unknown): ScannerError {
  const name = (err as { name?: string })?.name ?? "";
  if (name === "NotAllowedError" || name === "SecurityError") return "denied";
  if (name === "NotFoundError" || name === "OverconstrainedError") return "no_camera";
  return "failed";
}

/** The dev-only fake scan (see the head of this file). */
export function fakeScanValue(): string | null {
  if (!import.meta.env.DEV || typeof window === "undefined") return null;
  const w = window as unknown as { __ALIC_FAKE_SCAN__?: string };
  if (w.__ALIC_FAKE_SCAN__) return w.__ALIC_FAKE_SCAN__;
  try {
    return new URLSearchParams(window.location.search).get("fakeScan");
  } catch {
    return null;
  }
}

export interface StartScannerOptions {
  video: HTMLVideoElement;
  /** "user" = the front camera (the lobby tablet), "environment" = the back (a teacher's phone). */
  facingMode: "user" | "environment";
  onResult: (text: string) => void;
  onError?: (e: ScannerError) => void;
  /** Milliseconds between decode attempts. */
  intervalMs?: number;
  /** The same text again within this many ms is not reported twice. */
  repeatMs?: number;
  /** For tests. */
  decoder?: QrDecoder;
  getUserMedia?: (c: MediaStreamConstraints) => Promise<MediaStream>;
}

/**
 * Start the camera and report every QR it reads. Returns stop(), which turns
 * the camera off (the light goes out) and ends the loop. Safe to call twice.
 */
export async function startQrScanner(opts: StartScannerOptions): Promise<() => void> {
  const { video, facingMode, onResult, onError, intervalMs = 250, repeatMs = 3000 } = opts;
  let stopped = false;
  let timer: ReturnType<typeof setTimeout> | null = null;
  let stream: MediaStream | null = null;
  const stop = () => {
    stopped = true;
    if (timer) clearTimeout(timer);
    stream?.getTracks().forEach((t) => t.stop());
    stream = null;
    try {
      video.srcObject = null;
    } catch {
      /* jsdom */
    }
  };

  const fake = fakeScanValue();
  if (fake) {
    timer = setTimeout(() => !stopped && onResult(fake), 600);
    return stop;
  }

  const gum =
    opts.getUserMedia ??
    (typeof navigator !== "undefined" && navigator.mediaDevices?.getUserMedia
      ? (c: MediaStreamConstraints) => navigator.mediaDevices.getUserMedia(c)
      : null);
  if (!gum) {
    onError?.(typeof window !== "undefined" && window.isSecureContext === false ? "insecure" : "no_camera");
    return stop;
  }

  try {
    stream = await gum({ video: { facingMode: { ideal: facingMode } }, audio: false });
  } catch (err) {
    onError?.(errorKind(err));
    return stop;
  }
  if (stopped) {
    stop();
    return stop;
  }
  video.srcObject = stream;
  video.setAttribute("playsinline", "true");
  video.muted = true;
  try {
    await video.play();
  } catch {
    /* autoplay of a muted inline video is allowed; ignore a spurious rejection */
  }

  const decoder = opts.decoder ?? (await createQrDecoder());
  let last = "";
  let lastAt = 0;
  const tick = async () => {
    if (stopped) return;
    try {
      const text = await decoder.decode(video);
      if (text) {
        const now = Date.now();
        if (text !== last || now - lastAt > repeatMs) {
          last = text;
          lastAt = now;
          onResult(text);
        }
      }
    } catch {
      // A frame that will not decode is not an error; the next one may.
    }
    if (!stopped) timer = setTimeout(tick, intervalMs);
  };
  timer = setTimeout(tick, intervalMs);
  return stop;
}
