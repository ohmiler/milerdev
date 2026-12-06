import 'server-only';

import { closeDbPool } from '@/lib/db';
import { logEvent } from '@/lib/error-handler';

const globalForShutdown = globalThis as typeof globalThis & {
    __milerdevShutdownHandlersRegistered?: boolean;
};

export function registerGracefulShutdown(): void {
    if (globalForShutdown.__milerdevShutdownHandlersRegistered) return;
    globalForShutdown.__milerdevShutdownHandlersRegistered = true;

    const handleSignal = () => {
        logEvent('runtime.shutdown.started');
        void closeDbPool();
    };

    process.once('SIGTERM', handleSignal);
    process.once('SIGINT', handleSignal);
}
