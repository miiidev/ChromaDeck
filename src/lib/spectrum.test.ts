import { describe, expect, it } from "vitest";
import { computePresetSpectrum, scheduleTimelineSegments } from "./spectrum";

describe("computePresetSpectrum", () => {
  it("returns 8 hex colors and shifts brightness/warmth visibly", () => {
    const neutral = computePresetSpectrum({
      brightness: 50,
      contrast: 50,
      gamma: 1.0,
      rgb_gains: [1, 1, 1],
      vibrance: 50,
      saturation: 50,
      hue_deg: 0,
    });
    const warm = computePresetSpectrum({
      brightness: 60,
      contrast: 55,
      gamma: 1.5,
      rgb_gains: [1.15, 1.0, 0.85],
      vibrance: 65,
      saturation: 50,
      hue_deg: 0,
    });
    expect(neutral).toHaveLength(8);
    expect(warm).toHaveLength(8);
    for (const hex of [...neutral, ...warm]) {
      expect(hex).toMatch(/^#[0-9a-f]{6}$/);
    }
    expect(warm).not.toEqual(neutral);
  });
});

describe("scheduleTimelineSegments", () => {
  it("computes single segment for daytime window", () => {
    const res = scheduleTimelineSegments("09:00", "18:00");
    expect(res).not.toBeNull();
    expect(res!.overnight).toBe(false);
    expect(res!.durationHours).toBe(9);
    expect(res!.segments).toHaveLength(1);
    expect(res!.segments[0].leftPercent).toBeCloseTo(37.5, 2);
    expect(res!.segments[0].widthPercent).toBeCloseTo(37.5, 2);
  });

  it("splits overnight window across midnight cleanly", () => {
    const res = scheduleTimelineSegments("21:00", "07:00");
    expect(res).not.toBeNull();
    expect(res!.overnight).toBe(true);
    expect(res!.durationHours).toBe(10);
    expect(res!.segments).toHaveLength(2);
    expect(res!.segments[0].leftPercent).toBe(0);
    expect(res!.segments[0].widthPercent).toBeCloseTo((7 / 24) * 100, 2);
    expect(res!.segments[1].leftPercent).toBeCloseTo((21 / 24) * 100, 2);
    expect(res!.segments[1].widthPercent).toBeCloseTo((3 / 24) * 100, 2);
  });

  it("rejects equal or malformed times", () => {
    expect(scheduleTimelineSegments("21:00", "21:00")).toBeNull();
    expect(scheduleTimelineSegments("99:00", "07:00")).toBeNull();
  });
});
