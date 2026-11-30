"use client";

import { useCallback } from "react";
import { ArrowDownToLine } from "lucide-react";

interface Props {
  checking: boolean;
  onCheck: () => void;
}

/** Compact Top Instrument Bar button that triggers a manual update check. */
export default function UpdateCheckButton({ checking, onCheck }: Props) {
  const handleClick = useCallback(() => {
    onCheck();
  }, [onCheck]);

  return (
    <button
      type="button"
      data-slot="button"
      disabled={checking}
      onClick={handleClick}
      aria-label={checking ? "Checking for updates" : "Check for updates"}
      title={checking ? "Checking for updates…" : "Check for updates"}
      className="btn-3d inline-flex h-[36px] shrink-0 items-center justify-center gap-2 rounded-[8px] border border-border bg-surface px-3.5 font-mono text-[12px] text-muted-foreground whitespace-nowrap hover:border-white/22 hover:bg-surface-hover hover:text-foreground focus-visible:text-foreground focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring disabled:pointer-events-none disabled:opacity-50"
    >
      {checking ? (
        <>
          <span className="size-3.5 shrink-0 animate-spin rounded-full border-[1.5px] border-border-hover border-t-primary" />
          <span className="btn-label">Checking…</span>
        </>
      ) : (
        <>
          <ArrowDownToLine className="icon-nudge-down size-3.5 shrink-0" strokeWidth={1.7} aria-hidden="true" />
          <span className="hidden btn-label min-[1020px]:inline">Updates</span>
        </>
      )}
    </button>
  );
}
