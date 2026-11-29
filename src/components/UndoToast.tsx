import { createPortal } from "react-dom";
import { Undo2, X } from "lucide-react";
import { useDragAndDrop } from "./DragAndDropContext";

/**
 * Undo toast — shown above the 36px Telemetry Strip after a drag-apply.
 */
export default function UndoToast() {
  const { undo, undoNow, dismissUndo } = useDragAndDrop();
  if (!undo || typeof document === "undefined") return null;

  return createPortal(
    <div
      role="status"
      aria-live="polite"
      data-slot="undo-toast"
      onClick={dismissUndo}
      className="undo-toast-enter fixed bottom-16 left-1/2 z-[90] flex -translate-x-1/2 cursor-pointer items-center gap-3.5 rounded-[9px] border border-border-hover bg-surface-raised px-4 py-2.5 shadow-[0_12px_32px_rgba(0,0,0,0.55)]"
    >
      <span className="mono max-w-[360px] truncate text-[12px] text-foreground">
        Applied {undo.presetName} to {undo.targetLabel}
      </span>
      <span className="h-4 w-px shrink-0 bg-border-hover" aria-hidden="true" />
      <button
        type="button"
        data-slot="button"
        onClick={(e) => {
          e.stopPropagation();
          void undoNow();
        }}
        className="inline-flex shrink-0 items-center gap-1.5 rounded-[6px] border border-primary-border bg-primary-subtle px-2.5 py-1 font-mono text-[11.5px] font-medium text-primary transition-colors hover:border-primary"
      >
        <Undo2 className="size-3.5 stroke-[1.7]" />
        <span>Undo</span>
      </button>
      <button
        type="button"
        aria-label="Dismiss undo"
        onClick={(e) => {
          e.stopPropagation();
          dismissUndo();
        }}
        className="inline-flex size-6 shrink-0 items-center justify-center rounded-[6px] text-muted-foreground transition-colors hover:bg-surface-hover hover:text-foreground"
      >
        <X className="size-3.5 stroke-[1.7]" />
      </button>
    </div>,
    document.body,
  );
}
