/**
 * The personal QR pass, as a parent sees it in My Church > My household, and as
 * it prints. Screenshot-friendly on its own: name, QR, children, church.
 *
 * PRINTING mounts a copy of the pass into the page and prints the top window
 * with everything else hidden, the same approach as the check-in labels
 * (labelPrintService), so it works in Safari on an iPhone too.
 */
import { useEffect, useState } from "react";
import { Printer } from "lucide-react";
import { Button } from "@/shared/components/ui/button";
import { cn } from "@/lib/utils";
import { getLogoSrc } from "@/shared/constants/branding";
import { renderQrSvg } from "../services/labelPrintService";

export interface PassFace {
  holderName: string;
  token: string;
  children?: string[];
  kind?: "household_adult" | "pickup_person";
}

function useQrSvg(token: string): string | null {
  const [svg, setSvg] = useState<string | null>(null);
  useEffect(() => {
    let live = true;
    void renderQrSvg(token).then((s) => live && setSvg(s));
    return () => {
      live = false;
    };
  }, [token]);
  return svg;
}

/** The face of the pass: what is screenshotted, shown at the door and printed. */
export function PassFaceView({ pass, className }: { pass: PassFace; className?: string }) {
  const svg = useQrSvg(pass.token);
  return (
    <div
      className={cn(
        "mx-auto w-full max-w-[340px] rounded-2xl border-2 bg-white p-5 text-center text-neutral-900 shadow-sm",
        className,
      )}
      data-testid="pass-face"
    >
      <div className="mb-3 flex items-center justify-center gap-2">
        <img src={getLogoSrc()} alt="" className="h-7 w-7 rounded" aria-hidden />
        <span className="text-sm font-semibold uppercase tracking-wide">ALIC Children Ministry</span>
      </div>
      <div
        className="mx-auto aspect-square w-full max-w-[240px] [&_svg]:h-full [&_svg]:w-full"
        role="img"
        aria-label={`Pickup pass QR code for ${pass.holderName}`}
        // The SVG comes from the qrcode library, built from our own token.
        dangerouslySetInnerHTML={svg ? { __html: svg } : undefined}
      />
      <p className="mt-3 text-xl font-bold">{pass.holderName}</p>
      {pass.children && pass.children.length > 0 && (
        <p className="text-sm text-neutral-600">For {pass.children.join(", ")}</p>
      )}
      <p className="mt-2 text-xs text-neutral-500">
        {pass.kind === "pickup_person" ? "Authorised pickup pass" : "Check-in and pickup pass"} · Show at the kiosk or the
        classroom door
      </p>
    </div>
  );
}

const PRINT_ROOT = "alic-pass-print";
const PRINT_CSS = `
#${PRINT_ROOT} { display: none; }
@media print {
  @page { size: auto; margin: 12mm; }
  body > *:not(#${PRINT_ROOT}) { display: none !important; }
  #${PRINT_ROOT} { display: block !important; }
  #${PRINT_ROOT} .pass { width: 85mm; margin: 0 auto; border: 1px solid #999; border-radius: 4mm;
    padding: 6mm; text-align: center; font-family: system-ui, sans-serif; color: #000; }
  #${PRINT_ROOT} .qr svg { width: 60mm; height: 60mm; }
  #${PRINT_ROOT} .name { font-size: 16pt; font-weight: 700; margin-top: 3mm; }
  #${PRINT_ROOT} .small { font-size: 9pt; color: #444; }
}`;

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

/** Print one pass (or several, one per page). */
export async function printPasses(passes: PassFace[]): Promise<void> {
  document.querySelectorAll(`#${PRINT_ROOT}, #${PRINT_ROOT}-css`).forEach((n) => n.remove());
  const style = document.createElement("style");
  style.id = `${PRINT_ROOT}-css`;
  style.textContent = PRINT_CSS;
  const root = document.createElement("div");
  root.id = PRINT_ROOT;
  root.setAttribute("aria-hidden", "true");
  const faces = await Promise.all(
    passes.map(async (p) => {
      const svg = (await renderQrSvg(p.token)) ?? "";
      return `<div class="pass" style="page-break-after: always">
        <div class="small">ALIC Children Ministry</div>
        <div class="qr">${svg}</div>
        <div class="name">${esc(p.holderName)}</div>
        ${p.children?.length ? `<div class="small">For ${esc(p.children.join(", "))}</div>` : ""}
        <div class="small">Show at the kiosk or the classroom door. Keep it private: it works like a key.</div>
      </div>`;
    }),
  );
  root.innerHTML = faces.join("");
  document.head.appendChild(style);
  document.body.appendChild(root);
  const cleanup = () => {
    root.remove();
    style.remove();
  };
  window.addEventListener("afterprint", cleanup, { once: true });
  setTimeout(cleanup, 60_000);
  window.print();
}

export function PrintPassButton({ pass, label = "Print" }: { pass: PassFace; label?: string }) {
  return (
    <Button variant="outline" size="sm" onClick={() => void printPasses([pass])}>
      <Printer className="h-4 w-4" aria-hidden />
      {label}
    </Button>
  );
}
