import { applyPreviewPixel, type PreviewParams } from "./preview";

/**
 * 8-swatch canonical reference strip used by PresetCartridge, MonitorBay, and DragGhost:
 * Black, Shadow, Midtone, Highlight, Red, Green, Blue, Amber.
 */
export const SPECIMEN_SWATCHES: readonly { name: string; rgb: [number, number, number] }[] = [
  { name: "Black", rgb: [0.024, 0.024, 0.031] },
  { name: "Shadow", rgb: [0.173, 0.18, 0.2] },
  { name: "Midtone", rgb: [0.498, 0.51, 0.541] },
  { name: "Highlight", rgb: [0.851, 0.863, 0.878] },
  { name: "Red", rgb: [0.898, 0.282, 0.302] },
  { name: "Green", rgb: [0.275, 0.655, 0.345] },
  { name: "Blue", rgb: [0.243, 0.388, 0.867] },
  { name: "Amber", rgb: [0.898, 0.627, 0.0] },
];

export const OFFLINE_SPECTRUM = [
  "#0d0e11",
  "#15161a",
  "#1b1d22",
  "#24272e",
  "#2c3038",
  "#24272e",
  "#1b1d22",
  "#15161a",
] as const;

export const HDR_PAUSED_SPECTRUM = [
  "#1a1012",
  "#2e181b",
  "#4a2226",
  "#692b30",
  "#4a2226",
  "#2e181b",
  "#1a1012",
  "#120a0c",
] as const;

export const NEUTRAL_SPECTRUM = [
  "#060608",
  "#2c2e33",
  "#7f828a",
  "#d9dce0",
  "#e5484d",
  "#46a758",
  "#3e63dd",
  "#e5a000",
] as const;

function channelHex(v: number): string {
  return Math.round(Math.max(0, Math.min(1, v)) * 255)
    .toString(16)
    .padStart(2, "0");
}

/** Compute the 8 hex colours representing how a preset transforms the specimen spectrum. */
export function computePresetSpectrum(params: PreviewParams): string[] {
  return SPECIMEN_SWATCHES.map(({ rgb: [r, g, b] }) => {
    const out = applyPreviewPixel({ r, g, b }, params);
    return `#${channelHex(out.r)}${channelHex(out.g)}${channelHex(out.b)}`;
  });
}

/** Parse "HH:MM" into minutes since midnight (0..1439), or null if invalid. */
export function parseTimeMinutes(hhmm: string): number | null {
  const m = /^(\d{2}):(\d{2})$/.exec(hhmm.trim());
  if (!m) return null;
  const h = Number(m[1]);
  const min = Number(m[2]);
  if (h < 0 || h > 23 || min < 0 || min > 59) return null;
  return h * 60 + min;
}

export interface TimelineSegment {
  leftPercent: number;
  widthPercent: number;
}

/**
 * Compute 24-hour visual timeline segments for a schedule window.
 * Overnight windows (start > end) split cleanly into [00:00..end] and [start..24:00].
 */
export function scheduleTimelineSegments(
  startTime: string,
  endTime: string,
): { segments: TimelineSegment[]; durationHours: number; overnight: boolean } | null {
  const start = parseTimeMinutes(startTime);
  const end = parseTimeMinutes(endTime);
  if (start === null || end === null || start === end) return null;
  const DAY = 24 * 60;
  if (start < end) {
    return {
      segments: [
        {
          leftPercent: (start / DAY) * 100,
          widthPercent: ((end - start) / DAY) * 100,
        },
      ],
      durationHours: Math.round(((end - start) / 60) * 10) / 10,
      overnight: false,
    };
  }
  const durationMinutes = DAY - start + end;
  const segments: TimelineSegment[] = [];
  if (end > 0) {
    segments.push({ leftPercent: 0, widthPercent: (end / DAY) * 100 });
  }
  segments.push({
    leftPercent: (start / DAY) * 100,
    widthPercent: ((DAY - start) / DAY) * 100,
  });
  return {
    segments,
    durationHours: Math.round((durationMinutes / 60) * 10) / 10,
    overnight: true,
  };
}
