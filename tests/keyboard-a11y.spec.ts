import { expect, test } from "@playwright/test";

test.describe("Phase 7 — Keyboard Deck Navigation, Live Announcements & Reduced Motion", () => {
  test("roving arrow keys navigate preset grid and E / Enter / Delete open dialogs", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1360, height: 860 });
    await page.goto("/");
    await page.waitForTimeout(350);

    const cards = page.locator('[data-slot="preset-deck"] [data-slot="card"]');
    const count = await cards.count();
    expect(count).toBeGreaterThanOrEqual(4);

    // Focus first preset card
    await cards.nth(0).focus();
    await expect(cards.nth(0)).toBeFocused();

    // ArrowRight -> card 1, ArrowLeft -> card 0
    await page.keyboard.press("ArrowRight");
    await expect(cards.nth(1)).toBeFocused();
    await page.keyboard.press("ArrowLeft");
    await expect(cards.nth(0)).toBeFocused();

    // End -> last card, Home -> first card
    await page.keyboard.press("End");
    await expect(cards.nth(count - 1)).toBeFocused();
    await page.keyboard.press("Home");
    await expect(cards.nth(0)).toBeFocused();

    // ArrowDown -> moves down by one row (3 columns at 1360px -> card 3)
    await page.keyboard.press("ArrowDown");
    await expect(cards.nth(3)).toBeFocused();
    await page.keyboard.press("ArrowUp");
    await expect(cards.nth(0)).toBeFocused();

    // Enter -> opens Apply dialog
    await page.keyboard.press("Enter");
    const applyDialog = page.getByRole("dialog");
    await expect(applyDialog).toBeVisible();
    await expect(applyDialog.getByText("APPLY PRESET", { exact: true })).toBeVisible();
    await applyDialog.getByRole("button", { name: "Cancel" }).click();
    await expect(applyDialog).toHaveCount(0);

    // E -> opens Preset Studio editor
    await cards.nth(0).focus();
    await page.keyboard.press("e");
    const editorDialog = page.getByRole("dialog");
    await expect(editorDialog).toBeVisible();
    await expect(editorDialog.getByText(/Fine-tune your display perspective/i)).toBeVisible();
    await editorDialog.getByRole("button", { name: "Cancel" }).click();
    await expect(editorDialog).toHaveCount(0);

    // Delete -> opens Delete confirmation dialog
    await cards.nth(0).focus();
    await page.keyboard.press("Delete");
    const deleteDialog = page.getByRole("dialog");
    await expect(deleteDialog).toBeVisible();
    await expect(deleteDialog.getByRole("button", { name: /Delete preset/i })).toBeVisible();
    await deleteDialog.getByRole("button", { name: "Cancel" }).click();
    await expect(deleteDialog).toHaveCount(0);
  });

  test("roving arrow keys navigate monitor bay cards and aria-live announces outcomes", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1360, height: 860 });
    await page.goto("/");
    await page.waitForTimeout(350);

    const monitors = page.locator('[data-slot="calibration-bay"] [data-slot="monitor-screen"]');
    const monCount = await monitors.count();
    expect(monCount).toBeGreaterThanOrEqual(2);

    await monitors.nth(0).focus();
    await expect(monitors.nth(0)).toBeFocused();
    await page.keyboard.press("ArrowDown");
    await expect(monitors.nth(1)).toBeFocused();
    await page.keyboard.press("ArrowUp");
    await expect(monitors.nth(0)).toBeFocused();
    await page.keyboard.press("End");
    await expect(monitors.nth(monCount - 1)).toBeFocused();
    await page.keyboard.press("Home");
    await expect(monitors.nth(0)).toBeFocused();

    // Clicking Reapply updates the visually hidden polite live announcer
    await page.getByRole("button", { name: /Reapply/i }).click();
    const announcer = page.locator('[data-slot="a11y-announcer"]');
    await expect(announcer).toHaveAttribute("aria-live", "polite");
    await expect(announcer).toContainText(/Reapplied|Reapply/i);
  });

  test("prefers-reduced-motion disables spatial animations cleanly", async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.setViewportSize({ width: 1360, height: 860 });
    await page.goto("/");
    await page.waitForTimeout(250);

    const glintDisplay = await page
      .locator('[data-slot="card-glint"]')
      .first()
      .evaluate((el) => getComputedStyle(el).display);
    expect(glintDisplay).toBe("none");

    const createBtn = page.getByRole("button", { name: /Create preset/i });
    await createBtn.hover();
    const transform = await createBtn.evaluate((el) => getComputedStyle(el).transform);
    expect(transform).toBe("none");
  });
});
