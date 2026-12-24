import { RefreshCw } from 'lucide-react';

import { Button } from '@/components/ui/button';

/**
 * Shown where the account or the sign-in links go when the session could not be read. Offering
 * "เข้าสู่ระบบ" there would tell a signed-in learner that they had been signed out.
 */
export default function ReloadAccountButton({ onReload }: { onReload: () => void }) {
    return (
        <Button type="button" variant="outline" onClick={onReload}>
            <RefreshCw data-icon="inline-start" aria-hidden="true" />
            โหลดบัญชีอีกครั้ง
        </Button>
    );
}
