import { useEffect, useMemo, useRef, useState } from "react";
import type { Monitor, Preset, ScheduleRule } from "../lib/types";
import { createPreset, deletePreset, exportPresets } from "../lib/tauri";
import { NEUTRAL, splitCategory } from "../lib/presetCard";
import { computePresetSpectrum } from "../lib/spectrum";
import { Check, Copy, Download, MoreHorizontal, Trash2 } from "lucide-react";
import { isTauri } from "@tauri-apps/api/core";
import { save } from "@tauri-apps/plugin-dialog";
import DeletePresetDialog from "./DeletePresetDialog";
import { useDragSource } from "./DragAndDropContext";
import { cn } from "cn";

const DRAG_THRESHOLD_PX = 6;
const CLICK_SUPPRESS_MS = 400;

interface Props {
  preset: Preset;
  monitors: Monitor[];
  pins: Record<string, string>;
  schedules?: ScheduleRule[];
  onEdit: (preset: Preset) => void;
  onRefreshParent: () => void;
  onPinChange?: () => void;
  onApply: (preset: Preset) => void;
  appliedMap: Record<string, string>;
  autoApplied?: boolean;
  staggerEnter?: boolean;
  staggerMs?: number;
  onDuplicated?: (preset: Preset) => void;
  highlightEnter?: boolean;
  onDeleted?: (id: string) => void;
  onStatusMessage?: (message: string) => void;
  className?: string;
  onDragStart?: () => void;
  onDragEnd?: () => void;
}

export default function PresetCard({
  preset,
  monitors,
  pins,
  schedules = [],
  onEdit,
  onRefreshParent,
  onApply,
  appliedMap,
  autoApplied,
  staggerEnter,
  staggerMs,
  onDuplicated,
  highlightEnter,
  onDeleted,
  onStatusMessage,
  className,
  onDragStart,
  onDragEnd,
}: Props) {
  const [showDeleteModal, setShowDeleteModal] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [singleExploding, setSingleExploding] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [hovered, setHovered] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [copiedDone, setCopiedDone] = useState(false);
  const [exportedDone, setExportedDone] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);
  const confirmTimersRef = useRef<number[]>([]);
  const actionErrorTimer = useRef<number | null>(null);

  useEffect(() => {
    if (!menuOpen) return;
    const onPointerDown = (e: PointerEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        setMenuOpen(false);
      }
    };
    window.addEventListener("pointerdown", onPointerDown);
    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.removeEventListener("pointerdown", onPointerDown);
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [menuOpen]);

  const flashIconConfirm = (setter: (v: boolean) => void) => {
    setter(true);
    const id = window.setTimeout(() => setter(false), 1250);
    confirmTimersRef.current.push(id);
  };

  const showActionError = (message: string) => {
    if (actionErrorTimer.current !== null) window.clearTimeout(actionErrorTimer.current);
    setActionError(message);
    actionErrorTimer.current = window.setTimeout(() => {
      actionErrorTimer.current = null;
      setActionError(null);
    }, 4000);
  };

  useEffect(
    () => () => {
      if (actionErrorTimer.current !== null) window.clearTimeout(actionErrorTimer.current);
      for (const id of confirmTimersRef.current) window.clearTimeout(id);
    },
    [],
  );

  // ── Pointer drag ──────────────────────────────────────────────────────
  const { beginDrag, draggingPresetId } = useDragSource();
  const isDragSource = draggingPresetId === preset.id;
  const pendingDrag = useRef<{ pointerId: number; x: number; y: number; rect: DOMRect } | null>(null);
  const detachPending = useRef<(() => void) | null>(null);
  const draggedRecently = useRef(false);
  const prevDragSource = useRef(false);
  const clickSuppressTimer = useRef<number | null>(null);

  useEffect(
    () => () => {
      detachPending.current?.();
      if (clickSuppressTimer.current !== null) window.clearTimeout(clickSuppressTimer.current);
    },
    [],
  );

  useEffect(() => {
    if (isDragSource) {
      draggedRecently.current = true;
      prevDragSource.current = true;
      return;
    }
    if (prevDragSource.current) {
      prevDragSource.current = false;
      if (clickSuppressTimer.current !== null) window.clearTimeout(clickSuppressTimer.current);
      clickSuppressTimer.current = window.setTimeout(() => {
        draggedRecently.current = false;
        clickSuppressTimer.current = null;
      }, CLICK_SUPPRESS_MS);
    }
  }, [isDragSource]);

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (singleExploding) return;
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
      if (Math.hypot(ev.clientX - start.x, ev.clientY - start.y) < DRAG_THRESHOLD_PX) return;
      const drag = pendingDrag.current;
      cleanup();
      if (!drag) return;
      draggedRecently.current = true;
      onDragStart?.();
      beginDrag(preset, drag.rect, { x: ev.clientX, y: ev.clientY });
    };

    const onUp = () => {
      cleanup();
      onDragEnd?.();
    };

    pendingDrag.current = start;
    detachPending.current = cleanup;
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    window.addEventListener("pointercancel", onUp);
  };

  const handleDuplicate = async () => {
    try {
      const created = await createPreset({
        name: `${preset.name} (copy)`,
        brightness: preset.brightness,
        contrast: preset.contrast,
        rgb_gains: preset.rgb_gains,
        gamma: preset.gamma,
        vibrance: preset.vibrance,
        saturation: preset.saturation,
        hue_deg: preset.hue_deg,
        color_tag: preset.color_tag,
        tag_shape: preset.tag_shape ?? undefined,
        attached_programs: [],
        hardware_brightness: preset.hardware_brightness ?? undefined,
      });
      flashIconConfirm(setCopiedDone);
      if (onDuplicated) onDuplicated(created);
      else onRefreshParent();
    } catch (err) {
      showActionError(`Duplicate failed: ${String(err)}`);
    }
  };

  const handleExportSingle = async () => {
    try {
      const slug =
        preset.name
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, "-")
          .replace(/^-|-$/g, "") || "preset";
      const defaultFile = `${slug}.chromadeck.json`;
      const destPath = isTauri()
        ? await save({
            title: `Export "${preset.name}"`,
            defaultPath: defaultFile,
            filters: [{ name: "ChromaDeck Bundle", extensions: ["chromadeck.json", "json"] }],
          })
        : defaultFile;
      if (!destPath) return;
      const summary = await exportPresets([preset.id], destPath);
      flashIconConfirm(setExportedDone);
      onStatusMessage?.(
        `Exported "${preset.name}"${summary.icc_count > 0 ? ` (${summary.icc_count} ICC)` : ""}`,
      );
    } catch (err) {
      showActionError(`Export failed: ${String(err)}`);
    }
  };

  const handleDelete = async (): Promise<boolean> => {
    setDeleting(true);
    setDeleteError(null);
    setSingleExploding(true);
    try {
      await new Promise<void>((resolve) => {
        window.setTimeout(resolve, 300);
      });
      await deletePreset(preset.id);
      if (onDeleted) onDeleted(preset.id);
      else onRefreshParent();
      return true;
    } catch (err) {
      setSingleExploding(false);
      setDeleteError(`Delete failed: ${String(err)}`);
      showActionError(`Delete failed: ${String(err)}`);
      return false;
    } finally {
      setDeleting(false);
      setSingleExploding(false);
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (e.target !== e.currentTarget) return;
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      onApply(preset);
    } else if (e.key === "e" || e.key === "E") {
      e.preventDefault();
      onEdit(preset);
    } else if (e.key === "Delete" || e.key === "Backspace") {
      e.preventDefault();
      setDeleteError(null);
      setShowDeleteModal(true);
    }
  };

  const pinnedEdidList = Object.entries(pins)
    .filter(([, pid]) => pid === preset.id)
    .map(([edid]) => edid);
  const connectedMonitors = monitors.filter((m) => m.connected);
  const activeMonitors = connectedMonitors.filter(
    (m) => pins[m.edid_id] === preset.id || appliedMap[m.edid_id] === preset.id,
  );
  const isActive = activeMonitors.length > 0;
  const activeLabel =
    activeMonitors.length === 1
      ? `ACTIVE · ${activeMonitors[0].alias || activeMonitors[0].model}`
      : activeMonitors.length > 1
        ? `ACTIVE · ${activeMonitors.length} monitors`
        : null;
  const pinnedMonitorNames = pinnedEdidList.map((edid) => {
    const m = monitors.find((mon) => mon.edid_id === edid);
    return m?.alias || m?.model || edid.slice(0, 12);
  });

  const tag = /^#[0-9a-fA-F]{6}$/.test(preset.color_tag ?? "")
    ? (preset.color_tag as string)
    : null;
  const accent = tag ?? "#5eead4";
  const { category, title } = splitCategory(preset.name);

  const spectrum = useMemo(() => computePresetSpectrum(preset), [
    preset.brightness,
    preset.contrast,
    preset.gamma,
    preset.vibrance,
    preset.saturation,
    preset.hue_deg,
    preset.rgb_gains[0],
    preset.rgb_gains[1],
    preset.rgb_gains[2],
  ]);

  const activeSchedule = schedules.find((s) => s.enabled && s.preset_id === preset.id);
  const programs = preset.attached_programs ?? [];

  const modifiedMetrics: Array<{ key: string; value: string }> = [];
  if (Math.abs(preset.gamma - NEUTRAL.gamma) > 0.005) {
    modifiedMetrics.push({ key: "GAM", value: preset.gamma.toFixed(2) });
  }
  if (Math.abs(preset.brightness - NEUTRAL.brightness) > 0.4) {
    modifiedMetrics.push({ key: "BRI", value: preset.brightness.toFixed(0) });
  }
  if (Math.abs(preset.contrast - NEUTRAL.contrast) > 0.4) {
    modifiedMetrics.push({ key: "CON", value: preset.contrast.toFixed(0) });
  }
  if (Math.abs(preset.vibrance - NEUTRAL.vibrance) > 0.4) {
    modifiedMetrics.push({ key: "VIB", value: preset.vibrance.toFixed(0) });
  }
  if (Math.abs(preset.saturation - NEUTRAL.saturation) > 0.4) {
    modifiedMetrics.push({ key: "SAT", value: preset.saturation.toFixed(0) });
  }
  if (preset.hue_deg !== 0) {
    modifiedMetrics.push({ key: "HUE", value: `${preset.hue_deg.toFixed(0)}°` });
  }
  if (
    Math.abs(preset.rgb_gains[0] - 1) > 0.005 ||
    Math.abs(preset.rgb_gains[1] - 1) > 0.005 ||
    Math.abs(preset.rgb_gains[2] - 1) > 0.005
  ) {
    modifiedMetrics.push({
      key: "RGB",
      value: `${preset.rgb_gains[0].toFixed(2)}/${preset.rgb_gains[1].toFixed(2)}/${preset.rgb_gains[2].toFixed(2)}`,
    });
  }
  if (preset.hardware_brightness != null) {
    modifiedMetrics.push({ key: "BL", value: `${preset.hardware_brightness}%` });
  }
  if (preset.icc_hash) {
    modifiedMetrics.push({ key: "ICC", value: "Loaded" });
  }

  const triggerParts: string[] = [];
  if (programs.length > 0) {
    triggerParts.push(
      programs.length > 1 ? `${programs[0]} +${programs.length - 1}` : programs[0],
    );
  }
  if (activeSchedule) {
    triggerParts.push(`${activeSchedule.start_time}–${activeSchedule.end_time}`);
  }
  if (preset.shortcut) {
    triggerParts.push(preset.shortcut);
  }
  const triggerSummary = triggerParts.join(" · ");
  const statusPillLabel = activeLabel ?? (autoApplied ? "AUTO" : null);
  const inlineSpec = modifiedMetrics.map((m) => `${m.key} ${m.value}`).join(" · ");

  return (
    <div
      data-preset-id={preset.id}
      className={cn(staggerEnter ? "enter-stagger" : "", className)}
      style={
        {
          ...(tag ? { "--tag": tag } : {}),
          ...(staggerEnter && staggerMs !== undefined
            ? { "--stagger-ms": `${staggerMs}ms` }
            : {}),
        } as Record<string, string>
      }
    >
      {/* ── Optical Specimen Cartridge (Concept A) ────────────────────── */}
      <div
        data-slot="card"
        onMouseEnter={() => setHovered(true)}
        onMouseLeave={() => setHovered(false)}
        className={cn(
          "card-ring group/card relative flex h-full w-full flex-col overflow-visible rounded-[8px] border border-border-hover bg-surface outline-none transition-[background-color,border-color,opacity] duration-[var(--motion-fast)] ease-[var(--ease-out)] hover:bg-surface-raised",
          "focus-visible:ring-[3px] focus-visible:ring-ring",
          isDragSource
            ? "drag-placeholder cursor-grabbing border-dashed opacity-40"
            : "cursor-pointer",
          highlightEnter ? "pop-in" : "",
          singleExploding ? "card-explode" : "",
        )}
        style={{
          viewTransitionName: `preset-card-${preset.id}`,
          ...(isActive
            ? { borderColor: accent }
            : hovered
              ? { borderColor: `color-mix(in srgb, ${accent} 70%, transparent)` }
              : {}),
        }}
        role="group"
        aria-label={preset.name}
        tabIndex={0}
        onPointerDown={handlePointerDown}
        onDragStart={(e) => e.preventDefault()}
        onClick={() => {
          if (draggedRecently.current) {
            draggedRecently.current = false;
            return;
          }
          onApply(preset);
        }}
        onKeyDown={handleKeyDown}
      >
        {/* ── Hero Seamless 34px 8-Swatch Optical Spectrum Header ────── */}
        <div
          data-slot="preset-spectrum"
          aria-hidden="true"
          className="relative flex h-[34px] w-full shrink-0 gap-0 overflow-hidden rounded-t-[7px] bg-background"
        >
          {spectrum.map((hex, i) => (
            <span
              key={i}
              className="h-full flex-1 transition-[background-color] duration-[200ms] ease-[var(--ease-out)]"
              style={
                {
                  backgroundColor: hex,
                  "--swatch-i": String(i),
                } as React.CSSProperties & Record<string, string>
              }
            />
          ))}
          {(statusPillLabel || triggerSummary) && (
            <span
              className={cn(
                "mono pointer-events-none absolute top-1.5 left-2.5 inline-flex max-w-[calc(100%-20px)] items-center truncate rounded-[5px] border bg-background/90 px-2 py-[3px] text-[10px] font-medium leading-none",
                statusPillLabel
                  ? "border-primary-border text-primary"
                  : "border-white/18 text-foreground",
              )}
            >
              {statusPillLabel ?? triggerSummary}
            </span>
          )}
        </div>

        {/* ── Cartridge Body ──────────────────────────────────────────── */}
        <div className="flex min-h-0 flex-1 flex-col gap-2.5 px-4 pt-3.5 pb-3.5">
          {/* Title + Category */}
          <div className="flex min-w-0 items-center justify-between gap-2.5">
            <span
              title={preset.name}
              className="truncate font-display text-[15.5px] font-semibold leading-snug tracking-[-0.015em] text-foreground"
            >
              {title}
            </span>
            {category && (
              <span className="shrink-0 font-mono text-[11px] text-subtle-fg">
                {category}
              </span>
            )}
          </div>

          {/* Inline Parameter Spec (or transient error) */}
          {actionError ? (
            <div
              role="alert"
              className="flex min-h-[28px] items-center rounded-[6px] border border-destructive-border bg-background px-2.5 py-1"
            >
              <span
                className="truncate font-mono text-[11.5px] text-destructive-text"
                title={actionError}
              >
                {actionError}
              </span>
            </div>
          ) : (
            <div className="flex flex-col gap-1">
              <span
                data-slot="preset-metrics"
                title={inlineSpec || "Neutral baseline · 0 tweaks"}
                className={cn(
                  "truncate font-mono text-[11.5px] font-medium leading-snug tabular-nums",
                  modifiedMetrics.length === 0 && "text-subtle-fg",
                )}
                style={modifiedMetrics.length > 0 ? { color: accent } : undefined}
              >
                {modifiedMetrics.length > 0 ? inlineSpec : "Neutral baseline · 0 tweaks"}
              </span>
              {statusPillLabel && triggerSummary && (
                <span
                  title={triggerSummary}
                  className="truncate font-mono text-[10.5px] leading-tight text-subtle-fg"
                >
                  {triggerSummary}
                </span>
              )}
            </div>
          )}

          {/* Action strip: Apply left, Edit + ••• overflow right */}
          <div className="mt-auto flex items-center justify-between gap-2 pt-1.5">
            <button
              type="button"
              className={cn(
                "btn-3d btn-3d-card-apply inline-flex min-h-[32px] items-center gap-2 rounded-[7px] border border-border-hover bg-surface-raised px-3.5 py-1.5 font-display text-[12.5px] font-semibold leading-none text-foreground",
                "group-hover/card:border-transparent group-hover/card:bg-primary group-hover/card:text-primary-foreground",
                "focus-visible:border-transparent focus-visible:bg-primary focus-visible:text-primary-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
              )}
              onClick={(e) => {
                e.stopPropagation();
                onApply(preset);
              }}
              onKeyDown={(e) => e.stopPropagation()}
              title={`Apply ${preset.name}`}
              aria-label={`Apply preset ${preset.name}`}
            >
              <span>{isActive && connectedMonitors.length > 1 ? "Apply to…" : "Apply"}</span>
            </button>

            <div className="flex shrink-0 items-center gap-1">
              <button
                type="button"
                className="inline-flex min-h-[30px] items-center rounded-[6px] px-2.5 py-1 font-mono text-[11.5px] text-muted-foreground transition-colors hover:bg-surface-hover hover:text-foreground focus-visible:bg-surface-hover focus-visible:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                onClick={(e) => {
                  e.stopPropagation();
                  onEdit(preset);
                }}
                onKeyDown={(e) => e.stopPropagation()}
                title={`Edit ${preset.name}`}
                aria-label={`Edit preset ${preset.name}`}
              >
                Edit
              </button>

              <div ref={menuRef} className="relative">
                <button
                  type="button"
                  aria-haspopup="menu"
                  aria-expanded={menuOpen}
                  aria-label={`More actions for ${preset.name}`}
                  title="More actions"
                  onClick={(e) => {
                    e.stopPropagation();
                    setMenuOpen((v) => !v);
                  }}
                  onKeyDown={(e) => e.stopPropagation()}
                  className={cn(
                    "inline-flex size-[30px] items-center justify-center rounded-[6px] text-muted-foreground transition-colors hover:bg-surface-hover hover:text-foreground focus-visible:bg-surface-hover focus-visible:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                    menuOpen && "bg-surface-hover text-foreground",
                  )}
                >
                  <MoreHorizontal className="size-4" strokeWidth={1.8} />
                </button>

                {menuOpen && (
                  <div
                    role="menu"
                    aria-label={`Actions for ${preset.name}`}
                    onClick={(e) => e.stopPropagation()}
                    onKeyDown={(e) => e.stopPropagation()}
                    className="enter-slide-down absolute right-0 bottom-[calc(100%+6px)] z-30 flex w-[184px] flex-col gap-1 rounded-[8px] border border-border-hover bg-surface-raised p-1.5 shadow-[0_12px_28px_rgba(0,0,0,0.6)]"
                  >
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setMenuOpen(false);
                        void handleDuplicate();
                      }}
                      className="flex w-full items-center gap-2 rounded-[6px] px-2.5 py-1.5 text-left font-display text-[12.5px] font-medium text-foreground transition-colors hover:bg-surface-hover"
                    >
                      {copiedDone ? (
                        <Check className="size-3.5 text-primary" strokeWidth={2.2} />
                      ) : (
                        <Copy className="size-3.5 text-muted-foreground" strokeWidth={1.7} />
                      )}
                      <span>Duplicate</span>
                    </button>

                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setMenuOpen(false);
                        void handleExportSingle();
                      }}
                      className="flex w-full items-center gap-2 rounded-[6px] px-2.5 py-1.5 text-left font-display text-[12.5px] font-medium text-foreground transition-colors hover:bg-surface-hover"
                    >
                      {exportedDone ? (
                        <Check className="size-3.5 text-primary" strokeWidth={2.2} />
                      ) : (
                        <Download className="size-3.5 text-muted-foreground" strokeWidth={1.7} />
                      )}
                      <span>Export bundle</span>
                    </button>

                    <div className="my-0.5 h-px bg-border" />

                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setMenuOpen(false);
                        setDeleteError(null);
                        setShowDeleteModal(true);
                      }}
                      className="flex w-full items-center gap-2 rounded-[6px] px-2.5 py-1.5 text-left font-display text-[12.5px] font-medium text-destructive-text transition-colors hover:bg-destructive/10"
                    >
                      <Trash2 className="size-3.5" strokeWidth={1.7} />
                      <span>Delete preset</span>
                    </button>
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* ── Delete confirmation dialog ─────────────────────────────── */}
      {showDeleteModal && (
        <DeletePresetDialog
          preset={preset}
          onClose={() => {}}
          onClosed={() => setShowDeleteModal(false)}
          onConfirm={() => handleDelete()}
          pinnedTo={pinnedMonitorNames.join(", ") || undefined}
          inUse={isActive}
          deleting={deleting}
          error={deleteError ?? undefined}
        />
      )}
    </div>
  );
}
