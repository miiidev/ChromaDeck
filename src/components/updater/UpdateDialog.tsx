"use client";

import { useCallback } from "react";
import { Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogTitle,
} from "@/components/ui/dialog";
import type { UpdateInfo } from "@/lib/tauri";

type DialogKind = "available" | "downloading" | "installing" | "error" | "up-to-date";

interface Props {
  open: boolean;
  onClose: () => void;
  onDownloadAndInstall: () => void;
  onRetry: () => void;
  error: string | null;
  onRemindMeLater: () => void;
  update: UpdateInfo | null;
  kind: DialogKind;
  progress: number | null;
}

/** Auto-updater dialog — Figma `04 · UpdateDialog` (400px). */
export default function UpdateDialog({
  open,
  onClose,
  onDownloadAndInstall,
  onRetry,
  error,
  onRemindMeLater,
  update,
  kind,
  progress,
}: Props) {
  const handleDownloadAndInstall = useCallback(() => {
    onDownloadAndInstall();
  }, [onDownloadAndInstall]);

  const busy = kind === "downloading" || kind === "installing";
  const version = update?.version ?? "";
  const notes = update?.notes ?? null;
  const date = update?.date ?? null;
  const metaLine = [version ? `v${version.replace(/^v/i, "")}` : null, date]
    .filter(Boolean)
    .join(" · ");

  return (
    <Dialog
      open={open}
      onOpenChange={(isOpen) => {
        if (!isOpen && !busy) onClose();
      }}
    >
      <DialogContent className="sm:max-w-[440px]" showCloseButton={!busy}>
        <div
          className={
            kind === "error"
              ? "inline-flex size-11 items-center justify-center rounded-[10px] border border-destructive-border bg-destructive-subtle text-destructive-text"
              : "inline-flex size-11 items-center justify-center rounded-[10px] border border-primary-border bg-primary-subtle text-primary"
          }
        >
          <Sparkles className="size-5" strokeWidth={1.6} />
        </div>

        <div className="flex flex-col gap-1.5">
          <DialogTitle className="font-display text-[22px] font-semibold leading-tight tracking-[-0.02em] text-foreground">
            {kind === "up-to-date"
              ? "You\u2019re up to date"
              : kind === "error"
                ? "Update failed"
                : "Update available"}
          </DialogTitle>
          {metaLine && (
            <DialogDescription className="font-mono text-[12px] text-subtle-fg">
              {metaLine}
            </DialogDescription>
          )}
        </div>

        <div className="flex flex-col gap-3">
          {kind === "error" && (
            <p
              role="alert"
              className="rounded-[8px] border border-destructive-border bg-background px-3.5 py-2.5 font-mono text-[12px] text-destructive-text"
            >
              {error}
            </p>
          )}

          {kind === "installing" && (
            <p
              role="status"
              className="rounded-[8px] border border-primary-border bg-primary-subtle px-3.5 py-2.5 font-mono text-[12px] text-primary"
            >
              Installing update… The app will close when the installer starts.
            </p>
          )}

          {notes && kind !== "up-to-date" && (
            <div className="mono whitespace-pre-line rounded-[8px] border border-border bg-background px-3.5 py-3 text-[12px] leading-[1.65] text-muted-foreground">
              {notes}
            </div>
          )}

          {kind === "downloading" && (
            <div className="flex flex-col gap-2">
              <div className="flex items-center justify-between font-mono text-[12px]">
                <span className="text-muted-foreground">Downloading</span>
                <span className="font-semibold text-primary">
                  {progress != null ? `${progress}%` : "…"}
                </span>
              </div>
              <div className="h-[7px] w-full overflow-hidden rounded-full bg-background">
                <div
                  className="h-full bg-primary transition-[width] duration-150"
                  style={{ width: progress != null ? `${progress}%` : "0%" }}
                />
              </div>
            </div>
          )}
        </div>

        <DialogFooter className="border-t-0 pt-1">
          {busy ? (
            <Button
              variant="outline"
              size="sm"
              onClick={onClose}
              disabled
              className="cursor-not-allowed border-border-hover bg-surface opacity-60"
            >
              Installing…
            </Button>
          ) : kind === "up-to-date" ? (
            <Button size="sm" onClick={onClose}>
              OK
            </Button>
          ) : kind === "error" ? (
            <>
              <Button variant="outline" size="sm" onClick={onClose}>
                Close
              </Button>
              <Button size="sm" onClick={onRetry}>
                Check again
              </Button>
            </>
          ) : (
            <>
              <Button variant="outline" size="sm" onClick={onRemindMeLater}>
                Remind me later
              </Button>
              <Button size="sm" onClick={handleDownloadAndInstall}>
                Download &amp; install
              </Button>
            </>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
