import type { Redis } from "ioredis";

/**
 * A time window that can be expressed either as:
 * - A number (in seconds, e.g. `300` for 5 minutes)
 * - A human-readable string (e.g. `"5m"`, `"1h"`, `"2d"`, `"1w"`, `"3M"`)
 *
 * Supported units: `s` (seconds), `m` (minutes), `h` (hours), `d` (days), `w` (weeks), `M` (months/30d).
 */
export type TTLWindow =
  | `${number}${"s" | "m" | "h" | "d" | "w" | "M"}`
  | number;

/**
 * Event map for CacheInstance.
 */
export interface CacheEvents {
  /** Emitted when a key is found in the cache. */
  hit: (key: string, value: any) => void;
  /** Emitted when a key is not found in the cache. */
  miss: (key: string) => void;
  /** Emitted when a key is set in the cache. */
  set: (key: string, value: any, ttl: number) => void;
  /** Emitted when a key is deleted from the cache. */
  del: (key: string) => void;
  /** Emitted when all keys matching a pattern are deleted. */
  clear: (pattern: string) => void;
  /** Emitted when Stale-While-Revalidate is triggered. */
  swr: (key: string) => void;
  /** Emitted when a key expires in L1. */
  expired: (key: string) => void;
  /** Emitted when an error occurs in the cache operations. */
  error: (err: any) => void;
}

/**
 * Cache instance.
 */
export type CacheInstance = {
  /**
   * Get a value from the cache.
   * @param key The cache key.
   * @param opts Options including sliding expiration (`touch`).
   * @returns The cached value.
   */
  get: <T>(key: string, opts?: GetOpts) => Promise<T | null>;

  /**
   * Get a value from the cache and delete it.
   * @param key The cache key.
   * @returns The cached value.
   */
  pop: <T>(key: string) => Promise<T | null>;

  /**
   * Set a value only if the key does not already exist.
   * @param key The cache key.
   * @param value The value to cache.
   * @param opts The options.
   * @returns True if the value was set, false if the key already exists.
   */
  setnx: <T>(key: string, value: T, opts?: SetFnOpts) => Promise<boolean>;

  /**
   * Compare-and-swap: atomically update a value if it matches the expected value.
   * @param key The cache key.
   * @param expectedValue The expected current value.
   * @param newValue The new value to set.
   * @param opts The options.
   * @returns True if the swap succeeded, false if the expected value didn't match.
   */
  cas: <T>(
    key: string,
    expectedValue: T,
    newValue: T,
    opts?: SetFnOpts,
  ) => Promise<boolean>;

  /**
   * Set a value in the cache.
   * @param key The cache key.
   * @param value The value to cache.
   * @param ttl The time-to-live in seconds.
   */
  set: <T>(key: string, value: T, opt?: SetFnOpts) => Promise<void>;

  /**
   * Delete a key from the cache.
   * @param key The cache key.
   */
  del: (key: string) => Promise<void>;

  /**
   * Get multiple values from the cache.
   * @param keys The cache keys.
   * @returns The cached values.
   */
  mget: <T>(keys: string[]) => Promise<(T | null)[]>;

  /**
   * Set multiple values in the cache.
   * @param entries The entries to cache.
   * @param opts The options.
   */
  mset: <T>(entries: Record<string, T>, opts?: SetFnOpts) => Promise<void>;

  /**
   * Delete multiple keys from the cache.
   * @param keys The cache keys.
   */
  mdel: (keys: string[]) => Promise<void>;

  /**
   * Delete keys matching a pattern.
   * @param pattern The pattern (e.g. 'user:*').
   */
  clear: (pattern: string) => Promise<void>;

  /**
   * Invalidate all keys associated with a specific tag.
   * @param tag The tag name.
   */
  invalidate: (tag: string) => Promise<void>;

  /**
   * List keys matching a glob pattern.
   * @param pattern The glob pattern (e.g. `"user:*"`).
   * @returns An array of matching keys (without prefix).
   */
  keys: (pattern: string) => Promise<string[]>;

  /**
   * Get all entries matching a glob pattern.
   * @param pattern The glob pattern (e.g. `"user:*"`).
   * @returns A record of matching key-value pairs (keys without prefix).
   */
  entries: <T>(pattern: string) => Promise<Record<string, T>>;

  /**
   * Check if a key exists in the cache.
   * @param key The cache key.
   * @returns True if the key exists, false otherwise.
   */
  has: (key: string) => Promise<boolean>;

  /**
   * Get the time-to-live of a key.
   * @param key The cache key.
   * @returns The time-to-live in seconds.
   */
  ttl: (key: string) => Promise<number>;

  /**
   * Set the time-to-live of a key.
   * @param key The cache key.
   * @param ttl The time-to-live. Accepts a number (in seconds) or a human-readable string (e.g. `"5m"`, `"1h"`).
   * @returns True if the time-to-live was set, false otherwise.
   */
  expire: (key: string, ttl: TTLWindow) => Promise<boolean>;

  /**
   * Get a value from the cache, or compute it using the provided function and store it.
   * @param key The cache key.
   * @param fn The function to compute the value.
   * @param ttl The time-to-live in seconds.
   * @returns The cached or computed value.
   */
  remember: <T>(
    key: string,
    fn: () => Promise<T>,
    opts?: SetFnOpts,
  ) => Promise<T>;

  /**
   * Create a new cache instance with a different namespace.
   * @param ns The namespace.
   * @returns A new cache instance.
   */
  namespace: (ns: string) => CacheInstance;

  /**
   * Cache metrics — hit rate, counts, etc.
   */
  metrics: {
    /** Snapshot of current metrics. */
    get: () => CacheMetrics;
    /** Reset all metrics counters to zero. */
    reset: () => void;
  };

  /**
   * Destroy the cache instance.
   * Clears any intervals and disconnects the redis client if managed internally.
   */
  destroy: () => Promise<void>;

  // Event methods
  on<K extends keyof CacheEvents>(
    event: K,
    listener: CacheEvents[K],
  ): CacheInstance;
  once<K extends keyof CacheEvents>(
    event: K,
    listener: CacheEvents[K],
  ): CacheInstance;
  off<K extends keyof CacheEvents>(
    event: K,
    listener: CacheEvents[K],
  ): CacheInstance;
  removeListener<K extends keyof CacheEvents>(
    event: K,
    listener: CacheEvents[K],
  ): CacheInstance;
  removeAllListeners(event?: keyof CacheEvents): CacheInstance;
};

export type SetFnOpts = {
  /**
   * Time-to-live. Accepts a number (in seconds) or a human-readable string (e.g. `"5m"`, `"1h"`).
   * @default 300 (5 minutes)
   */
  ttl?: TTLWindow;
  /**
   * Stale-While-Revalidate window. Accepts a number (in seconds) or a human-readable string (e.g. `"30s"`, `"5m"`).
   * If the data is stale but within this window, the stale value is returned
   * and a background refresh is triggered.
   */
  staleTtl?: TTLWindow;
  /**
   * Tags associated with the cache key, used for tag-based invalidation.
   */
  tags?: string[];
};

export type GetOpts = {
  /**
   * Sliding expiration — extends the TTL on read.
   * - `true`: extends by the key's original TTL
   * - A `TTLWindow` value (e.g. `"5m"`, `30`): extends by that duration
   */
  touch?: boolean | TTLWindow;
};

export type CacheLogger = {
  info?: (msg: string) => void;
  error?: (err: any) => void;
};

export type CacheConfig = {
  /**
   * Redis client instance.
   * If not provided, a new client will be created from env vars.
   */
  client?: Redis;
  /**
   * Logger instance.
   * If not provided, console will be used.
   */
  logger?: CacheLogger;
  /**
   * Enable logging.
   * @default true
   */
  loggingEnabled?: boolean;
  /**
   * Enable memory cleanup.
   * @default true
   */
  enableMemoryCleanup?: boolean;
  /**
   * Cleanup interval for expired entries. Accepts a number (in seconds) or a human-readable string (e.g. `"1m"`, `"5m"`).
   * @default 60 (1 minute)
   */
  cleanupInterval?: TTLWindow;
  /**
   * Enable memory cache even when using Redis (Hybrid)
   * @default false
   */
  enableL1?: boolean;
  /**
   * TTL for L1 cache (shorter than L2). Accepts a number (in seconds) or a human-readable string (e.g. `"30s"`, `"1m"`).
   * @default "1m"
   */
  l1Ttl?: TTLWindow;
  /**
   * Maximum number of keys in L1 (memory) cache.
   * When exceeded, the least recently used (LRU) keys are evicted.
   * @default undefined (no limit)
   */
  l1MaxKeys?: number;
  /**
   * Default sliding expiration for all keys.
   * When set, each `get` hit extends the key's TTL by this amount.
   * Can be overridden per-call via `get(key, { touch })`.
   */
  touch?: TTLWindow;
  /**
   * Custom serializer function.
   * @default JSON.stringify
   */
  serializer?: (value: any) => string;
  /**
   * Custom deserializer function.
   * @default JSON.parse
   */
  deserializer?: (value: string) => any;
};

export type CacheMetrics = {
  hits: number;
  misses: number;
  sets: number;
  deletes: number;
  /** Approximate number of keys currently in the cache. */
  keyCount: number;
  /** Cache hit rate (0–1), e.g. `0.95` for 95%. */
  hitRate: number;
};

/**
 * Base store interface for cache implementations.
 * Handles raw string operations.
 */
export type CacheStore = {
  get(key: string): Promise<string | null>;
  mget(keys: string[]): Promise<(string | null)[]>;
  set(key: string, value: string, ttl: TTLWindow): Promise<void>;
  mset(entries: Record<string, string>, ttl: TTLWindow): Promise<void>;
  del(key: string): Promise<void>;
  mdel(keys: string[]): Promise<void>;
  has(key: string): Promise<boolean>;
  ttl(key: string): Promise<number>;
  expire(key: string, ttl: TTLWindow): Promise<boolean>;
  clear(pattern: string): Promise<void>;
  keys(pattern: string): Promise<string[]>;
  entries(pattern: string): Promise<Record<string, string | null>>;
  setnx?(key: string, value: string, ttl: number): Promise<boolean>;
  addTags(key: string, tags: string[], ttl: TTLWindow): Promise<void>;
  getKeysByTag(tag: string): Promise<string[]>;
  delTag(tag: string): Promise<void>;
  destroy?(): Promise<void>;
};
