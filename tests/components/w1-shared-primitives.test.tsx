// @vitest-environment jsdom

import { readFileSync } from 'node:fs';
import { cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';

const navMocks = vi.hoisted(() => ({
  pathname: '/',
  sessionResult: {
    data: null as null | {
      user: { id: string; name: string; email: string; role: string };
      expires: string;
    },
    status: 'unauthenticated' as 'loading' | 'authenticated' | 'unauthenticated',
  },
}));

vi.mock('next/navigation', () => ({
  usePathname: () => navMocks.pathname,
  useRouter: () => ({ push: vi.fn() }),
}));
vi.mock('@/lib/auth-client', () => ({
  useSession: () => navMocks.sessionResult,
}));

import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from '@/components/ui/accordion';
import { Alert, AlertAction, AlertDescription, AlertTitle } from '@/components/ui/alert';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Input } from '@/components/ui/input';
import { InputGroup, InputGroupAddon, InputGroupInput } from '@/components/ui/input-group';
import { Label } from '@/components/ui/label';
import { NativeSelect, NativeSelectOption } from '@/components/ui/native-select';
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectLabel,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from '@/components/ui/sheet';
import { Spinner } from '@/components/ui/spinner';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Toggle } from '@/components/ui/toggle';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';
import CourseCatalogSort from '@/components/course/CourseCatalogSort';
import PublicNavigationBar from '@/components/layout/PublicNavigationBar';

function classTokens(element: Element | null): string[] {
  return (element?.getAttribute('class') ?? '').split(/\s+/).filter(Boolean);
}

if (typeof HTMLElement !== 'undefined' && !HTMLElement.prototype.scrollIntoView) {
  HTMLElement.prototype.scrollIntoView = vi.fn();
}

afterEach(() => {
  cleanup();
  navMocks.pathname = '/';
  navMocks.sessionResult.data = null;
  navMocks.sessionResult.status = 'unauthenticated';
});

describe('W1.1 shared UI primitives rescue', () => {
  it('aligns AlertDialog geometry and reduced-motion with Dialog and keeps Badge explicitly pill-shaped', () => {
    render(
      <>
        <Badge>ใหม่</Badge>
        <AlertDialog open>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>ยืนยันการลบรายการ</AlertDialogTitle>
              <AlertDialogDescription>การลบนี้ไม่สามารถย้อนกลับได้</AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel>ยกเลิก</AlertDialogCancel>
              <AlertDialogAction>ยืนยัน</AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      </>,
    );

    const badgeClasses = classTokens(screen.getByText('ใหม่'));
    expect(badgeClasses).toContain('rounded-full');
    expect(badgeClasses).not.toContain('rounded-4xl');

    const content = screen.getByRole('alertdialog');
    const contentClasses = classTokens(content);
    expect(contentClasses).toContain('rounded-2xl');
    expect(contentClasses).not.toContain('rounded-4xl');
    expect(contentClasses).toContain('shadow-xl');
    expect(contentClasses).toContain('ring-foreground/10');
    expect(contentClasses).toContain('max-w-[calc(100%-2rem)]');
    expect(contentClasses).toContain('max-h-[calc(100dvh-2rem)]');
    expect(contentClasses).toContain('overflow-y-auto');
    expect(contentClasses).toContain('overscroll-contain');
    expect(contentClasses).toContain('motion-reduce:animate-none');
    expect(contentClasses).toContain('motion-reduce:transition-none');

    const overlay = document.querySelector('[data-slot="alert-dialog-overlay"]');
    const overlayClasses = classTokens(overlay);
    expect(overlayClasses).toContain('bg-foreground/45');
    expect(overlayClasses).toContain('supports-backdrop-filter:backdrop-blur-sm');
    expect(overlayClasses).toContain('duration-150');
    expect(overlayClasses).toContain('motion-reduce:animate-none');
  });

  it('unifies default (44px) and compact (36px) form control geometry and aligns InputGroupInput height', () => {
    const { container } = render(
      <div>
        <Input aria-label="ชื่อคอร์ส" />
        <Input size="compact" aria-label="ค้นหาแบบกระชับ" />
        <InputGroup data-testid="group-default">
          <InputGroupAddon>ค้นหา</InputGroupAddon>
          <InputGroupInput aria-label="ช่องค้นหาหลัก" />
        </InputGroup>
        <InputGroup size="compact" data-testid="group-compact">
          <InputGroupInput aria-label="ช่องค้นหากระชับ" />
        </InputGroup>
        <NativeSelect aria-label="หมวดหมู่หลัก">
          <NativeSelectOption value="all">ทั้งหมด</NativeSelectOption>
        </NativeSelect>
        <NativeSelect size="compact" aria-label="หมวดหมู่กระชับ">
          <NativeSelectOption value="all">ทั้งหมด</NativeSelectOption>
        </NativeSelect>
        <Select defaultValue="3">
          <SelectTrigger aria-label="ช่วงเวลาหลัก">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectGroup>
              <SelectLabel>ช่วงเวลา</SelectLabel>
              <SelectItem value="3">3 เดือน</SelectItem>
            </SelectGroup>
          </SelectContent>
        </Select>
        <Select defaultValue="3">
          <SelectTrigger size="compact" aria-label="ช่วงเวลากระชับ">
            <SelectValue />
          </SelectTrigger>
        </Select>
        <CourseCatalogSort query={{ search: '', price: 'all', tag: 'all', preview: 'all', sort: 'recommended', page: 1 }} />
      </div>,
    );

    const defaultControls = [
      screen.getByLabelText('ชื่อคอร์ส'),
      screen.getByTestId('group-default'),
      screen.getByLabelText('หมวดหมู่หลัก'),
      screen.getByLabelText('ช่วงเวลาหลัก'),
    ];
    for (const control of defaultControls) {
      const tokens = classTokens(control);
      expect(tokens).toContain('h-11');
      expect(tokens).toContain('rounded-xl');
      expect(tokens).toContain('bg-background');
      expect(tokens).toContain('text-base');
      expect(tokens).toContain('md:text-sm');
      expect(tokens).not.toContain('rounded-4xl');
      expect(tokens).not.toContain('bg-input/30');
    }

    const compactControls = [
      screen.getByLabelText('ค้นหาแบบกระชับ'),
      screen.getByTestId('group-compact'),
      screen.getByLabelText('หมวดหมู่กระชับ'),
      screen.getByLabelText('ช่วงเวลากระชับ'),
    ];
    for (const control of compactControls) {
      const tokens = classTokens(control);
      expect(tokens).toContain('h-9');
      expect(tokens).toContain('rounded-lg');
      expect(tokens).toContain('bg-background');
      expect(tokens).toContain('text-sm');
      expect(tokens).not.toContain('rounded-4xl');
    }

    const groupInputClasses = classTokens(screen.getByLabelText('ช่องค้นหาหลัก'));
    expect(groupInputClasses).toContain('h-full');
    expect(groupInputClasses).not.toContain('h-11');

    const sortWrapper = container.querySelector('#course-catalog-sort')?.closest('[data-slot="native-select-wrapper"]');
    expect(sortWrapper?.getAttribute('class')).not.toContain('*:data-[slot=native-select]:h-11');
  });

  it('uses secondary focus tokens instead of accent in Select and DropdownMenu and adds reduced-motion guards', () => {
    render(
      <>
        <Select open defaultValue="a">
          <SelectTrigger aria-label="เลือกตัวเลือก">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectGroup>
              <SelectLabel>กลุ่มตัวเลือก</SelectLabel>
              <SelectItem value="a">ตัวเลือกแรก</SelectItem>
            </SelectGroup>
          </SelectContent>
        </Select>
        <DropdownMenu open>
          <DropdownMenuTrigger asChild>
            <Button type="button">เปิดเมนู</Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent>
            <DropdownMenuItem>จัดการคอร์ส</DropdownMenuItem>
            <DropdownMenuCheckboxItem checked>แสดงเฉพาะคอร์สเปิดขาย</DropdownMenuCheckboxItem>
            <DropdownMenuRadioGroup value="latest">
              <DropdownMenuRadioItem value="latest">เรียงจากล่าสุด</DropdownMenuRadioItem>
            </DropdownMenuRadioGroup>
          </DropdownMenuContent>
        </DropdownMenu>
      </>,
    );

    const selectSource = readFileSync('src/components/ui/select.tsx', 'utf8');
    const dropdownSource = readFileSync('src/components/ui/dropdown-menu.tsx', 'utf8');
    expect(selectSource).not.toContain('focus:bg-accent');
    expect(selectSource).not.toContain('focus:text-accent-foreground');
    expect(dropdownSource).not.toContain('focus:bg-accent');
    expect(dropdownSource).not.toContain('focus:text-accent-foreground');

    const selectContent = document.querySelector('[data-slot="select-content"]');
    expect(classTokens(selectContent)).toContain('motion-reduce:animate-none');
    expect(classTokens(document.querySelector('[data-slot="select-label"]'))).toContain('text-caption');
    expect(classTokens(document.querySelector('[data-slot="select-item"]'))).toContain('focus:bg-secondary');
    expect(classTokens(document.querySelector('[data-slot="select-item"]'))).toContain('focus:text-secondary-foreground');

    const menuContent = document.querySelector('[data-slot="dropdown-menu-content"]');
    expect(classTokens(menuContent)).toContain('motion-reduce:animate-none');
    for (const selector of [
      '[data-slot="dropdown-menu-item"]',
      '[data-slot="dropdown-menu-checkbox-item"]',
      '[data-slot="dropdown-menu-radio-item"]',
    ]) {
      const classes = classTokens(document.querySelector(selector));
      expect(classes, selector).toContain('focus:bg-secondary');
      expect(classes, selector).toContain('focus:text-secondary-foreground');
    }
  });

  it('lays out AlertAction in a responsive non-overlapping grid flow instead of absolute pr-18 clipping', () => {
    render(
      <Alert variant="destructive">
        <svg aria-hidden="true" />
        <AlertTitle>หน้านี้ทำงานต่อไม่ได้</AlertTitle>
        <AlertDescription>
          เกิดข้อผิดพลาดระหว่างแสดงหน้านี้ ลองโหลดใหม่ หรือกลับไปที่ภาพรวม
        </AlertDescription>
        <AlertAction>
          <Button type="button" size="sm">ลองใหม่อีกครั้ง</Button>
          <Button type="button" size="sm" variant="outline">กลับไปภาพรวม</Button>
        </AlertAction>
      </Alert>,
    );

    const alert = screen.getByRole('alert');
    const alertClasses = classTokens(alert);
    expect(alertClasses).not.toContain('has-data-[slot=alert-action]:pr-18');
    expect(alertClasses).toContain('sm:has-data-[slot=alert-action]:grid-cols-[minmax(0,1fr)_auto]');
    expect(alertClasses).toContain('sm:has-[>svg]:has-data-[slot=alert-action]:grid-cols-[auto_minmax(0,1fr)_auto]');

    const action = alert.querySelector('[data-slot="alert-action"]');
    const actionClasses = classTokens(action);
    expect(actionClasses).not.toContain('absolute');
    expect(actionClasses).toContain('flex');
    expect(actionClasses).toContain('flex-wrap');
    expect(actionClasses).toContain('group-has-[>svg]/alert:col-start-2');
    expect(actionClasses).toContain('sm:group-has-[>svg]/alert:col-start-3');
  });

  it('moves horizontal padding off AccordionPrimitive.Content so caller padding overrides cleanly without double inset', () => {
    const { container } = render(
      <Accordion type="multiple" defaultValue={['default-pad', 'custom-pad']}>
        <AccordionItem value="default-pad">
          <AccordionTrigger>คำถามมาตรฐาน</AccordionTrigger>
          <AccordionContent>คำตอบมาตรฐาน</AccordionContent>
        </AccordionItem>
        <AccordionItem value="custom-pad">
          <AccordionTrigger>คำถามแบบกำหนดระยะขอบเอง</AccordionTrigger>
          <AccordionContent className="px-5 pb-5 sm:px-6">คำตอบแบบกำหนดระยะขอบ</AccordionContent>
        </AccordionItem>
      </Accordion>,
    );

    const contents = [...container.querySelectorAll('[data-slot="accordion-content"]')];
    expect(contents).toHaveLength(2);

    for (const content of contents) {
      expect(classTokens(content)).not.toContain('px-4');
    }

    const defaultInner = contents[0].firstElementChild;
    expect(classTokens(defaultInner)).toContain('px-4');

    const customInner = contents[1].firstElementChild;
    const customClasses = classTokens(customInner);
    expect(customClasses).toContain('px-5');
    expect(customClasses).toContain('sm:px-6');
    expect(customClasses).not.toContain('px-4');
  });

  it('polishes Button variants/sizes, Tabs, Toggle, Label, TableHead, and Spinner Thai ARIA', () => {
    const { container } = render(
      <div>
        <Button type="button" size="icon-lg" aria-label="ปุ่มไอคอนใหญ่">A</Button>
        <Button type="button" size="icon" aria-label="ปุ่มไอคอนปกติ">B</Button>
        <Button type="button" variant="ink">สมัครสมาชิก</Button>
        <Button type="button">บันทึกข้อมูล</Button>
        <Button type="button" size="xs">คัดลอก</Button>

        <Label htmlFor="thai-label-input">ชื่อหลักสูตรภาษาไทยที่ยาวขึ้น</Label>
        <Spinner />
        <Spinner aria-label="กำลังบันทึก" />

        <Tabs defaultValue="tab-1">
          <TabsList>
            <TabsTrigger value="tab-1">ภาพรวม</TabsTrigger>
          </TabsList>
          <TabsContent value="tab-1">เนื้อหาแท็บ</TabsContent>
        </Tabs>

        <Toggle aria-label="ตัวกรองฟรี">ฟรีเท่านั้น</Toggle>
        <ToggleGroup type="single" variant="outline" spacing={0} aria-label="กลุ่มตัวกรอง">
          <ToggleGroupItem value="all">ทั้งหมด</ToggleGroupItem>
          <ToggleGroupItem value="paid">แบบมีค่าใช้จ่าย</ToggleGroupItem>
        </ToggleGroup>

        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>ชื่อคอร์ส</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            <TableRow>
              <TableCell>TypeScript</TableCell>
            </TableRow>
          </TableBody>
        </Table>
      </div>,
    );

    expect(classTokens(screen.getByLabelText('ปุ่มไอคอนใหญ่'))).toContain('size-12');
    expect(classTokens(screen.getByLabelText('ปุ่มไอคอนปกติ'))).toContain('size-11');

    const inkButton = screen.getByRole('button', { name: 'สมัครสมาชิก' });
    expect(inkButton.getAttribute('data-variant')).toBe('ink');
    expect(classTokens(inkButton)).toContain('bg-foreground');
    expect(classTokens(inkButton)).toContain('text-background');
    expect(classTokens(inkButton)).toContain('hover:bg-foreground/90');

    expect(classTokens(screen.getByRole('button', { name: 'บันทึกข้อมูล' }))).toContain('active:bg-primary-pressed');
    expect(classTokens(screen.getByRole('button', { name: 'คัดลอก' }))).toContain('text-caption');
    expect(classTokens(screen.getByRole('button', { name: 'คัดลอก' }))).not.toContain('text-xs');

    const label = screen.getByText('ชื่อหลักสูตรภาษาไทยที่ยาวขึ้น');
    expect(classTokens(label)).toContain('leading-snug');
    expect(classTokens(label)).not.toContain('leading-none');

    const defaultSpinner = screen.getByRole('status', { name: 'กำลังโหลด' });
    expect(classTokens(defaultSpinner)).toContain('motion-reduce:animate-none');
    expect(screen.getByRole('status', { name: 'กำลังบันทึก' })).toBeTruthy();

    expect(classTokens(container.querySelector('[data-slot="tabs-list"]'))).toContain('rounded-xl');
    expect(classTokens(container.querySelector('[data-slot="tabs-list"]'))).not.toContain('rounded-4xl');
    expect(classTokens(container.querySelector('[data-slot="tabs-trigger"]'))).toContain('rounded-lg');
    const tabPanelClasses = classTokens(container.querySelector('[data-slot="tabs-content"]'));
    expect(tabPanelClasses).toContain('focus-visible:ring-2');
    expect(tabPanelClasses).toContain('focus-visible:ring-ring');

    expect(classTokens(screen.getByLabelText('ตัวกรองฟรี'))).toContain('rounded-xl');
    expect(classTokens(container.querySelector('[data-slot="toggle-group"]'))).not.toContain(
      'data-[spacing=0]:data-[variant=outline]:rounded-4xl',
    );
    expect(classTokens(container.querySelector('[data-slot="toggle-group"]'))).toContain(
      'data-[spacing=0]:data-[variant=outline]:rounded-xl',
    );

    const tableHead = screen.getByText('ชื่อคอร์ส');
    expect(classTokens(tableHead)).toContain('text-caption');
    expect(classTokens(tableHead)).not.toContain('text-xs');
  });

  it('gives Dialog and Sheet mobile-friendly close targets, header clearance, and readable media-variant contrast', () => {
    const { unmount } = render(
      <Dialog open>
        <DialogContent variant="media" size="media">
          <DialogHeader>
            <DialogTitle>ตัวอย่างบทเรียนภาษาไทยชื่อยาวสำหรับตรวจสอบระยะห่าง</DialogTitle>
            <DialogDescription>รายละเอียดวิดีโอตัวอย่าง</DialogDescription>
          </DialogHeader>
        </DialogContent>
      </Dialog>,
    );

    const dialogHeader = document.querySelector('[data-slot="dialog-header"]');
    expect(classTokens(dialogHeader)).toContain('pr-10');
    const dialogClose = document.querySelector('[data-slot="dialog-close"]');
    const dialogCloseClasses = classTokens(dialogClose);
    expect(dialogCloseClasses).toContain('size-11');
    expect(dialogCloseClasses).toContain('sm:size-9');
    expect(dialogCloseClasses).toContain('text-background');
    expect(dialogCloseClasses).toContain('hover:bg-background/15');
    unmount();

    render(
      <Sheet open>
        <SheetContent>
          <SheetHeader>
            <SheetTitle>สารบัญบทเรียน</SheetTitle>
            <SheetDescription>เลือกบทเรียนที่ต้องการ</SheetDescription>
          </SheetHeader>
        </SheetContent>
      </Sheet>,
    );

    const sheetHeader = document.querySelector('[data-slot="sheet-header"]');
    expect(classTokens(sheetHeader)).toContain('pr-14');
    const sheetClose = document.querySelector('[data-slot="sheet-close"]');
    expect(classTokens(sheetClose)).toContain('size-11');
    expect(classTokens(sheetClose)).toContain('sm:size-9');
  });

  it('uses z-40 sticky header, variant="ink" register CTA, translate="no" mobile brand, and matching account typography', async () => {
    const user = userEvent.setup();
    const { container, rerender } = render(<PublicNavigationBar initialSession={null} onRequestLogout={vi.fn()} />);

    const header = container.querySelector('header');
    expect(classTokens(header)).toContain('z-40');
    expect(classTokens(header)).not.toContain('z-50');

    const desktopRegister = screen.getByRole('link', { name: 'สมัครสมาชิก' });
    expect(desktopRegister.getAttribute('data-variant')).toBe('ink');

    await user.click(screen.getByRole('button', { name: 'เปิดเมนูหลัก' }));
    const guestSheet = await screen.findByRole('dialog');
    const mobileBrand = within(guestSheet).getByText('MilerDev');
    expect(mobileBrand.getAttribute('translate')).toBe('no');

    const mobileRegister = within(guestSheet).getByRole('link', { name: 'สมัครสมาชิก' });
    expect(mobileRegister.getAttribute('data-variant')).toBe('ink');

    navMocks.sessionResult.status = 'authenticated';
    navMocks.sessionResult.data = {
      user: { id: 'member-1', name: 'สมชาย ใจดี', email: 'somchai@example.test', role: 'student' },
      expires: '2099-01-01T00:00:00.000Z',
    };
    rerender(
      <PublicNavigationBar
        initialSession={navMocks.sessionResult.data}
        onRequestLogout={vi.fn()}
      />,
    );

    const memberSheet = await screen.findByRole('dialog');
    const memberName = within(memberSheet).getByText('สมชาย ใจดี');
    const memberEmail = within(memberSheet).getByText('somchai@example.test');
    expect(classTokens(memberName)).toContain('text-sm');
    expect(classTokens(memberName)).toContain('font-semibold');
    expect(classTokens(memberName)).toContain('text-popover-foreground');
    expect(classTokens(memberEmail)).toContain('text-caption');
    expect(classTokens(memberEmail)).toContain('text-muted-foreground');
  });
});
