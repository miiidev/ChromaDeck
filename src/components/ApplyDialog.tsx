import { useEffect, useState } from "react";
import type { ApplyResult, Monitor, Preset } from "../lib/types";
import { adjustmentLabel, summarizeApply } from "../lib/applyOutcomes";
import { connectedEdidSignature } from "../lib/connectedSignature";
import { applyPreset, getDisplayCapabilities, pinPreset, unpinMonitor } from "../lib/tauri";
import { valueFor } from "../lib/edidKey";
import { getRememberedTarget, rememberTarget } from "../lib/presetUsage";
import { Button } from "@/components/ui/button";
import { Checkbox, CheckboxIndicator } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { RadioGroup, RadioGroupIndicator, RadioGroupItem } from "@/components/ui/radio-group";
import { cn } from "cn";

interface Props {
  preset: Preset;
  monitors: Monitor[];
  pins: Record<string, string>;
  initialEdid?: string | null;
  onClose: () => void;
  onClosed?: () => void;
  onApplied: (info: { presetId: string; edid: string; edids?: string[] } | null) => void;
}

const lastTargetByPreset = new Map<string, string>();

type BackendState =
  | { status: "loading" }
  | { status: "ready"; label: string; unsupported: string[]; supportedCount: number }
  | { status: "error" };

export default function ApplyDialog({
  preset,
  monitors,
  pins,
  initialEdid,
  onClose,
  onClosed,
  onApplied,
}: Props) {
  const [open, setOpen] = useState(true);
  const [selectedEdid, setSelectedEdid] = useState<string>("");
  const [applyAll, setApplyAll] = useState(false);
  const [pinToggle, setPinToggle] = useState(false);
  const [applying, setApplying] = useState(false);
  const [lastResult, setLastResult] = useState<ApplyResult | null>(null);
  const [backends, setBackends] = useState<Record<string, BackendState>>({});

  const requestClose = (force = false) => {
    if (applying && !force) return;
    setOpen(false);
    onClose();
  };

  const connectedKey = connectedEdidSignature(monitors);

  useEffect(() => {
    let cancelled = false;
    const connected = monitors.filter((m) => m.connected);
    setBackends((prev) => {
      const next: Record<string, BackendState> = {};
      for (const m of connected) {
        next[m.edid_id] = prev[m.edid_id] ?? { status: "loading" };
      }
      return next;
    });
    for (const m of connected) {
      if (backends[m.edid_id]?.status === "ready") continue;
      getDisplayCapabilities(m.edid_id)
        .then((caps) => {
          if (cancelled) return;
          const unsupported = caps.adjustments
            .filter((a) => a.status === "unsupported")
            .map((a) => adjustmentLabel(a.adjustment));
          const supportedCount = caps.adjustments.filter(
            (a) => a.status !== "unsupported",
          ).length;
          setBackends((prev) => ({
            ...prev,
            [m.edid_id]: {
              status: "ready",
              label: caps.backend_label,
              unsupported,
              supportedCount,
            },
          }));
        })
        .catch(() => {
          if (cancelled) return;
          setBackends((prev) => ({ ...prev, [m.edid_id]: { status: "error" } }));
        });
    }
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [connectedKey]);

  useEffect(() => {
    if (selectedEdid) return;
    const explicitOk = initialEdid
      ? monitors.some((m) => m.edid_id === initialEdid && m.connected)
      : false;
    if (explicitOk && initialEdid) {
      setSelectedEdid(initialEdid);
      setPinToggle(valueFor(pins, initialEdid) === preset.id);
      return;
    }
    const remembered =
      lastTargetByPreset.get(preset.id) ?? getRememberedTarget(preset.id) ?? undefined;
    const rememberedOk = remembered
      ? monitors.some((m) => m.edid_id === remembered && m.connected)
      : false;
    const fallback = monitors.find((m) => m.connected);
    const target = rememberedOk && remembered ? remembered : fallback?.edid_id;
    if (target) {
      setSelectedEdid(target);
      setPinToggle(valueFor(pins, target) === preset.id);
    }
  }, [monitors, selectedEdid, preset.id, initialEdid, pins]);

  const handleApply = async () => {
    if (applying) return;
    const targets = applyAll
      ? monitors.filter((m) => m.connected)
      : monitors.filter((m) => m.edid_id === selectedEdid && m.connected);
    if (targets.length === 0) return;

    setApplying(true);
    setLastResult(null);

    let firstFailure: ApplyResult | null = null;
    let succeeded = 0;

    for (const target of targets) {
      try {
        const result = await applyPreset(preset.id, target.edid_id);
        if (result.error) {
          if (!firstFailure) firstFailure = result;
        } else {
          succeeded += 1;
          const wasPinned = valueFor(pins, target.edid_id) === preset.id;
          if (pinToggle && !wasPinned) {
            try {
              await pinPreset(target.edid_id, preset.id);
            } catch {
              /* best-effort */
            }
          } else if (!pinToggle && wasPinned) {
            try {
              await unpinMonitor(target.edid_id);
            } catch {
              /* best-effort */
            }
          }
        }
      } catch (err) {
        if (!firstFailure) {
          firstFailure = {
            icc_applied: false,
            gamma_applied: false,
            vibrance_applied: false,
            error: String(err),
          };
        }
      }
    }

    setApplying(false);

    if (succeeded === targets.length && targets.length > 0) {
      lastTargetByPreset.set(preset.id, targets[0].edid_id);
      rememberTarget(preset.id, targets[0].edid_id);
      onApplied({
        presetId: preset.id,
        edid: targets[0].edid_id,
        edids: targets.map((t) => t.edid_id),
      });
      requestClose(true);
      return;
    }

    setLastResult(firstFailure);
    onApplied(null);
  };

  const summary = lastResult ? summarizeApply(lastResult) : null;
  const selectedBackend = backends[selectedEdid];
  const selectedMonitor = monitors.find((m) => m.edid_id === selectedEdid);
  const connectedCount = monitors.filter((m) => m.connected).length;
  const canApply = applyAll ? connectedCount > 0 : Boolean(selectedEdid);

  const badgeStyles: Record<string, string> = {
    applied: "bg-primary/14 text-primary",
    skipped: "bg-muted-foreground/14 text-muted-foreground",
    failed: "bg-destructive-text/14 text-destructive-text",
  };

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
      <DialogContent
        className="sm:max-w-[560px]"
        onKeyDown={(e) => {
          // Jakob's Law: Enter immediately confirms apply when not focused on another control
          if (e.key !== "Enter" || e.defaultPrevented || !canApply || applying) return;
          const el = e.target as HTMLElement | null;
          if (el?.closest('button, [role="checkbox"], a, input, textarea, select')) return;
          e.preventDefault();
          void handleApply();
        }}
      >
        <DialogHeader className="gap-1.5">
          <DialogTitle
            className="truncate font-display text-[22px] font-semibold leading-tight tracking-[-0.02em] text-foreground"
            title={`Apply ${preset.name}`}
          >
            Apply {preset.name}
          </DialogTitle>
          <DialogDescription className="font-body text-[13px] text-muted-foreground">
            {applyAll
              ? `Applies to all ${connectedCount} connected display${connectedCount === 1 ? "" : "s"}.`
              : "Choose a target display."}
          </DialogDescription>
        </DialogHeader>

        {/* ── Monitor list ─────────────────────────────────────────── */}
        <RadioGroup
          value={selectedEdid}
          onValueChange={(v) => {
            if (applyAll) setApplyAll(false);
            setSelectedEdid(v);
            setPinToggle(valueFor(pins, v) === preset.id);
            setLastResult(null);
          }}
          className="flex flex-col gap-3"
        >
          {monitors.length === 0 && (
            <p className="font-mono text-[12px] text-destructive-text">No monitors detected.</p>
          )}
          {monitors.map((m) => {
            const isSelected = applyAll ? m.connected : m.edid_id === selectedEdid;
            const isPinnedHere = valueFor(pins, m.edid_id) === preset.id;
            const backend = backends[m.edid_id];
            const status = isPinnedHere ? "LOCKED" : m.connected ? "READY" : "OFFLINE";
            const serial = m.serial || m.edid_id;
            const subline = m.connected
              ? backend?.status === "ready"
                ? `${serial} · ${backend.label}`
                : serial
              : `${serial} · —`;
            return (
              <label
                key={m.edid_id}
                className={cn(
                  "flex cursor-pointer items-center gap-3.5 rounded-[8px] border px-4 py-3.5 select-none transition-colors",
                  !m.connected
                    ? "border-border bg-surface opacity-55"
                    : isSelected
                      ? "border-primary-border bg-primary-subtle"
                      : "border-border bg-surface hover:border-border-hover hover:bg-surface-hover",
                )}
              >
                <RadioGroupItem
                  value={m.edid_id}
                  disabled={!m.connected || applyAll}
                  onClick={() => {
                    if (m.connected) setLastResult(null);
                  }}
                >
                  <RadioGroupIndicator />
                </RadioGroupItem>
                <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                  <span className="truncate font-display text-[14.5px] font-semibold leading-snug text-foreground">
                    {m.alias || m.model || m.device_name}
                  </span>
                  <span className="truncate font-mono text-[11.5px] leading-tight text-subtle-fg">
                    {subline}
                  </span>
                </div>
                <span
                  className={cn(
                    "mono inline-flex shrink-0 items-center rounded-[5px] border px-2 py-[3px] text-[10.5px] font-medium leading-none uppercase",
                    status === "LOCKED"
                      ? "border-warning-border bg-warning-subtle text-warning"
                      : status === "READY"
                        ? "border-primary/35 bg-primary/14 text-primary"
                        : "border-subtle-fg/35 bg-subtle-fg/14 text-subtle-fg",
                  )}
                >
                  {status}
                </span>
              </label>
            );
          })}
        </RadioGroup>

        {/* ── Honest capability disclosure OR structured failure ledger ── */}
        {lastResult && summary ? (
          <div
            aria-live="polite"
            className="feedback-enter error-shake flex flex-col gap-2.5 rounded-[9px] border border-destructive-border bg-background p-3.5"
          >
            <span className="mono text-[12px] font-semibold text-destructive-text">
              {selectedMonitor
                ? `Partial apply on ${selectedMonitor.alias || selectedMonitor.model}${selectedBackend?.status === "ready" ? ` (${selectedBackend.label})` : ""}`
                : lastResult.error
                  ? `Apply failed: ${lastResult.error}`
                  : summary.headline}
            </span>
            {summary.rows.length > 0 ? (
              <ul className="flex flex-col gap-2">
                {summary.rows.map((row) => (
                  <li key={row.adjustment} className="mono flex items-baseline gap-2.5 leading-snug">
                    <span
                      className={cn(
                        "shrink-0 rounded-[4px] px-1.5 py-0.5 text-[10px] font-medium uppercase",
                        badgeStyles[row.status],
                      )}
                    >
                      {row.status}
                    </span>
                    <span className="shrink-0 text-[11.5px] font-medium text-foreground">
                      {row.label}
                    </span>
                    {row.reason && (
                      <span className="min-w-0 truncate text-[11px] text-subtle-fg" title={row.reason}>
                        {row.reason}
                      </span>
                    )}
                  </li>
                ))}
              </ul>
            ) : lastResult.error ? (
              <span className="mono text-[11.5px] text-destructive-text/90">
                {lastResult.error}
              </span>
            ) : null}
            {summary.verificationNote && (
              <span className="mono text-[11px] text-subtle-fg">
                {summary.verificationNote}
              </span>
            )}
          </div>
        ) : !applyAll && selectedBackend?.status === "ready" ? (
          <div className="rounded-[8px] border border-border bg-background px-3.5 py-2.5 font-mono text-[11.5px] leading-snug">
            {selectedBackend.unsupported.length > 0 ? (
              <span className="text-muted-foreground">
                Not supported on {selectedBackend.label}: {selectedBackend.unsupported.join(", ")}.
              </span>
            ) : (
              <span className="text-primary">
                All adjustments supported on {selectedBackend.label}.
              </span>
            )}
          </div>
        ) : applyAll ? (
          (() => {
            const allUnsupported = Array.from(
              new Set(
                monitors
                  .filter((m) => m.connected)
                  .flatMap((m) => {
                    const b = backends[m.edid_id];
                    return b?.status === "ready" ? b.unsupported : [];
                  }),
              ),
            );
            return allUnsupported.length > 0 ? (
              <div className="rounded-[9px] border border-border bg-background px-3.5 py-2.5 font-mono text-[11.5px] leading-snug text-muted-foreground">
                Not supported on some displays: {allUnsupported.join(", ")}.
              </div>
            ) : null;
          })()
        ) : null}

        {/* ── Apply to all / Pin checkboxes ────────────────────────── */}
        <div className="flex flex-wrap items-center gap-x-6 gap-y-2.5 pt-1">
          <label className="flex cursor-pointer items-center gap-2.5 select-none">
            <Checkbox
              checked={applyAll}
              onCheckedChange={(v) => {
                setApplyAll(Boolean(v));
                setLastResult(null);
              }}
            >
              <CheckboxIndicator />
            </Checkbox>
            <span className="font-display text-[13px] font-medium text-muted-foreground">
              Apply to all connected
            </span>
          </label>
          <label
            className="flex cursor-pointer items-center gap-2.5 select-none"
            title="Lock this preset on the display and pause Auto-apply and Schedules"
          >
            <Checkbox
              checked={pinToggle}
              onCheckedChange={(v) => {
                setPinToggle(Boolean(v));
                setLastResult(null);
              }}
            >
              <CheckboxIndicator />
            </Checkbox>
            <span className="font-display text-[13px] font-medium text-muted-foreground">
              Lock monitor after applying (pause automation)
            </span>
          </label>
        </div>

        {/* ── Actions ──────────────────────────────────────────────── */}
        <DialogFooter className="border-t-0 pt-1">
          <Button variant="outline" size="sm" onClick={() => requestClose()} disabled={applying}>
            Cancel
          </Button>
          <Button
            variant="default"
            size="sm"
            onClick={handleApply}
            disabled={!canApply || applying}
          >
              <span>
                {applying
                  ? "Applying…"
                  : lastResult
                    ? "Retry apply"
                    : applyAll
                      ? "Apply to all"
                      : "Apply preset"}
              </span>
            </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
