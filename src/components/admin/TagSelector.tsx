'use client';

import { useState } from 'react';
import { AlertCircle, Check, Plus, Search, Trash2 } from 'lucide-react';

import { AdminConfirmActionDialog } from '@/components/admin/ui/AdminConfirmActionDialog';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { InputGroup, InputGroupAddon, InputGroupInput } from '@/components/ui/input-group';
import { Spinner } from '@/components/ui/spinner';
import { showToast } from '@/components/ui/Toast';
import { useLoad } from '@/lib/hooks/use-load';

interface Tag {
  id: string;
  name: string;
  slug: string;
  courseCount?: number;
}

interface TagSelectorProps {
  selectedTagIds: string[];
  onChange: (tagIds: string[]) => void;
}

export default function TagSelector({ selectedTagIds, onChange }: TagSelectorProps) {
  const [allTags, setAllTags] = useState<Tag[]>([]);
  const [search, setSearch] = useState('');
  const [newTagName, setNewTagName] = useState('');
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState('');
  const [manageMode, setManageMode] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<Tag | null>(null);
  const [deleting, setDeleting] = useState(false);

  const { loading, error, reload: reloadTags } = useLoad('/api/admin/tags', async (signal) => {
    try {
      const response = await fetch('/api/admin/tags', { signal });
      if (!response.ok) throw new Error('Unable to load tags');

      const data: unknown = await response.json();
      const tags = typeof data === 'object' && data !== null && Array.isArray((data as { tags?: unknown }).tags)
        ? (data as { tags: Tag[] }).tags
        : [];

      setAllTags(tags);
    } catch (caughtError) {
      if (!signal.aborted) setAllTags([]);
      throw caughtError;
    }
  });

  const toggleTag = (tagId: string) => {
    if (selectedTagIds.includes(tagId)) {
      onChange(selectedTagIds.filter((id) => id !== tagId));
    } else {
      onChange([...selectedTagIds, tagId]);
    }
  };

  const handleCreateTag = async () => {
    const trimmed = newTagName.trim();
    if (!trimmed || creating) return;

    setCreating(true);
    setCreateError('');
    try {
      const response = await fetch('/api/admin/tags', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: trimmed }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        const message = typeof data.error === 'string' ? data.error : 'สร้างแท็กไม่สำเร็จ';
        setCreateError(message);
        return;
      }

      const created = data.tag as Tag | undefined;
      setNewTagName('');
      if (created?.id) {
        setAllTags((previous) => (
          previous.some((tag) => tag.id === created.id)
            ? previous
            : [...previous, { ...created, courseCount: 0 }].sort((left, right) => left.name.localeCompare(right.name))
        ));
        if (!selectedTagIds.includes(created.id)) {
          onChange([...selectedTagIds, created.id]);
        }
      } else {
        await reloadTags();
      }
      showToast('สร้างแท็กสำเร็จ', 'success');
    } catch {
      setCreateError('เชื่อมต่อไม่ได้ กรุณาลองใหม่');
    } finally {
      setCreating(false);
    }
  };

  const handleDeleteTag = async () => {
    if (!deleteTarget || deleting) return;
    setDeleting(true);
    try {
      const response = await fetch(`/api/admin/tags/${deleteTarget.id}`, { method: 'DELETE' });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        showToast(typeof data.error === 'string' ? data.error : 'ลบแท็กไม่สำเร็จ', 'error');
        return;
      }
      if (selectedTagIds.includes(deleteTarget.id)) {
        onChange(selectedTagIds.filter((id) => id !== deleteTarget.id));
      }
      setAllTags((previous) => previous.filter((tag) => tag.id !== deleteTarget.id));
      setDeleteTarget(null);
      showToast('ลบแท็กสำเร็จ', 'success');
    } catch {
      showToast('ลบแท็กไม่สำเร็จ กรุณาลองใหม่', 'error');
    } finally {
      setDeleting(false);
    }
  };

  const normalizedSearch = search.trim().toLowerCase();
  const visibleTags = normalizedSearch
    ? allTags.filter((tag) => (
      tag.name.toLowerCase().includes(normalizedSearch)
      || tag.slug.toLowerCase().includes(normalizedSearch)
    ))
    : allTags;

  return (
    <div className="flex flex-col gap-3">
      {loading ? (
        <Button type="button" variant="outline" className="w-full" disabled aria-live="polite">
          <Spinner data-icon="inline-start" aria-hidden />
          กำลังโหลดแท็ก
        </Button>
      ) : null}

      {!loading && error ? (
        <Alert variant="destructive">
          <AlertCircle aria-hidden />
          <AlertTitle>โหลดแท็กไม่สำเร็จ</AlertTitle>
          <AlertDescription className="flex flex-col items-start gap-3">
            <span>กรุณาตรวจสอบการเชื่อมต่อแล้วลองอีกครั้ง</span>
            <Button type="button" variant="outline" size="sm" onClick={() => void reloadTags()}>
              ลองใหม่
            </Button>
          </AlertDescription>
        </Alert>
      ) : null}

      {!loading && !error ? (
        <>
          {allTags.length > 8 ? (
            <InputGroup>
              <InputGroupAddon><Search aria-hidden /></InputGroupAddon>
              <InputGroupInput
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                placeholder="กรองชื่อแท็ก..."
                aria-label="กรองชื่อแท็ก"
              />
            </InputGroup>
          ) : null}

          {allTags.length === 0 ? (
            <p className="text-sm text-muted-foreground">ยังไม่มีแท็กในระบบ พิมพ์ชื่อแท็กด้านล่างเพื่อสร้างแท็กแรกได้ทันที</p>
          ) : visibleTags.length === 0 ? (
            <p className="text-sm text-muted-foreground">ไม่พบแท็กที่ตรงกับคำค้นหา</p>
          ) : (
            <div role="group" className="flex flex-wrap gap-2" aria-label="รายการแท็กทั้งหมด">
              {visibleTags.map((tag) => {
                const selected = selectedTagIds.includes(tag.id);
                return (
                  <div key={tag.id} className="inline-flex items-center gap-1">
                    <Button
                      type="button"
                      size="sm"
                      variant={selected ? 'default' : 'outline'}
                      aria-pressed={selected}
                      onClick={() => toggleTag(tag.id)}
                    >
                      {selected ? <Check data-icon="inline-start" aria-hidden /> : null}
                      {tag.name}
                    </Button>
                    {manageMode ? (
                      <Button
                        type="button"
                        size="icon-sm"
                        variant="ghost"
                        className="size-11 shrink-0 text-muted-foreground hover:bg-destructive/10 hover:text-destructive sm:size-9"
                        aria-label={`ลบแท็ก ${tag.name}`}
                        onClick={() => setDeleteTarget(tag)}
                      >
                        <Trash2 aria-hidden />
                      </Button>
                    ) : null}
                  </div>
                );
              })}
            </div>
          )}

          <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
            <Input
              value={newTagName}
              onChange={(event) => {
                setNewTagName(event.target.value);
                if (createError) setCreateError('');
              }}
              onKeyDown={(event) => {
                if (event.key === 'Enter') {
                  event.preventDefault();
                  void handleCreateTag();
                }
              }}
              placeholder="พิมพ์ชื่อแท็กใหม่ เช่น Next.js"
              aria-label="ชื่อแท็กใหม่"
              disabled={creating}
            />
            <div className="flex shrink-0 items-center gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={creating || !newTagName.trim()}
                onClick={() => void handleCreateTag()}
              >
                <Plus data-icon="inline-start" aria-hidden />
                {creating ? 'กำลังเพิ่ม' : 'เพิ่มแท็ก'}
              </Button>
              {allTags.length > 0 ? (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  aria-pressed={manageMode}
                  onClick={() => setManageMode((previous) => !previous)}
                >
                  {manageMode ? 'เสร็จสิ้น' : 'จัดการลบแท็ก'}
                </Button>
              ) : null}
            </div>
          </div>

          {createError ? <p className="text-sm text-destructive" role="alert">{createError}</p> : null}
        </>
      ) : null}

      <AdminConfirmActionDialog
        open={Boolean(deleteTarget)}
        title="ลบแท็กออกจากระบบ"
        description={
          deleteTarget && deleteTarget.courseCount !== undefined && deleteTarget.courseCount !== null && !Number.isNaN(Number(deleteTarget.courseCount))
            ? Number(deleteTarget.courseCount) > 0
              ? `แท็กนี้กำลังใช้งานอยู่ใน ${Number(deleteTarget.courseCount).toLocaleString('th-TH')} คอร์ส การลบจะนำแท็กนี้ออกจากทุกคอร์สที่ใช้งานอยู่`
              : 'ยังไม่มีคอร์สที่ใช้งานแท็กนี้ การลบจะนำแท็กนี้ออกจากระบบถาวร'
            : 'การลบแท็กจะนำแท็กนี้ออกจากทุกคอร์สที่ใช้งานอยู่'
        }
        target={
          deleteTarget
            ? deleteTarget.courseCount !== undefined && deleteTarget.courseCount !== null && !Number.isNaN(Number(deleteTarget.courseCount))
              ? `${deleteTarget.name} (${Number(deleteTarget.courseCount).toLocaleString('th-TH')} คอร์ส)`
              : deleteTarget.name
            : ''
        }
        confirmLabel="ลบแท็ก"
        pending={deleting}
        pendingLabel="กำลังลบ"
        onConfirm={() => void handleDeleteTag()}
        onOpenChange={(open) => { if (!open && !deleting) setDeleteTarget(null); }}
      />
    </div>
  );
}
