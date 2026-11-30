import { createPortal } from "react-dom";
import { Undo2, X } from "lucide-react";
import { useDragAndDrop } from "./DragAndDropContext";

/**
 * Undo toast — shown above the Telemetry Strip after a drag-apply.
 * Pauses auto-dismiss on hover/focus (Postel + Fitts forgiveness) and
 * supports Ctrl+Z (Jakob's Law).
 */
export default function UndoToast() {
  const { undo, undoNow, dismissUndo, pauseUndo, resumeUndo } = useDragAndDrop();
  if (!undo || typeof document === "undefined") return null;

  return createPortal(
    <div
      key={undo.id}
      role="status"
      aria-live="polite"
      data-slot="undo-toast"
      onClick={dismissUndo}
      onMouseEnter={pauseUndo}
      onMouseLeave={resumeUndo}
      onFocus={pauseUndo}
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
          resumeUndo();
        }
      }}
      className="undo-toast-enter fixed bottom-16 left-1/2 z-[90] flex -translate-x-1/2 cursor-pointer items-center gap-3 overflow-hidden rounded-[9px] border border-border-hover bg-surface-raised px-4 py-2.5 shadow-[0_12px_32px_rgba(0,0,0,0.55)]"
    >
      <span className="mono max-w-[340px] truncate text-[12px] text-foreground">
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
        title="Undo apply (Ctrl+Z)"
        className="btn-3d relative inline-flex min-h-[30px] shrink-0 items-center gap-1.5 rounded-[6px] border border-primary-border bg-primary-subtle px-3 py-1 font-mono text-[11.5px] font-medium text-primary transition-[border-color,background-color,transform] duration-[140ms] ease-[var(--ease-out)] after:absolute after:-inset-1 after:content-[''] hover:border-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        <Undo2 className="icon-wind-ccw size-3.5 stroke-[1.8]" />
        <span>Undo</span>
        <kbd className="ml-0.5 rounded-[3px] bg-primary/15 px-1 py-0.5 text-[9.5px] leading-none text-primary/85">
          Ctrl+Z
        </kbd>
      </button>
      <button
        type="button"
        aria-label="Dismiss undo"
        onClick={(e) => {
          e.stopPropagation();
          dismissUndo();
        }}
        className="relative inline-flex size-7 shrink-0 items-center justify-center rounded-[6px] text-muted-foreground transition-[background-color,color,transform] duration-[140ms] ease-[var(--ease-out)] after:absolute after:-inset-1 after:content-[''] hover:bg-surface-hover hover:text-foreground active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        <X className="size-3.5 stroke-[1.7]" />
      </button>
      {/* Visual time-remaining indicator — pauses automatically on hover/focus */}
      <span
        aria-hidden="true"
        className="undo-progress pointer-events-none absolute right-0 bottom-0 left-0 h-[2px] bg-primary/70"
      />
    </div>,
    document.body,
  );
}
