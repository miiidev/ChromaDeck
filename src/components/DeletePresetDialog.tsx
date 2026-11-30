import { useState } from "react";
import type { Preset } from "../lib/types";
import { splitCategory } from "../lib/presetCard";
import { Trash2 } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";

interface Props {
  preset: Preset;
  onClose: () => void;
  onClosed?: () => void;
  onConfirm: () => Promise<boolean> | boolean;
  pinnedTo?: string;
  inUse?: boolean;
  deleting?: boolean;
  error?: string;
}

/** Delete preset confirmation dialog. */
export default function DeletePresetDialog({
  preset,
  onClose,
  onClosed,
  onConfirm,
  pinnedTo,
  inUse,
  deleting,
  error,
}: Props) {
  const [open, setOpen] = useState(true);
  const requestClose = (force = false) => {
    if (deleting && !force) return;
    setOpen(false);
    onClose();
  };

  const { category, title } = splitCategory(preset.name);
  const details = [
    category ? `Category: ${category}` : null,
    preset.icc_hash ? "ICC profile attached" : null,
    pinnedTo ? `Pinned to ${pinnedTo}` : null,
    inUse ? "Currently applied" : null,
    preset.shortcut ? `Shortcut ${preset.shortcut}` : null,
  ].filter(Boolean);

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next) requestClose();
      }}
      onOpenChangeComplete={(next) => {
        if (!next) onClosed?.();
      }}
    >
      <DialogContent className="sm:max-w-[440px]" showCloseButton={false}>
        <div className="danger-icon-enter inline-flex size-10 items-center justify-center rounded-[8px] border border-destructive-border bg-destructive-subtle text-destructive-text">
          <Trash2 className="size-5" strokeWidth={1.6} />
        </div>

        <div className="flex min-w-0 flex-col gap-2">
          <DialogTitle
            className="truncate font-display text-[22px] font-semibold leading-tight tracking-[-0.02em] text-foreground"
            title={`Delete ${preset.name}?`}
          >
            Delete {title}?
          </DialogTitle>
          <DialogDescription className="font-body text-[13.5px] leading-[1.55] text-muted-foreground">
            This preset will be permanently removed. Displays keep their current curves until another preset is applied.
          </DialogDescription>
        </div>

        {details.length > 0 && (
          <p className="border-t border-border pt-3 font-mono text-[11.5px] leading-relaxed text-subtle-fg">
            {details.join(" · ")}
          </p>
        )}

        {error && (
          <p role="alert" className="truncate font-mono text-[11.5px] text-destructive-text" title={error}>
            {error}
          </p>
        )}

        <DialogFooter className="border-t-0 pt-1">
          <Button variant="outline" size="sm" type="button" onClick={() => requestClose()} disabled={deleting}>
            Cancel
          </Button>
          <Button
            variant="destructive"
            size="sm"
            type="button"
            onClick={() => {
              void (async () => {
                const deleted = await onConfirm();
                if (deleted) requestClose(true);
              })();
            }}
            disabled={deleting}
          >
            {deleting ? "Deleting…" : "Delete preset"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
