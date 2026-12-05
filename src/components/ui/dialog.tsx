"use client"

import * as React from "react"
import { Dialog as DialogPrimitive } from "radix-ui"

import { cn } from "@/lib/utils"
import { Button } from "@/components/ui/button"
import { XIcon } from "lucide-react"

function Dialog({
  ...props
}: React.ComponentProps<typeof DialogPrimitive.Root>) {
  return <DialogPrimitive.Root data-slot="dialog" {...props} />
}

function DialogTrigger({
  ...props
}: React.ComponentProps<typeof DialogPrimitive.Trigger>) {
  return <DialogPrimitive.Trigger data-slot="dialog-trigger" {...props} />
}

function DialogPortal({
  ...props
}: React.ComponentProps<typeof DialogPrimitive.Portal>) {
  return <DialogPrimitive.Portal data-slot="dialog-portal" {...props} />
}

function DialogClose({
  ...props
}: React.ComponentProps<typeof DialogPrimitive.Close>) {
  return <DialogPrimitive.Close data-slot="dialog-close" {...props} />
}

function DialogOverlay({
  className,
  blur = true,
  ...props
}: React.ComponentProps<typeof DialogPrimitive.Overlay> & {
  blur?: boolean
}) {
  return (
    <DialogPrimitive.Overlay
      data-slot="dialog-overlay"
      className={cn(
        "fixed inset-0 isolate z-50 bg-foreground/45 duration-150 data-open:animate-in data-open:fade-in-0 data-closed:animate-out data-closed:fade-out-0 motion-reduce:animate-none motion-reduce:transition-none",
        blur && "supports-backdrop-filter:backdrop-blur-sm",
        className
      )}
      {...props}
    />
  )
}

function DialogContent({
  className,
  overlayClassName,
  blurOverlay,
  children,
  showCloseButton = true,
  size = "default",
  variant = "default",
  ...props
}: React.ComponentProps<typeof DialogPrimitive.Content> & {
  overlayClassName?: string
  blurOverlay?: boolean
  showCloseButton?: boolean
  size?: "default" | "wide" | "media"
  variant?: "default" | "destructive" | "media"
}) {
  const isMedia = size === "media"
  const shouldBlurOverlay = blurOverlay ?? !isMedia

  return (
    <DialogPortal>
      <DialogOverlay
        blur={shouldBlurOverlay}
        className={cn(isMedia && "bg-navy/75", overlayClassName)}
      />
      <DialogPrimitive.Content
        data-slot="dialog-content"
        data-size={size}
        data-variant={variant}
        className={cn(
          "group/dialog-content fixed z-50 grid max-h-[calc(100dvh-2rem)] w-full max-w-[calc(100%-2rem)] gap-6 overscroll-contain rounded-2xl bg-popover p-6 text-sm text-popover-foreground shadow-xl ring-1 ring-foreground/10 duration-150 outline-none motion-reduce:animate-none motion-reduce:transition-none",
          // Media dialogs host cross-origin video iframes: avoid backdrop-blur tile seams and
          // transform/scroll-layer OOPIF compositing glitches in Chromium.
          isMedia
            ? "inset-0 m-auto h-fit overflow-hidden p-3 sm:max-w-5xl [@media(max-height:360px)]:overflow-y-auto"
            : "top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 overflow-y-auto data-open:animate-in data-open:fade-in-0 data-open:zoom-in-95 data-closed:animate-out data-closed:fade-out-0 data-closed:zoom-out-95",
          size === "default" && "sm:max-w-md",
          size === "wide" && "sm:max-w-2xl",
          variant === "destructive" && "ring-destructive/20",
          variant === "media" && "bg-foreground text-background",
          className
        )}
        {...props}
      >
        {children}
        {showCloseButton && (
          <DialogPrimitive.Close data-slot="dialog-close" asChild>
            <Button
              variant="ghost"
              className={cn(
                "absolute top-3 right-3 size-11 sm:top-4 sm:right-4 sm:size-9",
                variant === "media" &&
                  "text-background hover:bg-background/15 hover:text-background focus-visible:ring-link-inverse focus-visible:ring-offset-foreground dark:hover:bg-background/15"
              )}
              size="icon-sm"
            >
              <XIcon
              />
              <span className="sr-only">ปิด</span>
            </Button>
          </DialogPrimitive.Close>
        )}
      </DialogPrimitive.Content>
    </DialogPortal>
  )
}

function DialogHeader({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="dialog-header"
      className={cn("flex min-w-0 flex-col gap-2 pr-10", className)}
      {...props}
    />
  )
}

function DialogFooter({
  className,
  showCloseButton = false,
  children,
  ...props
}: React.ComponentProps<"div"> & {
  showCloseButton?: boolean
}) {
  return (
    <div
      data-slot="dialog-footer"
      className={cn(
        "flex flex-col-reverse gap-2 sm:flex-row sm:justify-end",
        className
      )}
      {...props}
    >
      {children}
      {showCloseButton && (
        <DialogPrimitive.Close asChild>
          <Button variant="outline">ปิด</Button>
        </DialogPrimitive.Close>
      )}
    </div>
  )
}

function DialogTitle({
  className,
  ...props
}: React.ComponentProps<typeof DialogPrimitive.Title>) {
  return (
    <DialogPrimitive.Title
      data-slot="dialog-title"
      className={cn(
        "font-heading text-lg leading-snug font-semibold",
        className
      )}
      {...props}
    />
  )
}

function DialogDescription({
  className,
  ...props
}: React.ComponentProps<typeof DialogPrimitive.Description>) {
  return (
    <DialogPrimitive.Description
      data-slot="dialog-description"
      className={cn(
        "text-sm text-muted-foreground group-data-[variant=media]/dialog-content:text-background/70 *:[a]:underline *:[a]:underline-offset-3 *:[a]:hover:text-foreground",
        className
      )}
      {...props}
    />
  )
}

export {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogOverlay,
  DialogPortal,
  DialogTitle,
  DialogTrigger,
}
