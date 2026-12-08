const BYTES_PER_MEBIBYTE = 1024 * 1024;
export const MEMORY_DIAGNOSTICS_INTERVAL_MS = 5 * 60 * 1000;

type MemoryUsage = {
    rss: number;
    heapTotal: number;
    heapUsed: number;
    external: number;
    arrayBuffers: number;
};
type DiagnosticState = { started: boolean };
type TimerHandle = { unref?: () => void };

const EMPTY_MEMORY_USAGE: MemoryUsage = {
    rss: 0,
    heapTotal: 0,
    heapUsed: 0,
    external: 0,
    arrayBuffers: 0,
};

function isCloudflareWorkersRuntime(): boolean {
    return typeof navigator !== 'undefined' && navigator.userAgent === 'Cloudflare-Workers';
}

function readDefaultMemoryUsage(): MemoryUsage {
    if (typeof process.memoryUsage !== 'function') return EMPTY_MEMORY_USAGE;
    try {
        return process.memoryUsage();
    } catch {
        return EMPTY_MEMORY_USAGE;
    }
}

function readDefaultActiveResources(): string[] {
    if (typeof process.getActiveResourcesInfo !== 'function') return [];
    try {
        return process.getActiveResourcesInfo();
    } catch {
        return [];
    }
}

export type MemoryDiagnosticSnapshot = {
    event: 'runtime_memory';
    rssMb: number;
    heapUsedMb: number;
    heapTotalMb: number;
    externalMb: number;
    arrayBuffersMb: number;
    activeResources: Record<string, number>;
};

type StartMemoryDiagnosticsOptions = {
    state?: DiagnosticState;
    intervalMs?: number;
    readMemoryUsage?: () => MemoryUsage;
    readActiveResources?: () => string[];
    write?: (snapshot: MemoryDiagnosticSnapshot) => void;
    schedule?: (callback: () => void, intervalMs: number) => TimerHandle;
};

const defaultState: DiagnosticState = { started: false };

function toMb(bytes: number): number {
    return Math.round((bytes / BYTES_PER_MEBIBYTE) * 100) / 100;
}

function countActiveResources(resources: string[]): Record<string, number> {
    return resources.sort().reduce<Record<string, number>>((counts, resource) => {
        counts[resource] = (counts[resource] ?? 0) + 1;
        return counts;
    }, {});
}

export function createMemoryDiagnosticSnapshot(
    memoryUsage: MemoryUsage = readDefaultMemoryUsage(),
    activeResources: string[] = readDefaultActiveResources()
): MemoryDiagnosticSnapshot {
    return {
        event: 'runtime_memory',
        rssMb: toMb(memoryUsage.rss),
        heapUsedMb: toMb(memoryUsage.heapUsed),
        heapTotalMb: toMb(memoryUsage.heapTotal),
        externalMb: toMb(memoryUsage.external),
        arrayBuffersMb: toMb(memoryUsage.arrayBuffers),
        activeResources: countActiveResources([...activeResources]),
    };
}

export function startMemoryDiagnostics(options: StartMemoryDiagnosticsOptions = {}): boolean {
    const state = options.state ?? defaultState;
    if (state.started) return false;
    if (!options.readMemoryUsage && (isCloudflareWorkersRuntime() || typeof process.memoryUsage !== 'function')) {
        return false;
    }
    state.started = true;

    const readMemoryUsage = options.readMemoryUsage ?? readDefaultMemoryUsage;
    const readActiveResources = options.readActiveResources ?? readDefaultActiveResources;
    const write = options.write ?? ((snapshot) => console.info(JSON.stringify(snapshot)));
    const emit = () => write(createMemoryDiagnosticSnapshot(
        readMemoryUsage(),
        readActiveResources()
    ));

    emit();
    const timer = (options.schedule ?? ((callback, intervalMs) => setInterval(callback, intervalMs)))(
        emit,
        options.intervalMs ?? MEMORY_DIAGNOSTICS_INTERVAL_MS
    );
    timer.unref?.();
    return true;
}
