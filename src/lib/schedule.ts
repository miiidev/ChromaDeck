import type { ImportSummary, ScheduleRule } from "./types";

const HHMM_RE = /^([01]\d|2[0-3]):([0-5]\d)$/;

/** Parse 24h "HH:MM" into minutes since midnight, or null if invalid. */
export function parseHhmm(value: string): number | null {
  const m = HHMM_RE.exec(value.trim());
  if (!m) return null;
  return Number(m[1]) * 60 + Number(m[2]);
}

export function isValidHhmm(value: string): boolean {
  return parseHhmm(value) !== null;
}

/**
 * Postel's Law normalizer for human-entered times -> strict 24h "HH:MM".
 * Accepts forgiving inputs such as "9:00", "9.30", "930", "2100", "9",
 * "9pm", "9:30 pm", "12am", "12:15PM". Returns null when unparseable.
 */
export function normalizeHhmm(raw: string): string | null {
  const cleaned = raw.trim().toLowerCase();
  if (!cleaned) return null;

  // Match optional am/pm suffix (e.g. "9pm", "9:30 pm", "12.15am")
  const ampmMatch = /^(\d{1,2})(?:[:.](\d{1,2}))?\s*(am|pm)$/.exec(cleaned);
  if (ampmMatch) {
    let h = Number(ampmMatch[1]);
    const m = ampmMatch[2] !== undefined ? Number(ampmMatch[2]) : 0;
    const meridiem = ampmMatch[3];
    if (h < 1 || h > 12 || m < 0 || m > 59) return null;
    if (meridiem === "am") {
      h = h === 12 ? 0 : h;
    } else {
      h = h === 12 ? 12 : h + 12;
    }
    return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
  }

  // Match "H:MM", "HH:MM", "H.MM", "HH.MM"
  const sepMatch = /^(\d{1,2})[:.](\d{1,2})$/.exec(cleaned);
  if (sepMatch) {
    const h = Number(sepMatch[1]);
    const m = Number(sepMatch[2]);
    if (h < 0 || h > 23 || m < 0 || m > 59) return null;
    return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
  }

  // Match compact digits: "7" -> 07:00, "21" -> 21:00, "930" -> 09:30, "2130" -> 21:30
  if (/^\d{1,4}$/.test(cleaned)) {
    let h: number;
    let m: number;
    if (cleaned.length <= 2) {
      h = Number(cleaned);
      m = 0;
    } else if (cleaned.length === 3) {
      h = Number(cleaned.slice(0, 1));
      m = Number(cleaned.slice(1));
    } else {
      h = Number(cleaned.slice(0, 2));
      m = Number(cleaned.slice(2));
    }
    if (h < 0 || h > 23 || m < 0 || m > 59) return null;
    return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
  }

  return null;
}

/** True when a valid schedule wraps past midnight (e.g. 21:00 -> 07:00). */
export function isOvernightWindow(startTime: string, endTime: string): boolean {
  const s = parseHhmm(startTime);
  const e = parseHhmm(endTime);
  return s !== null && e !== null && s > e;
}

/** Client-side rule validation matching Rust `schedule::validate_rules`. */
export function validateScheduleRule(rule: ScheduleRule): string | null {
  if (!rule.edid_id.trim()) return "Choose a monitor";
  if (!rule.preset_id.trim()) return "Choose a preset";
  const s = parseHhmm(rule.start_time);
  if (s === null) return `Invalid start time "${rule.start_time}" (use HH:MM)`;
  const e = parseHhmm(rule.end_time);
  if (e === null) return `Invalid end time "${rule.end_time}" (use HH:MM)`;
  if (s === e) return "Start and end time cannot be the same";
  return null;
}

/** Concise window readout, e.g. "21:00 – 07:00 (overnight)". */
export function formatScheduleWindow(startTime: string, endTime: string): string {
  const base = `${startTime} – ${endTime}`;
  return isOvernightWindow(startTime, endTime) ? `${base} (overnight)` : base;
}

/** Concise one-line toast text for a bundle import outcome. */
export function formatImportSummary(summary: ImportSummary): string {
  const parts = [
    `Imported ${summary.imported_count} preset${summary.imported_count === 1 ? "" : "s"}`,
  ];
  if (summary.icc_imported_count > 0) {
    parts.push(`${summary.icc_imported_count} ICC`);
  }
  if (summary.renamed_collisions.length > 0) {
    parts.push(`${summary.renamed_collisions.length} renamed`);
  }
  const stripped =
    summary.stripped_conflicting_programs.length +
    summary.stripped_conflicting_shortcuts.length;
  if (stripped > 0) {
    parts.push(`${stripped} conflict${stripped === 1 ? "" : "s"} cleared`);
  }
  return parts.join(" · ");
}
