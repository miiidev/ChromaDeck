/**
 * Frequency-of-use tracking & persisted per-preset monitor memory.
 *
 * Lightweight localStorage persistence so high-frequency presets and
 * remembered target displays stay effortless to reach across restarts.
 * Safe in SSR / test environments where `localStorage` is absent.
 */

import type { Preset } from "./types";

export type PresetSortMode = "default" | "frequent" | "recent";

export interface PresetUsageEntry {
  count: number;
  lastUsed: number;
}

export type PresetUsageMap = Record<string, PresetUsageEntry>;

const USAGE_KEY = "chromadeck:preset-usage";
const TARGET_KEY = "chromadeck:last-target-by-preset";
const SORT_KEY = "chromadeck:library-sort";

export function loadPresetUsage(): PresetUsageMap {
  try {
    if (typeof localStorage === "undefined") return {};
    const raw = localStorage.getItem(USAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== "object") return {};
    const out: PresetUsageMap = {};
    for (const [id, entry] of Object.entries(parsed as Record<string, unknown>)) {
      if (
        entry &&
        typeof entry === "object" &&
        typeof (entry as PresetUsageEntry).count === "number" &&
        typeof (entry as PresetUsageEntry).lastUsed === "number"
      ) {
        out[id] = {
          count: Math.max(0, Math.floor((entry as PresetUsageEntry).count)),
          lastUsed: (entry as PresetUsageEntry).lastUsed,
        };
      }
    }
    return out;
  } catch {
    return {};
  }
}

export function recordPresetUsage(
  presetId: string,
  now: number = Date.now(),
): PresetUsageMap {
  const map = loadPresetUsage();
  const prev = map[presetId];
  const next: PresetUsageMap = {
    ...map,
    [presetId]: {
      count: (prev?.count ?? 0) + 1,
      lastUsed: now,
    },
  };
  try {
    if (typeof localStorage !== "undefined") {
      localStorage.setItem(USAGE_KEY, JSON.stringify(next));
    }
  } catch {
    // ignore storage quota / privacy errors
  }
  return next;
}

export function sortPresetsByMode(
  presets: Preset[],
  mode: PresetSortMode,
  usage: PresetUsageMap,
): Preset[] {
  if (mode === "default") return presets;
  const indexed = presets.map((preset, index) => ({ preset, index }));
  indexed.sort((a, b) => {
    const ua = usage[a.preset.id];
    const ub = usage[b.preset.id];
    if (mode === "frequent") {
      const countDiff = (ub?.count ?? 0) - (ua?.count ?? 0);
      if (countDiff !== 0) return countDiff;
      const recDiff = (ub?.lastUsed ?? 0) - (ua?.lastUsed ?? 0);
      if (recDiff !== 0) return recDiff;
      return a.index - b.index;
    }
    // "recent"
    const recDiff = (ub?.lastUsed ?? 0) - (ua?.lastUsed ?? 0);
    if (recDiff !== 0) return recDiff;
    const countDiff = (ub?.count ?? 0) - (ua?.count ?? 0);
    if (countDiff !== 0) return countDiff;
    return a.index - b.index;
  });
  return indexed.map((item) => item.preset);
}

export function loadSortMode(): PresetSortMode {
  try {
    if (typeof localStorage === "undefined") return "default";
    const raw = localStorage.getItem(SORT_KEY);
    if (raw === "frequent" || raw === "recent" || raw === "default") return raw;
    return "default";
  } catch {
    return "default";
  }
}

export function saveSortMode(mode: PresetSortMode): void {
  try {
    if (typeof localStorage !== "undefined") {
      localStorage.setItem(SORT_KEY, mode);
    }
  } catch {
    // ignore
  }
}

export function getRememberedTarget(presetId: string): string | null {
  try {
    if (typeof localStorage === "undefined") return null;
    const raw = localStorage.getItem(TARGET_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    const val = parsed?.[presetId];
    return typeof val === "string" && val.length > 0 ? val : null;
  } catch {
    return null;
  }
}

export function rememberTarget(presetId: string, edid: string): void {
  try {
    if (typeof localStorage === "undefined") return;
    const raw = localStorage.getItem(TARGET_KEY);
    const parsed =
      raw && typeof JSON.parse(raw) === "object"
        ? (JSON.parse(raw) as Record<string, string>)
        : {};
    parsed[presetId] = edid;
    localStorage.setItem(TARGET_KEY, JSON.stringify(parsed));
  } catch {
    // ignore
  }
}
