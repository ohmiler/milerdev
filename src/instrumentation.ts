export async function register() {
    if (process.env.NEXT_RUNTIME !== 'nodejs' || process.env.NODE_ENV !== 'production') {
        return;
    }

    const { assertProductionStartupEnv } = await import('@/lib/runtime/startup-env');
    assertProductionStartupEnv();

    const { startMemoryDiagnostics } = await import('@/lib/memory-diagnostics');
    startMemoryDiagnostics();
}
