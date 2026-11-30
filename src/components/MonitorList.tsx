import { useCallback, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import type { Monitor, Preset, ScheduleRule } from "../lib/types";
import PresetCard from "./PresetCard";
import { Skeleton } from "@/components/ui/skeleton";
import { Button } from "@/components/ui/button";
import { ArrowLeftGlyph, ArrowRightGlyph } from "@/components/ui/icons";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Check, Download, GalleryHorizontalEnd, LayoutGrid, Plus, Search, Upload, X } from "lucide-react";
import { isTauri } from "@tauri-apps/api/core";
import { open, save } from "@tauri-apps/plugin-dialog";
import { exportPresets, importPresets } from "../lib/tauri";
import { formatImportSummary } from "../lib/schedule";
import { consumeStagger } from "../lib/motion";
import { useScrollFade } from "../lib/useScrollFade";
import { cn } from "cn";
import {
  ALL_CATEGORIES,
  NO_CATEGORY,
  filterPresets,
  hasUncategorisedPresets,
  presetCategories,
} from "../lib/presetSearch";
import {
  loadSortMode,
  saveSortMode,
  sortPresetsByMode,
  type PresetSortMode,
  type PresetUsageMap,
} from "../lib/presetUsage";

interface Props {
  monitors: Monitor[];
  presets: Preset[];
  loading: boolean;
  onEdit: (preset: Preset) => void;
  onRefresh: () => void;
  onCreateNew: () => void;
  pins: Record<string, string>;
  onPinChange: () => void;
  onApply: (preset: Preset) => void;
  appliedMap: Record<string, string>;
  autoMap: Record<string, string>;
  schedules?: ScheduleRule[];
  usageMap?: PresetUsageMap;
  onPresetDuplicated?: (preset: Preset) => void;
  onPresetDeleted?: (id: string) => void;
  lastAddedId?: string | null;
  onStatusMessage?: (message: string) => void;
}

function SkeletonCartridge() {
  return (
    <div className="flex h-[180px] flex-col overflow-hidden rounded-[8px] border border-border bg-surface">
      <div className="bg-background px-3 py-2">
        <Skeleton className="h-[13px] w-full" />
      </div>
      <div className="flex flex-1 flex-col gap-3 p-3">
        <Skeleton className="h-4 w-2/3" />
        <Skeleton className="h-8 w-full" />
        <Skeleton className="mt-auto h-6 w-20" />
      </div>
    </div>
  );
}

function EmptyState({ onCreateNew }: { onCreateNew: () => void }) {
  return (
    <div className="empty-state-enter flex flex-col items-center justify-center gap-3 py-10 text-center">
      <div className="flex size-12 items-center justify-center rounded-[8px] border border-dashed border-border-hover text-muted-foreground">
        <Plus className="size-5" strokeWidth={1.5} />
      </div>
      <div className="flex flex-col gap-1">
        <h3 className="font-display text-[18px] font-semibold tracking-[-0.02em] text-foreground">
          No presets yet
        </h3>
        <p className="max-w-xs font-mono text-[10px] leading-relaxed text-muted-foreground">
          Create your first colour preset to apply an ICC profile, curve adjustment, or hardware backlight to a monitor.
        </p>
      </div>
      <Button variant="default" size="sm" onClick={() => onCreateNew()}>
        <Plus className="size-3.5" />
        Create preset
      </Button>
    </div>
  );
}

export default function MonitorList({
  monitors,
  presets,
  loading,
  onEdit,
  onRefresh,
  onCreateNew,
  pins,
  onPinChange,
  onApply,
  appliedMap,
  autoMap,
  schedules = [],
  usageMap = {},
  onPresetDuplicated,
  onPresetDeleted,
  lastAddedId,
  onStatusMessage,
}: Props) {
  const carouselRef = useRef<HTMLDivElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const [canScrollLeft, setCanScrollLeft] = useState(false);
  const [canScrollRight, setCanScrollRight] = useState(false);
  const [bundleBusy, setBundleBusy] = useState(false);
  const [importDone, setImportDone] = useState(false);
  const [exportDone, setExportDone] = useState(false);
  const confirmTimersRef = useRef<number[]>([]);
  const [query, setQuery] = useState("");

  useEffect(
    () => () => {
      for (const id of confirmTimersRef.current) window.clearTimeout(id);
    },
    [],
  );

  const flashConfirm = (setter: (v: boolean) => void) => {
    setter(true);
    const id = window.setTimeout(() => setter(false), 1400);
    confirmTimersRef.current.push(id);
  };
  const [categoryFilter, setCategoryFilter] = useState<string>(ALL_CATEGORIES);
  const [sortMode, setSortMode] = useState<PresetSortMode>(() => loadSortMode());
  const [libraryView, setLibraryView] = useState<"grid" | "carousel">(() => {
    try {
      return localStorage.getItem("chromadeck:library-view") === "carousel"
        ? "carousel"
        : "grid";
    } catch {
      return "grid";
    }
  });

  const handleSortChange = (next: PresetSortMode) => {
    if (next === sortMode) return;
    applyFilters(() => setSortMode(next));
    saveSortMode(next);
  };

  const setView = (next: "grid" | "carousel") => {
    if (next === libraryView) return;
    applyFilters(() => setLibraryView(next));
    try {
      localStorage.setItem("chromadeck:library-view", next);
    } catch {
      // ignore storage errors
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
      flashConfirm(setImportDone);
      onStatusMessage?.(formatImportSummary(summary));
      onRefresh();
    } catch (err) {
      onStatusMessage?.(`Import failed: ${String(err)}`);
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
      flashConfirm(setExportDone);
      onStatusMessage?.(
        `Exported ${summary.exported_count} preset${summary.exported_count === 1 ? "" : "s"}${summary.icc_count > 0 ? ` · ${summary.icc_count} ICC` : ""}`,
      );
    } catch (err) {
      onStatusMessage?.(`Export failed: ${String(err)}`);
    } finally {
      setBundleBusy(false);
    }
  };

  const deckSectionRef = useRef<HTMLElement>(null);
  const draggingDeckRef = useRef(false);
  const onDragStart = () => {
    draggingDeckRef.current = true;
  };
  const onDragEnd = () => {
    draggingDeckRef.current = false;
  };
  const flipRectsRef = useRef<Map<string, DOMRect> | null>(null);

  const snapshotCardRects = useCallback(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      flipRectsRef.current = null;
      return;
    }
    const root = deckSectionRef.current;
    if (!root) return;
    const rects = new Map<string, DOMRect>();
    for (const el of root.querySelectorAll<HTMLElement>("[data-preset-id]")) {
      const id = el.dataset.presetId;
      if (id) rects.set(id, el.getBoundingClientRect());
    }
    flipRectsRef.current = rects;
  }, []);

  // Clipped in-container FLIP: keeps gliding/entering cards strictly inside
  // the scrollport & scroll-fade-y mask so they never bleed over the Tip bar.
  const applyFilters = useCallback(
    (next: () => void) => {
      snapshotCardRects();
      next();
    },
    [snapshotCardRects],
  );

  const handlePresetDeleted = useCallback(
    (id: string) => {
      snapshotCardRects();
      onPresetDeleted?.(id);
    },
    [snapshotCardRects, onPresetDeleted],
  );

  const connectedEdids = new Set(monitors.filter((m) => m.connected).map((m) => m.edid_id));
  const appliedPresetIds = new Set(
    Object.entries(appliedMap)
      .filter(([edid]) => connectedEdids.has(edid))
      .map(([, presetId]) => presetId),
  );
  const libraryPresets = presets.filter((preset) => !appliedPresetIds.has(preset.id));

  const categories = presetCategories(libraryPresets);
  const showUncategorised = hasUncategorisedPresets(libraryPresets);
  const filteredPresets = sortPresetsByMode(
    filterPresets(libraryPresets, query, categoryFilter),
    sortMode,
    usageMap,
  );
  const filteredKey = filteredPresets.map((p) => p.id).join("|");
  const isSearching = query.trim().length > 0 || categoryFilter !== ALL_CATEGORIES;
  const hasUsageData = Object.keys(usageMap).length > 0;

  useLayoutEffect(() => {
    const prevRects = flipRectsRef.current;
    if (!prevRects) return;
    flipRectsRef.current = null;

    const root = deckSectionRef.current;
    if (!root) return;
    const animations: Animation[] = [];
    for (const el of root.querySelectorAll<HTMLElement>("[data-preset-id]")) {
      const id = el.dataset.presetId;
      if (!id || typeof el.animate !== "function") continue;
      const prev = prevRects.get(id);
      if (prev) {
        const next = el.getBoundingClientRect();
        const dx = prev.left - next.left;
        const dy = prev.top - next.top;
        if (Math.abs(dx) > 1 || Math.abs(dy) > 1) {
          animations.push(
            el.animate(
              [
                { transform: `translate3d(${dx}px, ${dy}px, 0)` },
                { transform: "translate3d(0, 0, 0)" },
              ],
              { duration: 200, easing: "cubic-bezier(0.22, 1, 0.36, 1)" },
            ),
          );
        }
      } else {
        animations.push(
          el.animate(
            [
              { opacity: 0, transform: "translate3d(0, 6px, 0) scale(0.985)" },
              { opacity: 1, transform: "translate3d(0, 0, 0) scale(1)" },
            ],
            { duration: 170, easing: "cubic-bezier(0.22, 1, 0.36, 1)" },
          ),
        );
      }
    }
    if (animations.length > 0) {
      void Promise.allSettled(animations.map((a) => a.finished)).then(() => {
        root.querySelector<HTMLElement>('[data-drag-scroll="true"]')?.dispatchEvent(
          new Event("scroll"),
        );
      });
    }
  }, [filteredKey, libraryView]);

  useEffect(() => {
    if (categoryFilter === ALL_CATEGORIES || categoryFilter === NO_CATEGORY) return;
    if (!categories.includes(categoryFilter)) setCategoryFilter(ALL_CATEGORIES);
  }, [categories, categoryFilter]);

  const clearFilters = () => {
    applyFilters(() => {
      setQuery("");
      setCategoryFilter(ALL_CATEGORIES);
    });
    searchRef.current?.focus();
  };

  const updateScrollState = useCallback(() => {
    const deck = carouselRef.current;
    if (!deck) {
      setCanScrollLeft(false);
      setCanScrollRight(false);
      return;
    }
    setCanScrollLeft(deck.scrollLeft > 1);
    setCanScrollRight(deck.scrollLeft < deck.scrollWidth - deck.clientWidth - 1);
  }, []);

  const scrollByCard = useCallback((dir: 1 | -1) => {
    const deck = carouselRef.current;
    if (!deck || deck.children.length === 0) return;
    const deckLeft = deck.getBoundingClientRect().left;
    const padLeft = parseFloat(getComputedStyle(deck).scrollPaddingLeft) || 0;
    const maxScroll = deck.scrollWidth - deck.clientWidth;
    const current = deck.scrollLeft;
    const stops = Array.from(deck.children, (card) =>
      Math.min(
        maxScroll,
        Math.max(0, current + card.getBoundingClientRect().left - deckLeft - padLeft),
      ),
    );
    const target =
      dir === 1
        ? stops.find((s) => s > current + 1) ?? maxScroll
        : [...stops].reverse().find((s) => s < current - 1) ?? 0;
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    deck.scrollTo({ left: target, behavior: reduced ? "auto" : "smooth" });
  }, []);

  const shouldHandleArrowKeys = (target: EventTarget | null): boolean => {
    const el = target instanceof HTMLElement ? target : null;
    if (!el) return false;
    if (
      el.closest(
        'input, textarea, select, [role="slider"], [contenteditable="true"], [contenteditable=""], [role="dialog"], button, a',
      )
    ) {
      return false;
    }
    if (el === carouselRef.current) return true;
    const card = el.closest('[data-slot="card"]');
    return card !== null && carouselRef.current?.contains(card) === true;
  };

  useEffect(() => {
    const deck = carouselRef.current;
    updateScrollState();
    if (!deck || typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(updateScrollState);
    ro.observe(deck);
    return () => ro.disconnect();
  }, [updateScrollState, filteredPresets.length, loading, libraryView]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.defaultPrevented) return;
      if (document.querySelector('[role="dialog"]')) return;
      const target = e.target instanceof HTMLElement ? e.target : null;
      const typing = target?.closest(
        'input, textarea, select, [contenteditable="true"], [contenteditable=""]',
      );

      // Jakob's Law: Ctrl+N / Cmd+N creates a new preset
      if ((e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && e.key.toLowerCase() === "n") {
        if (typing) return;
        e.preventDefault();
        onCreateNew();
        return;
      }

      const isFindShortcut = (e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "f";
      if (!isFindShortcut && e.key !== "/") return;
      if (typing && !isFindShortcut) return;
      if (!searchRef.current) return;
      e.preventDefault();
      searchRef.current.focus();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onCreateNew]);

  useEffect(() => {
    const deck = carouselRef.current;
    if (deck) deck.scrollLeft = 0;
    updateScrollState();
  }, [query, categoryFilter, updateScrollState]);

  // Live applied summary for the bottom tip bar
  const liveAppliedMonitors = monitors.filter(
    (m) => m.connected && (appliedMap[m.edid_id] || pins[m.edid_id] || autoMap[m.edid_id]),
  );
  const liveSummary =
    liveAppliedMonitors.length === 0
      ? "All displays at system default"
      : liveAppliedMonitors.length === 1
        ? `1 preset live on ${liveAppliedMonitors[0].alias || liveAppliedMonitors[0].model}`
        : `${liveAppliedMonitors.length} presets live across displays`;
  const liveAccent =
    liveAppliedMonitors.length === 1
      ? (() => {
          const m = liveAppliedMonitors[0];
          const pid = pins[m.edid_id] || autoMap[m.edid_id] || appliedMap[m.edid_id];
          const p = presets.find((item) => item.id === pid);
          return p?.color_tag && /^#[0-9a-fA-F]{6}$/.test(p.color_tag) ? p.color_tag : "#5eead4";
        })()
      : "#5eead4";

  const presetCards = filteredPresets.map((preset, i) => {
    const isStagger = !loading && filteredPresets.length > 0 && consumeStagger();
    return (
      <PresetCard
        key={preset.id}
        preset={preset}
        monitors={monitors}
        pins={pins}
        schedules={schedules}
        onEdit={onEdit}
        onRefreshParent={onRefresh}
        onPinChange={onPinChange}
        onApply={onApply}
        appliedMap={appliedMap}
        autoApplied={Object.values(autoMap).includes(preset.id)}
        staggerEnter={isStagger}
        staggerMs={Math.min(i, 5) * 35}
        onDuplicated={onPresetDuplicated}
        onDeleted={handlePresetDeleted}
        onStatusMessage={onStatusMessage}
        highlightEnter={!isStagger && lastAddedId === preset.id}
        className="w-[312px] shrink-0 snap-start"
        onDragStart={onDragStart}
        onDragEnd={onDragEnd}
      />
    );
  });

  const allPresetsApplied = presets.length > 0 && libraryPresets.length === 0;
  const emptyPresetsContent = (
    <div className="flex min-h-44 flex-1 flex-col items-center justify-center gap-3 rounded-[8px] border border-dashed border-border bg-transparent py-8 text-center">
      <p className="font-mono text-[10px] text-muted-foreground">
        {allPresetsApplied ? "Every preset is applied to a monitor" : "No presets yet"}
      </p>
      {allPresetsApplied && (
        <p className="max-w-xs font-mono text-[9px] leading-relaxed text-subtle-fg">
          Drag a preset from a monitor bay onto another display to copy it.
        </p>
      )}
      <Button variant="default" size="sm" onClick={() => onCreateNew()}>
        <Plus className="size-3.5" />
        Create preset
      </Button>
    </div>
  );

  const noResultsContent = (
    <div className="empty-state-enter flex min-h-44 flex-1 flex-col items-center justify-center gap-3 rounded-[8px] border border-dashed border-border bg-transparent py-8 text-center">
      <p className="max-w-[420px] truncate font-mono text-[10px] text-muted-foreground">
        No presets match the current filters
      </p>
      <Button variant="secondary" size="sm" onClick={clearFilters}>
        Clear filters
      </Button>
    </div>
  );

  const carouselContent = (
    <div className="relative flex h-full flex-col">
      <div
        ref={carouselRef}
        className="preset-deck carousel-scroll my-auto flex shrink-0 flex-row gap-4 overflow-x-auto px-12 py-2 scroll-px-12 snap-x snap-mandatory"
        onScroll={updateScrollState}
        onWheel={(e) => {
          if (draggingDeckRef.current) {
            e.preventDefault();
            return;
          }
          // Jakob's Law: vertical wheel scrolls the horizontal carousel naturally
          if (!e.ctrlKey && Math.abs(e.deltaY) > Math.abs(e.deltaX)) {
            const deck = carouselRef.current;
            if (deck && deck.scrollWidth > deck.clientWidth) {
              e.preventDefault();
              deck.scrollLeft += e.deltaY;
            }
          }
        }}
        style={{ touchAction: "none" }}
      >
        {presetCards}
      </div>
      <button
        type="button"
        data-carousel-arrow
        className="group/arrow absolute top-1/2 left-2 z-50 inline-flex size-10 -translate-y-1/2 shrink-0 items-center justify-center rounded-[8px] border border-border-hover bg-surface text-muted-foreground transition-[background-color,color,border-color,opacity,transform] duration-[140ms] ease-[var(--ease-out)] focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring disabled:cursor-default disabled:opacity-35 enabled:hover:border-white/22 enabled:hover:bg-surface-hover enabled:hover:text-foreground"
        onClick={() => scrollByCard(-1)}
        disabled={!canScrollLeft}
        aria-label="Scroll presets left"
      >
        <ArrowLeftGlyph className="size-4 transition-transform duration-[140ms] ease-[var(--ease-out)] group-hover/arrow:-translate-x-[1.5px]" />
      </button>
      <button
        type="button"
        data-carousel-arrow
        className="group/arrow absolute top-1/2 right-2 z-50 inline-flex size-10 -translate-y-1/2 shrink-0 items-center justify-center rounded-[8px] border border-border-hover bg-surface text-muted-foreground transition-[background-color,color,border-color,opacity,transform] duration-[140ms] ease-[var(--ease-out)] focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring disabled:cursor-default disabled:opacity-35 enabled:hover:border-white/22 enabled:hover:bg-surface-hover enabled:hover:text-foreground"
        onClick={() => scrollByCard(1)}
        disabled={!canScrollRight}
        aria-label="Scroll presets right"
      >
        <ArrowRightGlyph className="size-4 transition-transform duration-[140ms] ease-[var(--ease-out)] group-hover/arrow:translate-x-[1.5px]" />
      </button>
    </div>
  );

  const gridContent = (
    <div className="grid grid-cols-[repeat(auto-fill,minmax(276px,1fr))] gap-6 pb-4 min-[1440px]:gap-7">
      {filteredPresets.map((preset, i) => {
        const isStagger = !loading && filteredPresets.length > 0 && consumeStagger();
        return (
          <PresetCard
            key={preset.id}
            preset={preset}
            monitors={monitors}
            pins={pins}
            schedules={schedules}
            onEdit={onEdit}
            onRefreshParent={onRefresh}
            onPinChange={onPinChange}
            onApply={onApply}
            appliedMap={appliedMap}
            autoApplied={Object.values(autoMap).includes(preset.id)}
            staggerEnter={isStagger}
            staggerMs={Math.min(i, 4) * 35}
            onDuplicated={onPresetDuplicated}
            onDeleted={handlePresetDeleted}
            onStatusMessage={onStatusMessage}
            highlightEnter={!isStagger && lastAddedId === preset.id}
            onDragStart={onDragStart}
            onDragEnd={onDragEnd}
          />
        );
      })}
    </div>
  );

  if (loading) {
    return (
      <section
        data-slot="preset-deck"
        className="shell-enter flex min-h-0 min-w-0 flex-1 flex-col gap-5 px-6 py-5"
        style={{ ["--shell-delay" as string]: "120ms" }}
      >
        <div className="flex h-[36px] shrink-0 items-center">
          <Skeleton className="h-4 w-28" />
        </div>
        <div className="grid grid-cols-[repeat(auto-fill,minmax(272px,1fr))] gap-4">
          <SkeletonCartridge />
          <SkeletonCartridge />
          <SkeletonCartridge />
        </div>
      </section>
    );
  }

  if (monitors.length === 0 && libraryPresets.length === 0) {
    return (
      <section
        data-slot="preset-deck"
        className="shell-enter flex min-h-0 min-w-0 flex-1 flex-col gap-4 px-5 py-4"
        style={{ ["--shell-delay" as string]: "120ms" }}
      >
        <div className="flex shrink-0 items-center justify-between gap-2">
          <span className="mono text-[11px] font-semibold uppercase tracking-[0.88px] text-muted-foreground">
            PRESETS (0)
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => void handleImportBundle()}
              disabled={bundleBusy}
              title="Import presets from a .chromadeck.json bundle"
              aria-label="Import presets"
              className="inline-flex h-[30px] items-center gap-[5px] rounded-[8px] border border-border-hover bg-surface px-2.5 font-display text-[11px] font-medium text-muted-foreground transition-colors hover:bg-surface-hover hover:text-foreground focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring disabled:opacity-50"
            >
              <Upload className="size-3 shrink-0" />
              <span>Import</span>
            </button>
            <Button variant="default" size="sm" onClick={() => onCreateNew()} className="h-[30px] px-3 text-[12px]">
              <Plus className="size-3.5" />
              Create preset
            </Button>
          </div>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto">
          <EmptyState onCreateNew={onCreateNew} />
        </div>
      </section>
    );
  }

  const handleDeckKeyDown = (e: React.KeyboardEvent<HTMLElement>) => {
    if (e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
    const key = e.key;
    if (!["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown", "Home", "End"].includes(key)) {
      return;
    }

    const target = e.target instanceof HTMLElement ? e.target : null;
    if (!target) return;

    // Roving arrow-key focus when a preset card itself is focused
    if (target.matches('[data-slot="card"]') && deckSectionRef.current) {
      const cards = Array.from(
        deckSectionRef.current.querySelectorAll<HTMLElement>('[data-slot="card"]'),
      );
      const currentIdx = cards.indexOf(target);
      if (currentIdx === -1 || cards.length === 0) return;

      let nextIdx = currentIdx;
      if (key === "Home") {
        nextIdx = 0;
      } else if (key === "End") {
        nextIdx = cards.length - 1;
      } else if (key === "ArrowLeft") {
        nextIdx = Math.max(0, currentIdx - 1);
      } else if (key === "ArrowRight") {
        nextIdx = Math.min(cards.length - 1, currentIdx + 1);
      } else if (key === "ArrowDown" || key === "ArrowUp") {
        // Compute live column count from card vertical offsets in the fluid grid
        const firstTop = Math.round(cards[0].getBoundingClientRect().top);
        const cols = Math.max(
          1,
          cards.filter((c) => Math.abs(Math.round(c.getBoundingClientRect().top) - firstTop) <= 4)
            .length,
        );
        nextIdx =
          key === "ArrowDown"
            ? Math.min(cards.length - 1, currentIdx + cols)
            : Math.max(0, currentIdx - cols);
      }

      if (nextIdx !== currentIdx) {
        e.preventDefault();
        const nextCard = cards[nextIdx];
        nextCard.focus();
        nextCard.scrollIntoView({ block: "nearest", inline: "nearest" });
      }
      return;
    }

    if ((key === "ArrowLeft" || key === "ArrowRight") && shouldHandleArrowKeys(e.target)) {
      e.preventDefault();
      scrollByCard(key === "ArrowLeft" ? -1 : 1);
    }
  };

  return (
    <section
      ref={deckSectionRef}
      data-slot="preset-deck"
      aria-label="Preset library"
      className="flex min-h-0 min-w-0 flex-1 flex-col px-8 py-7 min-[1440px]:px-12 min-[1440px]:py-9"
      onKeyDown={handleDeckKeyDown}
    >
      <LibraryScrollRoot
        header={
          <div className="flex shrink-0 flex-col gap-3 min-[1400px]:flex-row min-[1400px]:items-center min-[1400px]:justify-between">
            {/* Row 1 on compact widths (<1400px): title left, primary CTA + view switcher right */}
            <div className="flex items-center justify-between gap-3 min-[1400px]:contents">
              <span className="mono shrink-0 text-[12px] font-semibold uppercase tracking-[0.08em] text-muted-foreground min-[1400px]:order-1">
                {isSearching
                  ? `PRESETS (${filteredPresets.length} OF ${libraryPresets.length})`
                  : `PRESETS (${libraryPresets.length})`}
              </span>

              <div className="flex shrink-0 items-center gap-2.5 min-[1400px]:order-3">
                <Button
                  variant="default"
                  size="sm"
                  onClick={() => onCreateNew()}
                  title="Create a new preset (Ctrl+N)"
                  className="h-[36px] gap-1.5 rounded-[8px] px-3.5 text-[13px]"
                >
                  <Plus className="icon-spin-90 size-3.5" strokeWidth={2.3} />
                  Create preset
                </Button>

                {/* Segmented Grid / Carousel switcher with crisp sliding thumb */}
                <div
                  role="group"
                  aria-label="Library view mode"
                  className="relative inline-flex h-[36px] items-center gap-[3px] rounded-[8px] border border-border bg-surface p-[3px]"
                >
                  <span
                    data-slot="view-thumb"
                    aria-hidden="true"
                    className={cn(
                      "pointer-events-none absolute top-[3px] left-[3px] size-[28px] rounded-[6px] bg-surface-hover transition-transform duration-[180ms] ease-[var(--ease-move)]",
                      libraryView === "carousel" ? "translate-x-[31px]" : "translate-x-0",
                    )}
                  />
                  <button
                    type="button"
                    onClick={() => setView("grid")}
                    title="Grid view"
                    aria-label="Grid view"
                    aria-pressed={libraryView === "grid"}
                    className={cn(
                      "relative z-10 inline-flex size-[28px] items-center justify-center rounded-[6px] transition-[color] duration-[140ms] ease-[var(--ease-out)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                      libraryView === "grid"
                        ? "text-foreground"
                        : "text-muted-foreground hover:text-foreground",
                    )}
                  >
                    <LayoutGrid className="size-3.5" strokeWidth={1.7} />
                  </button>
                  <button
                    type="button"
                    onClick={() => setView("carousel")}
                    title="Carousel view"
                    aria-label="Carousel view"
                    aria-pressed={libraryView === "carousel"}
                    className={cn(
                      "relative z-10 inline-flex size-[28px] items-center justify-center rounded-[6px] transition-[color] duration-[140ms] ease-[var(--ease-out)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                      libraryView === "carousel"
                        ? "text-foreground"
                        : "text-muted-foreground hover:text-foreground",
                    )}
                  >
                    <GalleryHorizontalEnd className="size-3.5" strokeWidth={1.7} />
                  </button>
                </div>
              </div>
            </div>

            {/* Row 2 on compact widths (<1400px), inline center on wide viewports */}
            <div className="flex min-w-0 flex-1 items-center gap-2.5 min-[1400px]:order-2 min-[1400px]:justify-end">
              {/* Hick's Law: only show category filter when categories exist */}
              {categories.length > 0 && (
                <Select
                  value={categoryFilter}
                  onValueChange={(value) => {
                    const next = (value as string | null) ?? ALL_CATEGORIES;
                    if (next === categoryFilter) return;
                    applyFilters(() => setCategoryFilter(next));
                  }}
                >
                  <SelectTrigger
                    size="sm"
                    aria-label="Filter presets by category"
                    className="h-[36px] w-[138px] shrink-0 rounded-[8px] border-border-hover bg-surface font-display text-[13px] font-medium focus-visible:ring-1 focus-visible:ring-primary-border min-[1280px]:w-[152px]"
                  >
                    <SelectValue>
                      {(value: string | null) =>
                        value && value !== ALL_CATEGORIES
                          ? value === NO_CATEGORY
                            ? "No category"
                            : value
                          : "All categories"
                      }
                    </SelectValue>
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value={ALL_CATEGORIES}>All categories</SelectItem>
                    {categories.map((category) => (
                      <SelectItem key={category} value={category}>
                        {category}
                      </SelectItem>
                    ))}
                    {showUncategorised && (
                      <SelectItem value={NO_CATEGORY}>No category</SelectItem>
                    )}
                  </SelectContent>
                </Select>
              )}

              {/* Frequency of Use: sort by usage once presets have been applied */}
              {libraryPresets.length >= 2 && (hasUsageData || sortMode !== "default") && (
                <Select
                  value={sortMode}
                  onValueChange={(value) => {
                    if (value === "default" || value === "frequent" || value === "recent") {
                      handleSortChange(value);
                    }
                  }}
                >
                  <SelectTrigger
                    size="sm"
                    aria-label="Sort presets"
                    className="h-[36px] w-[114px] shrink-0 rounded-[8px] border-border-hover bg-surface font-display text-[12.5px] font-medium focus-visible:ring-1 focus-visible:ring-primary-border"
                  >
                    <SelectValue>
                      {(value: string | null) =>
                        value === "frequent"
                          ? "Most used"
                          : value === "recent"
                            ? "Recent"
                            : "Default"
                      }
                    </SelectValue>
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="default">Default</SelectItem>
                    <SelectItem value="frequent">Most used</SelectItem>
                    <SelectItem value="recent">Recent</SelectItem>
                  </SelectContent>
                </Select>
              )}

              <div className="relative min-w-[140px] flex-1 min-[1400px]:max-w-[232px]">
                <Search
                  className="pointer-events-none absolute top-1/2 left-3 size-3.5 -translate-y-1/2 text-subtle-fg"
                  aria-hidden="true"
                />
                <Input
                  ref={searchRef}
                  type="search"
                  value={query}
                  onChange={(e) => {
                    // Doherty Threshold: update search synchronously on every keystroke (0ms lag)
                    setQuery((e.target as HTMLInputElement).value);
                  }}
                  onKeyDown={(e) => {
                    if (e.key !== "Escape") return;
                    e.preventDefault();
                    e.stopPropagation();
                    if (query) setQuery("");
                    else (e.target as HTMLInputElement).blur();
                  }}
                  placeholder="Search presets…"
                  aria-label="Search presets"
                  title="Search presets (/ or Ctrl+F)"
                  className={cn(
                    "h-[36px] w-full rounded-[8px] border-border-hover bg-surface py-1.5 pl-8 font-mono text-[12.5px] md:text-[12.5px] [&::-webkit-search-cancel-button]:appearance-none",
                    isSearching ? "pr-9" : "pr-8",
                  )}
                />
                {isSearching ? (
                  <button
                    type="button"
                    aria-label="Clear filters"
                    title="Clear filters"
                    onClick={clearFilters}
                    className="absolute top-1/2 right-1 inline-flex size-7 -translate-y-1/2 items-center justify-center rounded-[5px] text-muted-foreground transition-[color,background-color,transform] duration-[120ms] ease-[var(--ease-out)] after:absolute after:-inset-1 after:content-[''] hover:bg-surface-hover hover:text-foreground active:duration-0 active:scale-90 focus-visible:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    <X className="size-3.5" />
                  </button>
                ) : (
                  <kbd
                    aria-hidden="true"
                    className="pointer-events-none absolute top-1/2 right-2.5 -translate-y-1/2 rounded-[4px] bg-surface-raised px-1.5 py-0.5 font-mono text-[10.5px] text-subtle-fg"
                  >
                    /
                  </kbd>
                )}
              </div>

              <button
                type="button"
                onClick={() => void handleImportBundle()}
                disabled={bundleBusy}
                title="Import presets from a .chromadeck.json bundle"
                aria-label="Import presets"
                className="btn-3d inline-flex h-[36px] shrink-0 items-center gap-1.5 rounded-[8px] border border-border-hover bg-surface px-3 font-display text-[12.5px] font-medium text-muted-foreground hover:border-white/22 hover:bg-surface-hover hover:text-foreground focus-visible:text-foreground focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring disabled:opacity-50"
              >
                {importDone ? (
                  <Check className="icon-morph-in size-3.5 shrink-0 text-primary" strokeWidth={2.2} />
                ) : (
                  <Upload className="icon-nudge-up size-3.5 shrink-0" />
                )}
                <span className="hidden min-[1280px]:inline">
                  {importDone ? "Imported" : "Import"}
                </span>
              </button>

              <button
                type="button"
                onClick={() => void handleExportLibrary()}
                disabled={bundleBusy || presets.length === 0}
                title="Export all presets to a .chromadeck.json bundle"
                aria-label="Export all presets"
                className="btn-3d inline-flex h-[36px] shrink-0 items-center gap-1.5 rounded-[8px] border border-border-hover bg-surface px-3 font-display text-[12.5px] font-medium text-muted-foreground hover:border-white/22 hover:bg-surface-hover hover:text-foreground focus-visible:text-foreground focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring disabled:opacity-50"
              >
                {exportDone ? (
                  <Check className="icon-morph-in size-3.5 shrink-0 text-primary" strokeWidth={2.2} />
                ) : (
                  <Download className="icon-nudge-down size-3.5 shrink-0" />
                )}
                <span className="hidden min-[1280px]:inline">
                  {exportDone ? "Exported" : "Export"}
                </span>
              </button>
            </div>
          </div>
        }
        footer={
          <div className="relative z-10 flex shrink-0 items-center justify-between gap-4 rounded-[8px] border border-border bg-surface px-5 py-3">
            <span className="truncate font-body text-[13px] text-subtle-fg">
              Tip: Drag a cartridge onto a monitor bay to apply, or drag between bays to copy.
            </span>
            <span
              className="shrink-0 font-mono text-[12px]"
              style={{
                color: liveAppliedMonitors.length > 0 ? liveAccent : "var(--color-subtle-fg)",
              }}
            >
              {liveSummary}
            </span>
          </div>
        }
      >
        {libraryPresets.length === 0
          ? emptyPresetsContent
          : filteredPresets.length === 0
            ? noResultsContent
            : libraryView === "carousel"
              ? carouselContent
              : gridContent}
      </LibraryScrollRoot>
    </section>
  );
}

function LibraryScrollRoot({
  header,
  footer,
  children,
}: {
  header: ReactNode;
  footer?: ReactNode;
  children: ReactNode;
}) {
  const scrollRef = useRef<HTMLDivElement>(null);
  useScrollFade(scrollRef);

  useEffect(() => {
    const scroll = scrollRef.current;
    if (!scroll) return;
    const supportsViewTimeline =
      typeof CSS !== "undefined" &&
      typeof CSS.supports === "function" &&
      CSS.supports("animation-timeline", "view()");
    if (supportsViewTimeline) return;
    if (typeof IntersectionObserver === "undefined" || typeof MutationObserver === "undefined") return;
    try {
      const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
      if (mq.matches) return;
    } catch {
      /* ignore */
    }
    scroll.classList.add("no-view-timeline");
    const thresholds = Array.from({ length: 21 }, (_, idx) => idx * 0.05);
    const io = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          const el = entry.target as HTMLElement;
          const opacity = Math.min(1, entry.intersectionRatio / 0.35);
          el.style.setProperty("--edge-o", String(opacity));
        }
      },
      { root: scroll, threshold: thresholds },
    );
    const syncCards = () => {
      const deck = scroll.querySelector(".preset-deck");
      if (!deck) return;
      io.disconnect();
      for (const child of deck.children) io.observe(child);
    };
    syncCards();
    const mut = new MutationObserver(() => syncCards());
    mut.observe(scroll, { childList: true, subtree: true });
    return () => {
      io.disconnect();
      mut.disconnect();
      scroll.classList.remove("no-view-timeline");
    };
  }, []);

  return (
    <div
      className="shell-enter mx-auto flex min-h-0 w-full max-w-[1220px] min-w-0 flex-1 flex-col gap-6 min-[1440px]:gap-7"
      style={{ ["--shell-delay" as string]: "120ms" }}
    >
      {header}
      <div
        ref={scrollRef}
        data-drag-scroll="true"
        className="scroll-fade-y relative z-0 -mx-2 -mt-2 min-h-0 flex-1 overflow-y-auto overflow-x-hidden px-2 pt-2"
      >
        {children}
      </div>
      {footer}
    </div>
  );
}
