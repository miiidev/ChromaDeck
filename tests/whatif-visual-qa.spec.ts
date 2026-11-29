import { expect, test } from "@playwright/test";

const SCRATCH_DIR =
  "C:/Users/Ahmad Syahmi/.gemini/antigravity-cli/brain/fd4a5cdc-d6cd-4e1c-a48f-47286d322183/scratch";

test("WhatIf Visual QA — Main Workspace, Split-Pane Workbench, Apply, and 24h Schedules", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1360, height: 860 });
  await page.goto("/");
  await page.waitForTimeout(550);

  // 1. Main Workspace (1360x860 default window + 1920x1080 full-windowed big monitor)
  await expect(page.locator('[data-slot="instrument-bar"]')).toBeVisible();
  await expect(page.locator('[data-slot="calibration-bay"]')).toBeVisible();
  await expect(page.locator('[data-slot="preset-deck"]')).toBeVisible();
  await expect(page.locator('[data-slot="telemetry-strip"]')).toBeVisible();
  await expect(page.locator('[data-slot="preset-spectrum"]').first()).toBeVisible();
  await expect(page.locator('[data-slot="preset-metrics"]').first()).toBeVisible();
  await page.screenshot({ path: `${SCRATCH_DIR}/whatif-workspace-1360x860.png` });

  await page.setViewportSize({ width: 1920, height: 1080 });
  await page.waitForTimeout(200);
  await page.screenshot({ path: `${SCRATCH_DIR}/whatif-workspace-1920x1080.png` });

  await page.setViewportSize({ width: 1360, height: 860 });
  await page.waitForTimeout(200);

  // 2. Apply Dialog
  await page.locator('[data-slot="card"]').first().getByRole("button", { name: /^Apply preset / }).click();
  await expect(page.getByRole("dialog")).toBeVisible();
  await page.waitForTimeout(300);
  await page.screenshot({ path: `${SCRATCH_DIR}/whatif-apply-dialog.png` });
  await page.getByRole("dialog").getByRole("button", { name: "Cancel" }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);

  // 3. Split-Pane Preset Studio Workbench (1280x900)
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.locator('[data-slot="card"]').first().getByRole("button", { name: /^Edit preset / }).click();
  const editor = page.getByRole("dialog");
  await expect(editor).toBeVisible();
  // Turn on DDC/CI opt-in so we inspect amber Backlight slider in context too
  await editor.getByRole("checkbox", { name: /Control physical monitor backlight/i }).click();
  await page.waitForTimeout(300);
  await page.screenshot({ path: `${SCRATCH_DIR}/whatif-preset-studio.png` });
  await editor.getByRole("button", { name: "Cancel" }).click();
  await expect(editor).toHaveCount(0);

  // 4. Display Schedules — 24h Timeline
  await page.getByRole("button", { name: "Open display schedules" }).click();
  const sched = page.locator('[data-slot="schedule-dialog"]');
  await expect(sched).toBeVisible();
  await sched.getByRole("button", { name: "Add schedule" }).click();
  await page.waitForTimeout(300);
  await page.screenshot({ path: `${SCRATCH_DIR}/whatif-schedules-24h.png` });
  await sched.getByRole("button", { name: "Cancel" }).click();

  // 5. Responsive size transitions (960x680 & 920x640) — no horizontal overflow,
  //    soft vertical fade when scrolling, and Preset Studio footer stays pinned.
  for (const [w, h] of [
    [960, 680],
    [920, 640],
  ] as const) {
    await page.setViewportSize({ width: w, height: h });
    await page.waitForTimeout(200);
    const hasHorizontalOverflow = await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth + 1,
    );
    expect(hasHorizontalOverflow).toBe(false);
    await page.screenshot({ path: `${SCRATCH_DIR}/whatif-responsive-${w}x${h}.png` });
  }

  // Preset Studio at 960x680 stays 2-column with Save preset button pinned inside viewport
  await page.setViewportSize({ width: 960, height: 680 });
  await page.locator('[data-slot="card"]').first().getByRole("button", { name: /^Edit preset / }).click();
  const compactEditor = page.getByRole("dialog");
  await expect(compactEditor).toBeVisible();
  await page.waitForTimeout(300);
  const saveBtnBox = await compactEditor.getByRole("button", { name: /Save preset/i }).boundingBox();
  expect(saveBtnBox).not.toBeNull();
  expect((saveBtnBox?.y ?? 9999) + (saveBtnBox?.height ?? 0)).toBeLessThanOrEqual(680);
  await page.screenshot({ path: `${SCRATCH_DIR}/whatif-editor-960x680.png` });
  await compactEditor.getByRole("button", { name: "Cancel" }).click();

  // 6. Active Drag-over-Monitor hover on an EMPTY (DEFAULT) monitor:
  //    ensure ZERO edge clipping, ZERO vertical shift when drag starts, and
  //    ZERO card height jump when the slot switches to "Release to apply".
  await page.setViewportSize({ width: 1360, height: 860 });
  await page.waitForTimeout(200);
  const firstCard = page.locator('[data-slot="card"]').first();
  const defaultMonitor = page.locator('[data-slot="monitor-screen"]').nth(1);
  const cardBox = await firstCard.boundingBox();
  const monBefore = await defaultMonitor.boundingBox();
  expect(cardBox).not.toBeNull();
  expect(monBefore).not.toBeNull();
  if (cardBox && monBefore) {
    await page.mouse.move(cardBox.x + cardBox.width / 2, cardBox.y + 40);
    await page.mouse.down();
    await page.mouse.move(cardBox.x + cardBox.width / 2 - 20, cardBox.y + 40, { steps: 3 });
    await page.mouse.move(monBefore.x + monBefore.width / 2, monBefore.y + monBefore.height / 2, { steps: 8 });
    await page.waitForTimeout(220);
    const monHover = await defaultMonitor.boundingBox();
    expect(monHover).not.toBeNull();
    if (monHover) {
      expect(Math.abs(monHover.y - monBefore.y)).toBeLessThanOrEqual(1.5);
      expect(Math.abs(monHover.height - monBefore.height)).toBeLessThanOrEqual(1.5);
      expect(Math.abs(monHover.width - monBefore.width)).toBeLessThanOrEqual(1.5);
    }
    const clipCheck = await page.evaluate(() => {
      const scrollEl = document.querySelector('[data-slot="calibration-bay"] [data-drag-scroll="true"]');
      const cardEl = document.querySelectorAll('[data-slot="monitor-screen"]')[1];
      if (!scrollEl || !cardEl) return null;
      const sr = scrollEl.getBoundingClientRect();
      const cr = cardEl.getBoundingClientRect();
      return {
        leftClipped: cr.left < sr.left - 0.5,
        rightClipped: cr.right > sr.right + 0.5,
        topClipped: cr.top < sr.top - 0.5,
      };
    });
    expect(clipCheck).toEqual({ leftClipped: false, rightClipped: false, topClipped: false });
    await page.screenshot({ path: `${SCRATCH_DIR}/whatif-drag-drop-hover.png` });
    await page.mouse.up();
  }
});
