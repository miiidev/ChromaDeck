import { useEffect, useMemo, useRef, useState } from "react";
import type { Monitor, Preset, ScheduleRule } from "../lib/types";
import { createPreset, deletePreset, exportPresets, unpinMonitor } from "../lib/tauri";
import { NEUTRAL, splitCategory } from "../lib/presetCard";
import { computePresetSpectrum } from "../lib/spectrum";
import { Check, Copy, Download, Pencil, PinOff, Sun, Trash2 } from "lucide-react";
import { isTauri } from "@tauri-apps/api/core";
import { save } from "@tauri-apps/plugin-dialog";
import { ArrowRightGlyph } from "@/components/ui/icons";
import { PresetTag } from "@/components/ui/preset-tag";
import DeletePresetDialog from "./DeletePresetDialog";
import { useDragSource } from "./DragAndDropContext";
import { cn } from "cn";

const DRAG_THRESHOLD_PX = 6;
const CLICK_SUPPRESS_MS = 400;

const iconStripButton =
  "relative inline-flex size-[30px] shrink-0 items-center justify-center rounded-[7px] text-muted-foreground transition-[background-color,color,transform] duration-[140ms] ease-[var(--ease-out)] after:absolute after:-inset-0.5 after:content-[''] hover:bg-surface-hover hover:text-foreground active:duration-[60ms] active:translate-y-[0.5px] focus-visible:bg-surface-hover focus-visible:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";

interface Props {
  preset: Preset;
  monitors: Monitor[];
  pins: Record<string, string>;
  schedules?: ScheduleRule[];
  onEdit: (preset: Preset) => void;
  onRefreshParent: () => void;
  onPinChange: () => void;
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
  onPinChange,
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
  const [copiedDone, setCopiedDone] = useState(false);
  const [exportedDone, setExportedDone] = useState(false);
  const glintRef = useRef<HTMLSpanElement>(null);
  const confirmTimersRef = useRef<number[]>([]);
  const actionErrorTimer = useRef<number | null>(null);

  const flashIconConfirm = (setter: (v: boolean) => void) => {
    setter(true);
    const id = window.setTimeout(() => setter(false), 1250);
    confirmTimersRef.current.push(id);
  };

  const handleGlintMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const el = glintRef.current;
    if (!el) return;
    const rect = e.currentTarget.getBoundingClientRect();
    el.style.setProperty("--glint-x", `${e.clientX - rect.left}px`);
    el.style.setProperty("--glint-y", `${e.clientY - rect.top}px`);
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
  const isPinned = pinnedEdidList.length > 0;
  const isConnected = (edid: string) =>
    monitors.find((m) => m.edid_id === edid)?.connected ?? false;
  const isActive =
    pinnedEdidList.some(isConnected) ||
    Object.entries(appliedMap).some(
      ([edid, pid]) => pid === preset.id && isConnected(edid),
    );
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

  const metrics = [
    {
      key: "GAM",
      value: preset.gamma.toFixed(2),
      modified: Math.abs(preset.gamma - NEUTRAL.gamma) > 0.005,
    },
    {
      key: "BRI",
      value: preset.brightness.toFixed(0),
      modified: Math.abs(preset.brightness - NEUTRAL.brightness) > 0.4,
    },
    {
      key: "CON",
      value: preset.contrast.toFixed(0),
      modified: Math.abs(preset.contrast - NEUTRAL.contrast) > 0.4,
    },
    {
      key: "VIB",
      value: preset.vibrance.toFixed(0),
      modified: Math.abs(preset.vibrance - NEUTRAL.vibrance) > 0.4,
    },
    {
      key: "SAT",
      value: preset.saturation.toFixed(0),
      modified: Math.abs(preset.saturation - NEUTRAL.saturation) > 0.4,
    },
  ];

  const hasBadges =
    autoApplied ||
    isActive ||
    Boolean(preset.icc_hash) ||
    Boolean(preset.shortcut) ||
    programs.length > 0 ||
    Boolean(activeSchedule) ||
    preset.hardware_brightness != null;

  return (
    <div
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
      {/* ── Color Specimen Cartridge ────────────────────────────────── */}
      <div
        data-slot="card"
        onMouseEnter={() => setHovered(true)}
        onMouseLeave={() => setHovered(false)}
        onPointerMove={handleGlintMove}
        className={cn(
          "card-ring group/card relative flex h-full w-full flex-col overflow-hidden rounded-[8px] border border-border-hover bg-surface outline-none transition-[background-color,border-color,translate] duration-[var(--motion-fast)] hover:bg-surface-raised",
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
        {/* ── Magnetic pointer-tracked specular glint ─────────────────── */}
        <span
          ref={glintRef}
          data-slot="card-glint"
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 z-10 opacity-0 group-hover/card:opacity-100"
        />

        {/* ── Live 8-swatch optical spectrum bar (Prism Wave on hover) ── */}
        <div
          data-slot="preset-spectrum"
          aria-hidden="true"
          className="flex w-full shrink-0 gap-1 bg-background px-4 py-2.5"
        >
          {spectrum.map((hex, i) => (
            <span
              key={i}
              className="h-[14px] flex-1 rounded-[3px] transition-[background-color] duration-[200ms] ease-[var(--ease-out)]"
              style={
                {
                  backgroundColor: hex,
                  "--swatch-i": String(i),
                } as React.CSSProperties & Record<string, string>
              }
            />
          ))}
        </div>

        {/* ── Cartridge Body ──────────────────────────────────────────── */}
        <div className="flex min-h-0 flex-1 flex-col gap-3.5 px-4 pt-3.5 pb-4">
          {/* Header: Tag + Title + Category */}
          <div className="flex flex-col gap-2">
            <div className="flex min-w-0 items-center justify-between gap-2.5">
              <div className="flex min-w-0 items-center gap-2">
                <PresetTag color={tag ?? undefined} shape={preset.tag_shape} size="sm" />
                <span
                  title={preset.name}
                  className="truncate font-display text-[16px] font-semibold leading-snug tracking-[-0.015em] text-foreground"
                >
                  {title}
                </span>
              </div>
              {category && (
                <span className="shrink-0 font-mono text-[11.5px] text-subtle-fg">
                  {category}
                </span>
              )}
            </div>

            {/* Metadata chips row */}
            <div className="flex min-h-[24px] flex-wrap items-center gap-2">
              {autoApplied && (
                <span
                  title="Auto-applied for a mapped program"
                  className="mono inline-flex shrink-0 items-center rounded-[5px] border border-primary-border bg-primary-subtle px-2.5 py-1 text-[11px] font-medium leading-none text-primary"
                >
                  AUTO
                </span>
              )}
              {isActive && (
                <span
                  title="Currently applied to a connected monitor"
                  className="mono inline-flex shrink-0 items-center rounded-[5px] border border-primary-border bg-primary-subtle px-2.5 py-1 text-[11px] font-medium leading-none text-primary"
                >
                  IN USE
                </span>
              )}
              {preset.icc_hash && (
                <span className="mono inline-flex shrink-0 items-center rounded-[5px] border border-border bg-background px-2.5 py-1 text-[11px] font-medium leading-none text-muted-foreground">
                  ICC
                </span>
              )}
              {preset.shortcut && (
                <span
                  data-slot="shortcut-badge"
                  title={`Global shortcut: ${preset.shortcut}`}
                  className="mono inline-flex shrink-0 items-center rounded-[5px] border border-border bg-background px-2.5 py-1 text-[11px] font-medium leading-none text-muted-foreground"
                >
                  {preset.shortcut}
                </span>
              )}
              {programs.length > 0 && (
                <span
                  title={`Auto-apply programs: ${programs.join(", ")}`}
                  className="mono inline-flex max-w-[150px] shrink-0 items-center truncate rounded-[5px] border border-border bg-background px-2.5 py-1 text-[11px] font-medium leading-none text-muted-foreground"
                >
                  {programs[0]}
                  {programs.length > 1 ? ` +${programs.length - 1}` : ""}
                </span>
              )}
              {activeSchedule && (
                <span
                  title={`Scheduled ${activeSchedule.start_time}–${activeSchedule.end_time}`}
                  className="mono inline-flex shrink-0 items-center rounded-[5px] border border-border bg-background px-2.5 py-1 text-[11px] font-medium leading-none text-muted-foreground"
                >
                  {activeSchedule.start_time}–{activeSchedule.end_time}
                </span>
              )}
              {preset.hardware_brightness != null && (
                <span
                  data-slot="backlight-badge"
                  title={`DDC/CI hardware backlight: ${preset.hardware_brightness}%`}
                  className="mono inline-flex shrink-0 items-center gap-1 rounded-[5px] border border-warning-border bg-warning-subtle px-2.5 py-1 text-[11px] font-medium leading-none text-warning"
                >
                  <Sun className="size-3 shrink-0" strokeWidth={2} />
                  BL {preset.hardware_brightness}%
                </span>
              )}
              {!hasBadges && (
                <span className="font-mono text-[11.5px] leading-snug text-subtle-fg">
                  Manual · Drag or click to apply
                </span>
              )}
            </div>
          </div>

          {/* Structured 5-cell tabular metric strip (or transient error) */}
          {actionError ? (
            <div
              role="alert"
              className="flex min-h-[48px] items-center rounded-[7px] border border-destructive-border bg-background px-3"
            >
              <span
                className="truncate font-mono text-[12px] text-destructive-text"
                title={actionError}
              >
                {actionError}
              </span>
            </div>
          ) : (
            <div
              data-slot="preset-metrics"
              className="grid w-full grid-cols-5 gap-2"
            >
              {metrics.map((m) => (
                <div
                  key={m.key}
                  className={cn(
                    "flex flex-col items-center gap-1 rounded-[7px] border px-1.5 py-2 transition-[background-color,border-color] duration-[160ms] ease-[var(--ease-out)]",
                    !m.modified && "border-border bg-background",
                  )}
                  style={
                    m.modified
                      ? {
                          backgroundColor: `color-mix(in srgb, ${accent} 10%, transparent)`,
                          borderColor: `color-mix(in srgb, ${accent} 30%, transparent)`,
                        }
                      : undefined
                  }
                >
                  <span className="font-mono text-[10.5px] leading-none text-subtle-fg">
                    {m.key}
                  </span>
                  <span
                    className={cn(
                      "font-mono text-[13.5px] font-medium leading-tight tabular-nums",
                      !m.modified && "text-foreground",
                    )}
                    style={m.modified ? { color: accent } : undefined}
                  >
                    {m.value}
                  </span>
                </div>
              ))}
            </div>
          )}

          {/* Action strip */}
          <div className="mt-auto flex items-center justify-between gap-2 pt-1.5">
            <button
              type="button"
              className={cn(
                "btn-3d btn-3d-card-apply inline-flex items-center gap-2 rounded-[7px] border border-border-hover bg-surface-raised px-3.5 py-2 font-display text-[13px] font-semibold leading-none text-foreground",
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
              <span>Apply</span>
              <ArrowRightGlyph className="size-3.5 transition-transform duration-[150ms] ease-[var(--ease-out)] group-hover/card:translate-x-[2px]" />
            </button>

            <div className="flex shrink-0 items-center gap-1.5 opacity-75 transition-opacity focus-within:opacity-100 group-hover/card:opacity-100 group-focus-within/card:opacity-100">
              {isPinned && (
                <button
                  type="button"
                  className={cn(iconStripButton, "pop-in")}
                  onClick={(e) => {
                    e.stopPropagation();
                    void (async () => {
                      try {
                        for (const edid of pinnedEdidList) {
                          await unpinMonitor(edid);
                        }
                        onPinChange();
                      } catch (err) {
                        showActionError(`Unpin failed: ${String(err)}`);
                      }
                    })();
                  }}
                  onKeyDown={(e) => e.stopPropagation()}
                  title="Unpin from all monitors"
                  aria-label={`Unpin preset ${preset.name} from all monitors`}
                >
                  <PinOff className="size-3.5 stroke-[1.7]" />
                </button>
              )}

              <button
                type="button"
                className={iconStripButton}
                onClick={(e) => {
                  e.stopPropagation();
                  onEdit(preset);
                }}
                onKeyDown={(e) => e.stopPropagation()}
                title="Edit"
                aria-label={`Edit preset ${preset.name}`}
              >
                <Pencil className="size-3.5 stroke-[1.7]" />
              </button>

              <button
                type="button"
                className={iconStripButton}
                onClick={(e) => {
                  e.stopPropagation();
                  void handleDuplicate();
                }}
                onKeyDown={(e) => e.stopPropagation()}
                title="Duplicate preset"
                aria-label={`Duplicate preset ${preset.name}`}
              >
                {copiedDone ? (
                  <Check className="icon-morph-in size-3.5 text-primary stroke-[2.2]" />
                ) : (
                  <Copy className="size-3.5 stroke-[1.7]" />
                )}
              </button>

              <button
                type="button"
                className={iconStripButton}
                onClick={(e) => {
                  e.stopPropagation();
                  void handleExportSingle();
                }}
                onKeyDown={(e) => e.stopPropagation()}
                title="Export preset bundle (.chromadeck.json)"
                aria-label={`Export preset ${preset.name}`}
              >
                {exportedDone ? (
                  <Check className="icon-morph-in size-3.5 text-primary stroke-[2.2]" />
                ) : (
                  <Download className="icon-nudge-down size-3.5 stroke-[1.7]" />
                )}
              </button>

              <button
                type="button"
                className={cn(iconStripButton, "hover:bg-destructive/10 hover:text-destructive-text")}
                onClick={(e) => {
                  e.stopPropagation();
                  setDeleteError(null);
                  setShowDeleteModal(true);
                }}
                onKeyDown={(e) => e.stopPropagation()}
                title="Delete preset"
                aria-label={`Delete preset ${preset.name}`}
              >
                <Trash2 className="size-3.5 stroke-[1.7]" />
              </button>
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
