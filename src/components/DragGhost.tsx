import { createPortal } from "react-dom";
import { useDragGhost } from "./DragAndDropContext";
import { splitCategory } from "../lib/presetCard";
import { computePresetSpectrum } from "../lib/spectrum";
import { PresetTag } from "@/components/ui/preset-tag";

/**
 * Portal-rendered drag ghost — a compact Color Specimen Cartridge following
 * the pointer over document.body (Figma `02 · Active Drag-and-Drop`).
 */
export default function DragGhost() {
  const ghost = useDragGhost();
  if (!ghost || typeof document === "undefined") return null;

  const { preset, x, y, width } = ghost;
  const { title } = splitCategory(preset.name);
  const tag = /^#[0-9a-fA-F]{6}$/.test(preset.color_tag ?? "")
    ? (preset.color_tag as string)
    : null;
  const accent = tag ?? "#5eead4";
  const spectrum = computePresetSpectrum(preset);
  const summary = `γ ${preset.gamma.toFixed(2)} · B ${preset.brightness.toFixed(0)} · C ${preset.contrast.toFixed(0)} · V ${preset.vibrance.toFixed(0)} · S ${preset.saturation.toFixed(0)}`;

  const cardWidth = Math.min(Math.max(width, 248), 300);
  const clampedLeft =
    typeof window !== "undefined"
      ? Math.min(x + 14, Math.max(8, window.innerWidth - cardWidth - 8))
      : x + 14;
  const clampedTop =
    typeof window !== "undefined"
      ? Math.min(y + 14, Math.max(8, window.innerHeight - 116))
      : y + 14;

  return createPortal(
    <div
      aria-hidden="true"
      data-slot="drag-ghost"
      className="drag-ghost pointer-events-none fixed z-[100] select-none opacity-95"
      style={{ left: clampedLeft, top: clampedTop, width: cardWidth }}
    >
      <div
        className="flex flex-col overflow-hidden rounded-[10px] border bg-surface-raised shadow-[0_16px_40px_rgba(0,0,0,0.6)]"
        style={{ borderColor: `color-mix(in srgb, ${accent} 70%, transparent)` }}
      >
        <div className="flex w-full gap-1 bg-background px-3 py-2">
          {spectrum.map((hex, i) => (
            <span
              key={i}
              className="h-[7px] flex-1 rounded-[2px]"
              style={{ backgroundColor: hex }}
            />
          ))}
        </div>
        <div className="flex flex-col gap-2 px-3.5 py-3">
          <div className="flex items-center gap-2">
            <PresetTag color={tag ?? undefined} shape={preset.tag_shape} size="sm" />
            <span className="truncate font-display text-[14.5px] font-semibold leading-none text-foreground">
              {title}
            </span>
            {preset.icc_hash && (
              <span className="mono shrink-0 rounded-[4px] border border-border bg-background px-1.5 py-0.5 text-[10px] text-muted-foreground">
                ICC
              </span>
            )}
          </div>
          <span className="truncate font-mono text-[11px] leading-tight text-muted-foreground">
            {summary}
          </span>
        </div>
      </div>
    </div>,
    document.body,
  );
}
