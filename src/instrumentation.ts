export async function register() {
    if (process.env.NEXT_RUNTIME !== 'nodejs' || process.env.NODE_ENV !== 'production') {
        return;
    }

    const { assertProductionStartupEnv } = await import('@/lib/runtime/startup-env');
    assertProductionStartupEnv();

    if (typeof navigator !== 'undefined' && navigator.userAgent === 'Cloudflare-Workers') {
        return;
    }

    const { startMemoryDiagnostics } = await import('@/lib/memory-diagnostics');
    startMemoryDiagnostics();
}
