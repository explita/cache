import { CacheStore } from "../../types.js";

export type MemoryStoreConfig = {
  enableMemoryCleanup?: boolean;
  cleanupIntervalMs?: number;
  onExpired?: (key: string) => void;
  onLog?: (msg: string) => void;
};

/**
 * In-memory storage implementation for Cache.
 */
export function createMemoryStore(config: MemoryStoreConfig = {}): CacheStore {
  const {
    enableMemoryCleanup = true,
    cleanupIntervalMs = 60_000,
    onExpired,
    onLog,
  } = config;

  const store: Record<
    string,
    { value: string; expiresAt: number } | undefined
  > = {};
  const tagsMap: Record<string, Set<string> | undefined> = {};
  let cleanupInterval: NodeJS.Timeout | null = null;

  if (enableMemoryCleanup && cleanupIntervalMs > 0) {
    cleanupInterval = setInterval(() => {
      const now = Date.now();
      for (const key in store) {
        const entry = store[key];
        if (entry && entry.expiresAt <= now) {
          delete store[key];
          onLog?.(`Memory cache expired: ${key}`);
          onExpired?.(key);
        }
      }
    }, cleanupIntervalMs);
  }

  return {
    async get(key: string): Promise<string | null> {
      const entry = store[key];
      if (entry && Date.now() <= entry.expiresAt) return entry.value;
      if (entry) {
        delete store[key];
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
    },

    async mset(entries: Record<string, string>, ttl: number): Promise<void> {
      const now = Date.now();
      for (const [key, value] of Object.entries(entries)) {
        store[key] = {
          value,
          expiresAt: now + ttl * 1000,
        };
      }
    },

    async del(key: string): Promise<void> {
      delete store[key];
    },

    async mdel(keys: string[]): Promise<void> {
      keys.forEach((k) => delete store[k]);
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
        if (regex.test(key)) delete store[key];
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

    async destroy(): Promise<void> {
      if (cleanupInterval) {
        clearInterval(cleanupInterval);
        cleanupInterval = null;
      }
      for (const key in store) delete store[key];
      for (const tag in tagsMap) delete tagsMap[tag];
    },
  };
}
