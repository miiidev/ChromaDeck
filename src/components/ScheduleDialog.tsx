import { useEffect, useRef, useState } from "react";
import type { Monitor, Preset, ScheduleRule } from "../lib/types";
import { listSchedules, saveSchedules } from "../lib/tauri";
import { isOvernightWindow, normalizeHhmm, validateScheduleRule } from "../lib/schedule";
import { scheduleTimelineSegments } from "../lib/spectrum";
import { valueFor } from "../lib/edidKey";
import { useScrollFade } from "../lib/useScrollFade";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogTitle,
} from "@/components/ui/dialog";
import { Checkbox, CheckboxIndicator } from "@/components/ui/checkbox";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Keyboard, Moon, Plus, SlidersHorizontal, Sun, Trash2 } from "lucide-react";
import { cn } from "cn";

interface Props {
  open: boolean;
  monitors: Monitor[];
  presets: Preset[];
  pins?: Record<string, string>;
  onEditPreset?: (preset: Preset) => void;
  onClose: () => void;
  onSaved: (rules: ScheduleRule[]) => void;
}

function monitorLabel(m: Monitor): string {
  const base = m.alias || m.model || m.device_name || m.edid_id.slice(0, 16);
  return m.connected ? base : `${base} (offline)`;
}

const TIMELINE_TICKS = ["00:00", "06:00", "12:00", "18:00", "24:00"] as const;

export default function ScheduleDialog({
  open,
  monitors,
  presets,
  pins = {},
  onEditPreset,
  onClose,
  onSaved,
}: Props) {
  const [activeTab, setActiveTab] = useState<"apps" | "schedules" | "hotkeys">("schedules");
  const [rules, setRules] = useState<ScheduleRule[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [errorShakeTick, setErrorShakeTick] = useState(0);
  const rulesScrollRef = useRef<HTMLDivElement>(null);
  useScrollFade(rulesScrollRef, [rules.length, loading, open]);

  useEffect(() => {
    if (!open) return;
    let active = true;
    setLoading(true);
    setError(null);
    void listSchedules()
      .then((loaded) => {
        if (active) setRules(loaded);
      })
      .catch((err) => {
        if (active) setError(`Failed to load schedules: ${String(err)}`);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [open]);

  const appPresets = presets.filter((p) => (p.attached_programs?.length ?? 0) > 0);
  const hotkeyPresets = presets.filter((p) => Boolean(p.shortcut));

  const canAdd = monitors.length > 0 && presets.length > 0;

  const addRule = () => {
    if (!canAdd) return;
    const defaultMonitor =
      monitors.find((m) => m.connected)?.edid_id ?? monitors[0].edid_id;
    const defaultPreset = presets[0].id;
    setRules((prev) => [
      ...prev,
      {
        id: `draft-${Date.now()}-${prev.length}`,
        edid_id: defaultMonitor,
        preset_id: defaultPreset,
        start_time: "21:00",
        end_time: "07:00",
        enabled: true,
      },
    ]);
    setError(null);
  };

  const updateRule = (index: number, patch: Partial<ScheduleRule>) => {
    setRules((prev) =>
      prev.map((rule, i) => (i === index ? { ...rule, ...patch } : rule)),
    );
    setError(null);
  };

  const removeRule = (index: number) => {
    setRules((prev) => prev.filter((_, i) => i !== index));
    setError(null);
  };

  const handleSave = async () => {
    // Postel's Law: forgive casual time formats ("9pm", "9:00", "2100") and normalize to strict HH:MM
    const normalized = rules.map((rule) => ({
      ...rule,
      start_time: normalizeHhmm(rule.start_time) ?? rule.start_time.trim(),
      end_time: normalizeHhmm(rule.end_time) ?? rule.end_time.trim(),
    }));
    setRules(normalized);

    for (let i = 0; i < normalized.length; i++) {
      const msg = validateScheduleRule(normalized[i]);
      if (msg) {
        setError(`Rule ${i + 1}: ${msg}`);
        setErrorShakeTick((t) => t + 1);
        return;
      }
    }
    setSaving(true);
    setError(null);
    try {
      const saved = await saveSchedules(normalized);
      onSaved(saved);
      onClose();
    } catch (err) {
      setError(`Save failed: ${String(err)}`);
      setErrorShakeTick((t) => t + 1);
    } finally {
      setSaving(false);
    }
  };

  // Jakob's Law: Ctrl+S / Cmd+S saves schedules cleanly
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && e.key.toLowerCase() === "s") {
        e.preventDefault();
        if (!saving && !loading) void handleSave();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  });

  return (
    <Dialog
      open={open}
      onOpenChange={(nextOpen) => {
        if (!nextOpen && !saving) onClose();
      }}
    >
      <DialogContent
        data-slot="schedule-dialog"
        scrollBody={false}
        className="flex max-h-[86vh] w-[min(94vw,780px)] max-w-[780px] sm:max-w-[780px] flex-col"
      >
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="flex flex-col gap-1.5">
            <div className="flex items-center gap-2.5">
              <SlidersHorizontal className="size-5 text-primary" aria-hidden="true" />
              <DialogTitle className="font-display text-[22px] font-semibold tracking-[-0.02em] text-foreground">
                Automation
              </DialogTitle>
            </div>
            <DialogDescription className="font-body text-[13px] text-muted-foreground">
              Manage automatic preset switching across apps, time of day, and global hotkeys.
            </DialogDescription>
          </div>

          <div
            role="tablist"
            aria-label="Automation categories"
            className="inline-flex shrink-0 items-center gap-1 rounded-[8px] border border-border bg-background p-1"
          >
            {(
              [
                { id: "apps", label: `App Rules (${appPresets.length})` },
                { id: "schedules", label: `Time Schedules (${rules.length})` },
                { id: "hotkeys", label: `Hotkeys (${hotkeyPresets.length})` },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={activeTab === tab.id}
                onClick={() => setActiveTab(tab.id)}
                className={cn(
                  "rounded-[6px] px-3 py-1.5 font-display text-[12px] font-medium transition-colors",
                  activeTab === tab.id
                    ? "border border-primary-border bg-primary-subtle font-semibold text-primary"
                    : "text-muted-foreground hover:text-foreground",
                )}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        {/* ── Priority strip ── */}
        <div
          data-slot="schedule-precedence"
          className="flex flex-wrap items-center gap-2 rounded-[8px] bg-background px-3.5 py-2.5"
        >
          <span className="mono text-[10.5px] tracking-[0.06em] uppercase text-subtle-fg">
            PRIORITY
          </span>
          <span className="mono rounded-[5px] border border-warning-border bg-warning-subtle px-2 py-1 text-[11px] font-medium text-warning">
            1 · Locked Monitor
          </span>
          <span className="mono text-[12px] text-subtle-fg" aria-hidden="true">›</span>
          <span
            className={cn(
              "mono rounded-[5px] border px-2 py-1 text-[11px] font-medium",
              activeTab === "apps"
                ? "border-primary-border bg-primary-subtle text-primary"
                : "border-border bg-surface text-muted-foreground",
            )}
          >
            2 · App Rules
          </span>
          <span className="mono text-[12px] text-subtle-fg" aria-hidden="true">›</span>
          <span
            className={cn(
              "mono rounded-[5px] border px-2 py-1 text-[11px] font-medium",
              activeTab === "schedules"
                ? "border-primary-border bg-primary-subtle text-primary"
                : "border-border bg-surface text-muted-foreground",
            )}
          >
            3 · Time Schedules
          </span>
          <span className="mono text-[12px] text-subtle-fg" aria-hidden="true">›</span>
          <span className="mono rounded-[5px] border border-border bg-surface px-2 py-1 text-[11px] font-medium text-muted-foreground">
            4 · Manual
          </span>
        </div>

        {error && (
          <div
            key={errorShakeTick}
            role="alert"
            className="error-shake rounded-[8px] border border-destructive-border bg-destructive-subtle px-3.5 py-2.5 font-mono text-[12px] text-destructive-text"
          >
            {error}
          </div>
        )}

        <div
          ref={rulesScrollRef}
          className="scroll-fade-y -mx-2 -mt-1 flex min-h-[150px] flex-1 flex-col gap-4 overflow-y-auto px-2 pt-1 pb-4"
        >
          {activeTab === "apps" ? (
            appPresets.length === 0 ? (
              <div className="flex flex-1 flex-col items-center justify-center gap-2 rounded-[9px] border border-dashed border-border py-10 text-center">
                <p className="font-mono text-[12.5px] text-muted-foreground">
                  No app auto-apply rules configured
                </p>
                <p className="max-w-md font-body text-[12.5px] text-subtle-fg">
                  Open any preset&apos;s Triggers tab to map executables like valorant.exe or premiere.exe.
                </p>
              </div>
            ) : (
              appPresets.map((p) => (
                <div
                  key={p.id}
                  className="flex flex-wrap items-center justify-between gap-3 rounded-[8px] border border-border bg-surface p-4"
                >
                  <div className="flex min-w-0 flex-1 flex-col gap-2">
                    <span className="truncate font-display text-[14px] font-semibold text-foreground">
                      {p.name}
                    </span>
                    <div className="flex flex-wrap gap-1.5">
                      {(p.attached_programs ?? []).map((prog) => (
                        <span
                          key={prog}
                          className="mono rounded-[5px] border border-border-hover bg-background px-2 py-0.5 text-[11px] text-primary"
                        >
                          {prog}
                        </span>
                      ))}
                    </div>
                  </div>
                  {onEditPreset && (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => onEditPreset(p)}
                    >
                      Edit triggers
                    </Button>
                  )}
                </div>
              ))
            )
          ) : activeTab === "hotkeys" ? (
            hotkeyPresets.length === 0 ? (
              <div className="flex flex-1 flex-col items-center justify-center gap-2 rounded-[9px] border border-dashed border-border py-10 text-center">
                <p className="font-mono text-[12.5px] text-muted-foreground">
                  No global hotkeys assigned
                </p>
                <p className="max-w-md font-body text-[12.5px] text-subtle-fg">
                  Open any preset&apos;s Triggers tab to record a global shortcut like Ctrl+Alt+F1.
                </p>
              </div>
            ) : (
              hotkeyPresets.map((p) => (
                <div
                  key={p.id}
                  className="flex items-center justify-between gap-3 rounded-[8px] border border-border bg-surface p-4"
                >
                  <div className="flex min-w-0 items-center gap-3">
                    <span className="mono inline-flex items-center gap-1.5 rounded-[6px] border border-primary-border bg-primary-subtle px-2.5 py-1 text-[11.5px] font-medium text-primary">
                      <Keyboard className="size-3.5" />
                      {p.shortcut}
                    </span>
                    <span className="truncate font-display text-[14px] font-semibold text-foreground">
                      {p.name}
                    </span>
                  </div>
                  {onEditPreset && (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => onEditPreset(p)}
                    >
                      Edit shortcut
                    </Button>
                  )}
                </div>
              ))
            )
          ) : loading ? (
            <div className="flex flex-1 items-center justify-center py-8 font-mono text-[12px] text-muted-foreground">
              Loading schedules…
            </div>
          ) : rules.length === 0 ? (
            <div className="flex flex-1 flex-col items-center justify-center gap-2.5 rounded-[9px] border border-dashed border-border py-10 text-center">
              <p className="font-mono text-[12.5px] text-muted-foreground">
                No time-of-day schedules configured
              </p>
              <p className="max-w-md font-body text-[12.5px] text-subtle-fg">
                {canAdd
                  ? "Add a schedule rule to automatically apply a warmer or lower-brightness preset at night."
                  : "Connect a monitor and create at least one preset before adding a schedule."}
              </p>
            </div>
          ) : (
            rules.map((rule, index) => {
              const overnight = isOvernightWindow(rule.start_time, rule.end_time);
              const timeline = scheduleTimelineSegments(rule.start_time, rule.end_time);
              const selectedMonitor = monitors.find((m) => m.edid_id === rule.edid_id);
              const selectedPreset = presets.find((p) => p.id === rule.preset_id);
              const presetDot =
                selectedPreset?.color_tag && /^#[0-9a-fA-F]{6}$/.test(selectedPreset.color_tag)
                  ? selectedPreset.color_tag
                  : "#5eead4";

              const isMonitorLocked = Boolean(valueFor(pins, rule.edid_id));
              return (
                <div
                  key={rule.id || index}
                  data-slot="schedule-rule-row"
                  className={cn(
                    "enter-slide-down flex flex-col gap-4 rounded-[8px] border border-border bg-surface p-4 transition-[opacity,border-color] duration-[180ms] ease-[var(--ease-out)]",
                    !rule.enabled && "opacity-55",
                  )}
                >
                  {/* Row 1: Checkbox + Monitor Select + Preset Select + Status + Delete */}
                  <div className="flex flex-wrap items-center gap-3">
                    <Checkbox
                      checked={rule.enabled}
                      onCheckedChange={(checked) =>
                        updateRule(index, { enabled: Boolean(checked) })
                      }
                      aria-label={`Enable schedule rule ${index + 1}`}
                    >
                      <CheckboxIndicator />
                    </Checkbox>

                    <div className="min-w-[170px] flex-1">
                      <Select
                        value={rule.edid_id}
                        onValueChange={(value) => {
                          if (typeof value === "string" && value) {
                            updateRule(index, { edid_id: value });
                          }
                        }}
                      >
                        <SelectTrigger
                          size="sm"
                          aria-label={`Monitor for rule ${index + 1}`}
                          className="h-9 w-full rounded-[7px] border-border-hover bg-background font-display text-[13px] font-medium"
                        >
                          <SelectValue>
                            {selectedMonitor
                              ? monitorLabel(selectedMonitor)
                              : rule.edid_id.slice(0, 16)}
                          </SelectValue>
                        </SelectTrigger>
                        <SelectContent>
                          {monitors.map((m) => (
                            <SelectItem key={m.edid_id} value={m.edid_id}>
                              {monitorLabel(m)}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>

                    <div className="min-w-[170px] flex-1">
                      <Select
                        value={rule.preset_id}
                        onValueChange={(value) => {
                          if (typeof value === "string" && value) {
                            updateRule(index, { preset_id: value });
                          }
                        }}
                      >
                        <SelectTrigger
                          size="sm"
                          aria-label={`Preset for rule ${index + 1}`}
                          className="h-9 w-full rounded-[7px] border-border-hover bg-background font-display text-[13px] font-medium"
                        >
                          <SelectValue>
                            <span className="inline-flex min-w-0 items-center gap-2">
                              <span
                                aria-hidden="true"
                                className="size-2 shrink-0 rounded-full"
                                style={{ backgroundColor: presetDot }}
                              />
                              <span className="truncate">
                                {selectedPreset ? selectedPreset.name : "Select preset"}
                              </span>
                            </span>
                          </SelectValue>
                        </SelectTrigger>
                        <SelectContent>
                          {presets.map((p) => (
                            <SelectItem key={p.id} value={p.id}>
                              {p.name}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>

                    {isMonitorLocked ? (
                      <span className="mono shrink-0 rounded-[5px] border border-warning-border bg-warning-subtle px-2 py-1 text-[10.5px] font-medium text-warning">
                        Paused · Monitor is locked
                      </span>
                    ) : rule.enabled ? (
                      <span className="mono shrink-0 rounded-[5px] border border-primary-border bg-primary-subtle px-2 py-1 text-[10.5px] font-medium text-primary">
                        Active
                      </span>
                    ) : null}

                    <button
                      type="button"
                      onClick={() => removeRule(index)}
                      aria-label={`Delete schedule rule ${index + 1}`}
                      title="Remove rule"
                      className="inline-flex size-9 shrink-0 items-center justify-center rounded-[7px] text-muted-foreground transition-[background-color,color,transform] duration-[140ms] ease-[var(--ease-out)] hover:bg-destructive/10 hover:text-destructive-text active:duration-0 active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      <Trash2 className="icon-trash-lift size-4" />
                    </button>
                  </div>

                  {/* Row 2: FROM / TO time inputs + Overnight/Daytime badge */}
                  <div className="flex flex-wrap items-center justify-between gap-2.5">
                    <div className="flex items-center gap-2.5">
                      <span className="font-mono text-[10.5px] uppercase text-subtle-fg">
                        FROM
                      </span>
                      <Input
                        type="text"
                        inputMode="text"
                        maxLength={10}
                        value={rule.start_time}
                        placeholder="21:00"
                        title="Accepts 21:00, 9pm, 9:30 pm, 2100"
                        aria-label={`Start time for rule ${index + 1}`}
                        onChange={(e) =>
                          updateRule(index, {
                            start_time: (e.target as HTMLInputElement).value,
                          })
                        }
                        onBlur={(e) => {
                          const norm = normalizeHhmm((e.target as HTMLInputElement).value);
                          if (norm) updateRule(index, { start_time: norm });
                        }}
                        className={cn(
                          "h-8 w-[84px] rounded-[7px] bg-background px-2 text-center font-mono text-[13px] font-medium tabular-nums",
                          overnight
                            ? "border-schedule-night/45"
                            : "border-schedule-day/45",
                        )}
                      />
                      <span className="font-mono text-[10.5px] uppercase text-subtle-fg">
                        TO
                      </span>
                      <Input
                        type="text"
                        inputMode="text"
                        maxLength={10}
                        value={rule.end_time}
                        placeholder="07:00"
                        title="Accepts 07:00, 7am, 7:30 am, 700"
                        aria-label={`End time for rule ${index + 1}`}
                        onChange={(e) =>
                          updateRule(index, {
                            end_time: (e.target as HTMLInputElement).value,
                          })
                        }
                        onBlur={(e) => {
                          const norm = normalizeHhmm((e.target as HTMLInputElement).value);
                          if (norm) updateRule(index, { end_time: norm });
                        }}
                        className={cn(
                          "h-8 w-[84px] rounded-[7px] bg-background px-2 text-center font-mono text-[13px] font-medium tabular-nums",
                          overnight
                            ? "border-schedule-night/45"
                            : "border-schedule-day/45",
                        )}
                      />
                    </div>

                    {timeline && (
                      <div
                        className={cn(
                          "inline-flex items-center gap-1.5 font-mono text-[11.5px]",
                          timeline.overnight ? "text-schedule-night" : "text-schedule-day",
                        )}
                      >
                        {timeline.overnight ? (
                          <Moon className="size-3.5 shrink-0" aria-hidden="true" />
                        ) : (
                          <Sun className="size-3.5 shrink-0" aria-hidden="true" />
                        )}
                        <span>
                          {timeline.overnight ? "Overnight" : "Daytime"} · {timeline.durationHours}h window
                        </span>
                      </div>
                    )}
                  </div>

                  {/* Row 3: Visual 24-hour timeline bar */}
                  <div data-slot="schedule-timeline" className="flex flex-col gap-1.5">
                    <div className="relative h-[12px] w-full overflow-hidden rounded-[6px] border border-border bg-background">
                      {timeline?.segments.map((seg, segIdx) => (
                        <span
                          key={segIdx}
                          className={cn(
                            "absolute inset-y-0 transition-[background-color] duration-[180ms] ease-[var(--ease-out)]",
                            timeline.overnight
                              ? "bg-schedule-night/85"
                              : "bg-schedule-day/85",
                          )}
                          style={{
                            left: `${seg.leftPercent}%`,
                            width: `${seg.widthPercent}%`,
                          }}
                        />
                      ))}
                    </div>
                    <div className="flex items-center justify-between font-mono text-[10px] text-subtle-fg">
                      {TIMELINE_TICKS.map((tick) => (
                        <span key={tick}>{tick}</span>
                      ))}
                    </div>
                  </div>
                </div>
              );
            })
          )}
        </div>

        <DialogFooter className="flex items-center justify-between gap-2 border-t border-border pt-3 sm:justify-between">
          <div>
            {activeTab === "schedules" && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={addRule}
                disabled={!canAdd || saving}
                className="border-border-hover bg-surface"
              >
                <Plus className="size-[13px]" />
                Add schedule
              </Button>
            )}
          </div>
          <div className="flex items-center gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={onClose}
              disabled={saving}
            >
              Cancel
            </Button>
            <Button
              type="button"
              variant="default"
              size="sm"
              onClick={() => void handleSave()}
              disabled={saving || loading}
            >
              {saving ? "Saving…" : "Save changes"}
            </Button>
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
