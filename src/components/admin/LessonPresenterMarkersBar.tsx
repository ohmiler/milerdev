'use client';

import { ClipboardCopy, Save, Trash2 } from 'lucide-react';

import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
  RECORDING_MARKER_META,
  formatMarkerTimestamp,
  type RecordingMarker,
} from '@/lib/courses/teaching-guide';

interface LessonPresenterMarkersBarProps {
  markers: RecordingMarker[];
  markerNote: string;
  saving: boolean;
  onMarkerNoteChange: (value: string) => void;
  onAddMarker: (kind: RecordingMarker['kind'], note?: string) => void;
  onCopyMarkers: () => void;
  onSaveMarkers: () => void;
  onRemoveMarker: (markerId: string) => void;
}

export default function LessonPresenterMarkersBar({
  markers,
  markerNote,
  saving,
  onMarkerNoteChange,
  onAddMarker,
  onCopyMarkers,
  onSaveMarkers,
  onRemoveMarker,
}: LessonPresenterMarkersBarProps) {
  return (
    <footer className="shrink-0 border-t border-border bg-card px-4 py-3 text-card-foreground sm:px-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs font-semibold text-muted-foreground">จดจุดตัดต่อ:</span>
          <Button type="button" size="sm" variant="outline" onClick={() => onAddMarker('retake')}>
            [R] พูดผิด / เอาใหม่
          </Button>
          <Button type="button" size="sm" variant="outline" onClick={() => onAddMarker('cut')}>
            [X] ตัดออก
          </Button>
          <Button type="button" size="sm" variant="outline" onClick={() => onAddMarker('highlight')}>
            [H] ไฮไลต์
          </Button>
          <div className="flex items-center gap-1.5">
            <Input
              value={markerNote}
              onChange={(event) => onMarkerNoteChange(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === 'Enter' && markerNote.trim()) {
                  event.preventDefault();
                  onAddMarker('note', markerNote);
                  onMarkerNoteChange('');
                }
              }}
              placeholder="จดโน้ตสั้นๆ + Enter"
              aria-label="โน้ตจุดตัดต่อ"
              className="h-8 w-44 text-xs"
            />
          </div>
        </div>

        <div className="flex items-center gap-2">
          {markers.length > 0 ? (
            <>
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={onCopyMarkers}
              >
                <ClipboardCopy className="size-3.5" aria-hidden />
                Copy ({markers.length})
              </Button>
              <Button
                type="button"
                size="sm"
                variant="secondary"
                disabled={saving}
                onClick={onSaveMarkers}
              >
                <Save className="size-3.5" aria-hidden />
                บันทึกจุดตัดต่อ
              </Button>
            </>
          ) : null}
        </div>
      </div>

      {markers.length > 0 ? (
        <div className="mt-2 flex flex-wrap gap-2">
          {markers.slice(-6).map((marker) => (
            <span
              key={marker.id}
              className="inline-flex items-center gap-1.5 rounded-full border border-border bg-muted px-2.5 py-0.5 text-xs text-foreground"
            >
              <span className="font-mono font-semibold">{formatMarkerTimestamp(marker.timeSeconds)}</span>
              <span>{RECORDING_MARKER_META[marker.kind].label}</span>
              {marker.note ? <span className="text-muted-foreground">({marker.note})</span> : null}
              <Button
                type="button"
                variant="ghost"
                size="icon-xs"
                onClick={() => onRemoveMarker(marker.id)}
                aria-label="ลบจุดตัดต่อ"
                className="size-7 text-foreground/75 hover:text-destructive"
              >
                <Trash2 className="size-3" aria-hidden />
              </Button>
            </span>
          ))}
        </div>
      ) : null}
    </footer>
  );
}
