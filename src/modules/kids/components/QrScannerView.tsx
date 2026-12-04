/**
 * A live camera view that reports each QR it reads. The camera runs only while
 * this is mounted and `active` is true; unmounting turns the light off.
 */
import { useEffect, useRef, useState } from "react";
import { CameraOff, ScanLine } from "lucide-react";
import { cn } from "@/lib/utils";
import {
  describeScannerError,
  startQrScanner,
  type ScannerError,
} from "../utils/qrScanner";

interface QrScannerViewProps {
  facingMode: "user" | "environment";
  onScan: (text: string) => void;
  active?: boolean;
  /** Words under the frame, e.g. "Hold your pass up to the camera". */
  hint?: string;
  className?: string;
  /** Mirror the preview, as a front camera feels natural mirrored. */
  mirror?: boolean;
}

export function QrScannerView({
  facingMode,
  onScan,
  active = true,
  hint,
  className,
  mirror,
}: QrScannerViewProps) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const [error, setError] = useState<ScannerError | null>(null);
  // The latest callback, without restarting the camera when it changes.
  const onScanRef = useRef(onScan);
  onScanRef.current = onScan;

  useEffect(() => {
    if (!active || !videoRef.current) return;
    let stop: (() => void) | null = null;
    let cancelled = false;
    setError(null);
    void startQrScanner({
      video: videoRef.current,
      facingMode,
      onResult: (t) => onScanRef.current(t),
      onError: (e) => !cancelled && setError(e),
    }).then((s) => {
      if (cancelled) s();
      else stop = s;
    });
    return () => {
      cancelled = true;
      stop?.();
    };
  }, [active, facingMode]);

  return (
    <div className={cn("relative overflow-hidden rounded-xl bg-neutral-900 text-white", className)}>
      <video
        ref={videoRef}
        className={cn("h-full w-full object-cover", mirror && "-scale-x-100")}
        playsInline
        muted
        aria-hidden
      />
      {!error && (
        <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center gap-3">
          <div className="h-[55%] aspect-square rounded-2xl border-4 border-white/85 shadow-[0_0_0_9999px_rgba(0,0,0,0.35)]" />
          {hint && (
            <p className="flex items-center gap-2 rounded-full bg-black/55 px-4 py-1.5 text-base font-medium">
              <ScanLine className="h-4 w-4" aria-hidden />
              {hint}
            </p>
          )}
        </div>
      )}
      {error && (
        <div role="alert" className="absolute inset-0 flex flex-col items-center justify-center gap-3 p-6 text-center">
          <CameraOff className="h-10 w-10 opacity-80" aria-hidden />
          <p className="max-w-xs text-base">{describeScannerError(error)}</p>
        </div>
      )}
    </div>
  );
}
