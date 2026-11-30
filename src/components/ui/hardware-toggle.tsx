import { cn } from "cn";

interface HardwareToggleProps {
  checked: boolean;
  onChange: () => void;
  label: string;
  ariaLabel?: string;
  disabled?: boolean;
  title?: string;
}

/**
 * Tactile engine switch for Auto-apply and Autostart in the Top Instrument Bar
 * (Figma ChromaDeck WhatIf `HardwareToggle`). Backed by a real sr-only checkbox
 * for full keyboard & screen-reader accessibility.
 */
export function HardwareToggle({
  checked,
  onChange,
  label,
  ariaLabel,
  disabled,
  title,
}: HardwareToggleProps) {
  return (
    <label
      data-slot="hardware-toggle"
      data-state={checked ? "checked" : "unchecked"}
      aria-disabled={disabled || undefined}
      title={title}
      className={cn(
        "btn-3d group/toggle inline-flex h-[36px] cursor-pointer select-none items-center gap-2.5 rounded-[8px] border px-3.5 focus-within:ring-[3px] focus-within:ring-ring",
        checked
          ? "border-primary-border bg-primary-subtle text-foreground hover:border-primary/50"
          : "border-border-hover bg-surface text-muted-foreground hover:border-white/22 hover:bg-surface-hover hover:text-foreground",
        disabled && "pointer-events-none opacity-50",
      )}
    >
      <input
        type="checkbox"
        checked={checked}
        onChange={onChange}
        disabled={disabled}
        aria-label={ariaLabel ?? label}
        className="sr-only"
      />
      <span
        aria-hidden="true"
        className={cn(
          "relative inline-flex h-[15px] w-[28px] shrink-0 items-center rounded-full border transition-[background-color,border-color] duration-[150ms] ease-[var(--ease-out)]",
          checked
            ? "border-primary bg-primary"
            : "border-border-hover bg-surface-hover",
        )}
      >
        <span
          data-slot="toggle-thumb"
          className={cn(
            "block size-[11px] rounded-full transition-[transform,scale,background-color] duration-[160ms] ease-[var(--ease-out)]",
            checked
              ? "translate-x-[14px] bg-primary-foreground"
              : "translate-x-[1px] bg-muted-foreground",
          )}
        />
      </span>
      <span className="font-mono text-[12px] font-medium leading-none whitespace-nowrap">
        {label}
      </span>
    </label>
  );
}
