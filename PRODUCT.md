# Product

## Register

product

## Users

Multi-monitor Windows power users who calibrate their displays: gamers tuning vibrance and gamma per title, designers and photographers keeping panels consistent, and display enthusiasts running mixed GPU setups (NVIDIA, AMD, Intel, and hybrid-graphics laptops). Context: at their desk, mid-workflow, often mid-game. Primary task on any given screen: pick, hotkey, schedule, or auto-apply a preset to the right monitor, and get back to what they were doing.

## Product Purpose

ChromaDeck is a per-monitor display color profile manager for Windows. It saves color presets (brightness, contrast, gamma, per-channel RGB gains, saturation, digital vibrance, hue, ICC profiles, and opt-in DDC/CI hardware backlight) and applies, pins, schedules, hotkeys, or auto-applies them per monitor from a single mastering-console UI, restoring them automatically when games, HDR toggles, or driver updates stomp them. The user edits one universal profile; ChromaDeck resolves which adjustments the targeted display can actually take — NVIDIA NVAPI, AMD ADLX, Intel IGCL, basic OS GDI, or DDC/CI — and reports the result honestly per adjustment.

## First run

Fresh installs start with an empty library: no seeded preset, nothing pinned or applied. A preset only exists because the user created it, so highlighting always means a real user action.

## Brand Personality

Precise, technical, confident. A calibration instrument, not a toy and not a marketing page. The interface should feel like a hardware mastering deck: exact tabular numbers, stated neutral detents, live optical spectrums, no hand-waving. Emotion on first successful apply: quiet satisfaction — the tool did exactly what it said.

## Anti-references

What this should NOT look like:

- Generic AI-SaaS dark dashboard: purple/blue gradient wash, glass cards, glowing blobs, ghost-card borders paired with heavy drop shadows.
- Gamer RGB kitsch: rainbow chrome, aggressive neon, esports angular clichés, animated rainbow accents.
- Flat gray enterprise admin: washed-out muted text on tinted surfaces, status communicated by hue alone with no shape or label backup.

## Design Principles

1. **The tool trusts the eye.** This is a color product; the interface practices calibration-grade exactness, numbers with stated neutrals, no decorative color that competes with the user's presets.
2. **Status is shape first, hue second.** Connected, pinned, HDR, ACM, warning, and offline states carry a distinct shape/icon and explicit label, so meaning survives color blindness and dim rooms.
3. **Density without clutter.** Power users want every control within reach, framed by generous negative space; transient feedback appears in place, confirms, and settles cleanly.
4. **Enforcement is silent, actions are decisive.** Background work never interrupts; foreground actions acknowledge input immediately in place (`Reapply`, `Reset`, `Probe`, `Export`, `Duplicate`), like a well-built instrument panel.
5. **Contrast is a working condition, not a theme.** The UI lives next to fullscreen games and color-critical work; it stays high-contrast, matte, and out of the way.
6. **Capabilities are reported, never assumed.** Availability comes from the targeted display's backend, per adjustment; the Apply dialog reports unsupported adjustments with their reason before you apply, partial applies show an explicit `APPLIED` / `SKIPPED` / `FAILED` ledger, and **Probe** reads back live hardware state.

## Accessibility & Inclusion

Completed in Phase 7 (`v1.0.0`):
- **WCAG AA Contrast**: Every text token clears ≥ 4.5:1 AA on every surface in the elevation ladder (`#f4f1ea` 16.0–17.9:1, `#a1a7af` 8.0:1, `#949ba5` 5.6–6.2:1, `#5eead4` 13.7:1, `#f87171` 6.5:1, `#fbbf24` 12.1:1).
- **Non-hue Status Encoding**: Every monitor state (`PINNED`, `DEFAULT`, `AUTO`, `DROP HERE`, `OFFLINE`, `HDR`, `ACM`) and preset tag (`8` selectable shapes + color) carries explicit text labels and distinct geometry.
- **Keyboard Deck Navigation**: Full arrow-key roving focus (`ArrowLeft`/`ArrowRight`/`ArrowUp`/`ArrowDown`/`Home`/`End`) across both the Preset Library Deck and Monitor Calibration Bay, with `Enter`/`Space` (Apply), `E` (Edit), `Delete`/`Backspace` (Delete), `/` & `Ctrl+F` (Search), and `3px` mint focus rings (`--color-ring`).
- **Live Announcements & Reduced Motion**: Visually hidden polite `aria-live="polite"` status announcer (`[data-slot="a11y-announcer"]`) announces apply, reapply, auto-apply, schedule, and export outcomes; `@media (prefers-reduced-motion: reduce)` cleanly suppresses spatial animations and transforms while preserving color/opacity feedback.
