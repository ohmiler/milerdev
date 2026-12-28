/** Shown for the moment it takes a page to load itself again after a deploy (`useMissingFileRecovery`). */
export default function PageUpdating() {
  return (
    <div role="status" className="flex min-h-96 items-center justify-center p-6 text-center text-lg text-muted-foreground">
      เว็บเพิ่งอัปเดต กำลังโหลดหน้าเวอร์ชันล่าสุด…
    </div>
  );
}
