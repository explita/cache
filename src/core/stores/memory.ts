import { parseWindowMs } from "../../lib/utils.js";
import { CacheStore, TTLWindow } from "../../types.js";

export type MemoryStoreConfig = {
  enableMemoryCleanup?: boolean;
  cleanupInterval?: TTLWindow;
  maxKeys?: number;
  onExpired?: (key: string) => void;
  onLog?: (msg: string) => void;
};

/**
 * In-memory storage implementation for Cache.
 */
export function createMemoryStore(config: MemoryStoreConfig = {}): CacheStore {
  const {
    enableMemoryCleanup = true,
    cleanupInterval: cleanupIntervalMs = "1m",
    maxKeys,
    onExpired,
    onLog,
  } = config;

  const store: Record<
    string,
    { value: string; expiresAt: number } | undefined
  > = {};
  const tagsMap: Record<string, Set<string> | undefined> = {};
  /** Tracks access order for LRU eviction (Map preserves insertion order). */
  const accessOrder = new Map<string, true>();
  let cleanupInterval: NodeJS.Timeout | null = null;
  const parsedInterval = parseWindowMs(cleanupIntervalMs);

  /** Evict the least recently used key if over maxKeys. */
  const evictIfNeeded = () => {
    if (!maxKeys) return;
    while (Object.keys(store).length >= maxKeys) {
      const oldest = accessOrder.keys().next().value;
      if (!oldest) break;
      accessOrder.delete(oldest);
      delete store[oldest];
      onLog?.(`Memory cache LRU evicted: ${oldest}`);
    }
  };

  /** Record a key access to update LRU order. */
  const recordAccess = (key: string) => {
    accessOrder.delete(key);
    accessOrder.set(key, true);
  };

  if (enableMemoryCleanup && parsedInterval > 0) {
    cleanupInterval = setInterval(() => {
      const now = Date.now();
      for (const key in store) {
        const entry = store[key];
        if (entry && entry.expiresAt <= now) {
          delete store[key];
          accessOrder.delete(key);
          onLog?.(`Memory cache expired: ${key}`);
          onExpired?.(key);
        }
      }
    }, parsedInterval);
  }

  return {
    async get(key: string): Promise<string | null> {
      const entry = store[key];
      if (entry && Date.now() <= entry.expiresAt) {
        recordAccess(key);
        return entry.value;
      }
      if (entry) {
        delete store[key];
        accessOrder.delete(key);
        onExpired?.(key);
      }
      return null;
    },

    async mget(keys: string[]): Promise<(string | null)[]> {
      const results: (string | null)[] = [];
      for (const key of keys) {
        results.push(await this.get(key));
      }
      return results;
    },

    async set(key: string, value: string, ttl: number): Promise<void> {
      store[key] = {
        value,
        expiresAt: Date.now() + ttl * 1000,
      };
      recordAccess(key);
      evictIfNeeded();
    },

    async mset(entries: Record<string, string>, ttl: number): Promise<void> {
      const now = Date.now();
      for (const [key, value] of Object.entries(entries)) {
        store[key] = {
          value,
          expiresAt: now + ttl * 1000,
        };
        recordAccess(key);
      }
      evictIfNeeded();
    },

    async del(key: string): Promise<void> {
      delete store[key];
      accessOrder.delete(key);
    },

    async mdel(keys: string[]): Promise<void> {
      keys.forEach((k) => {
        delete store[k];
        accessOrder.delete(k);
      });
    },

    async has(key: string): Promise<boolean> {
      const entry = store[key];
      return !!(entry && Date.now() <= entry.expiresAt);
    },

    async ttl(key: string): Promise<number> {
      const entry = store[key];
      if (!entry || Date.now() > entry.expiresAt) return -2;
      return Math.max(0, Math.ceil((entry.expiresAt - Date.now()) / 1000));
    },

    async expire(key: string, ttl: number): Promise<boolean> {
      const entry = store[key];
      if (!entry) return false;
      entry.expiresAt = Date.now() + ttl * 1000;
      return true;
    },

    async clear(pattern: string): Promise<void> {
      const regexPattern = pattern.replace(/\*/g, ".*").replace(/\?/g, ".");
      const regex = new RegExp(`^${regexPattern}$`);
      for (const key in store) {
        if (regex.test(key)) {
          delete store[key];
          accessOrder.delete(key);
        }
      }
    },

    async addTags(key: string, tags: string[]): Promise<void> {
      for (const tag of tags) {
        if (!tagsMap[tag]) tagsMap[tag] = new Set();
        tagsMap[tag].add(key);
      }
    },

    async getKeysByTag(tag: string): Promise<string[]> {
      return Array.from(tagsMap[tag] || []);
    },

    async delTag(tag: string): Promise<void> {
      delete tagsMap[tag];
    },

    async keys(pattern: string): Promise<string[]> {
      const regexPattern = pattern.replace(/\*/g, ".*").replace(/\?/g, ".");
      const regex = new RegExp(`^${regexPattern}$`);
      return Object.keys(store).filter((key) => regex.test(key));
    },

    async entries(pattern: string): Promise<Record<string, string | null>> {
      const regexPattern = pattern.replace(/\*/g, ".*").replace(/\?/g, ".");
      const regex = new RegExp(`^${regexPattern}$`);
      const result: Record<string, string | null> = {};
      for (const key in store) {
        if (regex.test(key)) {
          result[key] = await this.get(key);
        }
      }
      return result;
    },

    async setnx(key: string, value: string, ttl: number): Promise<boolean> {
      const exists = await this.has(key);
      if (exists) return false;
      await this.set(key, value, ttl);
      return true;
    },

    async destroy(): Promise<void> {
      if (cleanupInterval) {
        clearInterval(cleanupInterval);
        cleanupInterval = null;
      }
      for (const key in store) delete store[key];
      accessOrder.clear();
      for (const tag in tagsMap) delete tagsMap[tag];
    },
  };
}
