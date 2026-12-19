import { useEffect, useMemo, useRef, useState } from "react";
import type { Monitor, Preset } from "../lib/types";
import {
  getDisplayCapabilities,
  identifyMonitors,
  pinPreset,
  probeMonitor,
  resetAllMonitors,
  resetMonitor,
  setMonitorName,
  unpinMonitor,
} from "../lib/tauri";
import { resetAllSummary } from "../lib/resetAllSummary";
import { valueFor } from "../lib/edidKey";
import { splitCategory } from "../lib/presetCard";
import {
  computePresetSpectrum,
  HDR_PAUSED_SPECTRUM,
  NEUTRAL_SPECTRUM,
  OFFLINE_SPECTRUM,
} from "../lib/spectrum";
import { connectedEdidSignature } from "../lib/connectedSignature";
import { useScrollFade } from "../lib/useScrollFade";
import { PresetTag } from "@/components/ui/preset-tag";
import { Input } from "@/components/ui/input";
import { IdentifyGlyph, ProbeGlyph, ResetGlyph } from "@/components/ui/icons";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogTitle,
} from "@/components/ui/dialog";
import { Checkbox, CheckboxIndicator } from "@/components/ui/checkbox";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { AlertTriangle, Check, ChevronDown, Lock, LockOpen, MoreHorizontal, Pencil } from "lucide-react";
import { useDragAndDrop, useDragSource } from "./DragAndDropContext";
import { cn } from "cn";

const HEX_TAG = /^#[0-9a-fA-F]{6}$/;

function validTag(raw: string | null | undefined): string | null {
  return raw && HEX_TAG.test(raw) ? raw : null;
}

/** Compact inline monitor rename — revealed on card hover/focus. */
function MonitorNameEditor({
  monitor,
  onRefreshParent,
}: {
  monitor: Monitor;
  onRefreshParent: () => void;
}) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(monitor.alias);
  const [saving, setSaving] = useState(false);
  const displayName =
    monitor.alias || monitor.model || monitor.device_name || monitor.edid_id.slice(0, 16);

  const save = async () => {
    setSaving(true);
    try {
      await setMonitorName(monitor.edid_id, draft);
      setEditing(false);
      onRefreshParent();
    } finally {
      setSaving(false);
    }
  };

  if (editing) {
    return (
      <span className="flex min-w-0 items-center gap-1">
        <Input
          type="text"
          value={draft}
          autoFocus
          maxLength={64}
          placeholder={monitor.model}
          aria-label="Monitor name"
          onChange={(e) => setDraft((e.target as HTMLInputElement).value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") void save();
            else if (e.key === "Escape") setEditing(false);
          }}
          disabled={saving}
          className="h-6 min-w-0 flex-1 rounded-[4px] px-1.5 text-[12px]"
        />
        <button
          type="button"
          onClick={() => void save()}
          disabled={saving}
          className="inline-flex min-h-[28px] shrink-0 items-center rounded-[5px] border border-primary-border bg-primary-subtle px-2.5 font-mono text-[11px] font-medium text-primary transition-[opacity,transform] duration-[120ms] ease-[var(--ease-out)] hover:opacity-90 active:duration-0 active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          {saving ? "…" : "Save"}
        </button>
        <button
          type="button"
          onClick={() => setEditing(false)}
          disabled={saving}
          className="inline-flex min-h-[28px] shrink-0 items-center rounded-[5px] px-2 font-mono text-[11px] text-muted-foreground transition-[color,background-color,transform] duration-[120ms] ease-[var(--ease-out)] hover:bg-surface-hover hover:text-foreground active:duration-0 active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          Cancel
        </button>
      </span>
    );
  }

  return (
    <span className="inline-flex min-w-0 items-center gap-1">
      <span
        className={cn(
          "truncate font-display text-[15px] font-semibold leading-snug",
          monitor.connected ? "text-foreground" : "text-subtle-fg",
        )}
      >
        {displayName}
      </span>
      <button
        type="button"
        onClick={() => {
          setDraft(monitor.alias);
          setEditing(true);
        }}
        title="Rename monitor"
        aria-label={`Rename monitor ${displayName}`}
        className="relative shrink-0 rounded-[5px] p-1.5 text-muted-foreground opacity-0 transition-[opacity,color,background-color,transform] duration-[140ms] ease-[var(--ease-out)] after:absolute after:-inset-1.5 after:content-[''] hover:bg-surface-hover hover:text-foreground active:duration-0 active:scale-95 focus-visible:opacity-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring group-hover/pad:opacity-100"
      >
        <Pencil className="size-3.5" strokeWidth={1.7} />
      </button>
    </span>
  );
}

/** Hardware Monitor Bay card for the left 344px Calibration Rack. */
function MonitorBayCard({
  monitor,
  backendLabel,
  pinnedPreset,
  appliedMap,
  autoMap,
  setAppliedMap,
  pins,
  presets,
  onRefresh,
  onPinChange,
  onEditPreset,
  index,
}: {
  monitor: Monitor;
  backendLabel?: string;
  pinnedPreset: Preset | null;
  appliedMap: Record<string, string>;
  autoMap: Record<string, string>;
  setAppliedMap: React.Dispatch<React.SetStateAction<Record<string, string>>>;
  pins: Record<string, string>;
  presets: Preset[];
  onRefresh: () => void;
  onPinChange: () => void;
  onEditPreset: (preset: Preset) => void;
  index: number;
}) {
  const { target, isDragging, draggingPreset, applyStatus } = useDragAndDrop();
  const { beginDrag, draggingPresetId } = useDragSource();
  const [dragOrigin, setDragOrigin] = useState(false);
  const [lockError, setLockError] = useState<string | null>(null);
  const [lockBusy, setLockBusy] = useState(false);
  const [detailsOpen, setDetailsOpen] = useState(false);
  const detailsRef = useRef<HTMLDivElement>(null);
  const [resetting, setResetting] = useState(false);
  const [resetDone, setResetDone] = useState(false);
  const [probing, setProbing] = useState(false);
  const [readout, setReadout] = useState<{ text: string; isError?: boolean } | null>(null);
  const readoutTimer = useRef<number | null>(null);
  const confirmTimersRef = useRef<number[]>([]);
  const pendingDrag = useRef<{ pointerId: number; x: number; y: number; rect: DOMRect } | null>(null);
  const detachPending = useRef<(() => void) | null>(null);
  const [sweepKey, setSweepKey] = useState(0);

  useEffect(() => {
    if (!detailsOpen) return;
    const onPointerDown = (e: PointerEvent) => {
      if (detailsRef.current && !detailsRef.current.contains(e.target as Node)) {
        setDetailsOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setDetailsOpen(false);
    };
    window.addEventListener("pointerdown", onPointerDown);
    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.removeEventListener("pointerdown", onPointerDown);
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [detailsOpen]);

  useEffect(
    () => () => {
      detachPending.current?.();
      if (readoutTimer.current !== null) window.clearTimeout(readoutTimer.current);
      for (const id of confirmTimersRef.current) window.clearTimeout(id);
    },
    [],
  );

  const flashBayConfirm = (setter: (v: boolean) => void) => {
    setter(true);
    const id = window.setTimeout(() => setter(false), 1250);
    confirmTimersRef.current.push(id);
  };

  useEffect(() => {
    if (draggingPresetId === null) setDragOrigin(false);
  }, [draggingPresetId]);

  const showReadout = (text: string, isError = false, ms = 6000) => {
    if (readoutTimer.current !== null) window.clearTimeout(readoutTimer.current);
    setReadout({ text, isError });
    readoutTimer.current = window.setTimeout(() => {
      setReadout(null);
      readoutTimer.current = null;
    }, ms);
  };

  const isPinned = !!pinnedPreset;
  const connected = monitor.connected;
  const isHdr = connected && Boolean(monitor.hdr_active);
  const isAcm = connected && !isHdr && Boolean(monitor.acm_active);

  const appliedPresetId = valueFor(appliedMap, monitor.edid_id);
  const appliedPreset = appliedPresetId
    ? presets.find((p) => p.id === appliedPresetId) ?? null
    : null;
  const autoPresetId = valueFor(autoMap, monitor.edid_id);
  const autoPreset = autoPresetId
    ? presets.find((p) => p.id === autoPresetId) ?? null
    : null;
  const isAuto = !pinnedPreset && autoPreset !== null;
  const slotPreset = isPinned
    ? pinnedPreset
    : autoPreset ?? appliedPreset ?? pinnedPreset;
  const status = applyStatus[monitor.edid_id];
  const statusPhase = status?.phase;

  useEffect(() => {
    if (statusPhase === "applied") setSweepKey((k) => k + 1);
  }, [statusPhase]);

  const slotTitle = slotPreset
    ? splitCategory(slotPreset.name)
    : status
      ? splitCategory(status.presetName)
      : null;
  const draggedTitle = draggingPreset ? splitCategory(draggingPreset.name) : null;
  const slotTag = validTag(slotPreset?.color_tag);
  const draggedTag = validTag(draggingPreset?.color_tag);

  /* ── Drop states ─────────────────────────────────────────────────── */
  const isDropHover =
    target?.kind === "monitor" && target.edid === monitor.edid_id;
  const isOfflineHover = isDropHover && !connected;
  const samePresetApplied =
    isDragging &&
    draggingPreset !== null &&
    valueFor(appliedMap, monitor.edid_id) === draggingPreset.id;
  const showValidDrop = isDropHover && connected && !samePresetApplied;

  const activeAccent = showValidDrop
    ? draggedTag ?? "#5eead4"
    : slotPreset
      ? slotTag ?? "#5eead4"
      : null;

  /* ── Spectrum strip colors ───────────────────────────────────────── */
  const spectrumColors = useMemo(() => {
    if (isHdr) return [...HDR_PAUSED_SPECTRUM];
    if (!connected) return [...OFFLINE_SPECTRUM];
    if (showValidDrop && draggingPreset) return computePresetSpectrum(draggingPreset);
    if (slotPreset) return computePresetSpectrum(slotPreset);
    return [...NEUTRAL_SPECTRUM];
  }, [isHdr, connected, showValidDrop, draggingPreset, slotPreset]);

  const handleSlotPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!slotPreset || !connected || isDragging || isHdr) return;
    if (status?.phase === "applying") return;
    if (e.button !== 0 || e.pointerType === "touch") return;
    const origin = e.target as HTMLElement;
    if (origin.closest("button, a, input, [data-no-drag]")) return;

    detachPending.current?.();
    const start = {
      pointerId: e.pointerId,
      x: e.clientX,
      y: e.clientY,
      rect: e.currentTarget.getBoundingClientRect(),
    };

    const cleanup = () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      window.removeEventListener("pointercancel", onUp);
      pendingDrag.current = null;
      detachPending.current = null;
    };

    const onMove = (ev: PointerEvent) => {
      if (ev.pointerId !== start.pointerId || !pendingDrag.current) return;
      if (Math.hypot(ev.clientX - start.x, ev.clientY - start.y) < 6) return;
      cleanup();
      setDragOrigin(true);
      beginDrag(slotPreset, start.rect, { x: ev.clientX, y: ev.clientY });
    };

    const onUp = () => cleanup();

    pendingDrag.current = start;
    detachPending.current = cleanup;
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    window.addEventListener("pointercancel", onUp);
  };

  const handleReset = async (clearIcc = false) => {
    setResetting(true);
    try {
      const result = await resetMonitor(monitor.edid_id, clearIcc);
      if (result.error) {
        showReadout(`Reset failed: ${result.error}`, true, 6000);
      } else {
        try {
          await unpinMonitor(monitor.edid_id);
        } catch {
          // best-effort
        }
        setAppliedMap((prev) => {
          const next = { ...prev };
          delete next[monitor.edid_id];
          return next;
        });
        flashBayConfirm(setResetDone);
        showReadout(clearIcc ? "Reset + ICC cleared" : "Reset to default", false, 3000);
      }
    } catch (err) {
      showReadout(`Reset failed: ${String(err)}`, true, 6000);
    } finally {
      onPinChange();
      setResetting(false);
    }
  };

  const handleProbe = async () => {
    setProbing(true);
    try {
      const p = await probeMonitor(monitor.edid_id);
      const vib =
        p.vibrance_supported && p.vibrance !== null && p.vibrance !== undefined
          ? `vib ${p.vibrance} hue ${p.hue ?? "?"}`
          : "vib n/a";
      const rampLabel = p.backend_id === "intel" || p.backend_id === "amd" ? "lut" : "ramp";
      const ramp =
        p.ramp_peak !== null && p.ramp_peak !== undefined
          ? `${rampLabel} ${p.ramp_peak.toFixed(2)}${p.ramp_identity ? " (identity)" : " !"}`
          : `${rampLabel} n/a`;
      showReadout(`Probe · ${p.backend_id ?? p.engine} · ${vib} · ${ramp}`, false, 8000);
    } catch (err) {
      showReadout(`Probe failed: ${String(err)}`, true, 6000);
    } finally {
      setProbing(false);
    }
  };

  const serialText = monitor.serial || monitor.edid_id;
  const subline = connected
    ? backendLabel
      ? `${serialText} · ${backendLabel.toUpperCase()}`
      : serialText
    : `${serialText} · DISCONNECTED`;

  const cardBorderStyle = showValidDrop
    ? {
        borderColor: activeAccent ?? "var(--color-primary)",
        backgroundColor: `color-mix(in srgb, ${activeAccent ?? "#5eead4"} 10%, var(--color-surface-raised))`,
        boxShadow: `inset 0 0 0 1px color-mix(in srgb, ${activeAccent ?? "#5eead4"} 50%, transparent)`,
      }
    : isHdr
      ? { borderColor: "rgba(239, 68, 68, 0.55)" }
      : connected && activeAccent
        ? { borderColor: `color-mix(in srgb, ${activeAccent} 55%, transparent)` }
        : undefined;

  const slotBorderStyle = showValidDrop
    ? {
        borderColor: `color-mix(in srgb, ${activeAccent ?? "#5eead4"} 40%, transparent)`,
        backgroundColor: `color-mix(in srgb, ${activeAccent ?? "#5eead4"} 8%, var(--color-background))`,
      }
    : isHdr
      ? {
          borderColor: "rgba(239, 68, 68, 0.3)",
          backgroundColor: "rgba(239, 68, 68, 0.06)",
        }
      : connected && slotPreset && activeAccent
        ? {
            borderColor: `color-mix(in srgb, ${activeAccent} 35%, transparent)`,
            backgroundColor: `color-mix(in srgb, ${activeAccent} 8%, var(--color-background))`,
          }
        : undefined;

  const badgeTone = showValidDrop
    ? {
        label: "DROP HERE",
        color: activeAccent ?? "#5eead4",
      }
    : !connected
      ? { label: "OFFLINE", color: "#858b94" }
      : isPinned
        ? { label: "LOCKED", color: "#fbbf24" }
        : isAuto
          ? { label: "AUTO", color: "#5eead4" }
          : appliedPreset
            ? { label: "ACTIVE", color: activeAccent ?? "#5eead4" }
            : { label: "DEFAULT", color: "#5eead4" };

  const displayName =
    monitor.alias || monitor.model || monitor.device_name || monitor.edid_id.slice(0, 16);

  const handleCardKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (e.target !== e.currentTarget) return;
    if (e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
    if (["ArrowUp", "ArrowDown", "Home", "End"].includes(e.key)) {
      const bay = e.currentTarget.closest('[data-slot="calibration-bay"]');
      if (!bay) return;
      const cards = Array.from(bay.querySelectorAll<HTMLElement>('[data-slot="monitor-screen"]'));
      const idx = cards.indexOf(e.currentTarget);
      if (idx === -1) return;
      let nextIdx = idx;
      if (e.key === "ArrowUp") nextIdx = Math.max(0, idx - 1);
      else if (e.key === "ArrowDown") nextIdx = Math.min(cards.length - 1, idx + 1);
      else if (e.key === "Home") nextIdx = 0;
      else if (e.key === "End") nextIdx = cards.length - 1;
      if (nextIdx !== idx) {
        e.preventDefault();
        cards[nextIdx].focus();
        cards[nextIdx].scrollIntoView({ block: "nearest" });
      }
    }
  };

  return (
    <div
      data-drop-monitor={monitor.edid_id}
      data-drop-enabled={connected && !isHdr ? "true" : "false"}
      data-drop-active={showValidDrop ? "true" : undefined}
      data-slot="monitor-screen"
      role="region"
      aria-label={`${displayName} — ${badgeTone.label}`}
      tabIndex={0}
      onKeyDown={handleCardKeyDown}
      className={cn(
        "group/pad monitor-card-enter relative flex shrink-0 flex-col gap-3 rounded-[8px] border bg-surface-raised p-4 outline-none transition-[border-color,background-color,box-shadow,opacity,transform] duration-[var(--motion-fast)] ease-[var(--ease-out)] focus-visible:ring-[3px] focus-visible:ring-ring",
        !connected && "border-dashed border-border-hover",
        connected && !activeAccent && !isHdr && "border-border-hover",
        isOfflineHover && "cursor-not-allowed border-destructive drop-shake",
        dragOrigin && "opacity-40",
      )}
      style={{
        "--stagger-ms": `${Math.min(index * 50, 150)}ms`,
        ...(activeAccent ? { "--tag": activeAccent } : {}),
        ...cardBorderStyle,
      } as React.CSSProperties & Record<string, string>}
    >
      {/* ── Identity row ─────────────────────────────────────────────── */}
      <div className="flex min-w-0 items-start justify-between gap-3">
        <div className="flex min-w-0 flex-1 flex-col gap-1.5">
          <MonitorNameEditor monitor={monitor} onRefreshParent={onRefresh} />
          <span
            className="truncate font-mono text-[11.5px] leading-tight text-subtle-fg"
            title={subline}
          >
            {subline}
          </span>
        </div>

        <div className="flex shrink-0 items-center gap-1.5">
          {isAcm && (
            <span
              data-slot="acm-badge"
              title="Windows 11 Auto Color Management (ACM) is active on this display"
              className="mono shrink-0 rounded-[5px] border border-white/14 bg-surface-hover px-2 py-[3px] text-[10.5px] font-medium leading-none tracking-[0.05em] uppercase text-muted-foreground"
            >
              ACM
            </span>
          )}
          {isHdr ? (
            <span
              data-slot="hdr-badge"
              title="HDR is active. Press Win+Alt+B to switch to SDR before applying presets"
              className="mono inline-flex shrink-0 items-center gap-1 rounded-[5px] border border-destructive/55 bg-destructive/16 px-2 py-[3px] text-[10.5px] font-medium leading-none tracking-[0.05em] uppercase text-destructive-text"
            >
              <AlertTriangle className="size-3 shrink-0" strokeWidth={2} />
              HDR
            </span>
          ) : (
            <span
              data-slot={isAuto ? "auto-badge" : "monitor-status-badge"}
              className="mono inline-flex shrink-0 items-center gap-1.5 rounded-[5px] border px-2 py-[3px] text-[10.5px] font-medium leading-none tracking-[0.05em] uppercase transition-[color,border-color,background-color] duration-[180ms] ease-[var(--ease-out)]"
              style={{
                color: badgeTone.color,
                borderColor: `color-mix(in srgb, ${badgeTone.color} 40%, transparent)`,
                backgroundColor: `color-mix(in srgb, ${badgeTone.color} 14%, transparent)`,
              }}
            >
              <span
                aria-hidden="true"
                className="size-[6px] shrink-0 rounded-full transition-[background-color] duration-[180ms] ease-[var(--ease-out)]"
                style={{ backgroundColor: badgeTone.color }}
              />
              {badgeTone.label}
            </span>
          )}
          <div ref={detailsRef} className="relative">
            <button
              type="button"
              aria-haspopup="menu"
              aria-expanded={detailsOpen}
              aria-label={`Details for ${displayName}`}
              title="Hardware details & advanced actions"
              onClick={() => setDetailsOpen((v) => !v)}
              className="inline-flex size-[26px] shrink-0 items-center justify-center rounded-[6px] border border-border bg-background text-muted-foreground transition-colors hover:border-border-hover hover:bg-surface-hover hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <MoreHorizontal className="size-3.5" strokeWidth={1.8} />
            </button>
            {detailsOpen && (
              <div
                role="menu"
                aria-label={`${displayName} details`}
                className="enter-slide-down absolute top-[calc(100%+6px)] right-0 z-40 flex w-[264px] flex-col gap-2 rounded-[9px] border border-border-hover bg-surface-raised p-2.5 shadow-[0_14px_32px_rgba(0,0,0,0.6)]"
              >
                <div className="flex flex-col gap-1 rounded-[6px] border border-border bg-background px-2.5 py-2 font-mono text-[10.5px]">
                  <div className="flex items-center justify-between gap-2">
                    <span className="truncate text-foreground">{displayName}</span>
                    {backendLabel && (
                      <span className="shrink-0 text-primary uppercase">{backendLabel}</span>
                    )}
                  </div>
                  <span className="truncate text-subtle-fg" title={serialText}>
                    ID: {serialText}
                  </span>
                </div>
                <button
                  type="button"
                  role="menuitem"
                  disabled={probing}
                  onClick={() => {
                    setDetailsOpen(false);
                    void handleProbe();
                  }}
                  className="flex w-full items-center justify-between rounded-[6px] px-2.5 py-1.5 text-left font-display text-[12.5px] font-medium text-foreground transition-colors hover:bg-surface-hover disabled:opacity-50"
                >
                  <span>{probing ? "Reading hardware…" : "Refresh hardware readout"}</span>
                  <ProbeGlyph className="size-3.5 text-muted-foreground" />
                </button>
                <button
                  type="button"
                  role="menuitem"
                  disabled={resetting}
                  onClick={() => {
                    setDetailsOpen(false);
                    void handleReset(true);
                  }}
                  className="flex w-full items-center justify-between rounded-[6px] px-2.5 py-1.5 text-left font-display text-[12.5px] font-medium text-destructive-text transition-colors hover:bg-destructive/10 disabled:opacity-50"
                >
                  <span>Reset &amp; clear ICC profile</span>
                  <ResetGlyph className="size-3.5" />
                </button>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* ── Inner Cartridge Slot ─────────────────────────────────────── */}
      <div
        onPointerDown={slotPreset && connected && !isHdr ? handleSlotPointerDown : undefined}
        title={
          slotPreset && connected && !isHdr
            ? `Drag ${slotPreset.name} onto another monitor to copy it`
            : undefined
        }
        className={cn(
          "relative flex flex-col gap-2.5 overflow-hidden rounded-[8px] border border-border bg-background px-3.5 py-3 transition-colors",
          slotPreset && connected && !isHdr && "cursor-grab active:cursor-grabbing",
        )}
        style={slotBorderStyle}
      >
        {/* 8-swatch live spectrum strip */}
        <div className="flex w-full gap-1" aria-hidden="true">
          {spectrumColors.map((hex, i) => (
            <span
              key={i}
              className="h-[7px] flex-1 rounded-[2px] transition-[background-color] duration-[200ms] ease-[var(--ease-out)]"
              style={{ backgroundColor: hex }}
            />
          ))}
        </div>

        {/* Fixed-height slot content region — prevents card height jump on drag-over */}
        <div className="flex min-h-[38px] min-w-0 items-center">
        {status?.phase === "applying" ? (
          <div className="flex min-w-0 items-center gap-2">
            <span
              aria-hidden="true"
              className="inline-block size-3.5 shrink-0 animate-spin rounded-full border border-primary-border border-t-primary"
            />
            <span className="truncate font-display text-[13px] font-medium text-primary">
              Applying {status.presetName}…
            </span>
          </div>
        ) : showValidDrop && draggedTitle ? (
          <div className="flex min-w-0 flex-1 items-center gap-2.5">
            <PresetTag
              color={draggedTag ?? undefined}
              shape={draggingPreset?.tag_shape}
              size="sm"
            />
            <div className="flex min-w-0 flex-1 flex-col gap-0.5">
              <span
                className="truncate font-display text-[13.5px] font-semibold leading-tight"
                style={{ color: activeAccent ?? "var(--color-primary)" }}
              >
                Release to apply {draggedTitle.title}
              </span>
              <span className="truncate font-mono text-[11px] leading-tight text-subtle-fg">
                {[draggedTitle.category, draggingPreset?.icc_hash ? "ICC profile" : null]
                  .filter(Boolean)
                  .join(" · ") || "Drop cartridge"}
              </span>
            </div>
          </div>
        ) : isHdr ? (
          <div className="flex flex-col gap-0.5">
            <span className="font-display text-[13.5px] font-semibold leading-tight text-destructive-text">
              HDR active: SDR presets paused
            </span>
            <span className="font-mono text-[11px] leading-tight text-subtle-fg">
              Press Win+Alt+B to switch to SDR
            </span>
          </div>
        ) : status?.phase === "error" && !slotTitle ? (
          <div className="flex min-w-0 flex-col gap-0.5" title={status.error}>
            <span className="font-display text-[13.5px] font-semibold leading-tight text-destructive-text">
              Apply failed
            </span>
            <span className="truncate font-mono text-[11px] leading-tight text-destructive-text/90">
              {status.error}
            </span>
          </div>
        ) : slotTitle ? (
          <div className="flex min-w-0 flex-1 items-center justify-between gap-2.5">
            <div className="flex min-w-0 items-center gap-2.5">
              <PresetTag color={slotTag ?? undefined} shape={slotPreset?.tag_shape} size="sm" />
              <div className="flex min-w-0 flex-col gap-0.5">
                <span className="truncate font-display text-[14px] font-semibold leading-tight text-foreground">
                  {slotTitle.title}
                </span>
                <span className="truncate font-mono text-[11px] leading-tight text-subtle-fg">
                  {[
                    slotTitle.category,
                    isPinned
                      ? "Locked · Automation paused"
                      : isAuto
                        ? "Auto-applied"
                        : "Manual · Active",
                  ]
                    .filter(Boolean)
                    .join(" · ")}
                </span>
              </div>
            </div>
            {status?.phase === "applied" && (
              <span className="pop-in shrink-0 rounded-[4px] border border-primary-border bg-primary-subtle px-2 py-[3px] font-mono text-[10px] font-medium uppercase tracking-[0.06em] text-primary">
                APPLIED
              </span>
            )}
          </div>
        ) : !connected ? (
          <span className="font-mono text-[12px] leading-snug text-subtle-fg">
            Display disconnected
          </span>
        ) : (
          <span className="font-mono text-[12px] leading-snug text-subtle-fg">
            {isDragging ? "Release to apply" : "Drop preset cartridge here"}
          </span>
        )}
        </div>

        {status?.phase === "error" && slotTitle && status.error && (
          <span
            className="truncate font-mono text-[11px] text-destructive-text"
            title={status.error}
          >
            {status.error}
          </span>
        )}
        {lockError && (
          <span role="alert" className="truncate font-mono text-[11px] text-destructive-text">
            {lockError}
          </span>
        )}
        {statusPhase === "applying" && (
          <span aria-hidden="true" className="applying-wash absolute inset-0" />
        )}
        {statusPhase === "applied" && (
          <span key={sweepKey} aria-hidden="true" className="apply-sweep absolute inset-0" />
        )}
      </div>

      {/* ── Optional inline Probe / Reset readout well ───────────────── */}
      {readout && (
        <div
          aria-live="polite"
          title={readout.text}
          className={cn(
            "transient-enter truncate rounded-[6px] bg-background px-2.5 py-1.5 font-mono text-[11px] leading-snug",
            readout.isError ? "text-destructive-text" : "text-muted-foreground",
          )}
        >
          {readout.text}
        </div>
      )}

      {/* ── Action Footer ────────────────────────────────────────────── */}
      <div className="flex items-center justify-between gap-2 pt-0.5">
        <div>
          {isHdr ? (
            <span className="font-mono text-[11px] text-destructive-text">Win+Alt+B</span>
          ) : valueFor(pins, monitor.edid_id) ? (
            <button
              type="button"
              disabled={lockBusy}
              title="Unlock monitor so Auto-apply and Schedules can switch it"
              aria-label={`Unlock ${displayName}`}
              onClick={async () => {
                if (lockBusy) return;
                setLockBusy(true);
                try {
                  setLockError(null);
                  await unpinMonitor(monitor.edid_id);
                  onPinChange();
                } catch (err) {
                  setLockError(`Unlock failed: ${String(err)}`);
                } finally {
                  setLockBusy(false);
                }
              }}
              className="inline-flex min-h-[30px] items-center gap-1.5 rounded-[7px] border border-warning-border bg-warning-subtle px-2.5 py-1 font-mono text-[11.5px] font-medium text-warning transition-[background-color,opacity,transform] duration-[140ms] ease-[var(--ease-out)] hover:opacity-90 active:duration-0 active:scale-[0.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50"
            >
              <Lock className="size-3.5 shrink-0" strokeWidth={1.8} />
              <span>Locked</span>
            </button>
          ) : slotPreset && connected ? (
            <button
              type="button"
              disabled={lockBusy}
              title="Lock this preset on the monitor (pauses Auto-apply & Schedules)"
              aria-label={`Lock ${slotPreset.name} on ${displayName}`}
              onClick={async () => {
                if (lockBusy) return;
                setLockBusy(true);
                try {
                  setLockError(null);
                  await pinPreset(monitor.edid_id, slotPreset.id);
                  onPinChange();
                } catch (err) {
                  setLockError(`Lock failed: ${String(err)}`);
                } finally {
                  setLockBusy(false);
                }
              }}
              className="inline-flex min-h-[30px] items-center gap-1.5 rounded-[7px] border border-border bg-background px-2.5 py-1 font-mono text-[11.5px] text-muted-foreground transition-[background-color,color,transform] duration-[140ms] ease-[var(--ease-out)] hover:border-border-hover hover:bg-surface-hover hover:text-foreground active:duration-0 active:scale-[0.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50"
            >
              <LockOpen className="size-3.5 shrink-0" strokeWidth={1.7} />
              <span>Lock</span>
            </button>
          ) : null}
        </div>

        <div
          className={cn(
            "flex items-center gap-1",
            !connected && "opacity-40 transition-opacity hover:opacity-100",
          )}
        >
          {slotPreset && (
            <button
              type="button"
              onClick={() => onEditPreset(slotPreset)}
              title={`Edit ${slotPreset.name}`}
              className="inline-flex min-h-[30px] items-center gap-1 rounded-[7px] px-2.5 py-1 font-mono text-[11.5px] text-muted-foreground transition-[background-color,color,transform] duration-[140ms] ease-[var(--ease-out)] hover:bg-surface-hover hover:text-foreground active:duration-0 active:scale-[0.97] focus-visible:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <span>Edit</span>
            </button>
          )}
          <button
            type="button"
            onClick={(e) => void handleReset(e.shiftKey)}
            disabled={resetting}
            title="Reset this monitor to default colours"
            className="inline-flex min-h-[30px] items-center gap-1.5 rounded-[7px] px-2.5 py-1 font-mono text-[11.5px] text-muted-foreground transition-[background-color,color,transform] duration-[140ms] ease-[var(--ease-out)] hover:bg-surface-hover hover:text-foreground active:duration-0 active:scale-[0.97] focus-visible:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50"
          >
            {resetDone ? (
              <Check className="icon-morph-in size-3.5 shrink-0 text-primary" strokeWidth={2.2} />
            ) : (
              <ResetGlyph className={cn("icon-wind-ccw size-3.5 shrink-0", resetting && "animate-spin")} />
            )}
            <span>{resetting ? "…" : "Reset"}</span>
          </button>
        </div>
      </div>
    </div>
  );
}

/** Confirm dialog for Reset all — Figma `04 · ResetAllDialog` (400px). */
function ResetAllConfirmDialog({
  onClosed,
  onConfirm,
  resetting,
}: {
  onClosed: () => void;
  onConfirm: (clearIcc: boolean) => Promise<boolean>;
  resetting: boolean;
}) {
  const [open, setOpen] = useState(true);
  const [clearIcc, setClearIcc] = useState(false);
  const requestClose = (force = false) => {
    if (resetting && !force) return;
    setOpen(false);
  };
  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next) requestClose();
      }}
      onOpenChangeComplete={(next) => {
        if (!next) onClosed();
      }}
    >
      <DialogContent className="sm:max-w-[440px]" showCloseButton={false}>
        <div className="danger-icon-enter inline-flex size-11 items-center justify-center rounded-[10px] border border-destructive-border bg-destructive-subtle text-destructive-text">
          <ResetGlyph className="size-5" />
        </div>

        <div className="flex flex-col gap-2">
          <DialogTitle className="font-display text-[22px] font-semibold leading-tight tracking-[-0.02em] text-foreground">
            Reset all monitors?
          </DialogTitle>
          <DialogDescription className="font-body text-[13.5px] leading-[1.55] text-muted-foreground">
            Restores every connected display to identity colors and unlocks all monitors. Locks stay cleared even if a screen fails to reset.
          </DialogDescription>
        </div>

        <label className="flex cursor-pointer items-center gap-3 rounded-[8px] border border-border-hover bg-surface px-3.5 py-3 select-none transition-colors hover:bg-surface-hover">
          <Checkbox
            checked={clearIcc}
            onCheckedChange={(checked) => setClearIcc(Boolean(checked))}
            disabled={resetting}
            aria-label="Also dissociate ChromaDeck ICC profiles"
          >
            <CheckboxIndicator />
          </Checkbox>
          <span className="font-mono text-[12px] leading-snug text-foreground">
            Also dissociate ChromaDeck ICC profiles
          </span>
        </label>

        <DialogFooter className="border-t-0 pt-1">
          <Button
            variant="outline"
            size="sm"
            type="button"
            onClick={() => requestClose()}
            disabled={resetting}
          >
            Cancel
          </Button>
          <Button
            variant="destructive"
            size="sm"
            type="button"
            onClick={() => {
              void (async () => {
                const done = await onConfirm(clearIcc);
                if (done) requestClose(true);
              })();
            }}
            disabled={resetting}
          >
            {resetting ? "Resetting…" : "Reset all"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** Reset-all header action button + confirmation modal + toast. */
function ResetAllButton({
  monitors,
  pins,
  setAppliedMap,
  onRefresh,
  onPinChange,
}: {
  monitors: Monitor[];
  pins: Record<string, string>;
  setAppliedMap: React.Dispatch<React.SetStateAction<Record<string, string>>>;
  onRefresh: () => void;
  onPinChange: () => void;
}) {
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [resetting, setResetting] = useState(false);
  const [toast, setToast] = useState<{ text: string; ok: boolean } | null>(null);
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const showToast = (text: string, ok: boolean) => {
    if (toastTimer.current) clearTimeout(toastTimer.current);
    setToast({ text, ok });
    toastTimer.current = setTimeout(() => {
      setToast(null);
      toastTimer.current = null;
    }, 6000);
  };

  const nothingToDo =
    !monitors.some((m) => m.connected) && Object.keys(pins).length === 0;

  useEffect(
    () => () => {
      if (toastTimer.current) clearTimeout(toastTimer.current);
    },
    [],
  );

  const handleConfirm = async (clearIcc: boolean): Promise<boolean> => {
    setResetting(true);
    try {
      const outcome = await resetAllMonitors(clearIcc);
      const failedIds = new Set(
        outcome.results.filter((r) => !!r.error).map((r) => r.edid_id),
      );
      setAppliedMap((prev) =>
        Object.fromEntries(Object.entries(prev).filter(([edid]) => failedIds.has(edid))),
      );
      showToast(resetAllSummary(outcome.results, outcome.pins_removed), true);
      return true;
    } catch (err) {
      showToast(`Reset all failed: ${String(err)}`, false);
      return false;
    } finally {
      onRefresh();
      onPinChange();
      setResetting(false);
    }
  };

  return (
    <>
      <button
        type="button"
        onClick={() => setConfirmOpen(true)}
        disabled={resetting || nothingToDo}
        title="Reset every connected screen to default colours and remove all pins"
        className="inline-flex min-h-[32px] shrink-0 items-center gap-1.5 whitespace-nowrap rounded-[7px] px-2.5 py-1.5 font-display text-[12.5px] font-medium text-muted-foreground transition-[background-color,color,transform] duration-[140ms] ease-[var(--ease-out)] hover:bg-surface-hover hover:text-foreground active:duration-0 active:scale-[0.97] focus-visible:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-45"
      >
        <ResetGlyph className="icon-wind-ccw size-3.5 shrink-0" />
        <span>Reset all</span>
      </button>
      {confirmOpen && (
        <ResetAllConfirmDialog
          onClosed={() => setConfirmOpen(false)}
          onConfirm={handleConfirm}
          resetting={resetting}
        />
      )}
      {toast && (
        <div
          key={toast.text}
          aria-live="polite"
          data-slot="undo-toast"
          className={cn(
            "undo-toast-enter fixed bottom-16 left-1/2 z-[90] flex -translate-x-1/2 items-center gap-3 rounded-[9px] border border-border-hover bg-surface-raised px-4 py-2.5 shadow-[0_12px_32px_rgba(0,0,0,0.5)]",
            toast.ok ? "text-foreground" : "text-destructive-text",
          )}
        >
          <span className="font-mono text-[12px] leading-snug">{toast.text}</span>
        </div>
      )}
    </>
  );
}

export default function MonitorSidebar({
  monitors,
  presets,
  loading = false,
  pins,
  appliedMap,
  autoMap,
  setAppliedMap,
  onRefresh,
  onPinChange,
  onEditPreset,
}: {
  monitors: Monitor[];
  presets: Preset[];
  loading?: boolean;
  pins: Record<string, string>;
  appliedMap: Record<string, string>;
  autoMap: Record<string, string>;
  setAppliedMap: React.Dispatch<React.SetStateAction<Record<string, string>>>;
  onRefresh: () => void;
  onPinChange: () => void;
  onEditPreset: (preset: Preset) => void;
}) {
  const [identifying, setIdentifying] = useState(false);
  const [backendLabels, setBackendLabels] = useState<Record<string, string>>({});
  const bayScrollRef = useRef<HTMLDivElement>(null);
  const { isDragging, target } = useDragAndDrop();

  useScrollFade(bayScrollRef, [monitors.length, loading, isDragging]);

  const connectedCount = monitors.filter((m) => m.connected).length;
  const connectedKey = connectedEdidSignature(monitors);
  const isAllHover = target?.kind === "all";
  const isPanelHover = target?.kind === "panel";

  // Resolve real GPU backend label per connected display once per topology change.
  useEffect(() => {
    let cancelled = false;
    const connected = monitors.filter((m) => m.connected);
    for (const m of connected) {
      if (backendLabels[m.edid_id]) continue;
      getDisplayCapabilities(m.edid_id)
        .then((caps) => {
          if (cancelled) return;
          if (caps.backend_label && caps.backend_id !== "preview") {
            setBackendLabels((prev) => ({ ...prev, [m.edid_id]: caps.backend_label }));
          }
        })
        .catch(() => {
          // non-critical subtitle enrichment
        });
    }
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [connectedKey]);

  const handleIdentify = async () => {
    setIdentifying(true);
    try {
      await identifyMonitors();
    } catch {
      // silent
    } finally {
      setIdentifying(false);
    }
  };

  return (
    <aside
      data-drop-panel="true"
      data-slot="calibration-bay"
      aria-label="Connected monitors"
      className="shell-enter relative flex min-h-0 min-w-0 flex-1 flex-col gap-5 p-6 min-[1440px]:gap-6 min-[1440px]:p-8"
      style={{ ["--shell-delay" as string]: "60ms" }}
    >
      {/* ── Fixed-height Bay Header (swaps in-place to Apply-to-all during drag — 0px shift) ── */}
      <div className="flex h-[36px] shrink-0 items-center">
        {isDragging ? (
          <div
            data-drop-all="true"
            aria-hidden="true"
            className={cn(
              "enter-fade flex h-full w-full select-none items-center justify-center gap-2 rounded-[8px] border px-3 font-mono text-[11.5px] transition-[background-color,border-color,color,box-shadow] duration-[160ms] ease-[var(--ease-out)]",
              connectedCount === 0
                ? "border-border bg-surface-raised text-muted-foreground"
                : isAllHover
                  ? "border-primary bg-primary-subtle text-primary shadow-[inset_0_0_0_1px_var(--color-primary-border)]"
                  : "border-primary-border bg-primary-subtle/70 text-primary",
            )}
          >
            <ChevronDown className="size-3.5 shrink-0" strokeWidth={1.8} />
            <span className="font-medium">Apply to all monitors</span>
            <span className="text-[11px] text-muted-foreground">
              {connectedCount} connected
            </span>
          </div>
        ) : (
          <div className="flex w-full items-center justify-between gap-2">
            {loading && monitors.length === 0 ? (
              <Skeleton className="h-4 w-28" />
            ) : (
              <span className="mono shrink-0 whitespace-nowrap text-[12px] font-semibold uppercase tracking-[0.08em] text-muted-foreground">
                MONITORS ({monitors.length})
              </span>
            )}
            <div className="flex shrink-0 items-center gap-2.5">
              <ResetAllButton
                monitors={monitors}
                pins={pins}
                setAppliedMap={setAppliedMap}
                onRefresh={onRefresh}
                onPinChange={onPinChange}
              />
              <button
                type="button"
                onClick={() => void handleIdentify()}
                disabled={identifying}
                title="Show monitor numbers on each display"
                className="inline-flex min-h-[32px] shrink-0 items-center gap-1.5 whitespace-nowrap rounded-[7px] px-2.5 py-1.5 font-display text-[12.5px] font-medium text-muted-foreground transition-[background-color,color,transform] duration-[140ms] ease-[var(--ease-out)] hover:bg-surface-hover hover:text-foreground active:duration-0 active:scale-[0.97] focus-visible:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-45"
              >
                <IdentifyGlyph className="size-3.5 shrink-0" />
                <span>{identifying ? "…" : "Identify"}</span>
              </button>
            </div>
          </div>
        )}
      </div>

      {/* ── Scrollable Calibration Bay Stack ─────────────────────────── */}
      <div className="relative min-h-0 flex-1">
        {isDragging && (
          <div
            aria-hidden="true"
            className={cn(
              "pointer-events-none absolute -inset-2 z-10 rounded-[14px] border border-dashed transition-colors",
              isPanelHover ? "border-primary-border" : "border-border",
            )}
          />
        )}
        <div
          ref={bayScrollRef}
          data-drag-scroll="true"
          className="scroll-fade-y -m-1.5 flex h-[calc(100%+0.75rem)] min-h-0 flex-col gap-5 overflow-y-auto overflow-x-clip p-1.5 pb-4 min-[1440px]:gap-6"
        >
          {loading && monitors.length === 0 ? (
            [0, 1].map((i) => (
              <div
                key={i}
                className="flex flex-col gap-2.5 rounded-[8px] border border-border bg-surface-raised p-3"
              >
                <Skeleton className="h-3.5 w-32" />
                <Skeleton className="h-14 w-full" />
                <Skeleton className="h-3 w-20" />
              </div>
            ))
          ) : monitors.length === 0 ? (
            <div className="rounded-[8px] border border-dashed border-border p-4">
              <span className="font-mono text-[10px] text-subtle-fg">
                No monitors detected
              </span>
            </div>
          ) : (
            monitors.map((m, index) => {
              const pinnedId = valueFor(pins, m.edid_id);
              const pinnedPreset = pinnedId
                ? presets.find((p) => p.id === pinnedId) ?? null
                : null;
              return (
                <MonitorBayCard
                  key={m.edid_id}
                  monitor={m}
                  backendLabel={backendLabels[m.edid_id]}
                  pinnedPreset={pinnedPreset}
                  appliedMap={appliedMap}
                  autoMap={autoMap}
                  setAppliedMap={setAppliedMap}
                  pins={pins}
                  presets={presets}
                  onRefresh={onRefresh}
                  onPinChange={onPinChange}
                  onEditPreset={onEditPreset}
                  index={index}
                />
              );
            })
          )}
        </div>
      </div>
    </aside>
  );
}
