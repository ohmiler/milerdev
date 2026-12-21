'use client';

import { useId, type ReactNode, type RefObject } from 'react';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { cn } from '@/lib/utils';

type DialogRole = 'dialog' | 'alertdialog';
type FeedbackTone = 'success' | 'error' | 'info' | 'warning';

interface DialogShellProps {
  isOpen: boolean;
  onClose: () => void;
  title: ReactNode;
  description: ReactNode;
  body?: ReactNode;
  children?: ReactNode;
  role?: DialogRole;
  tone?: FeedbackTone;
  variant?: 'informational' | 'destructive' | 'media';
  dismissOnBackdrop?: boolean;
  initialFocusRef?: RefObject<HTMLButtonElement | null>;
  returnFocusRef?: RefObject<HTMLElement | null>;
  icon?: ReactNode;
  size?: 'default' | 'wide' | 'media';
  stickyFooter?: boolean;
  bodySurface?: 'muted' | 'plain';
}

const TONE_ICON_CLASSES: Record<FeedbackTone, string> = {
  success: 'bg-success-muted text-success',
  error: 'bg-destructive-muted text-destructive',
  warning: 'bg-warning-muted text-warning',
  info: 'bg-info-muted text-info',
};

export default function DialogShell({
  isOpen,
  onClose,
  title,
  description,
  body,
  children,
  role = 'dialog',
  tone = 'info',
  variant = 'informational',
  dismissOnBackdrop = false,
  initialFocusRef,
  returnFocusRef,
  icon,
  size = 'default',
  stickyFooter = true,
  bodySurface = 'muted',
}: DialogShellProps) {
  const titleId = useId();
  const descriptionId = useId();
  if (!isOpen) return null;
  const pinFooter = stickyFooter && variant !== 'media' && Boolean(children);

  return (
    <Dialog open={isOpen} onOpenChange={(open) => { if (!open) onClose(); }}>
      <DialogContent
        role={role}
        aria-labelledby={titleId}
        aria-describedby={descriptionId}
        data-tone={tone}
        variant={variant === 'informational' ? 'default' : variant}
        size={size}
        className={cn(pinFooter && 'pb-0')}
        onPointerDownOutside={(event) => { if (!dismissOnBackdrop) event.preventDefault(); }}
        onOpenAutoFocus={(event) => {
          if (!initialFocusRef?.current) return;
          event.preventDefault();
          initialFocusRef.current.focus();
        }}
        onCloseAutoFocus={(event) => {
          if (!returnFocusRef?.current) return;
          event.preventDefault();
          returnFocusRef.current.focus();
        }}
      >
        <DialogHeader className={cn(icon && 'items-center text-center sm:items-start sm:text-left')}>
          {icon ? (
            <div className={cn('flex size-12 items-center justify-center rounded-full [&_svg]:size-6', TONE_ICON_CLASSES[tone])} aria-hidden="true">
              {icon}
            </div>
          ) : null}
          <DialogTitle id={titleId}>{title}</DialogTitle>
          <DialogDescription asChild>
            <div id={descriptionId} className="text-pretty leading-6">{description}</div>
          </DialogDescription>
        </DialogHeader>
        {body ? (
          <div
            className={
              bodySurface === 'plain'
                ? 'min-w-0'
                : 'min-w-0 rounded-xl border bg-muted p-4'
            }
          >
            {body}
          </div>
        ) : null}
        {children ? (
          <DialogFooter
            className={cn(
              pinFooter && 'sticky bottom-0 z-10 -mt-2 border-t border-border/80 bg-popover pt-4 pb-6',
            )}
          >
            {children}
          </DialogFooter>
        ) : null}
      </DialogContent>
    </Dialog>
  );
}
