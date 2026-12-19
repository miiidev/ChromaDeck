import { useEffect, useRef, useState, type FormEvent } from "react";

import type { DdcciProbe, Monitor, Preset, PresetInput } from "../lib/types";
import {
  captureNvcp,
  createPreset,
  getDisplayCapabilities,
  importIcc,
  listRunningPrograms,
  previewPreset,
  probeDdcci,
  restorePreview,
  setHotkeysSuspended,
  updatePreset,
} from "../lib/tauri";
import { findShortcutConflict, shortcutFromKeyEvent } from "../lib/shortcut";
import { validatePresetForm, type ValidationErrors } from "../lib/validation";
import {
  DEFAULT_PRESET_INPUT,
  applyCapturedState,
  clampSliderValue,
  parseNumericInput,
  presetToFormValues,
  resetSliderValues,
  withClearedIcc,
  withSelectedIcc,
} from "../lib/presetForm";
import { NEUTRAL, joinCategory, splitCategory } from "../lib/presetCard";
import { addProgram } from "../lib/programMapping";
import { applyPreviewPixel, type RgbColor } from "../lib/preview";
import { useScrollFade } from "../lib/useScrollFade";
import { open } from "@tauri-apps/plugin-dialog";
import { Button } from "@/components/ui/button";
import { Checkbox, CheckboxIndicator } from "@/components/ui/checkbox";
import { Combobox, ComboboxContent, ComboboxInput, ComboboxItem } from "@/components/ui/combobox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Slider, type SliderTone } from "@/components/ui/slider";
import { PresetTag } from "@/components/ui/preset-tag";
import {
  Check,
  ChevronDown,
  Download,
  Eye,
  Keyboard,
  RefreshCw,
  RotateCcw,
  Sun,
  Upload,
  X,
} from "lucide-react";
import { cn } from "cn";

interface Props {
  presets: Preset[];
  monitors?: Monitor[];
  editPreset: Preset | null;
  onClose: () => void;
  onClosed?: () => void;
  onSaved: () => void;
}

const REFERENCE_SWATCHES: { name: string; rgb: [number, number, number] }[] = [
  { name: "Black", rgb: [0, 0, 0] },
  { name: "Shadow", rgb: [0.18, 0.18, 0.18] },
  { name: "Mid", rgb: [0.5, 0.5, 0.5] },
  { name: "Highlight", rgb: [0.85, 0.85, 0.85] },
  { name: "Red", rgb: [1, 0, 0] },
  { name: "Green", rgb: [0, 1, 0] },
  { name: "Blue", rgb: [0, 0, 1] },
  { name: "Cyan", rgb: [0, 1, 1] },
  { name: "Magenta", rgb: [1, 0, 1] },
  { name: "Yellow", rgb: [1, 1, 0] },
];

const IDENTITY_PREVIEW = {
  brightness: 50,
  contrast: 50,
  gamma: 1,
  rgb_gains: [1, 1, 1] as [number, number, number],
  vibrance: 50,
  saturation: 50,
  hue_deg: 0,
};

const TAG_OPTIONS = [
  { label: "None", value: "" },
  { label: "Mint", value: "#5eead4" },
  { label: "Teal", value: "#2dd4bf" },
  { label: "Cyan", value: "#22d3ee" },
  { label: "Sky", value: "#38bdf8" },
  { label: "Blue", value: "#60a5fa" },
  { label: "Indigo", value: "#818cf8" },
  { label: "Violet", value: "#a78bfa" },
  { label: "Magenta", value: "#e879f9" },
  { label: "Pink", value: "#f472b6" },
  { label: "Rose", value: "#fb7185" },
  { label: "Red", value: "#f87171" },
  { label: "Orange", value: "#fb923c" },
  { label: "Amber", value: "#fbbf24" },
  { label: "Lime", value: "#a3e635" },
  { label: "Green", value: "#4ade80" },
  { label: "Slate", value: "#94a3b8" },
] as const;

const TAG_SHAPE_OPTIONS = [
  { label: "Pill", value: "pill" },
  { label: "Round", value: "round" },
  { label: "Square", value: "square" },
  { label: "Bar", value: "bar" },
  { label: "Diamond", value: "diamond" },
  { label: "Hexagon", value: "hexagon" },
  { label: "Triangle", value: "triangle" },
  { label: "Ring", value: "ring" },
] as const;

function toHex(c: RgbColor): string {
  const channel = (v: number) =>
    Math.round(Math.max(0, Math.min(1, v)) * 255)
      .toString(16)
      .padStart(2, "0");
  return `#${channel(c.r)}${channel(c.g)}${channel(c.b)}`;
}

function SwatchStrip({
  label,
  params,
  highlight,
}: {
  label: string;
  params: typeof IDENTITY_PREVIEW;
  highlight?: boolean;
}) {
  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-center justify-between font-mono text-[11px]">
        <span
          className={cn(
            "font-medium tracking-[0.06em] uppercase",
            highlight ? "text-primary" : "text-subtle-fg",
          )}
        >
          {label}
        </span>
        <span className="text-subtle-fg">{REFERENCE_SWATCHES.length} SWATCHES</span>
      </div>
      <div className="grid grid-cols-10 gap-1">
        {REFERENCE_SWATCHES.map((swatch) => {
          const [r, g, b] = swatch.rgb;
          const c = applyPreviewPixel({ r, g, b }, params);
          return (
            <div
              key={swatch.name}
              title={swatch.name}
              className={cn(
                "h-[38px] rounded-[5px] border",
                highlight ? "border-border-hover" : "border-border",
              )}
              style={{ backgroundColor: toHex(c) }}
            />
          );
        })}
      </div>
    </div>
  );
}

export default function PresetEditor({
  presets,
  monitors = [],
  editPreset,
  onClose,
  onClosed,
  onSaved,
}: Props) {
  const isEditing = editPreset !== null;
  const [dialogOpen, setDialogOpen] = useState(true);
  const [form, setForm] = useState<PresetInput>(DEFAULT_PRESET_INPUT);
  const [category, setCategory] = useState("");
  const [categoryError, setCategoryError] = useState<string | null>(null);
  const [errors, setErrors] = useState<ValidationErrors>({});
  const [saving, setSaving] = useState(false);
  const [iccStatus, setIccStatus] = useState<{ hash: string; filename: string } | null>(null);
  const [iccImporting, setIccImporting] = useState(false);
  const [programInput, setProgramInput] = useState("");
  const [programError, setProgramError] = useState<string | null>(null);
  const [runningPrograms, setRunningPrograms] = useState<string[]>([]);
  const [loadingPrograms, setLoadingPrograms] = useState(false);
  const [recordingShortcut, setRecordingShortcut] = useState(false);
  const [shortcutError, setShortcutError] = useState<string | null>(null);
  const [errorShakeTick, setErrorShakeTick] = useState(0);
  const formRef = useRef<HTMLFormElement>(null);
  const nameInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    void setHotkeysSuspended(recordingShortcut);
    return () => {
      if (recordingShortcut) void setHotkeysSuspended(false);
    };
  }, [recordingShortcut]);

  const refreshRunningPrograms = () => {
    setLoadingPrograms(true);
    void listRunningPrograms()
      .then((list) => setRunningPrograms(list))
      .catch(() => {})
      .finally(() => setLoadingPrograms(false));
  };

  useEffect(() => {
    refreshRunningPrograms();
  }, []);

  const connectedMonitors = monitors.filter((m) => m.connected);
  const [targetEdid, setTargetEdid] = useState<string>(
    () => connectedMonitors[0]?.edid_id ?? "",
  );
  const [targetCap, setTargetCap] = useState<{
    status: "idle" | "loading" | "ready" | "error";
    backendId?: string;
    backendLabel?: string;
  }>({ status: "idle" });
  const [ddcciState, setDdcciState] = useState<{
    status: "idle" | "loading" | "ready" | "error";
    probe?: DdcciProbe;
  }>({ status: "idle" });
  const [capturing, setCapturing] = useState(false);
  const [captureNote, setCaptureNote] = useState<{ text: string; isError: boolean } | null>(null);
  const [livePreview, setLivePreview] = useState(() => connectedMonitors.length > 0);
  const [activeTab, setActiveTab] = useState<"color" | "triggers">("color");
  const [tagPickerOpen, setTagPickerOpen] = useState(false);
  const [advancedOpen, setAdvancedOpen] = useState(() => {
    if (!editPreset) return false;
    return (
      Math.abs(editPreset.saturation - NEUTRAL.saturation) > 0.4 ||
      editPreset.hue_deg !== 0 ||
      Math.abs(editPreset.rgb_gains[0] - 1) > 0.005 ||
      Math.abs(editPreset.rgb_gains[1] - 1) > 0.005 ||
      Math.abs(editPreset.rgb_gains[2] - 1) > 0.005 ||
      editPreset.hardware_brightness != null ||
      Boolean(editPreset.icc_hash)
    );
  });
  const tagPickerRef = useRef<HTMLDivElement>(null);
  const [previewError, setPreviewError] = useState<string | null>(null);
  const previewedEdidRef = useRef<string | null>(null);
  const previewTimerRef = useRef<number | null>(null);
  const bodyScrollRef = useRef<HTMLDivElement>(null);
  useScrollFade(bodyScrollRef, [form.hardware_brightness != null, form.attached_programs.length, activeTab, advancedOpen]);

  useEffect(() => {
    if (!tagPickerOpen) return;
    const onPointerDown = (e: PointerEvent) => {
      if (tagPickerRef.current && !tagPickerRef.current.contains(e.target as Node)) {
        setTagPickerOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        setTagPickerOpen(false);
      }
    };
    window.addEventListener("pointerdown", onPointerDown);
    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.removeEventListener("pointerdown", onPointerDown);
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [tagPickerOpen]);

  useEffect(() => {
    if (connectedMonitors.length === 0) {
      if (targetEdid !== "") setTargetEdid("");
      return;
    }
    if (!connectedMonitors.some((m) => m.edid_id === targetEdid)) {
      setTargetEdid(connectedMonitors[0].edid_id);
    }
  }, [connectedMonitors, targetEdid]);

  useEffect(() => {
    if (!targetEdid) {
      setTargetCap({ status: "idle" });
      return;
    }
    let cancelled = false;
    setTargetCap({ status: "loading" });
    getDisplayCapabilities(targetEdid)
      .then((caps) => {
        if (!cancelled) {
          setTargetCap({
            status: "ready",
            backendId: caps.backend_id,
            backendLabel: caps.backend_label,
          });
        }
      })
      .catch(() => {
        if (!cancelled) setTargetCap({ status: "error" });
      });
    return () => {
      cancelled = true;
    };
  }, [targetEdid]);

  useEffect(() => {
    if (!targetEdid) {
      setDdcciState({ status: "idle" });
      return;
    }
    let cancelled = false;
    setDdcciState({ status: "loading" });
    probeDdcci(targetEdid)
      .then((probe) => {
        if (!cancelled) setDdcciState({ status: "ready", probe });
      })
      .catch(() => {
        if (!cancelled) setDdcciState({ status: "error" });
      });
    return () => {
      cancelled = true;
    };
  }, [targetEdid]);

  const endLivePreview = async () => {
    if (previewTimerRef.current !== null) {
      window.clearTimeout(previewTimerRef.current);
      previewTimerRef.current = null;
    }
    const edid = previewedEdidRef.current;
    previewedEdidRef.current = null;
    if (edid) {
      try {
        await restorePreview(edid);
      } catch {
        // best-effort hardware restore
      }
    }
  };

  useEffect(
    () => () => {
      if (previewTimerRef.current !== null) {
        window.clearTimeout(previewTimerRef.current);
        previewTimerRef.current = null;
      }
      const edid = previewedEdidRef.current;
      previewedEdidRef.current = null;
      if (edid) void restorePreview(edid).catch(() => {});
    },
    [],
  );

  useEffect(() => {
    if (!livePreview || !targetEdid) {
      if (previewedEdidRef.current) void endLivePreview();
      setPreviewError(null);
      return;
    }
    if (previewedEdidRef.current && previewedEdidRef.current !== targetEdid) {
      const previous = previewedEdidRef.current;
      previewedEdidRef.current = null;
      void restorePreview(previous).catch(() => {});
    }
    if (previewTimerRef.current !== null) window.clearTimeout(previewTimerRef.current);
    previewTimerRef.current = window.setTimeout(() => {
      previewTimerRef.current = null;
      previewedEdidRef.current = targetEdid;
      void previewPreset(form, targetEdid)
        .then((res) => setPreviewError(res.error ?? null))
        .catch((err) => setPreviewError(String(err)));
    }, 60);
  }, [
    livePreview,
    targetEdid,
    form.gamma,
    form.brightness,
    form.contrast,
    form.vibrance,
    form.saturation,
    form.hue_deg,
    form.rgb_gains[0],
    form.rgb_gains[1],
    form.rgb_gains[2],
    form.hardware_brightness,
  ]);

  const requestClose = (force = false) => {
    if (saving && !force) return;
    if (!force) void endLivePreview();
    setDialogOpen(false);
    onClose();
  };

  useEffect(() => {
    if (editPreset) {
      const values = presetToFormValues(editPreset);
      const split = splitCategory(values.name);
      setForm({ ...values, name: split.title });
      setCategory(split.category ?? "");
      if (editPreset.icc_hash) {
        setIccStatus({ hash: editPreset.icc_hash, filename: editPreset.icc_filename });
      }
    } else {
      setForm(DEFAULT_PRESET_INPUT);
      setCategory("");
      setIccStatus(null);
    }
    setErrors({});
    setCategoryError(null);
    setIccImporting(false);
    setProgramInput("");
    setProgramError(null);
    setRecordingShortcut(false);
    setShortcutError(null);
    setCaptureNote(null);
    setPreviewError(null);
  }, [editPreset]);

  const canCapture =
    Boolean(targetEdid) &&
    targetCap.status === "ready" &&
    (targetCap.backendId === "nvapi" || targetCap.backendId === "preview");

  const captureDisabledReason = !targetEdid
    ? "Connect a monitor to capture live settings"
    : targetCap.status === "loading"
      ? "Detecting display backend…"
      : "Live driver capture requires an NVIDIA display";

  const handleCaptureMonitor = async () => {
    if (!targetEdid || !canCapture || capturing) return;
    setCapturing(true);
    setCaptureNote(null);
    try {
      const captured = await captureNvcp(targetEdid);
      setForm((prev) => applyCapturedState(prev, captured));
      setCaptureNote({
        text: "Captured live NVCP state (RGB gains reset to 1.00).",
        isError: false,
      });
    } catch (err) {
      setCaptureNote({
        text: `Capture failed: ${String(err)}`,
        isError: true,
      });
    } finally {
      setCapturing(false);
    }
  };

  const handleClearIcc = () => {
    setIccStatus(null);
    setForm((current) => withClearedIcc(current));
    setErrors((prev) => {
      const { icc_path: _, ...rest } = prev;
      return rest;
    });
  };

  const handleBrowseIcc = async () => {
    setIccImporting(true);
    try {
      const selected = await open({
        multiple: false,
        filters: [{ name: "ICC profiles", extensions: ["icc", "icm"] }],
      });
      if (!selected) {
        setIccImporting(false);
        return;
      }
      const hash = await importIcc(selected);
      const parts = selected.replace(/\\/g, "/").split("/");
      setIccStatus({ hash, filename: parts[parts.length - 1] });
      setForm((current) => withSelectedIcc(current, selected));
      setErrors((prev) => {
        const { icc_path: _, ...rest } = prev;
        return rest;
      });
    } catch (err) {
      setErrors((prev) => ({ ...prev, icc_path: `ICC import failed: ${err}` }));
    } finally {
      setIccImporting(false);
    }
  };

  const handleAddProgram = (rawOverride?: string) => {
    const candidate = rawOverride ?? programInput;
    const result = addProgram(form.attached_programs, candidate, presets, editPreset?.id);
    if (result.error) {
      setProgramError(result.error);
      return;
    }
    updateField("attached_programs", result.list);
    setProgramInput("");
    setProgramError(null);
  };

  const handleBrowseProgram = async () => {
    try {
      const selected = await open({
        multiple: true,
        filters: [{ name: "Programs", extensions: ["exe"] }],
      });
      if (!selected) return;
      const paths = Array.isArray(selected) ? selected : [selected];
      let list = form.attached_programs;
      let error: string | undefined;
      for (const path of paths) {
        const result = addProgram(list, path, presets, editPreset?.id);
        list = result.list;
        if (result.error) {
          error = result.error;
          break;
        }
      }
      updateField("attached_programs", list);
      setProgramError(error ?? null);
    } catch (err) {
      setProgramError(`Could not read selected programs: ${err}`);
    }
  };

  // Jakob's Law: Ctrl+S / Cmd+S saves the preset from anywhere inside the editor
  useEffect(() => {
    if (!dialogOpen || recordingShortcut) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && e.key.toLowerCase() === "s") {
        e.preventDefault();
        if (!saving && !iccImporting) {
          formRef.current?.requestSubmit();
        }
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [dialogOpen, recordingShortcut, saving, iccImporting]);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const categoryInvalid = category.includes(" - ");
    setCategoryError(categoryInvalid ? 'Category cannot contain " - "' : null);
    const errs: ValidationErrors = {};
    if (!validatePresetForm(form, errs) || categoryInvalid) {
      setErrors(errs);
      setErrorShakeTick((t) => t + 1);
      if (errs.name) {
        nameInputRef.current?.focus();
      }
      return;
    }
    const payload: PresetInput = {
      ...form,
      name: joinCategory(category, form.name),
    };
    setSaving(true);
    try {
      if (isEditing && editPreset) {
        await updatePreset(editPreset.id, payload);
      } else {
        await createPreset(payload);
      }
      await endLivePreview();
      onSaved();
      requestClose(true);
    } catch (err) {
      setErrors({ name: `Save failed: ${err}` });
    } finally {
      setSaving(false);
    }
  };

  const updateField = <K extends keyof PresetInput>(key: K, value: PresetInput[K]) => {
    setForm((prev) => ({ ...prev, [key]: value }));
    if (errors[key as keyof ValidationErrors]) {
      setErrors((prev) => {
        const { [key as keyof ValidationErrors]: _, ...rest } = prev;
        return rest;
      });
    }
  };

  const categories = Array.from(
    new Set(
      presets
        .map((p) => splitCategory(p.name).category)
        .filter((c): c is string => Boolean(c)),
    ),
  ).sort();
  const currentTag = form.color_tag ?? "";
  const tagLabel = TAG_OPTIONS.find((o) => o.value === currentTag)?.label ?? "Custom";
  const currentShape = form.tag_shape ?? "pill";
  const shapeLabel =
    TAG_SHAPE_OPTIONS.find((o) => o.value === currentShape)?.label ?? "Pill";

  const previewParams = {
    brightness: form.brightness,
    contrast: form.contrast,
    gamma: form.gamma,
    rgb_gains: form.rgb_gains,
    vibrance: form.vibrance,
    saturation: form.saturation,
    hue_deg: form.hue_deg,
  };

  const editSplit = editPreset ? splitCategory(editPreset.name) : null;
  const dialogTitleText = isEditing ? `Edit ${editSplit?.title ?? editPreset?.name}` : "New preset";

  const slidersAllNeutral =
    form.gamma === NEUTRAL.gamma &&
    form.brightness === NEUTRAL.brightness &&
    form.contrast === NEUTRAL.contrast &&
    form.vibrance === NEUTRAL.vibrance &&
    form.saturation === NEUTRAL.saturation &&
    form.hue_deg === 0 &&
    form.rgb_gains[0] === 1 &&
    form.rgb_gains[1] === 1 &&
    form.rgb_gains[2] === 1 &&
    form.hardware_brightness == null;

  return (
    <Dialog
      open={dialogOpen}
      onOpenChange={(next) => {
        if (!next) requestClose();
      }}
      onOpenChangeComplete={(next) => {
        if (!next) onClosed?.();
      }}
    >
      <DialogContent
        scrollBody={false}
        className="max-h-[calc(100dvh-2.5rem)] w-[min(96vw,1140px)] max-w-[1140px] sm:max-w-[1140px]"
      >
        <DialogHeader className="shrink-0 flex-row items-center justify-between gap-4">
          <div className="flex min-w-0 flex-col gap-1">
            <DialogTitle className="truncate font-display text-[22px] font-semibold leading-tight tracking-[-0.02em] text-foreground">
              {dialogTitleText}
            </DialogTitle>
            <DialogDescription className="font-body text-[13px] text-muted-foreground">
              {isEditing && editSplit?.category
                ? `${editSplit.category} preset · Adjust color curves or configure triggers.`
                : "Adjust color curves, hardware backlight, or automation triggers."}
            </DialogDescription>
          </div>
          <div
            role="tablist"
            aria-label="Preset editor sections"
            className="inline-flex shrink-0 items-center gap-1 rounded-[8px] border border-border bg-background p-1"
          >
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === "color"}
              onClick={() => setActiveTab("color")}
              className={cn(
                "rounded-[6px] px-3.5 py-1.5 font-display text-[12.5px] font-medium transition-colors",
                activeTab === "color"
                  ? "border border-primary-border bg-primary-subtle font-semibold text-primary"
                  : "text-muted-foreground hover:text-foreground",
              )}
            >
              Color
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === "triggers"}
              onClick={() => setActiveTab("triggers")}
              className={cn(
                "rounded-[6px] px-3.5 py-1.5 font-display text-[12.5px] font-medium transition-colors",
                activeTab === "triggers"
                  ? "border border-primary-border bg-primary-subtle font-semibold text-primary"
                  : "text-muted-foreground hover:text-foreground",
              )}
            >
              Triggers
              {form.attached_programs.length + (form.shortcut ? 1 : 0) > 0 && (
                <span className="ml-1.5 font-mono text-[11px] opacity-85">
                  ({form.attached_programs.length + (form.shortcut ? 1 : 0)})
                </span>
              )}
            </button>
          </div>
        </DialogHeader>

        <form ref={formRef} onSubmit={handleSubmit} className="flex min-h-0 flex-1 flex-col gap-5">
          {/* ── Split-Pane Calibration Workbench (scrolls cleanly with pinned header + footer) ── */}
          <div
            ref={bodyScrollRef}
            className="scroll-fade-y -mx-2 -mt-1 min-h-0 flex-1 overflow-x-hidden overflow-y-auto px-2 pt-1 pb-4"
          >
          <div className="grid grid-cols-1 items-start gap-7 min-[840px]:grid-cols-[minmax(320px,400px)_1fr]">
            {/* ══ LEFT COLUMN: Pinned Optical Preview + Hardware + Identity ══ */}
            <div className="flex min-w-0 flex-col gap-4 min-[840px]:sticky min-[840px]:top-0">
              {/* Before / After 10-swatch comparison */}
              <div className="flex flex-col gap-3.5 rounded-[8px] border border-border bg-surface p-4">
                <SwatchStrip label="ORIGINAL (IDENTITY)" params={IDENTITY_PREVIEW} />
                <SwatchStrip label="ADJUSTED (LIVE CURVE)" params={previewParams} highlight />
              </div>

              {/* Hardware target bar: Live preview & NVCP capture */}
              {connectedMonitors.length > 0 && (
                <div
                  data-slot="editor-hardware-bar"
                  className={cn(
                    "flex flex-col gap-2.5 rounded-[8px] border bg-background p-3.5 transition-colors",
                    livePreview ? "border-primary-border" : "border-border",
                  )}
                >
                  <div className="flex items-center justify-between gap-2.5">
                    <Select
                      value={targetEdid}
                      onValueChange={(value) => {
                        if (value) {
                          setTargetEdid(value);
                          setCaptureNote(null);
                        }
                      }}
                    >
                      <SelectTrigger
                        size="sm"
                        aria-label="Target monitor for preview or capture"
                        className="h-8 max-w-[260px] min-w-[170px] rounded-[7px] border-border-hover bg-surface font-mono text-[11.5px]"
                      >
                        <SelectValue>
                          {(value: string | null) => {
                            const mon = connectedMonitors.find((m) => m.edid_id === value);
                            return mon
                              ? mon.alias || mon.model || mon.device_name
                              : "Select monitor";
                          }}
                        </SelectValue>
                      </SelectTrigger>
                      <SelectContent>
                        {connectedMonitors.map((m) => (
                          <SelectItem key={m.edid_id} value={m.edid_id}>
                            {m.alias || m.model || m.device_name}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                    {targetCap.status === "ready" && targetCap.backendLabel && (
                      <span className="mono shrink-0 text-[10.5px] font-medium uppercase text-primary">
                        {targetCap.backendId === "nvapi"
                          ? "NVAPI"
                          : targetCap.backendId === "amd"
                            ? "ADLX"
                            : targetCap.backendId === "intel"
                              ? "IGCL"
                              : targetCap.backendLabel}
                      </span>
                    )}
                  </div>

                  <div className="flex items-center gap-2.5">
                    <label
                      className={cn(
                        "inline-flex flex-1 cursor-pointer items-center justify-center gap-2 rounded-[8px] border px-3 py-2 select-none transition-colors",
                        livePreview
                          ? "border-primary-border bg-primary-subtle text-primary"
                          : "border-border-hover bg-surface text-muted-foreground hover:text-foreground",
                      )}
                      title="Preview slider changes live on the selected monitor (reverts on Cancel)"
                    >
                      <Checkbox
                        checked={livePreview}
                        onCheckedChange={(checked) => setLivePreview(Boolean(checked))}
                        aria-label="Live preview on selected monitor"
                      >
                        <CheckboxIndicator />
                      </Checkbox>
                      <Eye className="size-3.5 shrink-0" strokeWidth={1.7} />
                      <span className="font-mono text-[11.5px] font-medium whitespace-nowrap">
                        {livePreview ? "Live preview ON" : "Live preview"}
                      </span>
                    </label>

                    <button
                      type="button"
                      onClick={() => void handleCaptureMonitor()}
                      disabled={!canCapture || capturing}
                      aria-label="Capture"
                      title={
                        canCapture
                          ? "Import live brightness, contrast, gamma, vibrance and hue from this NVIDIA monitor"
                          : captureDisabledReason
                      }
                      className="btn-3d inline-flex shrink-0 items-center gap-1.5 rounded-[8px] border border-border-hover bg-surface px-3 py-2 font-mono text-[11.5px] text-foreground enabled:hover:border-white/22 enabled:hover:bg-surface-hover focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-45"
                    >
                      <Download className="size-3.5 shrink-0" strokeWidth={1.7} />
                      <span>{capturing ? "Capturing…" : "Capture"}</span>
                    </button>
                  </div>

                  {previewError && (
                    <p className="mono text-[11px] text-destructive-text" role="alert">
                      Preview error: {previewError}
                    </p>
                  )}
                  {captureNote && (
                    <p
                      className={cn(
                        "mono text-[11px]",
                        captureNote.isError ? "text-destructive-text" : "text-muted-foreground",
                      )}
                      aria-live="polite"
                    >
                      {captureNote.text}
                    </p>
                  )}
                </div>
              )}

            </div>

            {/* ══ RIGHT COLUMN: Tabbed Color vs. Triggers ══ */}
            <div className="flex min-w-0 flex-col gap-5">
              {activeTab === "color" ? (
                <>
                  {/* Identity Row: Name + Category + Compact Tag Swatch Popover */}
                  <div className="grid grid-cols-[1fr_1fr_auto] items-end gap-3">
                    <div className="flex min-w-0 flex-col gap-1.5">
                      <Label
                        htmlFor="preset-name"
                        className="mono text-[10.5px] uppercase tracking-[0.06em] text-subtle-fg"
                      >
                        PRESET NAME
                      </Label>
                      <Input
                        ref={nameInputRef}
                        id="preset-name"
                        type="text"
                        value={form.name}
                        onChange={(e) => updateField("name", (e.target as HTMLInputElement).value)}
                        placeholder="Warm Cinema"
                        aria-invalid={errors.name ? ("true" as const) : undefined}
                        className="h-[38px] rounded-[7px] border-border-hover bg-background px-3 text-[13px] font-medium"
                      />
                      {errors.name && (
                        <p
                          key={errorShakeTick}
                          className="mono text-[11px] text-destructive-text validation-slide error-shake"
                        >
                          {errors.name}
                        </p>
                      )}
                    </div>

                    <div className="flex min-w-0 flex-col gap-1.5">
                      <Label
                        htmlFor="preset-category"
                        className="mono text-[10.5px] uppercase tracking-[0.06em] text-subtle-fg"
                      >
                        CATEGORY
                      </Label>
                      <Combobox
                        items={categories}
                        value={category === "" ? null : category}
                        onValueChange={(value) => {
                          setCategory(value ?? "");
                          setCategoryError(null);
                        }}
                        inputValue={category}
                        onInputValueChange={(value) => {
                          setCategory(value);
                          if (categoryError) setCategoryError(null);
                        }}
                      >
                        <div className="relative">
                          <ComboboxInput
                            id="preset-category"
                            placeholder="No category"
                            aria-invalid={categoryError ? ("true" as const) : undefined}
                            className="h-[38px] rounded-[7px] border-border-hover bg-background pr-7 text-[13px]"
                          />
                          {category ? (
                            <button
                              type="button"
                              aria-label="Clear category"
                              title="Clear category"
                              onClick={() => {
                                setCategory("");
                                setCategoryError(null);
                              }}
                              className="absolute top-1/2 right-1 inline-flex size-7 -translate-y-1/2 items-center justify-center rounded-[5px] text-muted-foreground transition-[color,background-color,transform] duration-[120ms] ease-[var(--ease-out)] after:absolute after:-inset-1 after:content-[''] hover:bg-surface-hover hover:text-foreground active:duration-0 active:scale-90 focus-visible:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                            >
                              <X className="size-3" />
                            </button>
                          ) : (
                            <ChevronDown className="pointer-events-none absolute top-1/2 right-2 size-3.5 -translate-y-1/2 text-muted-foreground" />
                          )}
                        </div>
                        <ComboboxContent>
                          {(item: string) => (
                            <ComboboxItem key={item} value={item}>
                              {item}
                            </ComboboxItem>
                          )}
                        </ComboboxContent>
                      </Combobox>
                      {categoryError && (
                        <p className="mono text-[9px] text-destructive-text validation-slide">
                          {categoryError}
                        </p>
                      )}
                    </div>

                    <div ref={tagPickerRef} className="relative flex flex-col gap-1.5">
                      <span className="mono text-[10.5px] uppercase tracking-[0.06em] text-subtle-fg">
                        TAG
                      </span>
                      <button
                        type="button"
                        aria-haspopup="dialog"
                        aria-expanded={tagPickerOpen}
                        title={`Tag: ${tagLabel} · ${shapeLabel}`}
                        onClick={() => setTagPickerOpen((v) => !v)}
                        className="inline-flex h-[38px] items-center gap-2 rounded-[7px] border border-border-hover bg-background px-2.5 transition-colors hover:border-white/22 hover:bg-surface-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                      >
                        <PresetTag
                          color={currentTag || undefined}
                          shape={currentShape}
                          size="sm"
                        />
                        <ChevronDown className="size-3.5 text-muted-foreground" />
                      </button>
                      {tagPickerOpen && (
                        <div className="enter-slide-down absolute top-[calc(100%+6px)] right-0 z-40 flex w-[280px] flex-col gap-3 rounded-[9px] border border-border-hover bg-surface-raised p-3.5 shadow-[0_14px_32px_rgba(0,0,0,0.65)]">
                          <div className="flex items-center justify-between font-mono text-[10.5px]">
                            <span className="uppercase tracking-[0.06em] text-subtle-fg">
                              COLOUR &amp; SHAPE
                            </span>
                            <span style={{ color: currentTag || "var(--color-muted-foreground)" }}>
                              {tagLabel} · {shapeLabel}
                            </span>
                          </div>
                          <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Tag colour">
                            {TAG_OPTIONS.map((option) => {
                              const selected = currentTag === option.value;
                              return (
                                <button
                                  key={option.label}
                                  type="button"
                                  title={option.label}
                                  aria-label={`Tag colour ${option.label}`}
                                  aria-pressed={selected}
                                  onClick={() => updateField("color_tag", option.value)}
                                  className={cn(
                                    "size-[22px] rounded-full border transition-transform",
                                    selected
                                      ? "scale-110 border-foreground ring-2 ring-primary ring-offset-2 ring-offset-surface"
                                      : "border-border hover:scale-108",
                                    !option.value && "border-dashed bg-surface-hover",
                                  )}
                                  style={option.value ? { backgroundColor: option.value } : undefined}
                                />
                              );
                            })}
                          </div>
                          <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Tag shape">
                            {TAG_SHAPE_OPTIONS.map((option) => {
                              const selected = currentShape === option.value;
                              const accentColor = currentTag || "#5eead4";
                              return (
                                <button
                                  key={option.value}
                                  type="button"
                                  title={option.label}
                                  aria-label={`Tag shape ${option.label}`}
                                  aria-pressed={selected}
                                  onClick={() => updateField("tag_shape", option.value)}
                                  className={cn(
                                    "inline-flex size-[30px] items-center justify-center rounded-[6px] border",
                                    !selected && "border-border bg-background hover:bg-surface-hover",
                                  )}
                                  style={
                                    selected
                                      ? {
                                          backgroundColor: `color-mix(in srgb, ${accentColor} 16%, transparent)`,
                                          borderColor: `color-mix(in srgb, ${accentColor} 70%, transparent)`,
                                        }
                                      : undefined
                                  }
                                >
                                  <PresetTag
                                    color={currentTag || undefined}
                                    shape={option.value}
                                    size="sm"
                                  />
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Core Adjustments (2x2 grid) */}
                  <div className="flex flex-col gap-4 border-t border-border pt-4">
                    <div className="flex items-center justify-between gap-2">
                      <span className="mono text-[11px] font-medium uppercase tracking-[0.06em] text-muted-foreground">
                        CORE ADJUSTMENTS
                      </span>
                      <button
                        type="button"
                        disabled={slidersAllNeutral}
                        onClick={() => setForm((prev) => resetSliderValues(prev))}
                        className="btn-3d inline-flex shrink-0 items-center gap-1.5 rounded-[7px] border border-border-hover bg-background px-2.5 py-1.5 font-mono text-[11px] text-muted-foreground enabled:hover:border-white/22 enabled:hover:bg-surface-hover enabled:hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-40"
                      >
                        <RotateCcw className="icon-wind-ccw size-3" strokeWidth={1.7} />
                        Reset sliders
                      </button>
                    </div>

                    <div className="grid grid-cols-1 gap-x-7 gap-y-5 sm:grid-cols-2">
                      <PrecisionSliderField
                        label="Brightness"
                        min={0}
                        max={100}
                        step={1}
                        neutral={NEUTRAL.brightness}
                        value={form.brightness}
                        display={form.brightness.toFixed(0)}
                        onChange={(v) => updateField("brightness", v)}
                        error={errors.brightness}
                      />
                      <PrecisionSliderField
                        label="Contrast"
                        min={0}
                        max={100}
                        step={1}
                        neutral={NEUTRAL.contrast}
                        value={form.contrast}
                        display={form.contrast.toFixed(0)}
                        onChange={(v) => updateField("contrast", v)}
                        error={errors.contrast}
                      />
                      <PrecisionSliderField
                        label="Gamma"
                        min={0.3}
                        max={2.8}
                        step={0.05}
                        neutral={NEUTRAL.gamma}
                        value={form.gamma}
                        display={form.gamma.toFixed(2)}
                        onChange={(v) => updateField("gamma", v)}
                        error={errors.gamma}
                      />
                      <PrecisionSliderField
                        label="Vibrance"
                        min={0}
                        max={100}
                        step={1}
                        neutral={NEUTRAL.vibrance}
                        value={form.vibrance}
                        display={form.vibrance.toFixed(0)}
                        onChange={(v) => updateField("vibrance", v)}
                        error={errors.vibrance}
                      />
                    </div>
                  </div>

                  {/* Collapsible Advanced Color & Hardware */}
                  <div className="flex flex-col gap-4 rounded-[8px] border border-border bg-background p-4">
                    <button
                      type="button"
                      aria-expanded={advancedOpen}
                      onClick={() => setAdvancedOpen((v) => !v)}
                      className="flex w-full items-center justify-between gap-2 text-left"
                    >
                      <span className="inline-flex items-center gap-2 font-display text-[13px] font-semibold text-foreground">
                        <ChevronDown
                          className={cn(
                            "size-3.5 text-muted-foreground transition-transform duration-150",
                            !advancedOpen && "-rotate-90",
                          )}
                        />
                        Advanced Color &amp; Hardware
                      </span>
                      <span className="mono text-[10.5px] text-subtle-fg">
                        Saturation · Hue · RGB · Backlight · ICC
                      </span>
                    </button>

                    {advancedOpen && (
                      <div className="flex flex-col gap-5 border-t border-border pt-4">
                        <div className="grid grid-cols-1 gap-x-7 gap-y-5 sm:grid-cols-2">
                          <PrecisionSliderField
                            label="Saturation"
                            min={0}
                            max={100}
                            step={1}
                            neutral={NEUTRAL.saturation}
                            value={form.saturation}
                            display={form.saturation.toFixed(0)}
                            onChange={(v) => updateField("saturation", v)}
                            error={errors.saturation}
                          />
                          <PrecisionSliderField
                            label="Hue"
                            min={0}
                            max={359}
                            step={1}
                            neutral={0}
                            value={form.hue_deg}
                            display={`${form.hue_deg.toFixed(0)}°`}
                            onChange={(v) => updateField("hue_deg", v)}
                            error={errors.hue_deg}
                          />
                        </div>

                        {/* RGB Channel Gains */}
                        <div className="flex flex-col gap-3 rounded-[8px] border border-border bg-surface px-4 py-3.5">
                          <div className="flex items-center justify-between gap-2 font-mono text-[10.5px] text-subtle-fg">
                            <span className="tracking-[0.06em] uppercase">RGB CHANNEL GAINS</span>
                            <span>Neutral 1.00 · per-channel multiplier</span>
                          </div>
                          <div className="grid grid-cols-1 gap-x-4 gap-y-3.5 sm:grid-cols-3">
                            {(
                              [
                                { name: "Red", tone: "red" as SliderTone },
                                { name: "Green", tone: "green" as SliderTone },
                                { name: "Blue", tone: "blue" as SliderTone },
                              ] as const
                            ).map((ch, idx) => (
                              <PrecisionSliderField
                                key={ch.name}
                                label={ch.name}
                                min={0.5}
                                max={1.5}
                                inputMin={0}
                                inputMax={10}
                                step={0.01}
                                neutral={1.0}
                                tone={ch.tone}
                                value={form.rgb_gains[idx]}
                                display={form.rgb_gains[idx].toFixed(2)}
                                onChange={(v) => {
                                  const next: [number, number, number] = [
                                    form.rgb_gains[0],
                                    form.rgb_gains[1],
                                    form.rgb_gains[2],
                                  ];
                                  next[idx] = v;
                                  updateField("rgb_gains", next);
                                }}
                              />
                            ))}
                          </div>
                          {errors.rgb_gains && (
                            <p className="mono text-[9px] text-destructive-text validation-slide">
                              {errors.rgb_gains}
                            </p>
                          )}
                        </div>

                        {/* Monitor Backlight (Hardware) */}
                        <div
                          data-slot="ddcci-section"
                          className={cn(
                            "flex flex-col gap-3 border-t pt-4 transition-colors",
                            form.hardware_brightness != null
                              ? "border-warning/40"
                              : "border-border",
                          )}
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="flex items-center gap-2">
                              <Sun
                                className={cn(
                                  "size-3.5",
                                  form.hardware_brightness != null ? "text-warning" : "text-muted-foreground",
                                )}
                                strokeWidth={1.8}
                              />
                              <span className="mono text-[10.5px] font-medium uppercase tracking-[0.06em] text-muted-foreground">
                                MONITOR BACKLIGHT (HARDWARE)
                              </span>
                            </div>
                            <span
                              data-slot="ddcci-status"
                              className={cn(
                                "mono text-[10.5px]",
                                ddcciState.status === "ready" && ddcciState.probe?.supported
                                  ? "text-primary"
                                  : "text-subtle-fg",
                              )}
                            >
                              {ddcciState.status === "loading"
                                ? "Checking monitor support…"
                                : ddcciState.status === "ready" && ddcciState.probe?.supported
                                  ? `Supported${ddcciState.probe.current_percent != null ? ` · current ${ddcciState.probe.current_percent}%` : ""}`
                                  : ddcciState.status === "ready" && ddcciState.probe?.reason
                                    ? ddcciState.probe.reason
                                    : ddcciState.status === "error"
                                      ? "Hardware probe unavailable"
                                      : "Opt-in per preset"}
                            </span>
                          </div>

                          <label className="flex cursor-pointer items-center gap-2.5 select-none">
                            <Checkbox
                              checked={form.hardware_brightness != null}
                              onCheckedChange={(checked) => {
                                if (checked) {
                                  updateField(
                                    "hardware_brightness",
                                    ddcciState.probe?.current_percent ?? 70,
                                  );
                                } else {
                                  updateField("hardware_brightness", undefined);
                                }
                              }}
                              aria-label="Control physical monitor backlight"
                            >
                              <CheckboxIndicator />
                            </Checkbox>
                            <span className="font-display text-[13px] font-medium text-foreground">
                              Control physical monitor brightness
                            </span>
                          </label>

                          <p className="font-mono text-[11px] text-subtle-fg">
                            Off by default · Restores monitor brightness on Reset or Quit.
                          </p>

                          {form.hardware_brightness != null && (
                            <div className="enter-slide-down">
                              <PrecisionSliderField
                                label="Backlight"
                                min={0}
                                max={100}
                                step={1}
                                neutral={ddcciState.probe?.current_percent ?? 70}
                                tone="amber"
                                alwaysColored
                                value={form.hardware_brightness}
                                display={`${form.hardware_brightness}%`}
                                onChange={(v) => updateField("hardware_brightness", Math.round(v))}
                                error={errors.hardware_brightness}
                              />
                            </div>
                          )}
                        </div>

                        {/* ICC Profile */}
                        <div className="flex flex-col gap-1.5 border-t border-border pt-4">
                          <div className="flex items-center justify-between gap-3 rounded-[8px] border border-dashed border-border-hover bg-surface px-4 py-3">
                            <div className="flex min-w-0 items-center gap-3">
                              <span className="flex size-8 shrink-0 items-center justify-center rounded-[7px] bg-background text-primary">
                                <Upload className="size-4" strokeWidth={1.7} />
                              </span>
                              <div className="flex min-w-0 flex-col gap-0.5">
                                <span className="font-display text-[13px] font-medium text-foreground">
                                  ICC Profile
                                </span>
                                <span
                                  className="mono truncate text-[11.5px] text-muted-foreground"
                                  title={iccStatus?.filename}
                                >
                                  {iccStatus
                                    ? iccStatus.filename
                                    : "Optional · .icc or .icm · No file selected"}
                                </span>
                              </div>
                            </div>
                            <div className="flex shrink-0 items-center gap-2">
                              {iccStatus && (
                                <Button
                                  type="button"
                                  variant="outline"
                                  size="sm"
                                  onClick={handleClearIcc}
                                  disabled={iccImporting}
                                  aria-label="Remove ICC profile"
                                >
                                  Clear
                                </Button>
                              )}
                              <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                onClick={() => void handleBrowseIcc()}
                                disabled={iccImporting}
                                className="border-border-hover bg-background"
                              >
                                {iccImporting ? "Importing…" : "Choose file"}
                              </Button>
                            </div>
                          </div>
                          {errors.icc_path && (
                            <p className="mono text-[11px] text-destructive-text validation-slide">
                              {errors.icc_path}
                            </p>
                          )}
                        </div>
                      </div>
                    )}
                  </div>
                </>
              ) : (
                /* ── Triggers Tab: Auto-apply programs + Global shortcut ── */
                <div className="flex flex-col gap-5">
                  <div className="flex flex-col gap-4 rounded-[8px] border border-border bg-background p-4">
                    <div className="flex items-center justify-between font-mono text-[10.5px]">
                      <span className="tracking-[0.06em] uppercase text-subtle-fg">
                        AUTO-APPLY PROGRAMS
                      </span>
                      <span className="text-primary">{form.attached_programs.length} mapped</span>
                    </div>
                    <p className="font-body text-[12.5px] text-muted-foreground">
                      Automatically switch to this preset when any of these apps are in focus.
                    </p>

                {form.attached_programs.length > 0 && (
                  <div className="flex flex-wrap gap-2">
                    {form.attached_programs.map((program) => (
                      <span
                        key={program}
                        data-slot="program-chip"
                        className="mono inline-flex items-center gap-1.5 rounded-[6px] border border-border-hover bg-background py-1 pr-2 pl-2.5 text-[11.5px] text-foreground"
                      >
                        {program}
                        <button
                          type="button"
                          aria-label={`Remove ${program}`}
                          title={`Remove ${program}`}
                          onClick={() =>
                            updateField(
                              "attached_programs",
                              form.attached_programs.filter((p) => p !== program),
                            )
                          }
                          className="relative inline-flex size-5 items-center justify-center rounded-[4px] text-muted-foreground transition-[color,background-color,transform] duration-[120ms] ease-[var(--ease-out)] after:absolute after:-inset-2 after:content-[''] hover:bg-surface-hover hover:text-foreground active:duration-0 active:scale-90 focus-visible:text-foreground focus-visible:outline-none"
                        >
                          <X className="size-3" />
                        </button>
                      </span>
                    ))}
                  </div>
                )}

                <div className="flex items-center gap-2">
                  <Combobox
                    items={runningPrograms.filter((p) => !form.attached_programs.includes(p))}
                    value={null}
                    onValueChange={(value) => {
                      if (value) handleAddProgram(value);
                    }}
                    inputValue={programInput}
                    onInputValueChange={(value) => {
                      setProgramInput(value);
                      if (programError) setProgramError(null);
                    }}
                  >
                    <div className="relative flex-1">
                      <ComboboxInput
                        placeholder="Pick running app or type chrome.exe"
                        aria-label="Program executable"
                        className="h-9 rounded-[7px] border-border bg-background pr-7 font-mono text-[12px]"
                        onKeyDown={(e) => {
                          if (e.key === "Enter") {
                            e.preventDefault();
                            handleAddProgram();
                          }
                        }}
                      />
                      <ChevronDown className="pointer-events-none absolute top-1/2 right-2.5 size-3.5 -translate-y-1/2 text-muted-foreground" />
                    </div>
                    <ComboboxContent emptyText="No running match — press Enter or click Add">
                      {(item: string) => (
                        <ComboboxItem key={item} value={item}>
                          <span className="mono text-[12px]">{item}</span>
                        </ComboboxItem>
                      )}
                    </ComboboxContent>
                  </Combobox>
                  <button
                    type="button"
                    onClick={refreshRunningPrograms}
                    disabled={loadingPrograms}
                    title="Refresh list of running programs"
                    aria-label="Refresh running programs"
                    className="btn-3d inline-flex size-9 shrink-0 items-center justify-center rounded-[7px] border border-border bg-background text-muted-foreground hover:border-white/22 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50"
                  >
                    <RefreshCw
                      className={cn("icon-wind-ccw size-3.5", loadingPrograms && "animate-spin")}
                      strokeWidth={1.7}
                    />
                  </button>
                  <button
                    type="button"
                    onClick={() => handleAddProgram()}
                    className="btn-3d h-9 shrink-0 rounded-[7px] border border-border bg-background px-3 font-mono text-[12px] text-muted-foreground hover:border-white/22 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    Add
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleBrowseProgram()}
                    className="btn-3d h-9 shrink-0 rounded-[7px] border border-border bg-background px-3 font-mono text-[12px] text-muted-foreground hover:border-white/22 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    Browse…
                  </button>
                </div>
                {programError && (
                  <p className="mono text-[11px] text-destructive-text validation-slide">
                    {programError}
                  </p>
                )}

                {/* Global shortcut recorder */}
                <div className="flex flex-col gap-1.5" data-slot="shortcut-recorder">
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      aria-label={
                        recordingShortcut ? "Recording shortcut" : "Record global shortcut"
                      }
                      onClick={() => {
                        setShortcutError(null);
                        setRecordingShortcut((prev) => !prev);
                      }}
                      onBlur={() => setRecordingShortcut(false)}
                      onKeyDown={(e) => {
                        if (!recordingShortcut) return;
                        e.preventDefault();
                        e.stopPropagation();
                        if (e.key === "Escape") {
                          setRecordingShortcut(false);
                          return;
                        }
                        if (
                          (e.key === "Backspace" || e.key === "Delete") &&
                          !(e.ctrlKey || e.altKey || e.shiftKey || e.metaKey)
                        ) {
                          updateField("shortcut", "");
                          setShortcutError(null);
                          setRecordingShortcut(false);
                          return;
                        }
                        const chord = shortcutFromKeyEvent(e);
                        if (!chord) {
                          if (!["Control", "Alt", "Shift", "Meta", "OS"].includes(e.key)) {
                            setShortcutError(
                              "Include Ctrl, Alt, Shift, or Win with a key (e.g. Ctrl+Alt+F1)",
                            );
                          }
                          return;
                        }
                        const conflict = findShortcutConflict(chord, presets, editPreset?.id);
                        if (conflict) {
                          setShortcutError(conflict);
                          return;
                        }
                        updateField("shortcut", chord);
                        setShortcutError(null);
                        setRecordingShortcut(false);
                      }}
                      className={cn(
                        "flex h-9 flex-1 items-center gap-2 rounded-[8px] border bg-background px-3 text-left font-mono text-[11.5px] transition-colors focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring",
                        recordingShortcut
                          ? "border-primary bg-primary-subtle text-primary"
                          : form.shortcut
                            ? "border-primary-border text-foreground hover:border-primary"
                            : "border-border text-subtle-fg hover:border-border-hover",
                      )}
                    >
                      <Keyboard className="size-3.5 shrink-0 text-muted-foreground" strokeWidth={1.7} />
                      <span className="shrink-0 text-subtle-fg">Global shortcut:</span>
                      <span
                        className={cn(
                          "truncate",
                          recordingShortcut
                            ? "text-primary"
                            : form.shortcut
                              ? "font-semibold text-primary"
                              : "text-subtle-fg",
                        )}
                      >
                        {recordingShortcut
                          ? "Press modifier + key (Esc to cancel)…"
                          : form.shortcut || "None. Click to record (e.g. Ctrl+Alt+F1)"}
                      </span>
                    </button>
                    {form.shortcut && (
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => {
                          updateField("shortcut", "");
                          setShortcutError(null);
                          setRecordingShortcut(false);
                        }}
                        aria-label="Clear global shortcut"
                      >
                        Clear
                      </Button>
                    )}
                  </div>
                  {shortcutError && (
                    <p className="mono text-[11px] text-destructive-text validation-slide">
                      {shortcutError}
                    </p>
                  )}
                  </div>
                </div>
                </div>
              )}
            </div>
          </div>
          </div>

          {/* ── Workbench Footer (always pinned at bottom) ───────────── */}
          <DialogFooter className="flex shrink-0 items-center justify-between gap-3 border-t border-border pt-3.5 sm:justify-between">
            <span className="hidden font-mono text-[11.5px] text-subtle-fg sm:inline">
              Click any numeric pill to type · Double-click any slider track to snap to neutral
            </span>
            <div className="flex shrink-0 items-center gap-2">
              <Button variant="outline" size="sm" type="button" onClick={() => requestClose()}>
                Cancel
              </Button>
              <Button
                variant="default"
                size="sm"
                type="submit"
                disabled={saving || iccImporting}
              >
                <span>{saving ? "Saving…" : "Save preset"}</span>
                <Check className="size-[13px]" strokeWidth={2.2} />
              </Button>
            </div>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

const PILL_MODIFIED_STYLE: Record<SliderTone, string> = {
  mint: "border-primary/45 text-primary",
  neutral: "border-border text-foreground",
  red: "border-rgb-red/45 text-rgb-red",
  green: "border-rgb-green/45 text-rgb-green",
  blue: "border-rgb-blue/45 text-rgb-blue",
  amber: "border-warning/45 text-warning",
};

/** Precision calibration slider: neutral detent + bipolar fill + bordered click-to-type numeric pill. */
function PrecisionSliderField({
  label,
  min,
  max,
  inputMin,
  inputMax,
  step,
  neutral,
  tone = "mint",
  alwaysColored = false,
  value,
  display,
  onChange,
  error,
}: {
  label: string;
  min: number;
  max: number;
  inputMin?: number;
  inputMax?: number;
  step: number;
  neutral: number;
  tone?: SliderTone;
  alwaysColored?: boolean;
  value: number;
  display: string;
  onChange: (v: number) => void;
  error?: string;
}) {
  const [editingNumber, setEditingNumber] = useState(false);
  const [draft, setDraft] = useState("");
  const isNonNeutral = Math.abs(value - neutral) > 1e-6;
  const effectiveMin = inputMin ?? min;
  const effectiveMax = inputMax ?? max;
  const sliderValue = Math.min(max, Math.max(min, value));
  const activeTone: SliderTone =
    alwaysColored || isNonNeutral || tone === "red" || tone === "green" || tone === "blue"
      ? tone
      : "neutral";
  const pillColored = alwaysColored || isNonNeutral;

  const commitDraft = () => {
    setEditingNumber(false);
    // Postel's Law: accept %, °, decimal commas, whitespace, and clamp safely
    const parsed = parseNumericInput(draft);
    if (parsed === null) return;
    onChange(clampSliderValue(parsed, effectiveMin, effectiveMax, step));
  };

  return (
    <div className="flex min-w-0 flex-col gap-1.5">
      <div className="flex items-center justify-between gap-2">
        <Label className="font-display text-[12.5px] font-medium text-muted-foreground">
          {label}
        </Label>
        {editingNumber ? (
          <input
            type="text"
            inputMode="decimal"
            aria-label={`${label} value`}
            autoFocus
            value={draft}
            onFocus={(e) => e.currentTarget.select()}
            onChange={(e) => setDraft(e.target.value)}
            onBlur={commitDraft}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                commitDraft();
              } else if (e.key === "Escape") {
                e.preventDefault();
                e.stopPropagation();
                setEditingNumber(false);
              }
            }}
            className="mono h-[26px] w-16 rounded-[5px] border border-primary bg-background px-2 text-right text-[11.5px] font-medium tabular-nums text-foreground focus:outline-none"
          />
        ) : (
          <button
            type="button"
            onClick={() => {
              setDraft(String(value));
              setEditingNumber(true);
            }}
            title="Click to type an exact value"
            aria-label={`Edit ${label} value (${display})`}
            className={cn(
              "mono inline-flex min-h-[26px] min-w-[48px] items-center justify-end rounded-[5px] border bg-background px-2.5 py-1 text-[11.5px] font-medium leading-none tabular-nums transition-[background-color,border-color,color,transform] duration-[130ms] ease-[var(--ease-out)] hover:bg-surface-hover active:duration-0 active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
              pillColored ? PILL_MODIFIED_STYLE[tone] : "border-border text-foreground",
            )}
          >
            {display}
          </button>
        )}
      </div>
      <div
        onDoubleClick={() => onChange(neutral)}
        title={`Double-click to snap ${label} to neutral (${neutral})`}
      >
        <Slider
          min={min}
          max={max}
          step={step}
          neutral={neutral}
          tone={activeTone}
          value={[sliderValue]}
          onValueChange={([v]) => onChange(v)}
          className="w-full"
        />
      </div>
      {error && (
        <p className="mono text-[11px] text-destructive-text validation-slide">{error}</p>
      )}
    </div>
  );
}
