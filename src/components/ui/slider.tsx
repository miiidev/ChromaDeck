"use client"

import * as React from "react"
import * as SliderPrimitive from "@radix-ui/react-slider"
import { cn } from "cn"

export type SliderTone = "mint" | "neutral" | "red" | "green" | "blue" | "amber"

const TONE_FILL: Record<SliderTone, string> = {
  mint: "bg-primary",
  neutral: "bg-muted-foreground",
  red: "bg-rgb-red",
  green: "bg-rgb-green",
  blue: "bg-rgb-blue",
  amber: "bg-warning",
}

const TONE_THUMB_BORDER: Record<SliderTone, string> = {
  mint: "border-primary",
  neutral: "border-muted-foreground",
  red: "border-rgb-red",
  green: "border-rgb-green",
  blue: "border-rgb-blue",
  amber: "border-warning",
}

interface PrecisionSliderProps
  extends React.ComponentProps<typeof SliderPrimitive.Root> {
  /** Neutral value where the detent notch sits and bipolar fill originates. */
  neutral?: number
  /** Visual accent tone for the active bar & thumb border. */
  tone?: SliderTone
}

function Slider({
  className,
  defaultValue,
  value,
  min = 0,
  max = 100,
  neutral,
  tone = "mint",
  ...props
}: PrecisionSliderProps) {
  const _values = React.useMemo(
    () =>
      Array.isArray(value)
        ? value
        : Array.isArray(defaultValue)
          ? defaultValue
          : [min],
    [value, defaultValue, min]
  )

  const currentVal = _values[0] ?? min
  const span = Math.max(max - min, 1e-6)
  const valPct = Math.min(100, Math.max(0, ((currentVal - min) / span) * 100))
  const neutralPct =
    neutral !== undefined
      ? Math.min(100, Math.max(0, ((neutral - min) / span) * 100))
      : null

  const atNeutral =
    neutral !== undefined && Math.abs(currentVal - neutral) <= Math.max(span * 0.004, 1e-4)
  const prevNeutralRef = React.useRef(atNeutral)
  const [detentPulseTick, setDetentPulseTick] = React.useState(0)

  React.useEffect(() => {
    if (atNeutral && !prevNeutralRef.current) {
      setDetentPulseTick((t) => t + 1)
    }
    prevNeutralRef.current = atNeutral
  }, [atNeutral])

  const bipolarLeft =
    neutralPct !== null ? Math.min(neutralPct, valPct) : 0
  const bipolarWidth =
    neutralPct !== null ? Math.abs(valPct - neutralPct) : valPct

  return (
    <SliderPrimitive.Root
      data-slot="slider"
      defaultValue={defaultValue}
      value={value}
      min={min}
      max={max}
      className={cn(
        "relative flex h-7 w-full cursor-pointer touch-none items-center select-none data-[disabled]:pointer-events-none data-[disabled]:opacity-50 data-[orientation=vertical]:h-full data-[orientation=vertical]:min-h-44 data-[orientation=vertical]:w-7 data-[orientation=vertical]:flex-col",
        className
      )}
      {...props}
    >
      <SliderPrimitive.Track
        data-slot="slider-track"
        className="relative grow overflow-visible rounded-[2px] bg-surface-hover data-[orientation=horizontal]:my-[12px] data-[orientation=horizontal]:h-1 data-[orientation=horizontal]:w-full data-[orientation=vertical]:mx-[12px] data-[orientation=vertical]:h-full data-[orientation=vertical]:w-1"
      >
        {/* Neutral detent notch — pulses cleanly when snapped/crossed */}
        {neutralPct !== null && (
          <span
            key={detentPulseTick}
            aria-hidden="true"
            data-slot="slider-detent"
            className={cn(
              "pointer-events-none absolute top-1/2 h-[10px] w-[2px] -translate-x-1/2 -translate-y-1/2 rounded-[1px] transition-[background-color] duration-[150ms] ease-[var(--ease-out)]",
              atNeutral ? "bg-primary/90" : "bg-subtle-fg/70",
              detentPulseTick > 0 && atNeutral && "detent-pulse",
            )}
            style={{ left: `${neutralPct}%` }}
          />
        )}
        {/* Bipolar range (from neutral detent to thumb) when neutral is provided; otherwise Radix Range */}
        {neutralPct !== null ? (
          <span
            aria-hidden="true"
            data-slot="slider-range"
            className={cn(
              "pointer-events-none absolute top-0 h-full rounded-[2px] transition-[background-color] duration-[150ms] ease-[var(--ease-out)]",
              TONE_FILL[tone]
            )}
            style={{
              left: `${bipolarLeft}%`,
              width: bipolarWidth < 0.8 ? "4px" : `${bipolarWidth}%`,
              transform: bipolarWidth < 0.8 ? "translateX(-2px)" : undefined,
            }}
          />
        ) : (
          <SliderPrimitive.Range
            data-slot="slider-range"
            className={cn(
              "absolute rounded-[2px] data-[orientation=horizontal]:h-full data-[orientation=vertical]:w-full",
              TONE_FILL[tone]
            )}
          />
        )}
      </SliderPrimitive.Track>
      {Array.from({ length: _values.length }, (_, index) => (
        <SliderPrimitive.Thumb
          data-slot="slider-thumb"
          key={index}
          className={cn(
            "relative block size-[16px] shrink-0 cursor-grab rounded-full border-2 bg-foreground outline-none after:absolute after:-inset-2 after:content-[''] active:cursor-grabbing focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background disabled:pointer-events-none disabled:opacity-50",
            TONE_THUMB_BORDER[tone]
          )}
        />
      ))}
    </SliderPrimitive.Root>
  )
}

export { Slider }
