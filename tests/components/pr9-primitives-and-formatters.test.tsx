// @vitest-environment jsdom

import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';

import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { formatTHBExact, formatThaiShortDateTime } from '@/lib/format';

describe('PR 9 shared primitives and Asia/Bangkok formatters', () => {
  afterEach(cleanup);

  it('forwards native HTML and ARIA props across Table primitives', () => {
    render(
      <Table aria-label="ตารางสรุปรายการ">
        <TableHeader data-testid="thead">
          <TableRow data-row-kind="header">
            <TableHead scope="col" aria-sort="descending">วันที่</TableHead>
            <TableHead scope="col">ยอดเงิน</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody data-testid="tbody">
          <TableRow data-row-kind="body">
            <TableCell colSpan={2}>ไม่มีรายการ</TableCell>
          </TableRow>
        </TableBody>
      </Table>,
    );

    const table = screen.getByRole('table', { name: 'ตารางสรุปรายการ' });
    expect(table).toBeTruthy();
    const dateHead = screen.getByRole('columnheader', { name: 'วันที่' });
    expect(dateHead.getAttribute('scope')).toBe('col');
    expect(dateHead.getAttribute('aria-sort')).toBe('descending');
    const cell = screen.getByRole('cell', { name: 'ไม่มีรายการ' });
    expect(cell.getAttribute('colspan')).toBe('2');
  });

  it('formats Thai short date-times in Asia/Bangkok timezone and exact THB amounts', () => {
    // 2026-06-15T17:30:45.000Z === 2026-06-16 00:30:45 ICT (UTC+7)
    const formatted = formatThaiShortDateTime('2026-06-15T17:30:45.000Z', '-', { includeSeconds: true });
    expect(formatted).toContain('16');
    expect(formatted).toContain('00:30:45');
    expect(formatThaiShortDateTime(null)).toBe('-');
    expect(formatTHBExact('1290.50')).toContain('1,290.50');
  });
});
