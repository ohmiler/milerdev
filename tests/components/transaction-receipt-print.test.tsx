// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import TransactionReceipt from '@/components/proof/TransactionReceipt';
import { paymentRecord } from '../fixtures/payment-record';

vi.mock('@/components/layout/Navbar', () => ({ default: () => <nav>Navbar</nav> }));
vi.mock('@/components/layout/Footer', () => ({ default: () => <footer>Footer</footer> }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: vi.fn() }) }));

describe('TransactionReceipt printable proof', () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it('shows a print/PDF button for completed payments with access ready and calls window.print', () => {
    const printSpy = vi.spyOn(window, 'print').mockImplementation(() => {});
    const record = paymentRecord({ method: 'promptpay', status: 'completed' }, 1);

    render(<TransactionReceipt record={record} start={{ href: '/courses/thai/learn', label: 'เริ่มเรียนบทแรก' }} />);

    const button = screen.getByRole('button', { name: /พิมพ์ \/ บันทึก PDF/ });
    fireEvent.click(button);
    expect(printSpy).toHaveBeenCalledTimes(1);
  });

  it('hides the print/PDF button while a payment is still pending or verifying', () => {
    const record = paymentRecord({ method: 'promptpay', status: 'verifying' }, 0);

    render(<TransactionReceipt record={record} start={null} />);

    expect(screen.queryByRole('button', { name: /พิมพ์ \/ บันทึก PDF/ })).toBeNull();
  });
});
