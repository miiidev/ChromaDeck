import { describe, it, expect } from "vitest";
import { sortPresetsByMode, type PresetUsageMap } from "./presetUsage";
import type { Preset } from "./types";

function makePreset(id: string, name: string): Preset {
  return {
    id,
    name,
    icc_hash: "",
    icc_filename: "",
    brightness: 50,
    contrast: 50,
    rgb_gains: [1, 1, 1],
    gamma: 1,
    vibrance: 50,
    saturation: 50,
    hue_deg: 0,
  };
}

const PRESETS = [
  makePreset("a", "Movie - Warm"),
  makePreset("b", "Gaming - Crisp"),
  makePreset("c", "Night - Soft"),
  makePreset("d", "Photo - sRGB"),
];

const USAGE: PresetUsageMap = {
  b: { count: 5, lastUsed: 1000 },
  c: { count: 2, lastUsed: 3000 },
  d: { count: 5, lastUsed: 2000 },
};

describe("presetUsage — sortPresetsByMode", () => {
  it("preserves original order in default mode", () => {
    expect(sortPresetsByMode(PRESETS, "default", USAGE).map((p) => p.id)).toEqual([
      "a",
      "b",
      "c",
      "d",
    ]);
  });

  it("orders by apply count descending with recency tiebreaker in frequent mode", () => {
    expect(sortPresetsByMode(PRESETS, "frequent", USAGE).map((p) => p.id)).toEqual([
      "d",
      "b",
      "c",
      "a",
    ]);
  });

  it("orders by lastUsed timestamp descending in recent mode", () => {
    expect(sortPresetsByMode(PRESETS, "recent", USAGE).map((p) => p.id)).toEqual([
      "c",
      "d",
      "b",
      "a",
    ]);
  });
});
