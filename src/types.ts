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
   * @returns The cached value.
   */
  get: <T>(key: string) => Promise<T | null>;

  /**
   * Get a value from the cache and delete it.
   * @param key The cache key.
   * @returns The cached value.
   */
  getAndDelete: <T>(key: string) => Promise<T | null>;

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
   * @param ttl The time-to-live in seconds.
   * @returns True if the time-to-live was set, false otherwise.
   */
  expire: (key: string, ttl: number) => Promise<boolean>;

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
   * Get the cache metrics.
   * @returns The cache metrics.
   */
  getMetrics: () => CacheMetrics;

  /**
   * Reset the cache metrics.
   */
  resetMetrics: () => void;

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
   * Time-to-live in seconds.
   */
  ttl?: number;
  /**
   * Stale-While-Revalidate period in seconds.
   * If the data is stale but within this window, it will be returned
   * and a background refresh will be triggered.
   */
  swr?: number;
  /**
   * Tags associated with the cache key, used for tag-based invalidation.
   */
  tags?: string[];
};

export type CacheLogger = {
  info?: (msg: string) => void;
  error?: (err: any) => void;
};

export type CacheConfig = {
  /**
   * Redis client instance.
   * If not provided, a new client will be created.
   */
  client?: any;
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
   * Cleanup interval in milliseconds.
   * @default 60_000
   */
  cleanupIntervalMs?: number;
  /**
   * Enable memory cache even when using Redis (Hybrid)
   * @default false
   */
  enableL1?: boolean;
  /**
   * TTL for L1 cache (shorter than L2)
   * @default 60
   */
  l1TtlSeconds?: number;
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
};

/**
 * Base store interface for cache implementations.
 * Handles raw string operations.
 */
export type CacheStore = {
  get(key: string): Promise<string | null>;
  mget(keys: string[]): Promise<(string | null)[]>;
  set(key: string, value: string, ttl: number): Promise<void>;
  mset(entries: Record<string, string>, ttl: number): Promise<void>;
  del(key: string): Promise<void>;
  mdel(keys: string[]): Promise<void>;
  has(key: string): Promise<boolean>;
  ttl(key: string): Promise<number>;
  expire(key: string, ttl: number): Promise<boolean>;
  clear(pattern: string): Promise<void>;
  addTags(key: string, tags: string[], ttl: number): Promise<void>;
  getKeysByTag(tag: string): Promise<string[]>;
  delTag(tag: string): Promise<void>;
  destroy?(): Promise<void>;
};
