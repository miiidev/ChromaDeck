import { Button as ButtonPrimitive } from "@base-ui/react/button"
import { cva, type VariantProps } from "class-variance-authority"
import { cn } from "cn"

const buttonVariants = cva(
  "group/button inline-flex shrink-0 items-center justify-center rounded-[8px] border bg-clip-padding font-display text-[13px] font-semibold leading-none whitespace-nowrap outline-none select-none focus-visible:ring-[3px] focus-visible:ring-ring disabled:pointer-events-none disabled:opacity-50 aria-invalid:border-destructive aria-invalid:ring-3 aria-invalid:ring-destructive/20 [&_svg]:pointer-events-none [&_svg]:shrink-0",
  {
    variants: {
      variant: {
        default:
          "btn-3d btn-3d-primary border-transparent bg-primary text-primary-foreground focus-visible:border-primary",
        outline:
          "btn-3d border-border-hover bg-surface text-foreground hover:border-white/22 hover:bg-surface-hover aria-expanded:bg-surface-hover",
        secondary:
          "btn-3d border-border bg-surface-hover text-foreground hover:border-white/22 hover:bg-white/12 aria-expanded:bg-border-hover",
        ghost:
          "border-transparent bg-transparent text-foreground transition-[background-color,color,transform] duration-[150ms] ease-[var(--ease-out)] hover:-translate-y-[1px] hover:bg-surface-hover active:translate-y-[0.5px] aria-expanded:bg-surface-hover",
        destructive:
          "btn-3d btn-3d-destructive border-transparent bg-destructive text-destructive-foreground focus-visible:border-destructive",
        link: "border-transparent text-foreground underline underline-offset-4 hover:underline",
      },
      size: {
        default: "h-11 gap-3 px-6",
        xs: "h-6 gap-1 px-3 text-xs",
        sm: "h-9 gap-2 px-4 text-[13px]",
        lg: "h-12 gap-3 px-8 text-sm",
        icon: "size-11",
        "icon-xs": "size-6",
        "icon-sm": "size-7",
        "icon-lg": "size-11",
      },
    },
    defaultVariants: {
      variant: "default",
      size: "default",
    },
  }
)

/**
 * Button-in-Button: a button with a trailing action gets its icon inside a
 * dedicated 32px circle, flush with the button's right inner padding.
 */
function Button({
  className,
  variant = "default",
  size = "default",
  children,
  trailingIcon,
  ...props
}: ButtonPrimitive.Props & VariantProps<typeof buttonVariants> & { trailingIcon?: React.ReactNode }) {
  const filled = variant === "default" || variant === "destructive"
  return (
    <ButtonPrimitive
      data-slot="button"
      className={cn(
        buttonVariants({ variant, size, className }),
        trailingIcon && "pl-6 pr-1.5",
      )}
      {...props}
    >
      <span
        className="btn-content relative z-10 inline-flex items-center gap-[inherit]"
      >
        {children}
      </span>
      {trailingIcon && (
        <span
          data-trailing-icon
          className={cn(
            "inline-flex size-8 shrink-0 items-center justify-center rounded-full transition-[translate]",
            filled ? "bg-primary-foreground/10" : "bg-surface-hover",
          )}
        >
          {trailingIcon}
        </span>
      )}
    </ButtonPrimitive>
  )
}

export { Button, buttonVariants }
