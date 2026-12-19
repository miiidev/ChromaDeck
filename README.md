# ChromaDeck

Per-monitor display color profile manager for Windows. Save color presets — brightness, contrast, gamma, per-channel RGB gains, saturation, digital vibrance, hue, ICC profiles, and optional DDC/CI physical monitor backlight — and apply, pin, schedule, hotkey, or auto-apply them per monitor from a single mastering-console UI. Your displays, your colors: one editor for NVIDIA, AMD, Intel, and standard displays, with every hardware difference resolved honestly underneath.

## Features

- **Global presets, per-monitor pins** — presets are monitor-agnostic and apply to any display (identified by EDID, stable across docking, reconnects, and reboots); pin one preset per monitor for background enforcement and automatic re-apply on launch. Quitting ChromaDeck or shutting down Windows restores displays to neutral defaults (including dissociating ChromaDeck-managed ICC profiles and restoring DDC/CI backlight) and clears unpinned manual applies, while pinned presets remain saved for next launch. Monitors are user-renamable.
- **Empty by default** — fresh installs start with an idle library: no seeded preset, nothing pinned or applied.
- **One editor, every GPU vendor** — the same Split-Pane Preset Studio drives **NVIDIA (NVAPI)**, **AMD (ADLX)**, **Intel (IGCL)**, and **Basic (GDI)** displays. Capabilities are queried per physical display (hybrid-graphics laptops route their internal panel and external monitors independently) and reported transparently in the Apply dialog before writing.
- **Per-channel RGB gains & live calibration workbench** — fine-tune gamma, brightness, contrast, vibrance, saturation, hue, and independent Red/Green/Blue gains (`0.50–1.50`) with neutral detent notches, inline click-to-type numeric pills, live before/after 10-swatch preview, **Live preview** on hardware, and **Capture** from NVIDIA displays.
- **Opt-in DDC/CI physical backlight (VCP `0x10`)** — optionally control real monitor OSD backlight brightness (`0–100%`) per preset via Windows `Dxva2`. Off by default; captures pre-apply panel brightness so **Reset**, auto-apply **Revert**, or **Quit** restores your original panel backlight cleanly.
- **Windows 11 HDR & ACM resilience** — detects active HDR and Windows 11 Auto Color Management (ACM) across all GPU vendors via `DisplayConfig` and listens for `WM_DISPLAYCHANGE` / `WM_SETTINGCHANGE` (`Win+Alt+B` hotkeys, display hot-plug) for instant UI updates and safe SDR pause/resume.
- **ICC profiles & opt-in dissociation** — bundle `.icc`/`.icm` files into presets, associate them per monitor, and optionally dissociate ChromaDeck-managed ICC profiles via Reset All or `Shift+Click` on Reset.
- **Auto-apply per program** — pick running apps from a live combobox or browse `.exe` paths. With **Auto-apply** switched on, presets apply automatically when a mapped program takes focus and revert cleanly when it leaves.
- **Global hotkeys** — bind system-wide keyboard shortcuts (e.g., `Ctrl+Alt+F1`) to any preset from Preset Studio so you can apply presets from anywhere, including inside fullscreen games (global cycle and reapply shortcuts are also supported via `settings.json`).
- **Time-of-day schedules** — schedule presets per monitor with clean overnight midnight wrap-around (`21:00 → 07:00`) and a live 24-hour visual timeline. Clear precedence order: `1 · Pinned › 2 · Auto-apply › 3 · Schedule › 4 · Manual`.
- **Portable preset sharing & diagnostics** — export/import single presets or your entire library as self-contained `.chromadeck.json` bundles (with embedded hex-encoded, SHA-256 verified ICC profiles), and export redacted hardware/log diagnostics reports for troubleshooting.
- **Scriptable CLI** — drive ChromaDeck headless from scripts, shortcuts, or Stream Deck (`--apply`, `--pin`, `--reset`, `--reset-all`, `--reapply`, `--auto-apply`, `--headless`).
- **Accessible WhatIf console UI** — Flat Dark Minimal theme with Instrument Sans + IBM Plex Mono typography, live 8-swatch optical spectrums, drag-and-drop cartridges, arrow-key roving keyboard navigation, WCAG AA contrast, `prefers-reduced-motion` support, and tray-native single-instance operation with signed in-app auto-updates.

## Installation (Windows 10/11 x64)

Download from the [releases page](https://github.com/miiidev/ChromaDeck/releases) or build it yourself:

| File | What it is |
|---|---|
| `ChromaDeck_*_x64_en-US.msi` | Standard Windows installer (recommended) |
| `ChromaDeck_*_x64-setup.exe` | NSIS setup wizard |
| `ChromaDeck_*_x64-portable.zip` | Portable ZIP (exe + license + marker, unzip and run — settings stay in a `data` folder next to the exe, nothing in AppData) |
| `*.sig` | Ed25519 (minisign) updater signatures |

Requirements: Windows 10/11 x64 and the WebView2 runtime (preinstalled on Windows 10 1809+ and Windows 11).

## Display support

Availability is queried per physical display at runtime — never guessed from GPU brand:

| Adjustment | NVIDIA (NVAPI) | AMD (ADLX) | Intel (IGCL) | Basic (GDI) |
|---|---|---|---|---|
| Gamma | ✓ | ✓ | ✓ | ✓ |
| Brightness | ✓ | ✓ | ✓ | ✓ |
| Contrast | ✓ | ✓ | ✓ | ✓ |
| RGB gains | ✓ | ✓ | ✓ | ✓ |
| Saturation | — | ✓ | ✓ | — |
| Digital vibrance | ✓ | — | — | — |
| Hue | ✓ | ✓ | ✓ | — |
| ICC profile | ✓ | ✓ | ✓ | ✓ |
| DDC/CI Backlight (`VCP 0x10`) | ✓* | ✓* | ✓* | ✓* |

*\*Requires a monitor with DDC/CI enabled in its OSD (internal laptop eDP panels typically do not expose DDC/CI and are cleanly detected and negative-cached).*

Known limitations, stated plainly:

- **HDR** — when HDR is active on a display, SDR LUT/color presets are paused and clearly flagged (`HDR active — SDR presets paused · Press Win+Alt+B to switch to SDR`). Returning to SDR automatically triggers a fresh enforcement check.
- **Windows 11 ACM** — SDR displays running Auto Color Management display an `ACM` badge so you know Windows color management is active alongside driver curves.
- **Intel restore & pinning** — Intel reset restores the pre-apply baseline captured in the current session, verified by read-back. Background drift enforcement skips Intel displays to preserve that baseline; use **Reapply** after an external change.
- **Apply verification** — every apply reports per-adjustment outcomes (`APPLIED` / `SKIPPED` / `FAILED`). Use **Probe** on any monitor card for live hardware read-back.

## CLI Reference

Control a running or headless ChromaDeck installation directly from PowerShell, batch files, or macro pads:

| Command | Description |
|---|---|
| `ChromaDeck.exe --apply "<Preset>" [--monitor "<Name/EDID/Index>\|all"] [--pin]` | Apply a preset by name, title, or ID to the foreground, specified, or all connected monitors (optionally pinning it) |
| `ChromaDeck.exe --reset [--monitor "<Name/EDID/Index>\|all"] [--clear-icc]` | Restore display(s) to neutral defaults, clear pins/applied state (and optionally dissociate ChromaDeck ICC profiles) |
| `ChromaDeck.exe --reset-all [--clear-icc]` | Reset all connected monitors and clear all pins |
| `ChromaDeck.exe --reapply` | Force a background enforcement pass across all pinned monitors |
| `ChromaDeck.exe --auto-apply <on\|off\|toggle>` | Turn foreground auto-apply on, off, or toggle it |
| `ChromaDeck.exe --headless` (or `--quiet`) | Launch minimized to the system tray without showing the main window |

## Keyboard Navigation & Accessibility

- **`/` or `Ctrl+F`** — Focus preset search (`Esc` clears or blurs).
- **Arrow keys (`←`/`→`/`↑`/`↓`), `Home`, `End`** — Roving focus across Preset cartridges and Monitor calibration bays.
- **`Enter` / `Space`** on a focused preset card — Open Apply dialog.
- **`E`** on a focused preset card — Open Preset Studio editor.
- **`Delete` / `Backspace`** on a focused preset card — Open Delete confirmation dialog.
- **Double-click any slider track** in Preset Studio — Snap straight to neutral detent.
- **Click any numeric pill** in Preset Studio — Type an exact value.
- All text tokens clear **WCAG AA (≥ 4.5:1)** contrast, focus rings are `3px` mint (`#5eead4`), status transitions announce via a polite `aria-live` region, and `prefers-reduced-motion: reduce` cleanly disables spatial motion.

## Auto-updater

ChromaDeck checks for signed updates on startup and on demand via **Updates** in the top instrument bar. Downloads are verified against the embedded Ed25519 (minisign) public key before execution — unsigned or tampered updates never run. Clicking **Remind me later** suppresses startup prompts for 24 hours; manual checks always override suppression.

## Troubleshooting

**A monitor still looks wrong after Reset.** Reset restores driver curves, vibrance/hue, and session DDC/CI backlight and verifies by read-back:
- Click **Probe** on the monitor card to inspect live hardware state (`backend`, `vib`, `hue`, `ramp`/`lut`).
- Check Windows Settings → System → Display (Night Light off, HDR off via `Win+Alt+B`).
- Check OEM color utilities (NVIDIA Control Panel, AMD Software, Intel Graphics Command Center, LegionZone, Dell PremierColor).
- Use **Reset all** with **Also dissociate ChromaDeck ICC profiles** checked (or `Shift+Click` on a monitor's **Reset** button) if an ICC profile needs to be dissociated.
- Click **Diagnostics** in the top bar to export a redacted hardware + log report.

## How it works

- **Frontend:** React 19 + TypeScript 6 + Vite 8 + Tailwind CSS v4 (`src/App.css`, see [DESIGN.md](DESIGN.md)).
- **Backend:** Rust via Tauri v2 (`src-tauri/src/`): `monitor.rs` (EDID tree + DisplayConfig HDR/ACM), `backend/` (`ColorBackend` trait with `nvapi`, `amd` ADLX, `intel` IGCL, and `gdi`), `ddcci.rs` (VCP `0x10` backlight + session baseline), `display_events.rs` (`WM_DISPLAYCHANGE`/`WM_SETTINGCHANGE`), `hotkeys.rs`, `schedule.rs`, `bundle.rs` (`.chromadeck.json`), `diagnostics.rs`, `cli.rs`, `enforce.rs`, `auto_apply*.rs`, `identify.rs`, and `updater.rs`.
- **Data lives in** `%LOCALAPPDATA%\ChromaDeck\` (or `./data` next to the portable exe, or `CHROMADECK_DATA_DIR`).

## Development

Prerequisites: Node.js 20+, Rust stable toolchain.

```powershell
npm install                                      # frontend deps
npm run tauri dev                                # dev app with hot-reload
npx tsc --noEmit                                 # TypeScript typecheck
npm test                                         # frontend unit tests (vitest)
cargo test --manifest-path src-tauri/Cargo.toml  # Rust backend tests
npm run build                                    # production frontend build
npx playwright test --workers=2                  # browser E2E + visual/a11y suite
npm run tauri build                              # release installers -> src-tauri/target/release/bundle/
npm run bundle:portable                          # portable ZIP (after tauri build)
```

Running `npm run dev` serves the UI in a browser with built-in demo data for rapid UI and Playwright work.

## Acknowledgements

- [nvBrightness](https://github.com/pbatard/nvBrightness) by Pete Batard — behavioral reference for NVIDIA's brightness transfer math (reimplemented, no code reused).
- [NvAPIWrapper](https://github.com/falahati/NvAPIWrapper) — reference for NVAPI interface IDs.
- [AMD ADLX SDK](https://github.com/GPUOpen-LibrariesAndSDKs/ADLX) — MIT-licensed public headers used for AMD struct/vtable definitions (see [NOTICE](NOTICE)).
- [Intel Graphics Control Library](https://github.com/intel/drivers.gpu.control-library) — public SDK header used for IGCL struct definitions (see [NOTICE](NOTICE)).
- Built with [Tauri](https://tauri.app/), React, and Tailwind CSS.

## License

MIT — see [LICENSE](LICENSE).
