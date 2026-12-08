import {
    getClientIP,
    getClientIPFromHeaders,
    getClientThrottleKey,
    getClientThrottleKeyFromHeaders,
    isCloudflareWorkersRuntime,
} from '@/lib/security/client-ip';

export { getClientIP, getClientIPFromHeaders, getClientThrottleKey, getClientThrottleKeyFromHeaders };

/**
 * Lightweight in-memory limiter for non-auth API routes and optimistic proxy defense.
 * Authentication mutations use the authoritative MySQL-backed limiter instead.
 */

interface RateLimitEntry {
    count: number;
    resetTime: number;
}

export interface RateLimitConfig {
    maxRequests: number;  // Maximum requests allowed
    windowMs: number;     // Time window in milliseconds
}

export interface RateLimitResult {
    success: boolean;
    remaining: number;
    resetTime: number;
}

export const DEFAULT_MAX_RATE_LIMIT_ENTRIES = 10_000;
export const DEFAULT_MAX_RATE_LIMIT_ENTRIES_PER_NAMESPACE = 2_000;
export const RATE_LIMIT_CLEANUP_INTERVAL_MS = 5 * 60 * 1000;
const DEFAULT_SWEEP_COOLDOWN_MS = 1_000;
const DEFAULT_NAMESPACE = '__default__';

function extractNamespace(identifier: string): string {
    const separatorIndex = identifier.indexOf(':');
    if (separatorIndex <= 0) return DEFAULT_NAMESPACE;
    return identifier.slice(0, separatorIndex);
}

export class InMemoryRateLimitStore {
    private readonly namespaces = new Map<string, Map<string, RateLimitEntry>>();
    private readonly namespaceSweepAt = new Map<string, number>();
    private readonly maxEntries: number;
    private readonly maxEntriesPerNamespace: number;
    private readonly sweepCooldownMs: number;
    private totalEntries = 0;
    private lastSweepAt = -Infinity;

    constructor(
        maxEntries: number = DEFAULT_MAX_RATE_LIMIT_ENTRIES,
        sweepCooldownMs: number = DEFAULT_SWEEP_COOLDOWN_MS,
        maxEntriesPerNamespace: number = Math.min(maxEntries, DEFAULT_MAX_RATE_LIMIT_ENTRIES_PER_NAMESPACE)
    ) {
        if (!Number.isSafeInteger(maxEntries) || maxEntries <= 0) {
            throw new RangeError('maxEntries must be a positive safe integer');
        }
        if (!Number.isFinite(sweepCooldownMs) || sweepCooldownMs < 0) {
            throw new RangeError('sweepCooldownMs must be a non-negative finite number');
        }
        if (
            !Number.isSafeInteger(maxEntriesPerNamespace)
            || maxEntriesPerNamespace <= 0
            || maxEntriesPerNamespace > maxEntries
        ) {
            throw new RangeError('maxEntriesPerNamespace must be a positive safe integer not exceeding maxEntries');
        }

        this.maxEntries = maxEntries;
        this.maxEntriesPerNamespace = maxEntriesPerNamespace;
        this.sweepCooldownMs = sweepCooldownMs;
    }

    get size(): number {
        return this.totalEntries;
    }

    get capacity(): number {
        return this.maxEntries;
    }

    get namespaceCapacity(): number {
        return this.maxEntriesPerNamespace;
    }

    namespaceSize(namespace: string): number {
        return this.namespaces.get(namespace)?.size ?? 0;
    }

    clear(): void {
        this.namespaces.clear();
        this.namespaceSweepAt.clear();
        this.totalEntries = 0;
        this.lastSweepAt = -Infinity;
    }

    pruneExpired(now: number = Date.now()): number {
        let removed = 0;
        for (const [namespace, bucket] of this.namespaces.entries()) {
            removed += this.pruneNamespaceBucket(namespace, bucket, now);
        }
        this.lastSweepAt = now;
        return removed;
    }

    check(
        identifier: string,
        config: RateLimitConfig,
        now: number = Date.now()
    ): RateLimitResult {
        const namespace = extractNamespace(identifier);
        let bucket = this.namespaces.get(namespace);
        const entry = bucket?.get(identifier);

        // If no entry exists or window has expired, create new entry
        if (!entry || entry.resetTime <= now) {
            if (entry && bucket) {
                bucket.delete(identifier);
                this.totalEntries--;
                if (bucket.size === 0) {
                    this.namespaces.delete(namespace);
                    this.namespaceSweepAt.delete(namespace);
                    bucket = undefined;
                }
            } else {
                this.evictForInsert(namespace, now);
                bucket = this.namespaces.get(namespace);
            }

            if (!bucket) {
                bucket = new Map<string, RateLimitEntry>();
                this.namespaces.set(namespace, bucket);
            }

            const resetTime = now + config.windowMs;
            bucket.set(identifier, {
                count: 1,
                resetTime,
            });
            this.totalEntries++;
            return {
                success: true,
                remaining: Math.max(0, config.maxRequests - 1),
                resetTime,
            };
        }

        // Increment count
        entry.count++;

        // Check if over limit
        if (entry.count > config.maxRequests) {
            return {
                success: false,
                remaining: 0,
                resetTime: entry.resetTime,
            };
        }

        return {
            success: true,
            remaining: config.maxRequests - entry.count,
            resetTime: entry.resetTime,
        };
    }

    private pruneNamespaceBucket(
        namespace: string,
        bucket: Map<string, RateLimitEntry>,
        now: number
    ): number {
        let removed = 0;
        for (const [key, entry] of bucket.entries()) {
            if (entry.resetTime <= now) {
                bucket.delete(key);
                this.totalEntries--;
                removed++;
            }
        }
        if (bucket.size === 0) {
            this.namespaces.delete(namespace);
            this.namespaceSweepAt.delete(namespace);
        } else {
            this.namespaceSweepAt.set(namespace, now);
        }
        return removed;
    }

    private evictOldestFromBucket(namespace: string, bucket: Map<string, RateLimitEntry>): boolean {
        const oldestKey = bucket.keys().next().value;
        if (oldestKey === undefined) return false;
        bucket.delete(oldestKey);
        this.totalEntries--;
        if (bucket.size === 0) {
            this.namespaces.delete(namespace);
            this.namespaceSweepAt.delete(namespace);
        }
        return true;
    }

    private evictForInsert(namespace: string, now: number): void {
        const bucket = this.namespaces.get(namespace);
        if (bucket && bucket.size >= this.maxEntriesPerNamespace) {
            const lastNamespaceSweep = this.namespaceSweepAt.get(namespace) ?? -Infinity;
            if (now < lastNamespaceSweep || now - lastNamespaceSweep >= this.sweepCooldownMs) {
                this.pruneNamespaceBucket(namespace, bucket, now);
            }

            const refreshedBucket = this.namespaces.get(namespace);
            while (refreshedBucket && refreshedBucket.size >= this.maxEntriesPerNamespace) {
                if (!this.evictOldestFromBucket(namespace, refreshedBucket)) break;
            }
        }

        if (this.totalEntries < this.maxEntries) {
            return;
        }

        if (now < this.lastSweepAt || now - this.lastSweepAt >= this.sweepCooldownMs) {
            this.pruneExpired(now);
        }

        // If total capacity is still full across namespaces, evict from the largest namespace
        // so high-cardinality traffic cannot starve smaller sensitive namespaces.
        while (this.totalEntries >= this.maxEntries) {
            let largestNamespace: string | null = null;
            let largestBucket: Map<string, RateLimitEntry> | null = null;

            for (const [candidateNamespace, candidateBucket] of this.namespaces.entries()) {
                if (!largestBucket || candidateBucket.size > largestBucket.size) {
                    largestNamespace = candidateNamespace;
                    largestBucket = candidateBucket;
                }
            }

            if (!largestNamespace || !largestBucket) break;
            if (!this.evictOldestFromBucket(largestNamespace, largestBucket)) break;
        }
    }
}

const defaultRateLimitStore = new InMemoryRateLimitStore(DEFAULT_MAX_RATE_LIMIT_ENTRIES);

// Clean up expired entries every 5 minutes without keeping the event loop alive.
// Cloudflare Workers disallow timers in module global scope; entries are still pruned lazily on check().
if (!isCloudflareWorkersRuntime()) {
    const cleanupTimer = setInterval(() => {
        defaultRateLimitStore.pruneExpired();
    }, RATE_LIMIT_CLEANUP_INTERVAL_MS);
    cleanupTimer.unref?.();
}

/**
 * Check if a request should be rate limited
 * @param identifier - Unique identifier (e.g., IP address, user ID)
 * @param config - Rate limit configuration
 */
export function checkRateLimit(
    identifier: string,
    config: RateLimitConfig
): RateLimitResult {
    return defaultRateLimitStore.check(identifier, config);
}

// Pre-configured rate limiters for common use cases
export const rateLimits = {
    // Auth endpoints: 5 requests per minute
    auth: { maxRequests: 5, windowMs: 60 * 1000 },
    
    // API endpoints: 30 requests per minute
    api: { maxRequests: 30, windowMs: 60 * 1000 },
    
    // Sensitive endpoints (payment, etc.): 10 requests per minute
    sensitive: { maxRequests: 10, windowMs: 60 * 1000 },
    
    // General: 100 requests per minute
    general: { maxRequests: 100, windowMs: 60 * 1000 },
};

/**
 * Create rate limit response
 */
export function rateLimitResponse(resetTime: number) {
    const retryAfter = Math.max(1, Math.ceil((resetTime - Date.now()) / 1000));
    return new Response(
        JSON.stringify({ 
            error: "Too many requests. Please try again later.",
            retryAfter,
        }),
        {
            status: 429,
            headers: {
                "Content-Type": "application/json",
                "Retry-After": String(retryAfter),
            },
        }
    );
}
