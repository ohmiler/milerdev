import * as React from "react"
import { cva, type VariantProps } from "class-variance-authority"
import { Slot } from "radix-ui"

import { cn } from "@/lib/utils"

const buttonVariants = cva(
  "group/button inline-flex shrink-0 items-center justify-center rounded-xl border border-transparent bg-clip-padding text-sm font-semibold whitespace-nowrap transition-[background-color,border-color,color,box-shadow,transform] duration-150 outline-none select-none focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background active:not-aria-[haspopup]:translate-y-px disabled:pointer-events-none disabled:opacity-50 aria-invalid:border-destructive aria-invalid:ring-[3px] aria-invalid:ring-destructive/20 dark:aria-invalid:border-destructive/50 dark:aria-invalid:ring-destructive/40 motion-reduce:transition-none motion-reduce:active:translate-y-0 [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4",
  {
    variants: {
      variant: {
        default: "bg-primary text-primary-foreground shadow-[inset_0_1px_0_rgba(255,255,255,0.16),var(--shadow-sm)] hover:bg-[var(--color-primary-hover,var(--color-accent-hover))] hover:shadow-md active:bg-primary-pressed",
        ink: "bg-foreground text-background shadow-[var(--shadow-sm)] hover:bg-foreground/90 active:bg-foreground/85",
        hero:
          "bg-primary text-primary-foreground shadow-[inset_0_1px_0_rgba(255,255,255,0.18),var(--home-hero-cta-shadow)] hover:bg-[var(--color-primary-hover,var(--color-accent-hover))] hover:shadow-[var(--home-hero-cta-shadow-hover)] active:bg-primary-pressed",
        heroOutline:
          "border-border bg-card text-foreground shadow-[var(--shadow-sm)] hover:border-primary/35 hover:bg-muted hover:text-foreground",
        // The brand cyan with dark ink: the main action on a black surface (7.47:1). Never on white.
        brand:
          "bg-brand-cyan text-brand-ink hover:bg-link-inverse active:bg-brand-cyan/90 focus-visible:ring-link-inverse focus-visible:ring-offset-navy",
        inverse:
          "bg-navy-foreground text-navy hover:bg-navy-foreground/90 active:bg-navy-foreground/85 focus-visible:ring-link-inverse focus-visible:ring-offset-navy",
        inverseOutline:
          "border-navy-border bg-transparent text-navy-foreground hover:border-navy-foreground/65 hover:bg-navy-foreground/10 hover:text-navy-foreground focus-visible:ring-link-inverse focus-visible:ring-offset-navy",
        outline:
          "border-border bg-card text-foreground shadow-[var(--shadow-sm)] hover:border-primary/35 hover:bg-muted hover:text-foreground aria-expanded:bg-muted aria-expanded:text-foreground",
        secondary:
          "bg-secondary text-secondary-foreground hover:bg-[color-mix(in_oklch,var(--secondary),var(--foreground)_5%)] aria-expanded:bg-secondary aria-expanded:text-secondary-foreground",
        ghost:
          "hover:bg-secondary hover:text-secondary-foreground aria-expanded:bg-muted aria-expanded:text-foreground dark:hover:bg-muted/50",
        coursePreview: "bg-transparent text-primary hover:bg-background/15",
        navigation:
          "bg-transparent text-muted-foreground hover:border-border hover:bg-secondary hover:text-secondary-foreground aria-[current=page]:bg-secondary aria-[current=page]:text-secondary-foreground aria-[current=location]:bg-secondary aria-[current=location]:text-secondary-foreground aria-expanded:border-border aria-expanded:bg-secondary aria-expanded:text-secondary-foreground",
        destructive:
          "bg-destructive text-destructive-foreground hover:bg-destructive/90 focus-visible:border-destructive focus-visible:ring-destructive dark:bg-destructive dark:hover:bg-destructive/90",
        link: "text-link underline-offset-4 hover:underline",
      },
      size: {
        default:
          "h-11 gap-2 px-5 has-data-[icon=inline-end]:pr-4 has-data-[icon=inline-start]:pl-4",
        xs: "h-7 gap-1 rounded-lg px-2.5 text-caption has-data-[icon=inline-end]:pr-2 has-data-[icon=inline-start]:pl-2 [&_svg:not([class*='size-'])]:size-3",
        sm: "h-9 gap-1.5 rounded-lg px-3.5 has-data-[icon=inline-end]:pr-3 has-data-[icon=inline-start]:pl-3",
        lg: "h-12 gap-2 px-6 text-base has-data-[icon=inline-end]:pr-5 has-data-[icon=inline-start]:pl-5",
        hero: "h-13 gap-2 px-6 text-base",
        navigation:
          "h-11 gap-1 px-1.5 has-data-[icon=inline-end]:pr-1.5 has-data-[icon=inline-start]:pl-1.5",
        icon: "size-11",
        "icon-xs": "size-6 [&_svg:not([class*='size-'])]:size-3",
        "icon-sm": "size-8",
        "icon-lg": "size-12",
      },
    },
    defaultVariants: {
      variant: "default",
      size: "default",
    },
  }
)

function Button({
  className,
  variant = "default",
  size = "default",
  asChild = false,
  ...props
}: React.ComponentProps<"button"> &
  VariantProps<typeof buttonVariants> & {
    asChild?: boolean
  }) {
  const Comp = asChild ? Slot.Root : "button"

  return (
    <Comp
      data-slot="button"
      data-variant={variant}
      data-size={size}
      className={cn(buttonVariants({ variant, size, className }))}
      {...props}
    />
  )
}

export { Button, buttonVariants }
