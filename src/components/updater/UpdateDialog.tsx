"use client";

import { useCallback } from "react";
import { AlertTriangle, ArrowDownToLine, Check } from "lucide-react";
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

/** Auto-updater dialog aligned to the standard ChromaDeck modal scale. */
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
  const formattedVersion = version ? `v${version.replace(/^v/i, "")}` : null;
  const notes = update?.notes ?? null;
  const date = update?.date ?? null;
  const metaLine = [formattedVersion, date].filter(Boolean).join(" · ");

  return (
    <Dialog
      open={open}
      onOpenChange={(isOpen) => {
        if (!isOpen && !busy) onClose();
      }}
    >
      <DialogContent
        data-slot="update-dialog"
        className="w-[min(92vw,520px)] max-w-[520px] sm:max-w-[520px]"
        showCloseButton={!busy}
      >
        <div className="flex items-start gap-3.5 pr-10">
          <div
            className={
              kind === "error"
                ? "danger-icon-enter inline-flex size-10 shrink-0 items-center justify-center rounded-[8px] border border-destructive-border bg-destructive-subtle text-destructive-text"
                : "inline-flex size-10 shrink-0 items-center justify-center rounded-[8px] border border-primary-border bg-primary-subtle text-primary"
            }
          >
            {kind === "error" ? (
              <AlertTriangle className="size-5" strokeWidth={1.7} />
            ) : kind === "up-to-date" ? (
              <Check className="size-5" strokeWidth={2} />
            ) : (
              <ArrowDownToLine className="size-5" strokeWidth={1.7} />
            )}
          </div>

          <div className="flex min-w-0 flex-col gap-1">
            <DialogTitle className="font-display text-[22px] font-semibold leading-tight tracking-[-0.02em] text-foreground">
              {kind === "up-to-date"
                ? "You\u2019re up to date"
                : kind === "error"
                  ? "Update failed"
                  : "Update available"}
            </DialogTitle>
            {metaLine && (
              <DialogDescription className="font-mono text-[12px] leading-snug text-muted-foreground">
                {metaLine}
              </DialogDescription>
            )}
          </div>
        </div>

        <div className="flex flex-col gap-3.5">
          {kind === "up-to-date" && (
            <p className="font-body text-[13.5px] leading-[1.55] text-muted-foreground">
              You&rsquo;re already running the latest version of ChromaDeck.
            </p>
          )}

          {kind === "error" && (
            <p
              role="alert"
              className="error-shake break-words rounded-[8px] border border-destructive-border bg-destructive-subtle/60 px-3.5 py-3 font-mono text-[12px] leading-[1.55] text-destructive-text"
            >
              {error}
            </p>
          )}

          {kind === "installing" && (
            <p
              role="status"
              className="rounded-[8px] border border-primary-border bg-primary-subtle px-3.5 py-3 font-body text-[13.5px] leading-[1.55] text-primary"
            >
              Installing update… ChromaDeck will close automatically when the installer starts.
            </p>
          )}

          {notes && kind !== "up-to-date" && (
            <div className="flex flex-col gap-1.5">
              <span className="font-mono text-[11px] font-medium uppercase tracking-[0.06em] text-subtle-fg">
                Release notes
              </span>
              <div className="max-h-[280px] overflow-y-auto whitespace-pre-line rounded-[8px] border border-border bg-background px-4 py-3 font-body text-[13.5px] leading-[1.6] text-foreground/90">
                {notes}
              </div>
            </div>
          )}

          {kind === "downloading" && (
            <div className="flex flex-col gap-2 rounded-[8px] border border-border bg-background px-3.5 py-3">
              <div className="flex items-center justify-between text-[13px]">
                <span className="font-body font-medium text-foreground">Downloading update…</span>
                <span className="font-mono text-[12.5px] font-semibold tabular-nums text-primary">
                  {progress != null ? `${progress}%` : "…"}
                </span>
              </div>
              <div className="h-[8px] w-full overflow-hidden rounded-full bg-surface-hover">
                <div
                  className="h-full rounded-full bg-primary transition-[width] duration-150"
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
              {kind === "downloading" ? "Downloading…" : "Installing…"}
            </Button>
          ) : kind === "up-to-date" ? (
            <Button size="sm" onClick={onClose}>
              Close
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
