import { useState, useEffect, useCallback, useRef, useReducer } from "react";
import "./App.css";
import "@fontsource/instrument-sans/400.css";
import "@fontsource/instrument-sans/500.css";
import "@fontsource/instrument-sans/600.css";
import "@fontsource/instrument-sans/700.css";
import "@fontsource/ibm-plex-mono/400.css";
import "@fontsource/ibm-plex-mono/500.css";
import "@fontsource/ibm-plex-mono/600.css";
import {
  listMonitors,
  listPresets,
  listPins,
  listApplied,
  listSchedules,
  reapplyNow,
  getAutoApplyEnabled,
  setAutoApplyEnabled,
  listAutoApplied,
  exportDiagnostics,
  exportPresets,
  importPresets,
  checkForUpdate,
  downloadAndInstallUpdate,
  type AutoApplyEvent,
  type HotkeyEvent,
} from "./lib/tauri";
import { formatImportSummary } from "./lib/schedule";
import { version as appVersion } from "../package.json";
import type { Monitor, Preset, EnforceEvent, ScheduleOutcomeEvent, ScheduleRule } from "./lib/types";
import { applyAutoEvent, type AutoMap } from "./lib/autoApplyState";
import { updateStateReducer, initialUpdateState } from "./lib/autoUpdateState";
import { mergeMonitors } from "./lib/monitorMerge";
import { enable, disable, isEnabled } from "@tauri-apps/plugin-autostart";
import { open, save } from "@tauri-apps/plugin-dialog";
import { isTauri } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { replayEntrance } from "./lib/motion";
import { loadPresetUsage, recordPresetUsage, type PresetUsageMap } from "./lib/presetUsage";
import logoMark from "./assets/chromadeck-icon.svg";
import MonitorList from "./components/MonitorList";
import MonitorSidebar from "./components/MonitorSidebar";
import ApplyDialog from "./components/ApplyDialog";
import PresetEditor from "./components/PresetEditor";
import ScheduleDialog from "./components/ScheduleDialog";
import UpdateCheckButton from "./components/updater/UpdateCheckButton";
import UpdateDialog from "./components/updater/UpdateDialog";
import { DragAndDropProvider, useDragAndDrop } from "./components/DragAndDropContext";
import DragGhost from "./components/DragGhost";
import UndoToast from "./components/UndoToast";
import { HardwareToggle } from "@/components/ui/hardware-toggle";
import { Check, Download, FileDown, RefreshCw, Settings, SlidersHorizontal, Upload } from "lucide-react";
import { cn } from "cn";

// ── Update suppression ─────────────────────────────────────────────────────
// When the user clicks "Remind me later", suppress the update dialog for 24h.
// Clicking "Check for updates" manually always overrides the suppression.

const UPDATE_SUPPRESSED_KEY = "chromadeck.updateSuppressedUntil";
const SUPPRESS_MS = 24 * 60 * 60 * 1000;

function getUpdateSuppressedUntil(): number | null {
  try {
    const raw = localStorage.getItem(UPDATE_SUPPRESSED_KEY);
    if (!raw) return null;
    const ts = Number(raw);
    return Number.isFinite(ts) ? ts : null;
  } catch {
    return null;
  }
}

function setUpdateSuppressedUntil(ts: number): void {
  try {
    localStorage.setItem(UPDATE_SUPPRESSED_KEY, String(ts));
  } catch {
    // localStorage may be unavailable in some environments; fail silently.
  }
}

function isUpdateSuppressed(): boolean {
  const until = getUpdateSuppressedUntil();
  return until !== null && until > Date.now();
}

function AutostartToggle() {
  const [on, setOn] = useState<boolean | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    isEnabled().then(setOn).catch(() => setOn(false));
  }, []);
  const toggle = async () => {
    if (busy) return;
    const prev = on ?? false;
    const next = !prev;
    // Doherty Threshold: flip switch optimistically at 0ms, roll back on error
    setOn(next);
    setBusy(true);
    try {
      if (prev) await disable();
      else await enable();
    } catch {
      setOn(prev);
    } finally {
      setBusy(false);
    }
  };
  return (
    <HardwareToggle
      checked={on ?? false}
      onChange={() => void toggle()}
      disabled={busy}
      label="Autostart"
      ariaLabel="Launch ChromaDeck at Windows sign-in"
      title="Launch ChromaDeck at Windows sign-in"
    />
  );
}

/** Master switch for foreground auto-apply. Mirrors the tray checkbox. */
function AutoApplyToggle({ on, onChange }: { on: boolean; onChange: (next: boolean) => void }) {
  const [busy, setBusy] = useState(false);
  const toggle = async () => {
    if (busy) return;
    const prev = on;
    const next = !prev;
    // Doherty Threshold: immediate optimistic toggle, roll back on IPC failure
    onChange(next);
    setBusy(true);
    try {
      await setAutoApplyEnabled(next);
    } catch {
      onChange(prev);
    } finally {
      setBusy(false);
    }
  };
  return (
    <HardwareToggle
      checked={on}
      onChange={() => void toggle()}
      disabled={busy}
      label="Auto-apply"
      ariaLabel="Auto-apply mapped programs"
      title="Automatically apply presets when mapped programs take focus"
    />
  );
}

function SettingsMenu({
  appVersion,
  presetsCount,
  reapplying,
  reapplyDone,
  onReapply,
  exportingDiagnostics,
  diagnosticsDone,
  onExportDiagnostics,
  checkingUpdate,
  onCheckUpdate,
  onImportBundle,
  onExportLibrary,
  bundleBusy,
}: {
  appVersion: string;
  presetsCount: number;
  reapplying: boolean;
  reapplyDone: boolean;
  onReapply: () => Promise<void>;
  exportingDiagnostics: boolean;
  diagnosticsDone: boolean;
  onExportDiagnostics: () => Promise<void>;
  checkingUpdate: boolean;
  onCheckUpdate: () => Promise<void>;
  onImportBundle: () => Promise<void>;
  onExportLibrary: () => Promise<void>;
  bundleBusy: boolean;
}) {
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!menuOpen) return;
    const onPointerDown = (e: PointerEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setMenuOpen(false);
    };
    window.addEventListener("pointerdown", onPointerDown);
    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.removeEventListener("pointerdown", onPointerDown);
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [menuOpen]);

  const itemClass =
    "flex w-full items-center justify-between gap-3 rounded-[6px] px-2.5 py-2 text-left font-display text-[13px] font-medium text-foreground transition-colors hover:bg-surface-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-45";

  return (
    <div ref={menuRef} className="relative">
      <button
        type="button"
        data-slot="button"
        aria-haspopup="menu"
        aria-expanded={menuOpen}
        aria-label="Settings and utilities"
        title="Settings & utilities"
        onClick={() => setMenuOpen((v) => !v)}
        className={cn(
          "btn-3d inline-flex size-[36px] shrink-0 items-center justify-center rounded-[8px] border bg-surface text-muted-foreground transition-colors hover:border-white/22 hover:bg-surface-hover hover:text-foreground focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring",
          menuOpen ? "border-primary-border text-foreground" : "border-border-hover",
        )}
      >
        <Settings className="size-4 shrink-0" strokeWidth={1.75} aria-hidden="true" />
      </button>

      {menuOpen && (
        <div
          role="menu"
          aria-label="Settings and utilities"
          className="enter-slide-down absolute top-[calc(100%+8px)] right-0 z-50 flex w-[300px] flex-col gap-1.5 rounded-[10px] border border-border-hover bg-surface-raised p-2.5 shadow-[0_16px_40px_rgba(0,0,0,0.6)]"
        >
          <div className="flex items-center justify-between rounded-[6px] px-2.5 py-1.5">
            <span className="font-display text-[13px] font-medium text-foreground">
              Launch at Windows sign-in
            </span>
            <AutostartToggle />
          </div>

          <div className="my-0.5 h-px bg-border" />

          <button
            type="button"
            role="menuitem"
            disabled={bundleBusy}
            onClick={() => {
              setMenuOpen(false);
              void onImportBundle();
            }}
            className={itemClass}
          >
            <span className="inline-flex items-center gap-2">
              <Upload className="size-3.5 text-muted-foreground" strokeWidth={1.7} />
              Import preset bundle
            </span>
            <span className="mono text-[10.5px] text-subtle-fg">.chromadeck.json</span>
          </button>

          <button
            type="button"
            role="menuitem"
            disabled={bundleBusy || presetsCount === 0}
            onClick={() => {
              setMenuOpen(false);
              void onExportLibrary();
            }}
            className={itemClass}
          >
            <span className="inline-flex items-center gap-2">
              <Download className="size-3.5 text-muted-foreground" strokeWidth={1.7} />
              Export preset library
            </span>
            <span className="mono text-[10.5px] text-subtle-fg">
              {presetsCount} preset{presetsCount === 1 ? "" : "s"}
            </span>
          </button>

          <div className="my-0.5 h-px bg-border" />

          <button
            type="button"
            role="menuitem"
            disabled={reapplying}
            onClick={() => void onReapply()}
            className={itemClass}
          >
            <span className="inline-flex items-center gap-2">
              {reapplyDone ? (
                <Check className="size-3.5 text-primary" strokeWidth={2.2} />
              ) : (
                <RefreshCw
                  className={cn("size-3.5 text-muted-foreground", reapplying && "animate-spin")}
                  strokeWidth={1.7}
                />
              )}
              {reapplying ? "Reapplying…" : reapplyDone ? "Reapplied" : "Force reapply all monitors"}
            </span>
            <span className="mono text-[10.5px] text-subtle-fg">Troubleshoot</span>
          </button>

          <button
            type="button"
            role="menuitem"
            disabled={exportingDiagnostics}
            onClick={() => void onExportDiagnostics()}
            className={itemClass}
          >
            <span className="inline-flex items-center gap-2">
              {diagnosticsDone ? (
                <Check className="size-3.5 text-primary" strokeWidth={2.2} />
              ) : (
                <FileDown className="size-3.5 text-muted-foreground" strokeWidth={1.7} />
              )}
              {exportingDiagnostics
                ? "Exporting…"
                : diagnosticsDone
                  ? "Exported"
                  : "Export diagnostics report"}
            </span>
            <span className="mono text-[10.5px] text-subtle-fg">.log</span>
          </button>

          <div className="flex items-center justify-between gap-2 rounded-[6px] px-2.5 py-1.5">
            <span className="mono text-[11px] text-subtle-fg">ChromaDeck v{appVersion}</span>
            <UpdateCheckButton checking={checkingUpdate} onCheck={onCheckUpdate} />
          </div>
        </div>
      )}
    </div>
  );
}

function App() {
  const [monitors, setMonitors] = useState<Monitor[]>([]);
  const [presets, setPresets] = useState<Preset[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [editingPreset, setEditingPreset] = useState<Preset | null>(null);
  const [showEditor, setShowEditor] = useState(false);
  const [pins, setPins] = useState<Record<string, string>>({});
  const [reapplyMsg, setReapplyMsg] = useState<string | null>(null);
  const [lastReapply, setLastReapply] = useState<{ errors: number; total: number } | null>(null);
  // Bumped on every Reapply so the footer health light remounts and replays
  // its one-shot ring even when the derived health state is unchanged.
  const [healthTick, setHealthTick] = useState(0);
  const [applyingPreset, setApplyingPreset] = useState<Preset | null>(null);
  const [applyTargetEdid, setApplyTargetEdid] = useState<string | null>(null);
  const [appliedMap, setAppliedMap] = useState<Record<string, string>>({});
  // Auto-apply is a separate, in-memory map: presets stay in the library.
  const [autoMap, setAutoMap] = useState<AutoMap>({});
  const [autoEnabled, setAutoEnabled] = useState(false);
  const [autoMsg, setAutoMsg] = useState<string | null>(null);
  const [lastAddedId, setLastAddedId] = useState<string | null>(null);
  const reapplyTimerRef = useRef<number | null>(null);
  const autoTimerRef = useRef<number | null>(null);
  const [updateState, dispatchUpdate] = useReducer(updateStateReducer, initialUpdateState());
  const [updateDialogOpen, setUpdateDialogOpen] = useState(false);
  const [updateDialogKind, setUpdateDialogKind] = useState<"available" | "up-to-date" | "downloading" | "installing" | "error">("available");
  const [updateMsg, setUpdateMsg] = useState<string | null>(null);
  const updateTimerRef = useRef<number | null>(null);
  const [scheduleDialogOpen, setScheduleDialogOpen] = useState(false);
  const [schedules, setSchedules] = useState<ScheduleRule[]>([]);
  const [exportingDiagnostics, setExportingDiagnostics] = useState(false);
  const [diagnosticsDone, setDiagnosticsDone] = useState(false);
  const [reapplying, setReapplying] = useState(false);
  const [reapplyDone, setReapplyDone] = useState(false);
  const [bundleBusy, setBundleBusy] = useState(false);
  const [presetUsage, setPresetUsage] = useState<PresetUsageMap>(() => loadPresetUsage());
  const [liveAnnouncement, setLiveAnnouncement] = useState("");
  const confirmTimersRef = useRef<number[]>([]);

  const announce = useCallback((text: string) => {
    setLiveAnnouncement("");
    window.setTimeout(() => setLiveAnnouncement(text), 20);
  }, []);

  const flashConfirm = useCallback((setter: (v: boolean) => void, ms = 1400) => {
    setter(true);
    const id = window.setTimeout(() => setter(false), ms);
    confirmTimersRef.current.push(id);
  }, []);

  /** Transient footer note for auto-apply outcomes. */
  const showAutoMsg = (message: string) => {
    if (autoTimerRef.current !== null) {
      window.clearTimeout(autoTimerRef.current);
    }
    setAutoMsg(message);
    announce(message);
    autoTimerRef.current = window.setTimeout(() => {
      autoTimerRef.current = null;
      setAutoMsg(null);
    }, 5000);
  };

  // Reapply status is transient: replace any pending clear, and clean up on unmount.
  const showReapplyMsg = (message: string) => {
    if (reapplyTimerRef.current !== null) {
      window.clearTimeout(reapplyTimerRef.current);
    }
    setReapplyMsg(message);
    announce(message);
    reapplyTimerRef.current = window.setTimeout(() => {
      reapplyTimerRef.current = null;
      setReapplyMsg(null);
    }, 5000);
  };

  // Update check status: transient footer note for update check outcomes.
  const showUpdateMsg = (message: string) => {
    if (updateTimerRef.current !== null) {
      window.clearTimeout(updateTimerRef.current);
    }
    setUpdateMsg(message);
    announce(message);
    updateTimerRef.current = window.setTimeout(() => {
      updateTimerRef.current = null;
      setUpdateMsg(null);
    }, 5000);
  };

  useEffect(
    () => () => {
      if (reapplyTimerRef.current !== null) {
        window.clearTimeout(reapplyTimerRef.current);
      }
      if (autoTimerRef.current !== null) {
        window.clearTimeout(autoTimerRef.current);
      }
      if (updateTimerRef.current !== null) {
        window.clearTimeout(updateTimerRef.current);
      }
      for (const id of confirmTimersRef.current) {
        window.clearTimeout(id);
      }
    },
    [],
  );

  // Optimistic batch-delete removal: drop the deleted cards locally so no
  // reload flash interrupts the explosion, then sync quietly in the
  // background (pins/applied/footer) without touching the loading flag.
  // Surviving cards glide smoothly inside the clipped scroll container via
  // MonitorList's in-container FLIP animation.
  const handleBatchDeleted = (ids: string[]) => {
    if (ids.length > 0) {
      setPresets((prev) => prev.filter((p) => !ids.includes(p.id)));
      setLastAddedId((cur) => (cur !== null && ids.includes(cur) ? null : cur));
    }
    void fetchData(true);
  };
  // Optimistic duplicate insert: append the created preset locally so the
  // new card fades in on its own instead of reloading the whole library.
  const handlePresetDuplicated = (created: Preset) => {
    setPresets((prev) =>
      prev.some((p) => p.id === created.id) ? prev : [...prev, created],
    );
    setLastAddedId(created.id);
    window.setTimeout(() => {
      setLastAddedId((cur) => (cur === created.id ? null : cur));
    }, 600);
  };

  const fetchData = useCallback(async (quiet = false) => {
    if (!quiet) setLoading(true);
    setError(null);
    try {
      const [monitorsData, presetsData, pinsData, appliedData, schedulesData] = await Promise.all([
        listMonitors(),
        listPresets(),
        listPins(),
        listApplied(),
        listSchedules().catch(() => [] as ScheduleRule[]),
      ]);
      setMonitors(monitorsData);
      setPresets(presetsData);
      setPins(pinsData);
      setAppliedMap(appliedData);
      setSchedules(Array.isArray(schedulesData) ? schedulesData : []);
    } catch (err) {
      setError(String(err));
    } finally {
      if (!quiet) setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchData();
  }, [fetchData]);

  // ── Background poll: 5s interval + window focus refresh ──────────────
  // Fetches monitors ONLY (never presets/pins). Merges against current
  // state so disconnected monitors persist as red offline cards rather
  // than disappearing. Silent on failure — keeps last-known state.

  useEffect(() => {
    let mounted = true;
    let inFlight = false;

    const tick = async () => {
      if (!mounted || inFlight) return;
      inFlight = true;
      try {
        const fresh = await listMonitors();
        if (mounted) {
          setMonitors((prev) => mergeMonitors(prev, fresh));
        }
      } catch {
        // silent: keep last-known state on failure
      } finally {
        inFlight = false;
      }
    };

    const POLL_MS = 5000;
    const intervalId = setInterval(tick, POLL_MS);
    window.addEventListener("focus", tick);

    return () => {
      mounted = false;
      clearInterval(intervalId);
      window.removeEventListener("focus", tick);
    };
  }, []);

  // ── Entrance replay: the window hides (not unmounts) on close, so the
  // backend pings `window-shown` on every re-show (tray Show / tray click /
  // second launch). Replay the staged load animation in place.
  useEffect(() => {
    // `listen` needs Tauri IPC — skip it in the browser preview.
    if (!isTauri()) return;
    const unlistenPromise = listen("window-shown", replayEntrance);
    return () => {
      unlistenPromise.then((unlisten) => unlisten()).catch(() => {});
    };
  }, []);

  // ── Auto-apply: seed markers + follow watcher outcomes ──────────────
  useEffect(() => {
    if (!isTauri()) return;
    let mounted = true;

    void listAutoApplied()
      .then((items) => {
        if (mounted && items.length > 0) {
          setAutoMap(
            Object.fromEntries(items.map((item) => [item.edid_id, item.preset_id])),
          );
        }
      })
      .catch(() => {});
    void getAutoApplyEnabled()
      .then((on) => {
        if (mounted) setAutoEnabled(on);
      })
      .catch(() => {});

    const outcome = listen<AutoApplyEvent>("auto-apply://outcome", (event) => {
      const payload = event.payload;
      setAutoMap((prev) => applyAutoEvent(prev, payload));
      if (payload.kind === "applied") {
        showAutoMsg(`Auto-applied ${payload.preset_name} to ${payload.monitor_name}`);
      } else if (payload.kind === "reverted") {
        showAutoMsg(
          payload.restored_preset_name
            ? `Restored ${payload.restored_preset_name} on ${payload.monitor_name}`
            : `Reverted ${payload.monitor_name}`,
        );
      } else if (payload.kind === "skipped") {
        showAutoMsg(`Auto-apply skipped: ${payload.error ?? "monitor is locked"}`);
      } else if (payload.kind === "error") {
        showAutoMsg(`Auto-apply failed: ${payload.error ?? "unknown error"}`);
      }
    });
    const enabled = listen<boolean>("auto-apply://enabled", (event) => {
      setAutoEnabled(event.payload);
    });
    const storeChanged = listen("store://changed", () => {
      void fetchData(true);
    });
    const monitorsChanged = listen("monitors://changed", () => {
      void listMonitors()
        .then((fresh) => {
          if (mounted) {
            setMonitors((prev) => mergeMonitors(prev, fresh));
          }
        })
        .catch(() => {});
    });
    const hotkeyTriggered = listen<HotkeyEvent>("hotkey://triggered", (event) => {
      const p = event.payload;
      showReapplyMsg(p.error ? `${p.message}: ${p.error}` : p.message);
      void fetchData(true);
    });
    const scheduleOutcome = listen<ScheduleOutcomeEvent>("schedule://outcome", (event) => {
      const p = event.payload;
      if (p.kind === "applied") {
        showAutoMsg(`Scheduled ${p.preset_name} on ${p.monitor_name}`);
      } else if (p.kind === "reverted") {
        showAutoMsg(
          p.restored_preset_name
            ? `Schedule ended: restored ${p.restored_preset_name} on ${p.monitor_name}`
            : `Schedule ended: reset ${p.monitor_name}`,
        );
      } else if (p.kind === "error") {
        showAutoMsg(`Schedule failed: ${p.error ?? "unknown error"}`);
      }
    });

    return () => {
      mounted = false;
      outcome.then((unlisten) => unlisten()).catch(() => {});
      enabled.then((unlisten) => unlisten()).catch(() => {});
      storeChanged.then((unlisten) => unlisten()).catch(() => {});
      monitorsChanged.then((unlisten) => unlisten()).catch(() => {});
      hotkeyTriggered.then((unlisten) => unlisten()).catch(() => {});
      scheduleOutcome.then((unlisten) => unlisten()).catch(() => {});
    };
  }, [fetchData]);

  // ── Auto-updater: check on startup + follow progress events ───────────
  const updateInFlight = useRef(false);
  const updateCheckGeneration = useRef(0);

  useEffect(() => {
    if (!isTauri()) return;
    let mounted = true;
    const generation = ++updateCheckGeneration.current;

    if (!isUpdateSuppressed()) void checkForUpdate()
      .then((info) => {
        if (!mounted || generation !== updateCheckGeneration.current || updateInFlight.current) return;
        dispatchUpdate({
          type: "CHECK_SUCCESS",
          payload: {
            available: info.available,
            version: info.version,
            notes: info.notes,
            date: info.date,
          },
        });
        // Only show the dialog on startup if an update is available.
        if (info.available) {
          setUpdateDialogOpen(true);
          setUpdateDialogKind("available");
        } else {
          showUpdateMsg("You're up to date");
        }
      })
      .catch((err) => {
        if (!mounted || generation !== updateCheckGeneration.current || updateInFlight.current) return;
        dispatchUpdate({ type: "CHECK_FAILURE", payload: { message: String(err) } });
        showUpdateMsg(`Update check failed: ${String(err)}`);
      });

    const progress = listen<{ downloaded: number; total: number | null; percent: number | null }>(
      "update://progress",
      (event) => {
        const payload = event.payload;
        if (mounted) {
          dispatchUpdate({
            type: "DOWNLOAD_PROGRESS",
            payload,
          });

        }
      },
    );

    const installing = listen("update://installing", () => {
      if (!mounted) return;
      dispatchUpdate({ type: "DOWNLOAD_SUCCESS" });
      setUpdateDialogKind("installing");
    });

    return () => {
      mounted = false;
      progress.then((unlisten) => unlisten()).catch(() => {});
      installing.then((unlisten) => unlisten()).catch(() => {});
    };
  }, []);

  const handleCheckUpdate = async () => {
    if (updateInFlight.current) return;
    const generation = ++updateCheckGeneration.current;
    // Manual check always overrides suppression.
    setUpdateSuppressedUntil(0);
    dispatchUpdate({ type: "CHECK_START" });
    try {
      const info = await checkForUpdate();
      if (generation !== updateCheckGeneration.current || updateInFlight.current) return;
      dispatchUpdate({
        type: "CHECK_SUCCESS",
        payload: {
          available: info.available,
          version: info.version,
          notes: info.notes,
          date: info.date,
        },
      });
      // Always show the dialog on manual check.
      setUpdateDialogOpen(true);
      setUpdateDialogKind(info.available ? "available" : "up-to-date");
    } catch (err) {
      if (generation !== updateCheckGeneration.current || updateInFlight.current) return;
      dispatchUpdate({ type: "CHECK_FAILURE", payload: { message: String(err) } });
      showUpdateMsg(`Update check failed: ${String(err)}`);
      setUpdateDialogKind("error");
      setUpdateDialogOpen(true);
    }
  };

  const handleDownloadAndInstall = async () => {
    if (updateInFlight.current) return;
    updateInFlight.current = true;
    updateCheckGeneration.current++;
    setUpdateDialogKind("downloading");
    setUpdateDialogOpen(true);
    dispatchUpdate({ type: "DOWNLOAD_START" });
    try {
      await downloadAndInstallUpdate();
      // Windows hands off to the installer and exits. A returning command
      // must not offer a restart that would download the update again.
      setUpdateDialogOpen(false);
      showUpdateMsg("Update installation completed");
    } catch (err) {
      dispatchUpdate({ type: "DOWNLOAD_FAILURE", payload: { message: String(err) } });
      setUpdateDialogKind("error");
      setUpdateDialogOpen(true);
    } finally {
      updateInFlight.current = false;
    }
  };

  const handleRemindMeLater = () => {
    // Suppress the update dialog for 24 hours.
    setUpdateSuppressedUntil(Date.now() + SUPPRESS_MS);
    setUpdateDialogOpen(false);
  };

  const handleEdit = (preset: Preset) => {
    setEditingPreset(preset);
    setShowEditor(true);
  };

  const handleCreateNew = () => {
    setEditingPreset(null);
    setShowEditor(true);
  };

  const handleEditorSaved = () => {
    // The editor closes itself and reports back through onClosed; only the
    // data needs refreshing here.
    fetchData();
  };

  /** Dialog close requests are recorded inside the dialog. The parent keeps
   *  the dialog mounted until `onClosed` reports the exit animation ended. */
  const handleDialogCloseRequest = () => {};

  const handleEditorClosed = () => {
    setShowEditor(false);
    setEditingPreset(null);
  };

  const handleExportDiagnostics = async () => {
    if (exportingDiagnostics) return;
    setExportingDiagnostics(true);
    try {
      const defaultName = `chromadeck-diagnostics-v${appVersion}.log`;
      const destPath = isTauri()
        ? await save({
            title: "Export ChromaDeck Diagnostics Report",
            defaultPath: defaultName,
            filters: [{ name: "Log / Text Report", extensions: ["log", "txt"] }],
          })
        : defaultName;
      if (!destPath) return;
      const summary = await exportDiagnostics(destPath);
      flashConfirm(setDiagnosticsDone);
      showReapplyMsg(
        `Diagnostics exported (${summary.monitors_count} monitor${summary.monitors_count === 1 ? "" : "s"})`,
      );
    } catch (err) {
      showReapplyMsg(`Diagnostics export failed: ${String(err)}`);
    } finally {
      setExportingDiagnostics(false);
    }
  };

  const handleImportBundle = async () => {
    if (bundleBusy) return;
    setBundleBusy(true);
    try {
      const selected = isTauri()
        ? await open({
            title: "Import ChromaDeck Preset Bundle",
            multiple: false,
            filters: [{ name: "ChromaDeck Bundle", extensions: ["chromadeck.json", "json"] }],
          })
        : "demo-bundle.chromadeck.json";
      const srcPath = typeof selected === "string" ? selected : null;
      if (!srcPath) return;
      const summary = await importPresets(srcPath);
      showReapplyMsg(formatImportSummary(summary));
      void fetchData(true);
    } catch (err) {
      showReapplyMsg(`Import failed: ${String(err)}`);
    } finally {
      setBundleBusy(false);
    }
  };

  const handleExportLibrary = async () => {
    if (bundleBusy || presets.length === 0) return;
    setBundleBusy(true);
    try {
      const defaultFile = "chromadeck-presets.chromadeck.json";
      const destPath = isTauri()
        ? await save({
            title: "Export ChromaDeck Preset Library",
            defaultPath: defaultFile,
            filters: [{ name: "ChromaDeck Bundle", extensions: ["chromadeck.json", "json"] }],
          })
        : defaultFile;
      if (!destPath) return;
      const summary = await exportPresets(null, destPath);
      showReapplyMsg(
        `Exported ${summary.exported_count} preset${summary.exported_count === 1 ? "" : "s"}${summary.icc_count > 0 ? ` · ${summary.icc_count} ICC` : ""}`,
      );
    } catch (err) {
      showReapplyMsg(`Export failed: ${String(err)}`);
    } finally {
      setBundleBusy(false);
    }
  };

  const handleReapplyAll = async () => {
    if (reapplying) return;
    setReapplying(true);
    try {
      const events: EnforceEvent[] = await reapplyNow();
      setLastReapply({
        errors: events.filter((e) => e.error).length,
        total: events.length,
      });
      setHealthTick((tick) => tick + 1);
      const applied = events.filter((e) => e.applied).length;
      const firstErr = events.find((e) => e.error)?.error;
      if (!firstErr) flashConfirm(setReapplyDone);
      showReapplyMsg(
        firstErr
          ? `Reapply: ${firstErr}`
          : `Reapplied ${applied}/${events.length} monitors · 0 errors`,
      );
    } catch (err) {
      showReapplyMsg(`Reapply failed: ${String(err)}`);
    } finally {
      setReapplying(false);
    }
    void fetchData(true);
  };

  function LogoMark() {
    return (
      <img
        src={logoMark}
        className="logo-lockup"
        alt="ChromaDeck logo"
      />
    );
  }

  return (
    <DragAndDropProvider
      monitors={monitors}
      appliedMap={appliedMap}
      onApplied={(presetId, edids) => {
        // Optimistic: reflect the drop immediately, record frequency, then re-sync quietly.
        setAppliedMap((prev) => {
          const next = { ...prev };
          for (const edid of edids) next[edid] = presetId;
          return next;
        });
        setPresetUsage(recordPresetUsage(presetId));
        const appliedPresetName = presets.find((p) => p.id === presetId)?.name ?? "Preset";
        announce(`Applied ${appliedPresetName} to ${edids.length} monitor${edids.length === 1 ? "" : "s"}`);
        void fetchData(true);
      }}
      onRefresh={() => void fetchData(true)}
    >
    <main className="flex h-screen flex-col overflow-hidden bg-background text-foreground">
      {/* ── Top Instrument Bar (64px): brand left, engine controls right ── */}
      <header
        data-slot="instrument-bar"
        className="shell-enter flex h-[64px] shrink-0 items-center justify-between gap-5 border-b border-border bg-background px-7 min-[1440px]:px-9"
        style={{ ["--shell-delay" as string]: "0ms" }}
      >
        <div className="flex min-w-0 items-center gap-3.5">
          <LogoMark />
          <h1 className="enter-reveal shrink-0 font-display text-[18px] font-semibold tracking-[-0.02em] text-foreground">
            <span className="enter-reveal-child">ChromaDeck</span>
          </h1>
          <span className="mono hidden shrink-0 rounded-[5px] border border-border bg-surface px-2 py-1 text-[11.5px] leading-none text-subtle-fg min-[980px]:inline-block">
            v{appVersion}
          </span>
        </div>

        <div className="flex shrink-0 items-center gap-3">
          <AutoApplyToggle on={autoEnabled} onChange={setAutoEnabled} />
          {(() => {
            const automationCount =
              schedules.filter((s) => s.enabled).length +
              presets.filter((p) => (p.attached_programs?.length ?? 0) > 0).length +
              presets.filter((p) => Boolean(p.shortcut)).length;
            return (
              <button
                type="button"
                data-slot="button"
                onClick={() => setScheduleDialogOpen(true)}
                title="Manage app rules, time schedules, and global hotkeys"
                aria-label="Open automation hub"
                className="btn-3d inline-flex h-[36px] shrink-0 items-center justify-center gap-2 rounded-[8px] border border-border-hover bg-surface px-3.5 font-display text-[13px] font-medium text-foreground whitespace-nowrap hover:border-white/22 hover:bg-surface-hover focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring"
              >
                <SlidersHorizontal className="size-3.5 shrink-0 text-muted-foreground" strokeWidth={1.7} aria-hidden="true" />
                <span className="btn-label">Automation</span>
                {automationCount > 0 && (
                  <span className="rounded-full bg-primary-subtle px-1.5 py-0.5 font-mono text-[10.5px] font-medium leading-none text-primary">
                    {automationCount}
                  </span>
                )}
              </button>
            );
          })()}
          <SettingsMenu
            appVersion={appVersion}
            presetsCount={presets.length}
            reapplying={reapplying}
            reapplyDone={reapplyDone}
            onReapply={handleReapplyAll}
            exportingDiagnostics={exportingDiagnostics}
            diagnosticsDone={diagnosticsDone}
            onExportDiagnostics={handleExportDiagnostics}
            checkingUpdate={updateState.status === "checking"}
            onCheckUpdate={handleCheckUpdate}
            onImportBundle={handleImportBundle}
            onExportLibrary={handleExportLibrary}
            bundleBusy={bundleBusy}
          />
        </div>
      </header>

      {/* ── Error banner ────────────────────────────────────────────────── */}
      {error && (
        <div className="error-banner-enter mx-4 mt-3 flex items-center gap-2.5 rounded-[8px] border border-destructive-border bg-surface px-3 py-2">
          <svg className="size-4 shrink-0 text-destructive-text" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}>
            <path strokeLinecap="round" strokeLinejoin="round" d="M12 9v4m0 4h.01M10.29 3.86 1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0Z" />
          </svg>
          <span className="min-w-0 flex-1 truncate font-mono text-[10px] text-destructive-text" title={`FAILED TO LOAD: ${error}`}>
            FAILED TO LOAD: {error}
          </span>
          <button onClick={() => void fetchData()} data-slot="button" className="inline-flex shrink-0 items-center justify-center rounded-[8px] border border-border bg-transparent px-2.5 py-1 font-mono text-[10px] text-foreground transition-colors hover:border-border-hover hover:bg-surface-hover focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring">
            <span className="btn-label">Retry</span>
          </button>
        </div>
      )}

      {/* ── Asymmetric Mastering Patchbay: Fluid Left Calibration Bay + Right Preset Deck ─── */}
      <div className="flex min-h-0 flex-1 overflow-hidden max-[780px]:flex-col">
        <div className="flex min-h-0 w-[clamp(324px,26vw,396px)] shrink-0 flex-col border-r border-border bg-surface max-[780px]:max-h-[44%] max-[780px]:w-full max-[780px]:border-r-0 max-[780px]:border-b">
          <MonitorSidebar
            monitors={monitors}
            presets={presets}
            loading={loading}
            pins={pins}
            appliedMap={appliedMap}
            autoMap={autoMap}
            setAppliedMap={setAppliedMap}
            onRefresh={fetchData}
            onPinChange={fetchData}
            onEditPreset={handleEdit}
          />
        </div>
        <div className="flex min-h-0 min-w-0 flex-1 bg-background">
          <SingleClickLibraryBridge
            monitors={monitors}
            presets={presets}
            loading={loading}
            onEdit={handleEdit}
            onRefresh={fetchData}
            onCreateNew={handleCreateNew}
            pins={pins}
            onPinChange={fetchData}
            appliedMap={appliedMap}
            autoMap={autoMap}
            schedules={schedules}
            usageMap={presetUsage}
            onPresetDuplicated={handlePresetDuplicated}
            onPresetDeleted={(id) => handleBatchDeleted([id])}
            lastAddedId={lastAddedId}
            onStatusMessage={showReapplyMsg}
            onOpenApplyDialog={(preset) => {
              setApplyTargetEdid(null);
              setApplyingPreset(preset);
            }}
          />
        </div>
      </div>

      {/* ── Bottom 44px Telemetry Strip: serene status & transient readouts ── */}
      <footer
        data-slot="telemetry-strip"
        className="shell-enter flex h-[44px] shrink-0 items-center justify-between gap-4 border-t border-border bg-background px-7 min-[1440px]:px-9"
        style={{ ["--shell-delay" as string]: "180ms" }}
      >
        <div className="flex min-w-0 items-center gap-2.5">
          {(() => {
            const connectedCount = monitors.filter((m) => m.connected).length;
            const errors = lastReapply?.errors ?? 0;
            const healthKey: "loading" | "ok" | "error" | "empty" = loading
              ? "loading"
              : errors > 0
                ? "error"
                : monitors.some((m) => m.connected)
                  ? "ok"
                  : "empty";
            const health =
              healthKey === "error"
                ? {
                    label: `Last reapply reported ${errors} error${errors === 1 ? "" : "s"}`,
                    short: "ENFORCEMENT ERROR",
                    dotTone: "bg-destructive animate-pulse motion-reduce:animate-none",
                    textTone: "text-destructive-text",
                  }
                : healthKey === "ok"
                  ? {
                      label: "All monitors active",
                      short: `${connectedCount} OF ${monitors.length} MONITOR${monitors.length !== 1 ? "S" : ""} CONNECTED`,
                      dotTone: "bg-primary",
                      textTone: "text-muted-foreground",
                    }
                  : healthKey === "loading"
                    ? {
                        label: "Loading monitor status",
                        short: "INITIALIZING",
                        dotTone: "bg-subtle-fg",
                        textTone: "text-subtle-fg",
                      }
                    : {
                        label: "No monitors connected",
                        short: "NO DISPLAYS",
                        dotTone: "bg-subtle-fg",
                        textTone: "text-subtle-fg",
                      };
            const activeCount = monitors.filter(
              (m) => m.connected && (appliedMap[m.edid_id] || pins[m.edid_id] || autoMap[m.edid_id]),
            ).length;
            const summaryText = loading
              ? "LOADING…"
              : `${activeCount} ACTIVE · ${Object.keys(pins).length} LOCKED · ${presets.length} PRESET${presets.length !== 1 ? "S" : ""}`;
            return (
              <>
                <span
                  key={`${healthKey}-${healthTick}`}
                  role="img"
                  aria-label={health.label}
                  title={health.label}
                  className={cn(
                    "health-pulse relative inline-block size-[7px] shrink-0 rounded-full",
                    health.dotTone,
                  )}
                />
                <span className={cn("font-mono text-[11.5px] font-medium tracking-[0.04em] whitespace-nowrap", health.textTone)}>
                  {health.short}
                </span>
                <span className="font-mono text-[11.5px] text-subtle-fg" aria-hidden="true">
                  ·
                </span>
                <span
                  key={summaryText}
                  title={summaryText}
                  className="value-swap min-w-0 truncate font-mono text-[11.5px] tracking-[0.03em] tabular-nums text-muted-foreground"
                >
                  {summaryText}
                </span>
              </>
            );
          })()}
        </div>

        <div className="flex min-w-0 shrink items-center justify-end gap-3">
          {(autoMsg || reapplyMsg || updateMsg) && (
            <span
              aria-live="polite"
              title={autoMsg || reapplyMsg || updateMsg || undefined}
              className="transient-enter min-w-0 truncate font-mono text-[11.5px] text-subtle-fg"
            >
              {autoMsg || reapplyMsg || updateMsg}
            </span>
          )}
        </div>
      </footer>

      {/* ── Apply dialog ──────────────────────────────────────────────── */}
      {applyingPreset && (
        <ApplyDialogBridge
          preset={applyingPreset}
          monitors={monitors}
          pins={pins}
          appliedMap={appliedMap}
          initialEdid={applyTargetEdid}
          onClose={handleDialogCloseRequest}
          onClosed={() => {
            setApplyingPreset(null);
            setApplyTargetEdid(null);
          }}
          onApplied={(info) => {
            if (info) {
              const targetEdids = info.edids ?? [info.edid];
              setAppliedMap((prev) => {
                const next = { ...prev };
                for (const edid of targetEdids) next[edid] = info.presetId;
                return next;
              });
              setPresetUsage(recordPresetUsage(info.presetId));
              const presetName = presets.find((p) => p.id === info.presetId)?.name ?? "Preset";
              const mon = monitors.find((m) => m.edid_id === info.edid);
              const monName = mon?.alias || mon?.model || "monitor";
              announce(
                targetEdids.length > 1
                  ? `Applied ${presetName} to ${targetEdids.length} monitors`
                  : `Applied ${presetName} to ${monName}`,
              );
            }
            fetchData(true);
          }}
        />
      )}

      {/* ── Editor dialog ──────────────────────────────────────────────── */}
      {showEditor && (
        <PresetEditor
          presets={presets}
          monitors={monitors}
          editPreset={editingPreset}
          onClose={handleDialogCloseRequest}
          onClosed={handleEditorClosed}
          onSaved={handleEditorSaved}
        />
      )}

      {/* ── Schedule dialog (Unified Automation Hub) ───────────────────── */}
      {scheduleDialogOpen && (
        <ScheduleDialog
          open={scheduleDialogOpen}
          monitors={monitors}
          presets={presets}
          pins={pins}
          onEditPreset={(preset) => {
            setScheduleDialogOpen(false);
            handleEdit(preset);
          }}
          onClose={() => setScheduleDialogOpen(false)}
          onSaved={(saved) => {
            setSchedules(saved);
            const activeCount = saved.filter((s) => s.enabled).length;
            showReapplyMsg(
              activeCount > 0
                ? `Saved ${activeCount} active schedule${activeCount === 1 ? "" : "s"}`
                : "Schedules cleared",
            );
          }}
        />
      )}

      {/* ── Visually hidden polite live region for screen-reader announcements ── */}
      <div
        aria-live="polite"
        aria-atomic="true"
        data-slot="a11y-announcer"
        className="sr-only"
      >
        {liveAnnouncement}
      </div>

      {/* ── Drag overlay + undo toast (portals) ────────────────────────── */}
      <DragGhost />
      <UndoToast />

      {/* ── Update dialog ──────────────────────────────────────────────── */}
      {updateDialogOpen && (
        <UpdateDialog
          open={updateDialogOpen}
          onClose={() => setUpdateDialogOpen(false)}
          onDownloadAndInstall={handleDownloadAndInstall}
          onRetry={handleCheckUpdate}
          error={updateState.status === "error" ? updateState.message : null}
          onRemindMeLater={handleRemindMeLater}
          update={{
            available: updateDialogKind === "available",
            version: "version" in updateState ? updateState.version : appVersion,
            notes: "notes" in updateState ? updateState.notes : null,
            date: "date" in updateState ? updateState.date : null,
          }}
          kind={updateDialogKind}
          progress={
            updateState.status === "downloading"
              ? updateState.percent
              : null
          }
        />
      )}
    </main>
    </DragAndDropProvider>
  );
}

function SingleClickLibraryBridge({
  monitors,
  onOpenApplyDialog,
  ...rest
}: Omit<React.ComponentProps<typeof MonitorList>, "onApply" | "monitors"> & {
  monitors: Monitor[];
  onOpenApplyDialog: (preset: Preset) => void;
}) {
  const { applyWithUndo } = useDragAndDrop();

  const handleApply = (preset: Preset) => {
    const connected = monitors.filter((m) => m.connected);
    if (connected.length === 1) {
      void applyWithUndo([connected[0].edid_id], preset);
      return;
    }
    onOpenApplyDialog(preset);
  };

  return <MonitorList monitors={monitors} {...rest} onApply={handleApply} />;
}

function ApplyDialogBridge({
  appliedMap,
  onApplied,
  ...rest
}: Omit<React.ComponentProps<typeof ApplyDialog>, "onApplied"> & {
  appliedMap: Record<string, string>;
  onApplied: (info: { presetId: string; edid: string; edids?: string[] } | null) => void;
}) {
  const { recordUndo } = useDragAndDrop();
  return (
    <ApplyDialog
      {...rest}
      onApplied={(info) => {
        if (info) {
          const edids = info.edids ?? [info.edid];
          const previous: Record<string, string | undefined> = {};
          for (const edid of edids) previous[edid] = appliedMap[edid];
          recordUndo(rest.preset, edids, previous);
        }
        onApplied(info);
      }}
    />
  );
}

export default App;