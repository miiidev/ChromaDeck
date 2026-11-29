import { useEffect, useState } from "react";
import { getIdentifyInfo } from "../lib/tauri";

interface Props {
  number: number;
  total?: number;
  monitorName?: string;
  /** Raw identity chain line from the backend; rendered under the name. */
  chain?: string;
}

/**
 * Fullscreen click-through Optical Calibration Reticle overlay shown on
 * `identify-*` webview windows (Figma `04 · Identify Overlay HUD`).
 */
export default function IdentifyOverlay({
  number,
  total: totalProp,
  monitorName: nameProp,
  chain: chainProp,
}: Props) {
  const [name, setName] = useState<string | null>(nameProp ?? null);
  const [total, setTotal] = useState<number | null>(totalProp ?? null);
  const [chain, setChain] = useState<string | null>(chainProp ?? null);

  useEffect(() => {
    if (nameProp !== undefined && totalProp !== undefined && chainProp !== undefined) return;
    let live = true;
    getIdentifyInfo(number)
      .then((info) => {
        if (!live) return;
        if (nameProp === undefined) setName(info.name);
        if (totalProp === undefined) setTotal(info.total);
        if (chainProp === undefined) setChain(info.chain ?? null);
      })
      .catch(() => {
        // browser dev preview without Tauri backend: number only
      });
    return () => {
      live = false;
    };
  }, [number, nameProp, totalProp, chainProp]);

  const prefersReducedMotion =
    typeof window !== "undefined" &&
    window.matchMedia("(prefers-reduced-motion: reduce)")?.matches;

  return (
    <div
      data-slot="identify-hud"
      className="pointer-events-none fixed inset-0 flex select-none items-center justify-center bg-background/55"
      style={
        prefersReducedMotion
          ? { transition: "none" }
          : { transition: "opacity var(--motion-standard) var(--ease-out)" }
      }
    >
      {/* Optical calibration crosshairs */}
      <span
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 top-1/2 h-px -translate-y-1/2 bg-white/[0.06]"
      />
      <span
        aria-hidden="true"
        className="pointer-events-none absolute inset-y-0 left-1/2 w-px -translate-x-1/2 bg-white/[0.06]"
      />

      {/* Four corner reticle brackets */}
      <span aria-hidden="true" className="pointer-events-none absolute top-[4vmin] left-[4vmin] size-[3.5vmin] border-t-2 border-l-2 border-primary/45" />
      <span aria-hidden="true" className="pointer-events-none absolute top-[4vmin] right-[4vmin] size-[3.5vmin] border-t-2 border-r-2 border-primary/45" />
      <span aria-hidden="true" className="pointer-events-none absolute bottom-[4vmin] left-[4vmin] size-[3.5vmin] border-b-2 border-l-2 border-primary/45" />
      <span aria-hidden="true" className="pointer-events-none absolute bottom-[4vmin] right-[4vmin] size-[3.5vmin] border-b-2 border-r-2 border-primary/45" />

      {/* Center calibration card */}
      <div className="relative flex flex-col items-center gap-[1.8vmin] rounded-[12px] border-[1.5px] border-primary/35 bg-surface/92 px-[7vmin] py-[4.5vmin] backdrop-blur-sm">
        <p className="font-mono text-[clamp(11px,1.4vmin,18px)] font-medium uppercase tracking-[0.14em] text-primary">
          CHROMADECK · MONITOR {number}
          {total !== null && total !== undefined && total > 1 && ` OF ${total}`}
        </p>

        <span
          className="font-display text-[clamp(96px,20vmin,320px)] font-bold leading-[0.95] tracking-[-0.04em] text-primary select-none"
          aria-label={`Monitor ${number}`}
        >
          {number}
        </span>

        {name && (
          <p className="max-w-[min(80vw,48ch)] break-words text-center font-display text-[clamp(20px,3vmin,44px)] font-semibold tracking-[-0.015em] text-foreground">
            {name}
          </p>
        )}

        {chain && (
          <div className="flex flex-col items-center gap-0.5 rounded-[8px] border border-border bg-background px-4 py-2.5 text-center font-mono">
            <span className="text-[clamp(9px,1vmin,12px)] uppercase tracking-[0.08em] text-subtle-fg">
              Monitor identity chain
            </span>
            <span className="max-w-[min(78vw,72ch)] break-all text-[clamp(10px,1.2vmin,15px)] text-muted-foreground">
              {chain.includes("EDID=none") ? "EDID not available" : chain}
            </span>
          </div>
        )}
      </div>
    </div>
  );
}
