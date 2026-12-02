'use client';

import { Printer } from 'lucide-react';
import { Button } from '@/components/ui/button';

export default function PrintReceiptButton() {
  return (
    <Button
      type="button"
      variant="outline"
      className="h-auto min-h-11 whitespace-normal print:hidden"
      onClick={() => window.print()}
    >
      <Printer data-icon="inline-start" aria-hidden="true" />
      พิมพ์ / บันทึก PDF หลักฐานการชำระเงิน
    </Button>
  );
}
