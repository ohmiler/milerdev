'use client';

import { useMemo, useState } from 'react';
import { ArrowLeft, ArrowRight, BookOpen, ExternalLink, ImageOff, ListOrdered, MoreHorizontal, Pencil, Search, Sparkles, Users } from 'lucide-react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';

import {
  AdminCourseLifecycleBadge,
  CourseLifecycleDialog,
  getAllowedCourseLifecycleActions,
  getCourseLifecyclePresentation,
} from '@/components/admin/AdminCourseLifecycleControls';
import {
  AdminEmptyState,
  AdminMetricCard,
  AdminSection,
  AdminStatusBadge,
  type AdminTone,
} from '@/components/admin/ui/AdminOperations';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader } from '@/components/ui/card';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { InputGroup, InputGroupAddon, InputGroupInput } from '@/components/ui/input-group';
import { NativeSelect, NativeSelectOption } from '@/components/ui/native-select';
import { Spinner } from '@/components/ui/spinner';
import { showToast } from '@/components/ui/Toast';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { transitionAdminCourse } from '@/lib/courses/admin-lifecycle-client';
import type { CourseLifecycleAction, CourseStatus } from '@/lib/courses/lifecycle';
import { formatThaiShortDate, formatTHB } from '@/lib/format';
import { normalizeImageUrl } from '@/lib/url';

export interface Course {
  id: string;
  title: string;
  slug: string;
  description: string | null;
  price: string | number | null;
  promoPrice: string | number | null;
  promoStartsAt: Date | string | null;
  promoEndsAt: Date | string | null;
  status: CourseStatus;
  thumbnailUrl: string | null;
  createdAt: Date | string | null;
  lessonCount: number;
  enrollmentCount: number;
}

interface AdminCoursesTableProps {
  courses: Course[];
}

const PER_PAGE_OPTIONS = [10, 25, 50];

export function normalizeCourseUrl(url: string | null): string | null {
  return normalizeImageUrl(url);
}

export function formatCourseDate(value: Date | string | null) {
  return formatThaiShortDate(value);
}

export function formatCoursePrice(value: string | number | null) {
  const amount = Number(value || 0);
  if (amount === 0) return 'ฟรี';
  return formatTHB(amount);
}

export function isCoursePromoActive(course: Course, now = new Date()) {
  const hasPromo = course.promoPrice !== null && course.promoPrice !== undefined;
  const promoStartOk = !course.promoStartsAt || new Date(course.promoStartsAt) <= now;
  const promoEndOk = !course.promoEndsAt || new Date(course.promoEndsAt) >= now;
  return hasPromo && promoStartOk && promoEndOk;
}

export function getCourseHealth(course: Course): { label: string; tone: AdminTone } {
  const lessonCount = Number(course.lessonCount || 0);
  const thumbnail = normalizeCourseUrl(course.thumbnailUrl);

  if (course.status === 'archived') return { label: 'หยุดขายแล้ว', tone: 'neutral' };
  if (lessonCount === 0) return { label: 'เติมบทเรียน', tone: 'danger' };
  if (course.status === 'draft') return { label: 'รอเผยแพร่', tone: 'warning' };
  if (!thumbnail) return { label: 'เติมภาพปก', tone: 'warning' };
  return { label: 'พร้อมใช้งาน', tone: 'success' };
}

export function getCoursePrimaryAction(course: Course) {
  const lessonCount = Number(course.lessonCount || 0);
  const thumbnail = normalizeCourseUrl(course.thumbnailUrl);

  if (course.status === 'archived') {
    return { href: `/admin/courses/${course.id}/edit`, label: 'ตรวจคอร์ส' };
  }
  if (lessonCount === 0) {
    return { href: `/admin/courses/${course.id}/lessons`, label: 'เพิ่มบทเรียน' };
  }
  if (course.status === 'draft' || !thumbnail) {
    return { href: `/admin/courses/${course.id}/edit`, label: 'แก้ไขคอร์ส' };
  }
  return { href: `/admin/courses/${course.id}/lessons`, label: 'จัดบทเรียน' };
}

export type CourseHealthFilter = 'all' | 'needs-attention' | 'no-lessons' | 'no-thumbnail';

export function parseCourseStatusFilter(value: string | null): 'all' | CourseStatus {
  if (value === 'published' || value === 'draft' || value === 'archived') return value;
  return 'all';
}

export function parseCourseHealthFilter(value: string | null): CourseHealthFilter {
  if (value === 'no-lessons' || value === 'without-lessons') return 'no-lessons';
  if (value === 'no-thumbnail' || value === 'without-thumbnail') return 'no-thumbnail';
  if (value === 'needs-attention') return 'needs-attention';
  return 'all';
}

export function filterAdminCourses(
  courses: Course[],
  search: string,
  statusFilter: 'all' | CourseStatus,
  healthFilter: CourseHealthFilter = 'all',
) {
  const normalizedSearch = search.trim().toLowerCase();
  return courses.filter((course) => {
    const matchesSearch = !normalizedSearch
      || course.title.toLowerCase().includes(normalizedSearch)
      || course.slug.toLowerCase().includes(normalizedSearch);
    const matchesStatus = statusFilter === 'all' || course.status === statusFilter;
    const lessonCount = Number(course.lessonCount || 0);
    const hasThumbnail = Boolean(normalizeCourseUrl(course.thumbnailUrl));
    const matchesHealth = healthFilter === 'all'
      || (healthFilter === 'no-lessons' && lessonCount === 0)
      || (healthFilter === 'no-thumbnail' && !hasThumbnail)
      || (healthFilter === 'needs-attention' && (lessonCount === 0 || (course.status === 'published' && !hasThumbnail)));
    return matchesSearch && matchesStatus && matchesHealth;
  });
}

function CourseCover({ course }: { course: Course }) {
  const thumbnail = normalizeCourseUrl(course.thumbnailUrl);
  return (
    <div className="grid h-14 w-24 shrink-0 place-items-center overflow-hidden rounded-lg border border-border bg-secondary text-sm font-bold text-secondary-foreground">
      {thumbnail ? (
        // Course image hosts are configured by admins and may not be known at build time.
        <img
          className="h-full w-full object-cover"
          src={thumbnail}
          alt=""
          width={96}
          height={56}
          loading="lazy"
          decoding="async"
        />
      ) : (
        <span aria-hidden="true">MD</span>
      )}
    </div>
  );
}

function CourseIdentity({ course }: { course: Course }) {
  const health = getCourseHealth(course);
  return (
    <div className="flex min-w-0 items-center gap-3">
      <CourseCover course={course} />
      <div className="min-w-0">
        <div className="flex flex-wrap items-center gap-2">
          <Link href={`/admin/courses/${course.id}/edit`} className="max-w-64 truncate rounded-sm text-sm font-semibold text-foreground hover:text-link hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2">{course.title}</Link>
          <AdminStatusBadge tone={health.tone}>{health.label}</AdminStatusBadge>
        </div>
        <p className="mt-1 max-w-64 truncate text-xs text-muted-foreground">{course.slug}</p>
      </div>
    </div>
  );
}

function CourseActions({
  course,
  pending,
  onRequest,
}: {
  course: Course;
  pending: boolean;
  onRequest: (action: CourseLifecycleAction) => void;
}) {
  const primaryAction = getCoursePrimaryAction(course);
  // One primary step per row; everything else, including status changes, sits in the "⋯" menu.
  const links = [
    { href: `/admin/courses/${course.id}/edit`, label: 'แก้ไขรายละเอียดคอร์ส', Icon: Pencil },
    { href: `/admin/courses/${course.id}/lessons`, label: 'จัดบทเรียน', Icon: ListOrdered },
    { href: `/admin/courses/${course.id}/enrollments`, label: 'ผู้เรียนในคอร์สนี้', Icon: Users },
  ].filter((link) => link.href !== primaryAction.href);
  return (
    <div className="flex items-center justify-end gap-2">
      <Button asChild size="sm" variant="outline">
        <Link href={primaryAction.href}>{primaryAction.label}</Link>
      </Button>
      {/* Not modal: the status confirmation dialog opens from this menu and must get the page back afterwards. */}
      <DropdownMenu modal={false}>
        <DropdownMenuTrigger asChild>
          <Button type="button" size="icon-sm" variant="outline" disabled={pending} aria-label={`จัดการเพิ่มเติม: ${course.title}`}>
            {pending ? <Spinner aria-hidden="true" /> : <MoreHorizontal aria-hidden="true" />}
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-56">
          {links.map(({ href, label, Icon }) => (
            <DropdownMenuItem key={href} asChild>
              <Link href={href}><Icon aria-hidden="true" />{label}</Link>
            </DropdownMenuItem>
          ))}
          {course.status === 'published' ? (
            <DropdownMenuItem asChild>
              <a href={`/courses/${course.slug}`} target="_blank" rel="noopener noreferrer"><ExternalLink aria-hidden="true" />ดูหน้าเว็บ</a>
            </DropdownMenuItem>
          ) : null}
          <DropdownMenuSeparator />
          {getAllowedCourseLifecycleActions(course.status).map((action) => (
            <DropdownMenuItem
              key={action}
              variant={action === 'archive' ? 'destructive' : 'default'}
              data-action={action}
              onSelect={() => onRequest(action)}
            >
              {getCourseLifecyclePresentation(action).actionLabel}
            </DropdownMenuItem>
          ))}
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  );
}

export default function AdminCoursesTable({ courses }: AdminCoursesTableProps) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const requestedStatus = parseCourseStatusFilter(searchParams.get('status'));
  const requestedHealth = parseCourseHealthFilter(searchParams.get('health'));
  const nextUrlSyncKey = `${requestedStatus}::${requestedHealth}`;

  const [prevCourses, setPrevCourses] = useState(courses);
  const [courseRows, setCourseRows] = useState(courses);
  const [urlSyncKey, setUrlSyncKey] = useState(nextUrlSyncKey);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | CourseStatus>(requestedStatus);
  const [healthFilter, setHealthFilter] = useState<CourseHealthFilter>(requestedHealth);
  const [currentPage, setCurrentPage] = useState(1);
  const [perPage, setPerPage] = useState(10);
  const [lifecycleRequest, setLifecycleRequest] = useState<{
    course: Course;
    action: CourseLifecycleAction;
  } | null>(null);
  const [pendingCourseId, setPendingCourseId] = useState<string | null>(null);
  const [lifecycleError, setLifecycleError] = useState('');

  if (courses !== prevCourses) {
    setPrevCourses(courses);
    setCourseRows(courses);
  }

  if (nextUrlSyncKey !== urlSyncKey) {
    setUrlSyncKey(nextUrlSyncKey);
    setStatusFilter(requestedStatus);
    setHealthFilter(requestedHealth);
    setCurrentPage(1);
  }

  const statusCounts = useMemo(() => ({
    all: courseRows.length,
    published: courseRows.filter((course) => course.status === 'published').length,
    draft: courseRows.filter((course) => course.status === 'draft').length,
    archived: courseRows.filter((course) => course.status === 'archived').length,
  }), [courseRows]);
  const filtered = useMemo(
    () => filterAdminCourses(courseRows, search, statusFilter, healthFilter),
    [courseRows, search, statusFilter, healthFilter],
  );
  const totalPages = Math.max(1, Math.ceil(filtered.length / perPage));
  const safeCurrentPage = Math.min(currentPage, totalPages);
  const paginatedCourses = filtered.slice(
    (safeCurrentPage - 1) * perPage,
    safeCurrentPage * perPage,
  );
  const isFiltered = Boolean(search.trim()) || statusFilter !== 'all' || healthFilter !== 'all';
  const activePromoCount = filtered.filter((course) => isCoursePromoActive(course)).length;
  const missingCoverCount = filtered.filter((course) => !normalizeCourseUrl(course.thumbnailUrl)).length;
  const needsAttentionCount = filtered.filter((course) => (
    Number(course.lessonCount || 0) === 0
    || (course.status === 'published' && !normalizeCourseUrl(course.thumbnailUrl))
  )).length;
  const hasStudentsCount = filtered.filter((course) => Number(course.enrollmentCount || 0) > 0).length;
  const statusTabs: Array<{ value: 'all' | CourseStatus; label: string; count: number }> = [
    { value: 'all', label: 'ทั้งหมด', count: statusCounts.all },
    { value: 'published', label: 'เผยแพร่', count: statusCounts.published },
    { value: 'draft', label: 'แบบร่าง', count: statusCounts.draft },
    { value: 'archived', label: 'เก็บเข้าคลัง', count: statusCounts.archived },
  ];

  const clearFilters = () => {
    setSearch('');
    setStatusFilter('all');
    setHealthFilter('all');
    setCurrentPage(1);
    if (searchParams.toString() && typeof router.replace === 'function') {
      router.replace('/admin/courses', { scroll: false });
    }
  };

  const requestLifecycleAction = (course: Course, action: CourseLifecycleAction) => {
    setLifecycleError('');
    setLifecycleRequest({ course, action });
  };

  const confirmLifecycleAction = async () => {
    if (!lifecycleRequest || pendingCourseId) return;
    const { course, action } = lifecycleRequest;
    setPendingCourseId(course.id);
    setLifecycleError('');

    const result = await transitionAdminCourse({
      courseId: course.id,
      action,
      expectedStatus: course.status,
    });

    if (!result.ok) {
      setLifecycleError(result.message);
      showToast(result.message, 'error');
      if (result.code === 'STATE_CONFLICT' || result.code === 'INVALID_RESPONSE') router.refresh();
      setPendingCourseId(null);
      return;
    }

    setCourseRows((current) => current.map((item) => (
      item.id === course.id ? { ...item, status: result.course.status } : item
    )));
    setLifecycleRequest(null);
    setPendingCourseId(null);
    showToast(
      action === 'archive'
        ? 'เก็บคอร์สเข้าคลังแล้ว'
        : action === 'restore'
          ? 'นำคอร์สกลับเป็นแบบร่างแล้ว'
          : 'เผยแพร่คอร์สแล้ว',
      'success',
    );
    router.refresh();
  };

  return (
    <AdminSection
      title="รายการคอร์ส"
      description="ค้นหา กรอง และเลือกงานถัดไปของแต่ละคอร์สจากข้อมูลจริง"
      actions={<AdminStatusBadge tone="info">{filtered.length} คอร์ส</AdminStatusBadge>}
    >
      <div className="flex flex-col gap-5">
        <div className="grid gap-3 xl:grid-cols-[minmax(16rem,1fr)_auto_auto_auto] xl:items-end">
          <label className="grid gap-1.5">
            <span className="text-xs font-medium text-muted-foreground">ค้นหาคอร์ส</span>
            <InputGroup>
              <InputGroupAddon><Search aria-hidden /></InputGroupAddon>
              <InputGroupInput
                type="search"
                placeholder="ชื่อคอร์สหรือ slug"
                value={search}
                onChange={(event) => {
                  setSearch(event.target.value);
                  setCurrentPage(1);
                }}
              />
            </InputGroup>
          </label>

          <div className="flex flex-wrap gap-2" role="group" aria-label="กรองสถานะคอร์ส">
            {statusTabs.map((tab) => (
              <Button
                key={tab.value}
                type="button"
                size="sm"
                variant={statusFilter === tab.value ? 'secondary' : 'outline'}
                className={statusFilter === tab.value ? 'border-link/30 font-semibold' : undefined}
                aria-pressed={statusFilter === tab.value}
                onClick={() => {
                  setStatusFilter(tab.value);
                  setCurrentPage(1);
                }}
              >
                {tab.label} <span className="tabular-nums">{tab.count}</span>
              </Button>
            ))}
          </div>

          <label className="grid gap-1.5">
            <span className="text-xs font-medium text-muted-foreground">ความพร้อม</span>
            <NativeSelect
              aria-label="กรองความพร้อมคอร์ส"
              value={healthFilter}
              onChange={(event) => {
                setHealthFilter(parseCourseHealthFilter(event.target.value));
                setCurrentPage(1);
              }}
            >
              <NativeSelectOption value="all">ทุกความพร้อม</NativeSelectOption>
              <NativeSelectOption value="needs-attention">ต้องตรวจ</NativeSelectOption>
              <NativeSelectOption value="no-lessons">ยังไม่มีบทเรียน</NativeSelectOption>
              <NativeSelectOption value="no-thumbnail">ไม่มีภาพปก</NativeSelectOption>
            </NativeSelect>
          </label>

          {isFiltered ? (
            <Button type="button" size="sm" variant="ghost" onClick={clearFilters}>ล้างตัวกรอง</Button>
          ) : null}
        </div>

        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          <AdminMetricCard label="ต้องตรวจ" value={needsAttentionCount} detail="ไม่มีบทเรียน หรือคอร์สเผยแพร่ที่ไม่มีภาพปก" icon={<BookOpen />} tone={needsAttentionCount ? 'danger' : 'neutral'} />
          <AdminMetricCard label="ไม่มีภาพปก" value={missingCoverCount} detail="ควรเติมก่อนนำไปโปรโมต" icon={<ImageOff />} />
          <AdminMetricCard label="มีผู้เรียนแล้ว" value={hasStudentsCount} detail="คอร์สที่เริ่มมี enrollment" icon={<Users />} tone="success" />
          <AdminMetricCard label="มีโปรโมชัน" value={activePromoCount} detail="กำลังลดราคาอยู่ในช่วงเวลานี้" icon={<Sparkles />} tone="warning" />
        </div>

        {lifecycleError ? (
          <div className="rounded-xl border border-destructive/20 bg-[var(--color-error-soft)] px-4 py-3 text-sm text-[var(--color-error-strong)]" role="alert">
            <strong className="block font-semibold">เปลี่ยนสถานะไม่สำเร็จ</strong>
            <span className="mt-1 block">{lifecycleError}</span>
          </div>
        ) : null}

        {filtered.length === 0 ? (
          <AdminEmptyState
            title={isFiltered ? 'ไม่พบคอร์สที่ตรงกับตัวกรอง' : 'ยังไม่มีคอร์ส'}
            description={isFiltered ? 'ลองล้างตัวกรองหรือค้นหาด้วยคำอื่น' : 'เริ่มสร้างคอร์สแรกเพื่อเปิด catalog ของระบบ'}
            action={isFiltered ? (
              <Button type="button" variant="outline" onClick={clearFilters}>ล้างตัวกรอง</Button>
            ) : (
              <Button asChild><Link href="/admin/courses/new">สร้างคอร์สแรก</Link></Button>
            )}
          />
        ) : (
          <>
            <div className="hidden overflow-x-auto rounded-xl border border-border md:block">
              <Table className="min-w-[60rem]">
                <TableHeader>
                  <TableRow className="bg-muted/50 hover:bg-muted/50">
                    <TableHead className="w-[30%]">คอร์ส</TableHead>
                    <TableHead>สถานะ</TableHead>
                    <TableHead className="text-right">ราคา</TableHead>
                    <TableHead className="text-right">บทเรียน</TableHead>
                    <TableHead className="text-right">ผู้เรียน</TableHead>
                    <TableHead>สร้างเมื่อ</TableHead>
                    <TableHead className="text-right">จัดการ</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {paginatedCourses.map((course) => {
                    const promoActive = isCoursePromoActive(course);
                    return (
                      <TableRow key={course.id}>
                        <TableCell><CourseIdentity course={course} /></TableCell>
                        <TableCell><AdminCourseLifecycleBadge status={course.status} /></TableCell>
                        <TableCell className="text-right">
                          <strong className="font-semibold tabular-nums">
                            {formatCoursePrice(promoActive ? course.promoPrice : course.price)}
                          </strong>
                          {promoActive ? <span className="mt-1 block text-xs font-medium text-[var(--color-warning-strong)]">โปรโมชัน</span> : null}
                        </TableCell>
                        <TableCell className="text-right tabular-nums">{Number(course.lessonCount || 0)}</TableCell>
                        <TableCell className="text-right tabular-nums">{Number(course.enrollmentCount || 0)}</TableCell>
                        <TableCell className="whitespace-nowrap text-muted-foreground">{formatCourseDate(course.createdAt)}</TableCell>
                        <TableCell>
                          <CourseActions
                            course={course}
                            pending={pendingCourseId === course.id}
                            onRequest={(action) => requestLifecycleAction(course, action)}
                          />
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            </div>

            <div className="grid gap-3 md:hidden">
              {paginatedCourses.map((course) => {
                const promoActive = isCoursePromoActive(course);
                return (
                  <Card key={course.id} size="sm" className="gap-4 rounded-xl shadow-none">
                    <CardHeader className="pb-0">
                      <CourseIdentity course={course} />
                    </CardHeader>
                    <CardContent className="flex flex-col gap-4">
                      <div className="flex flex-wrap gap-2">
                        <AdminCourseLifecycleBadge status={course.status} />
                        <AdminStatusBadge>{formatCoursePrice(promoActive ? course.promoPrice : course.price)}</AdminStatusBadge>
                        <AdminStatusBadge>{Number(course.lessonCount || 0)} บทเรียน</AdminStatusBadge>
                        <AdminStatusBadge>{Number(course.enrollmentCount || 0)} ผู้เรียน</AdminStatusBadge>
                      </div>
                      <CourseActions
                        course={course}
                        pending={pendingCourseId === course.id}
                        onRequest={(action) => requestLifecycleAction(course, action)}
                      />
                    </CardContent>
                  </Card>
                );
              })}
            </div>

            <footer className="flex flex-wrap items-center justify-between gap-3 border-t border-border pt-4 text-sm text-muted-foreground">
              <div className="flex flex-wrap items-center gap-2">
                <label htmlFor="admin-courses-per-page">แสดง</label>
                <NativeSelect
                  id="admin-courses-per-page"
                  value={perPage}
                  onChange={(event) => {
                    setPerPage(Number(event.target.value));
                    setCurrentPage(1);
                  }}
                >
                  {PER_PAGE_OPTIONS.map((option) => <NativeSelectOption key={option} value={option}>{option}</NativeSelectOption>)}
                </NativeSelect>
                <span className="tabular-nums">
                  {(safeCurrentPage - 1) * perPage + 1}-{Math.min(safeCurrentPage * perPage, filtered.length)} จาก {filtered.length}
                </span>
              </div>

              {totalPages > 1 ? (
                <div className="flex items-center gap-2">
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => setCurrentPage((page) => Math.max(1, page - 1))}
                    disabled={safeCurrentPage === 1}
                  >
                    <ArrowLeft /> ก่อนหน้า
                  </Button>
                  <span className="min-w-14 text-center font-semibold tabular-nums text-foreground">{safeCurrentPage} / {totalPages}</span>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => setCurrentPage((page) => Math.min(totalPages, page + 1))}
                    disabled={safeCurrentPage === totalPages}
                  >
                    ถัดไป <ArrowRight />
                  </Button>
                </div>
              ) : null}
            </footer>
          </>
        )}
      </div>

      {lifecycleRequest ? (
        <CourseLifecycleDialog
          isOpen
          courseTitle={lifecycleRequest.course.title}
          action={lifecycleRequest.action}
          pending={pendingCourseId === lifecycleRequest.course.id}
          error={lifecycleError}
          onConfirm={confirmLifecycleAction}
          onCancel={() => {
            if (!pendingCourseId) setLifecycleRequest(null);
          }}
        />
      ) : null}
    </AdminSection>
  );
}
