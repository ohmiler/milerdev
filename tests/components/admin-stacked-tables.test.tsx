import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';

import { Table, TableBody, TableCell, TableRow } from '@/components/ui/table';
import { adminStackedTableClass } from '@/components/admin/ui/AdminOperations';

const source = (path: string) => readFileSync(join(process.cwd(), path), 'utf8');

describe('admin tables on phones', () => {
  it('lets a cell carry the column name its phone card shows', () => {
    const html = renderToStaticMarkup(
      <Table className={adminStackedTableClass}>
        <TableBody><TableRow><TableCell data-label="จำนวน">฿990</TableCell></TableRow></TableBody>
      </Table>,
    );

    expect(html).toContain('data-label="จำนวน"');
    expect(html).toContain('max-md:[&amp;_td]:before:content-[attr(data-label)]');
  });

  it.each([
    ['src/app/admin/payments/page.tsx', 1, ['รายการ', 'จำนวน', 'ช่องทาง', 'สถานะ', 'เวลา']],
    ['src/app/admin/users/page.tsx', 1, ['บทบาท', 'สถานะ', 'คอร์ส', 'วันที่สมัคร']],
    ['src/components/admin/AdminReconciliationPanel.tsx', 1, ['วันที่', 'ผู้ชำระ', 'รายการ', 'จำนวน', 'สถานะ', 'ลองซ้ำ', 'จัดการ']],
    ['src/components/admin/CourseEnrollmentsView.tsx', 1, ['ผู้เรียน', 'ความคืบหน้า', 'บทเรียนที่จบ', 'สถานะ', 'วันที่ลงทะเบียน']],
    ['src/app/admin/reviews/page.tsx', 1, ['ผู้รีวิว', 'คอร์ส', 'คะแนน', 'ความคิดเห็น', 'สถานะ', 'วันที่', 'การทำงาน']],
    [
      'src/app/admin/users/[id]/page.tsx',
      3,
      ['คอร์ส', 'ความคืบหน้า', 'วันที่ลงทะเบียน', 'สถานะ', 'จัดการ', 'รายการ', 'จำนวน', 'ช่องทาง', 'เวลา', 'รหัส', 'ออกเมื่อ'],
    ],
  ])('%s stacks its %i table(s) and names each narrow cell', (path, expectedTables, labels) => {
    const page = source(path);

    const stackedTables = page.match(/<Table className=\{adminStackedTableClass\}>/g) ?? [];
    expect(stackedTables).toHaveLength(expectedTables);
    expect(page).not.toContain('<Table>');
    for (const label of labels) expect(page).toContain(`data-label="${label}"`);
  });
});
