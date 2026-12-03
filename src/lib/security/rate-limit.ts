import {
    getClientIP,
    getClientIPFromHeaders,
    getClientThrottleKey,
    getClientThrottleKeyFromHeaders,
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
export const RATE_LIMIT_CLEANUP_INTERVAL_MS = 5 * 60 * 1000;
const DEFAULT_SWEEP_COOLDOWN_MS = 1_000;

export class InMemoryRateLimitStore {
    private readonly entries = new Map<string, RateLimitEntry>();
    private readonly maxEntries: number;
    private readonly sweepCooldownMs: number;
    private lastSweepAt = -Infinity;

    constructor(
        maxEntries: number = DEFAULT_MAX_RATE_LIMIT_ENTRIES,
        sweepCooldownMs: number = DEFAULT_SWEEP_COOLDOWN_MS
    ) {
        if (!Number.isSafeInteger(maxEntries) || maxEntries <= 0) {
            throw new RangeError('maxEntries must be a positive safe integer');
        }
        if (!Number.isFinite(sweepCooldownMs) || sweepCooldownMs < 0) {
            throw new RangeError('sweepCooldownMs must be a non-negative finite number');
        }

        this.maxEntries = maxEntries;
        this.sweepCooldownMs = sweepCooldownMs;
    }

    get size(): number {
        return this.entries.size;
    }

    get capacity(): number {
        return this.maxEntries;
    }

    clear(): void {
        this.entries.clear();
        this.lastSweepAt = -Infinity;
    }

    pruneExpired(now: number = Date.now()): number {
        let removed = 0;
        for (const [key, entry] of this.entries.entries()) {
            if (entry.resetTime <= now) {
                this.entries.delete(key);
                removed++;
            }
        }
        this.lastSweepAt = now;
        return removed;
    }

    check(
        identifier: string,
        config: RateLimitConfig,
        now: number = Date.now()
    ): RateLimitResult {
        const key = identifier;
        const entry = this.entries.get(key);

        // If no entry exists or window has expired, create new entry
        if (!entry || entry.resetTime <= now) {
            if (entry) {
                this.entries.delete(key);
            } else if (this.entries.size >= this.maxEntries) {
                this.evictForInsert(now);
            }

            const resetTime = now + config.windowMs;
            this.entries.set(key, {
                count: 1,
                resetTime,
            });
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

    private evictForInsert(now: number): void {
        if (now < this.lastSweepAt || now - this.lastSweepAt >= this.sweepCooldownMs) {
            this.pruneExpired(now);
        }

        while (this.entries.size >= this.maxEntries) {
            const oldestKey = this.entries.keys().next().value;
            if (oldestKey === undefined) break;
            this.entries.delete(oldestKey);
        }
    }
}

const defaultRateLimitStore = new InMemoryRateLimitStore(DEFAULT_MAX_RATE_LIMIT_ENTRIES);

// Clean up expired entries every 5 minutes without keeping the event loop alive
const cleanupTimer = setInterval(() => {
    defaultRateLimitStore.pruneExpired();
}, RATE_LIMIT_CLEANUP_INTERVAL_MS);
cleanupTimer.unref?.();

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
