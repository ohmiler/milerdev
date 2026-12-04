"use client"

import type * as React from "react"
import { Toaster as Sonner, type ToasterProps } from "sonner"
import { CircleCheckIcon, InfoIcon, TriangleAlertIcon, OctagonXIcon, Loader2Icon } from "lucide-react"

const Toaster = ({
  theme = "light",
  richColors = true,
  containerAriaLabel = "การแจ้งเตือน",
  style,
  toastOptions,
  ...props
}: ToasterProps) => {
  return (
    <Sonner
      theme={theme}
      richColors={richColors}
      containerAriaLabel={containerAriaLabel}
      className="toaster group"
      icons={{
        success: (
          <CircleCheckIcon className="size-4" aria-hidden="true" />
        ),
        info: (
          <InfoIcon className="size-4" aria-hidden="true" />
        ),
        warning: (
          <TriangleAlertIcon className="size-4" aria-hidden="true" />
        ),
        error: (
          <OctagonXIcon className="size-4" aria-hidden="true" />
        ),
        loading: (
          <Loader2Icon className="size-4 animate-spin motion-reduce:animate-none" aria-hidden="true" />
        ),
      }}
      style={
        {
          fontFamily: "var(--font-body)",
          "--normal-bg": "var(--popover)",
          "--normal-text": "var(--popover-foreground)",
          "--normal-border": "var(--border)",
          "--success-bg": "var(--success-muted)",
          "--success-text": "var(--success)",
          "--success-border": "color-mix(in srgb, var(--success) 28%, var(--border))",
          "--info-bg": "var(--info-muted)",
          "--info-text": "var(--info)",
          "--info-border": "color-mix(in srgb, var(--info) 28%, var(--border))",
          "--warning-bg": "var(--warning-muted)",
          "--warning-text": "var(--warning)",
          "--warning-border": "color-mix(in srgb, var(--warning) 28%, var(--border))",
          "--error-bg": "var(--destructive-muted)",
          "--error-text": "var(--destructive)",
          "--error-border": "color-mix(in srgb, var(--destructive) 28%, var(--border))",
          "--border-radius": "var(--radius-xl)",
          ...style,
        } as React.CSSProperties
      }
      toastOptions={{
        closeButtonAriaLabel: "ปิดการแจ้งเตือน",
        ...toastOptions,
        classNames: {
          toast: "cn-toast font-sans text-sm shadow-[var(--academy-shadow-card)]",
          title: "font-medium leading-6",
          description: "text-caption leading-5",
          ...toastOptions?.classNames,
        },
      }}
      {...props}
    />
  )
}

export { Toaster }
