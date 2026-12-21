// @vitest-environment jsdom

import { readFileSync } from 'node:fs';
import { renderToStaticMarkup } from 'react-dom/server';
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import ConfirmDialog from '@/components/ui/ConfirmDialog';
import DialogShell from '@/components/ui/DialogShell';
import Modal from '@/components/ui/Modal';
import { FeedbackState, PendingButton } from '@/components/status/FeedbackState';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Skeleton } from '@/components/ui/skeleton';
import { ERROR_TOAST_LIFETIME_MS, TOAST_LIFETIME_MS, toastDurationFor } from '@/components/ui/Toast';

const quote = String.fromCharCode(34);

const motionPrimitiveSources = [
  'src/components/ui/accordion.tsx',
  'src/components/ui/badge.tsx',
  'src/components/ui/dialog.tsx',
  'src/components/ui/sheet.tsx',
  'src/components/ui/switch.tsx',
  'src/components/ui/tabs.tsx',
].map((path) => readFileSync(path, 'utf8'));

describe('shared feedback primitives', () => {
  afterEach(cleanup);

  it('keeps visual skeletons out of the accessibility tree and respects reduced motion', () => {
    const html = renderToStaticMarkup(<Skeleton />);

    expect(html).toContain(`aria-hidden=${quote}true${quote}`);
    expect(html).toContain('motion-reduce:animate-none');
  });

  it('announces predictable initial loading geometry without exposing skeletons', () => {
    const html = renderToStaticMarkup(
      <FeedbackState state="loading" title="กำลังโหลดรายการ">
        <Skeleton className="h-8 w-full" />
      </FeedbackState>,
    );

    expect(html).toContain(`data-feedback-state=${quote}loading${quote}`);
    expect(html).toContain(`aria-busy=${quote}true${quote}`);
    expect(html).toContain(`role=${quote}status${quote}`);
    expect(html).toContain('กำลังโหลดรายการ');
    expect(html).toContain(`aria-hidden=${quote}true${quote}`);
  });

  it('renders an actionable empty state as a distinct polite status', () => {
    const html = renderToStaticMarkup(
      <FeedbackState
        state="empty"
        title="ยังไม่มีรายการ"
        description="เริ่มสร้างรายการแรกได้เลย"
        action={<button type="button">สร้างรายการ</button>}
      />,
    );

    expect(html).toContain(`data-feedback-state=${quote}empty${quote}`);
    expect(html).toContain(`role=${quote}status${quote}`);
    expect(html).toContain(`aria-live=${quote}polite${quote}`);
    expect(html).toContain('สร้างรายการ');
  });

  it.each(['info', 'warning', 'success', 'destructive'] as const)(
    'exposes the %s alert meaning to consumers and limits assertive role="alert" to destructive banners by default',
    (variant) => {
      const html = renderToStaticMarkup(
        <Alert variant={variant}>
          <AlertTitle>Status</AlertTitle>
          <AlertDescription>Actionable context</AlertDescription>
        </Alert>,
      );

      if (variant === 'destructive') {
        expect(html).toContain(`role=${quote}alert${quote}`);
      } else {
        expect(html).not.toContain(`role=${quote}alert${quote}`);
      }
      expect(html).toContain(`data-variant=${quote}${variant}${quote}`);
      expect(html).toContain('Status');
      expect(html).toContain('Actionable context');
    },
  );

  it.each([
    ['error', 'destructive', 'alert', 'assertive'],
    ['success', 'success', 'status', 'polite'],
    ['pending', 'info', 'status', 'polite'],
    ['verifying', 'info', 'status', 'polite'],
    ['refunded', 'warning', 'status', 'polite'],
    ['disabled', 'default', 'status', 'polite'],
  ] as const)('keeps %s distinct from loading', (state, variant, role, live) => {
    const html = renderToStaticMarkup(
      <FeedbackState state={state} title="สถานะรายการ" description="รายละเอียดที่ดำเนินการต่อได้" />,
    );

    expect(html).toContain(`data-feedback-state=${quote}${state}${quote}`);
    expect(html).toContain(`data-variant=${quote}${variant}${quote}`);
    expect(html).toContain(`role=${quote}${role}${quote}`);
    expect(html).toContain(`aria-live=${quote}${live}${quote}`);
    expect(html).not.toContain(`data-feedback-state=${quote}loading${quote}`);
  });

  it('disables pending mutations while preserving the action label at rest', () => {
    const idle = renderToStaticMarkup(<PendingButton pending={false}>บันทึก</PendingButton>);
    const pending = renderToStaticMarkup(
      <PendingButton pending pendingLabel="กำลังบันทึก…">บันทึก</PendingButton>,
    );

    expect(idle).toContain('บันทึก');
    expect(idle).not.toMatch(/\sdisabled(?:=|\s|>)/);
    expect(pending).toMatch(/\sdisabled(?:=|\s|>)/);
    expect(pending).toContain(`aria-busy=${quote}true${quote}`);
    expect(pending).toContain('กำลังบันทึก…');
  });

  it('renders a named informational dialog with semantic tone styling and an explicit recovery control', () => {
    render(
      <Modal
        isOpen
        onClose={vi.fn()}
        title={'Notice'}
        type={'warning'}
        buttonText={'Acknowledge'}
      >
        Check the information again.
      </Modal>,
    );

    const dialog = screen.getByRole('dialog', { name: 'Notice' });
    expect(dialog.getAttribute('aria-labelledby')).toBeTruthy();
    expect(dialog.getAttribute('aria-describedby')).toBeTruthy();
    expect(dialog.getAttribute('data-tone')).toBe('warning');
    expect(dialog.innerHTML).toContain('bg-warning-muted text-warning');
    expect(screen.getByRole('button', { name: 'Acknowledge' }).getAttribute('type')).toBe('button');
  });

  it('renders confirmations as destructive alert dialogs with two task controls', () => {
    render(
      <ConfirmDialog
        isOpen
        title={'Delete item'}
        message={'This action cannot be undone.'}
        onConfirm={vi.fn()}
        onCancel={vi.fn()}
        confirmText={'Delete item'}
        cancelText={'Cancel'}
        confirmDisabled
      />,
    );

    const dialog = screen.getByRole('alertdialog', { name: 'Delete item' });
    expect(dialog.getAttribute('data-tone')).toBe('error');
    expect(dialog.getAttribute('data-variant')).toBe('destructive');
    const cancelBtn = screen.getByRole('button', { name: 'Cancel' });
    const confirmBtn = screen.getByRole('button', { name: 'Delete item' }) as HTMLButtonElement;
    expect(cancelBtn).toBeTruthy();
    expect(confirmBtn.getAttribute('data-variant')).toBe('destructive');
    expect(confirmBtn.disabled).toBe(true);
  });

  it('renders no dialog surface while closed', () => {
    render(<Modal isOpen={false} onClose={vi.fn()}>Hidden</Modal>);
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('keeps rich payment tasks named while separating description from interactive body content', () => {
    render(
      <DialogShell
        isOpen
        onClose={vi.fn()}
        title={'Payment method'}
        description={'Amount due 2,490 THB'}
        body={<button type={'button'}>PromptPay</button>}
        size={'wide'}
      >
        <button type={'button'}>Cancel</button>
      </DialogShell>,
    );

    const dialog = screen.getByRole('dialog', { name: 'Payment method' });
    expect(dialog.getAttribute('data-size')).toBe('wide');
    expect(dialog.getAttribute('aria-describedby')).toBeTruthy();
    expect(dialog.className).toContain('overflow-y-auto');
    expect(screen.getByText('Amount due 2,490 THB')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'PromptPay' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Cancel' })).toBeTruthy();
  });

  it('keeps media previews named inside the shared modal contract and preserves overflow-hidden', () => {
    render(
      <DialogShell
        isOpen
        onClose={vi.fn()}
        title={'Course preview'}
        description={'Preview before enrolling'}
        body={<iframe title={'Preview player'} />}
        variant={'media'}
        size={'media'}
      >
        <button type={'button'}>Close preview</button>
      </DialogShell>,
    );

    const dialog = screen.getByRole('dialog', { name: 'Course preview' });
    expect(dialog.getAttribute('data-variant')).toBe('media');
    expect(dialog.getAttribute('data-size')).toBe('media');
    expect(dialog.className).toContain('overflow-hidden');
    expect(dialog.className).not.toMatch(/(?:^|\s)overflow-y-auto(?:\s|$)/);
    expect(screen.getByTitle('Preview player')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Close preview' })).toBeTruthy();
  });

  it('keeps the toast timing contract and extends error visibility', () => {
    expect(TOAST_LIFETIME_MS).toBe(3000);
    expect(ERROR_TOAST_LIFETIME_MS).toBe(5000);
    expect(toastDurationFor('info')).toBe(TOAST_LIFETIME_MS);
    expect(toastDurationFor('success')).toBe(TOAST_LIFETIME_MS);
    expect(toastDurationFor('error')).toBe(ERROR_TOAST_LIFETIME_MS);
  });

  it('keeps shared interaction primitives motion-safe and free of broad transitions', () => {
    for (const source of motionPrimitiveSources) {
      expect(source).not.toContain('transition-all');
      expect(source).toContain('motion-reduce:');
    }

    const sheetSource = motionPrimitiveSources[3];
    expect(sheetSource).toContain('bg-foreground/45');
    expect(sheetSource).not.toContain('bg-slate-950/45');
    expect(sheetSource).toContain('overscroll-contain');
  });
});
