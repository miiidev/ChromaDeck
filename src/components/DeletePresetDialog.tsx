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
import { ArrowRightGlyph } from "@/components/ui/icons";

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

/** Delete preset confirmation dialog — Figma `04 · DeletePresetDialog` (400px). */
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
  const tag = /^#[0-9a-fA-F]{6}$/.test(preset.color_tag ?? "")
    ? (preset.color_tag as string)
    : "#5eead4";
  const eyebrow = [
    category ? category.toUpperCase() : "PRESET",
    preset.icc_hash ? "ICC ATTACHED" : null,
  ]
    .filter(Boolean)
    .join(" · ");
  const status = [
    pinnedTo ? `Pinned to ${pinnedTo}` : "Not pinned",
    inUse ? "In use" : null,
    preset.shortcut ? `Shortcut ${preset.shortcut}` : null,
  ]
    .filter(Boolean)
    .join(" · ");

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
        <div className="inline-flex size-11 items-center justify-center rounded-[10px] border border-destructive-border bg-destructive-subtle text-destructive-text">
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

        <div
          className="flex min-w-0 flex-col gap-1.5 rounded-[9px] border bg-surface px-4 py-3"
          style={{ borderColor: `color-mix(in srgb, ${tag} 45%, transparent)` }}
        >
          <span
            className="mono truncate text-[10.5px] tracking-[0.06em] uppercase"
            style={{ color: tag }}
          >
            {eyebrow}
          </span>
          <p className="truncate font-display text-[14.5px] font-semibold text-foreground" title={preset.name}>
            {preset.name}
          </p>
          <p className="truncate font-mono text-[11.5px] text-subtle-fg">{status}</p>
        </div>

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
            <span>{deleting ? "Deleting…" : "Delete preset"}</span>
            <ArrowRightGlyph className="size-[13px]" />
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
