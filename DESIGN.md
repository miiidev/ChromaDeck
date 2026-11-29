# ChromaDeck — WhatIf Mastering Console UI (Figma Source of Truth)

**Authoritative Figma File:** `Clo1XFSUUYwmvmP8NNYqeb` (`ChromaDeck-WhatIf` — 4 pages: `00 · Cover & Vision`, `01 · Tokens & Components`, `02 · Main Workspace`, `03 · Studio Dialogs`).

## Theme & Elevation Ladder

Flat Dark Minimal calibration console: near-black matte canvas with a four-step elevation ladder, `1px` hairline borders, single mint-teal primary accent (`#5eead4`), and per-preset tag color identity (`--tag`). Typography pairs **Instrument Sans** (display/UI) with **IBM Plex Mono** (IDs, telemetry, tabular metrics) — bundled offline via `@fontsource`.

| Token (`--color-*`) | Value | Role |
|---|---|---|
| `background` | `#060608` | Canvas, header, footer, inner cartridge wells |
| `surface` | `#0d0e11` | Left Calibration Bay, Preset Cartridges, toolbar inputs |
| `surface-raised` | `#15161a` | Monitor Bay cards, dialogs, dropdowns, drag ghost, toasts |
| `surface-hover` | `#1b1d22` | Hover fills, slider track, segmented active thumb |
| `border` | `rgba(255,255,255,0.06)` | Hairline borders |
| `border-hover` | `rgba(255,255,255,0.12)` | Interactive & raised borders |
| `ring` | `#5eead4` | `3px` focus rings |
| `foreground` | `#f4f1ea` | Primary text (bone white) |
| `muted-foreground` | `#a1a7af` | Secondary text, labels |
| `subtle-fg` | `#949ba5` | Tertiary mono metadata (≥ 5.6:1 AA on every surface) |
| `primary` | `#5eead4` | Primary fills, active toggles, neutral detent pulse |
| `primary-foreground` | `#060608` | Ink on primary fills |
| `primary-subtle` | `rgba(94, 234, 212, 0.12)` | Active chips, selected target tint |
| `primary-border` | `rgba(94, 234, 212, 0.3)` | Accent borders |
| `destructive` / `destructive-text` | `#ef4444` / `#f87171` | Destructive fills / AA red text & HDR pause state |
| `destructive-subtle` / `destructive-border` | `rgba(239,68,68,0.14)` / `rgba(239,68,68,0.45)` | HDR alert badges & partial-apply ledgers |
| `warning` / `warning-subtle` / `warning-border` | `#fbbf24` / `12%` / `40%` | DDC/CI hardware backlight controls & badges |
| `rgb-red` / `rgb-green` / `rgb-blue` | `#ef4444` / `#4ade80` / `#60a5fa` | Per-channel RGB Gain sliders & pills |
| `schedule-night` / `schedule-day` | `#818cf8` / `#38bdf8` | Overnight vs daytime 24h schedule timeline segments |

## WCAG AA Contrast Table (Computed)

| Foreground | Background | Ratio | Level |
|---|---|---|---|
| `#f4f1ea` (foreground) | `#060608` / `#0d0e11` / `#15161a` | **16.0–17.9:1** | AAA |
| `#a1a7af` (muted) | `#0d0e11` (surface) | **8.0:1** | AAA |
| `#949ba5` (subtle-fg) | `#0d0e11` / `#1b1d22` | **6.2:1 / 5.6:1** | AA |
| `#060608` (ink) | `#5eead4` (primary fill) | **13.7:1** | AAA |
| `#f87171` (destructive-text) | `#15161a` (raised) | **6.5:1** | AA |
| `#fbbf24` (warning) | `#0d0e11` (surface) | **12.1:1** | AAA |
| `#818cf8` (schedule-night) | `#0d0e11` (surface) | **6.6:1** | AA |
| `#38bdf8` (schedule-day) | `#0d0e11` (surface) | **9.7:1** | AAA |

## Workspace Architecture — Asymmetric Mastering Patchbay

Default desktop window: **`1360×860`** (`minWidth: 920`, `minHeight: 640`).

1. **Top Instrument Bar (`h-[64px]`, `[data-slot="instrument-bar"]`)**:
   - Left: `28px` seven-tile logo mark + `ChromaDeck` (`18px` Instrument Sans SemiBold) + bordered `v{version}` mono pill.
   - Right: tactile `HardwareToggle` switches (`Auto-apply`, `Autostart`) + divider + `Schedules [count]`, `Reapply`, `Diagnostics`, `Updates`.
2. **Left Monitors Calibration Bay (`w-[clamp(324px,26vw,396px)]`, `[data-slot="calibration-bay"]`)**:
   - Fixed-height `36px` header (`MONITORS (N)` · `Reset all` · `Identify`) that swaps **in-place** to the `"Apply to all monitors"` drop bar while dragging (`0px` vertical layout shift).
   - Hardware Monitor Bay cards (`[data-slot="monitor-screen"]`) with 5 states (`PINNED`, `DEFAULT`, `DROP HERE`, `OFFLINE`, `HDR`) + `ACM` badge, live 8-swatch optical spectrum strip, fixed-height (`min-h-[38px]`) inner cartridge slot (`0px` height jump on hover), inline `Probe`/`Reset` readout well, and `Reset` / `Probe` / `Unpin` footer.
3. **Right Preset Library Deck (`max-w-[1220px]` centered, `[data-slot="preset-deck"]`)**:
   - Toolbar: `PRESETS (N)`, category `Select`, fluid search input with `/` keycap, `Import`, `Export`, mint `+ Create preset`, and sliding-thumb Grid/Carousel segmented switcher.
   - Color Specimen Cartridges (`[data-slot="card"]`): live 8-swatch optical spectrum header (`[data-slot="preset-spectrum"]`), `PresetTag` + title + category, metadata chips (`AUTO`, `IN USE`, `ICC`, shortcut, program, schedule window, amber `☀ BL N%`), 5-cell tabular metric strip (`GAM | BRI | CON | VIB | SAT`, `[data-slot="preset-metrics"]`), and `Apply →` + icon action strip (`Unpin`, `Edit`, `Duplicate`, `Export`, `Delete`).
   - Bottom Tip + live applied monitor summary strip.
4. **Bottom Telemetry Strip (`h-[44px]`, `[data-slot="telemetry-strip"]`)**:
   - Health indicator dot (`health-pulse` ring on state change) + `ENFORCEMENT OK · N PRESETS · X OF Y MONITORS CONNECTED · Z PINNED` + transient right-side status readout, mirrored to a visually hidden `aria-live="polite"` announcer (`[data-slot="a11y-announcer"]`).

## Studio Dialogs & Overlays

- **Split-Pane Preset Studio (`1140px`, `PresetEditor.tsx`)**: Pinned header & `Cancel` / `Save preset` footer; left sticky optical preview (`ORIGINAL` / `ADJUSTED` 10-swatch strips, Hardware Target + `Live preview` + `Capture`, Identity + Tag Colour & 8 Shapes) paired with right `COLOUR PARAMETERS` (6 bipolar neutral-detent sliders + nested `RGB CHANNEL GAINS`), amber `HARDWARE BACKLIGHT (DDC/CI)` opt-in card, dashed `ICC Profile` row, and `AUTO-APPLY PROGRAMS` + `Global shortcut` recorder.
- **Apply Dialog (`560px`)**: Per-monitor radio target picker with GPU backend capability disclosure and structured `APPLIED` / `SKIPPED` / `FAILED` partial-apply ledger.
- **Display Schedules (`780px`)**: `PRECEDENCE` pill breadcrumb (`1 · Pinned › 2 · Auto-apply › 3 · Schedule › 4 · Manual`), rule rows with color-coded `FROM`/`TO` inputs, and live 24-hour visual timeline bars (`00:00..24:00`) supporting midnight wrap-around.
- **Confirm & Update Dialogs (`440px`)**: `ResetAllConfirmDialog` (with opt-in ICC dissociation checkbox), `DeletePresetDialog` (with tinted specimen summary), and `UpdateDialog` (with release notes & download progress bar).
- **Optical Calibration Reticle HUD (`IdentifyOverlay.tsx`)**: Full-monitor click-through HUD with crosshairs, 4 mint corner brackets, large display index, and inset `MONITOR IDENTITY CHAIN` well.

## Motion & Micro-Interaction System

CSS-first (`src/App.css` + `src/lib/motion.ts`), strictly GPU-composited (`transform`, `opacity`, `color`, `background-color`, `border-color`, `box-shadow` — zero `transition: all`, zero layout-property animation, `0ms` drag/slider lag):

- **Lifted buttons (`.btn-3d`)**: Clean `translateY(-2px)` lift + soft shadow on hover (`160ms --ease-out`), `translateY(0.5px)` press (`70ms`), zero rotation/text-zoom.
- **Prism Wave**: Hovering a Preset Cartridge ripples its 8 optical spectrum swatches left-to-right (`24ms` stagger, `360ms`).
- **Pointer-Tracked Specular Glint**: Tag-tinted radial sheen across Preset Cartridges via direct DOM CSS vars (`[data-slot="card-glint"]`, zero React re-renders).
- **In-Place Icon Confirmation Morphs**: `Reapply`, `Diagnostics`, `Import`, `Export`, `Duplicate`, `Reset`, and `Probe` cross-morph to a mint `✓` check for ~1.3s on success.
- **Slider Neutral-Detent Pulse**: Crossing or snapping to a slider's neutral detent triggers a crisp `280ms` mint notch pulse (`detent-pulse`).
- **Semantic Icon Micro-Triggers**: `+` rotates `90°`, `RefreshCw` nudges `45°`, `Clock` ticks `-14°`, `Upload`/`Download` nudge vertically, `Sparkles` glints, `Apply →` glides forward.
- **Vertical Scroll-Edge Dissolve (`.scroll-fade-y`)**: Dynamic `useScrollFade` hook softens overflowing scroll edges instead of hard rectangular cuts.
- **Reduced Motion**: `@media (prefers-reduced-motion: reduce)` disables all spatial motion/transforms and card glint while preserving color/opacity state feedback.
