import { EventEmitter } from "node:events";
import { DEFAULT_TTL } from "../lib/constants.js";
import {
  CacheConfig,
  CacheInstance,
  CacheMetrics,
  SetFnOpts,
  GetOpts,
  TTLWindow,
} from "../types.js";
import { getRedisClient } from "./redis-client.js";
import { createMemoryStore } from "./stores/memory.js";
import { createRedisStore } from "./stores/redis.js";
import { parseWindow } from "../lib/utils.js";

/**
 * Create a new cache instance.
 * @param _prefix The cache prefix.
 * @param config The cache configuration.
 * @returns A new cache instance.
 */
export function createCache(
  _prefix = "",
  config: CacheConfig = {},
): CacheInstance {
  const {
    client,
    logger = console,
    loggingEnabled = true,
    enableMemoryCleanup = true,
    cleanupInterval = 60,
    enableL1 = false,
    l1Ttl = "1m",
    l1MaxKeys,
    touch: defaultTouch,
    serializer = JSON.stringify,
    deserializer = JSON.parse,
  } = config;

  const redis = client || getRedisClient();

  const parse = (v: TTLWindow) =>
    v === undefined ? 0 : typeof v === "number" ? v : parseWindow(v);
  const emitter = new EventEmitter();
  const pending: Record<string, Promise<any> | undefined> = {};

  // Initialize Stores
  const l1 = createMemoryStore({
    enableMemoryCleanup,
    cleanupInterval,
    maxKeys: l1MaxKeys,
    onLog: (msg) => log(msg),
    onExpired: (key) => emitter.emit("expired", key.replace(_prefix, "")),
  });

  const l2 = redis ? createRedisStore(redis) : null;

  // Metrics counters
  const metrics: CacheMetrics = {
    hits: 0,
    misses: 0,
    sets: 0,
    deletes: 0,
    keyCount: 0,
    hitRate: 0,
  };

  const log = (msg: string) => loggingEnabled && logger.info?.(msg);
  const errorLog = (err: any) => loggingEnabled && logger.error?.(err);

  const cache = Object.assign(emitter, {
    get: async <T>(key: string, opts?: GetOpts): Promise<T | null> => {
      const fullKey = `${_prefix}${key}`;

      try {
        let cachedContent: string | null = null;

        // 1. Try L1
        cachedContent = await l1.get(fullKey);
        if (cachedContent) {
          log(`Cache hit (L1): ${fullKey}`);
        }

        // 2. Try L2 if L1 missed
        if (!cachedContent && l2) {
          cachedContent = await l2.get(fullKey);

          if (cachedContent) {
            log(`Cache hit (L2): ${fullKey}`);
            if (enableL1) {
              const ttl = await l2.ttl(fullKey);
              const finalL1Ttl =
                ttl > 0 ? Math.min(ttl, parse(l1Ttl)) : parse(l1Ttl);
              await l1.set(fullKey, cachedContent, finalL1Ttl);
            }
          }
        }

        if (cachedContent) {
          metrics.hits++;

          // Sliding expiration (touch)
          const touch = opts?.touch ?? defaultTouch;
          if (touch) {
            const extendBy =
              touch === true ? await cache.ttl(key) : parseWindow(touch);
            if (extendBy && extendBy > 0) {
              if (l2) await l2.expire(fullKey, extendBy);
              if (await l1.has(fullKey)) await l1.expire(fullKey, extendBy);
            }
          }

          const value = deserializer(cachedContent);

          // Unwrap SWR data
          if (
            value &&
            typeof value === "object" &&
            "v" in value &&
            "s" in value
          ) {
            emitter.emit("hit", key, value.v);
            return value.v;
          }

          emitter.emit("hit", key, value);
          return value;
        }

        metrics.misses++;
        log(`Cache miss: ${fullKey}`);
        emitter.emit("miss", key);
        return null;
      } catch (err) {
        errorLog(err);
        emitter.emit("error", err);
        return null;
      }
    },

    pop: async <T>(key: string) => {
      const value = await cache.get(key);
      if (!value) return null;
      await cache.del(key);
      return value as T;
    },

    setnx: async <T>(
      key: string,
      value: T,
      opts?: SetFnOpts,
    ): Promise<boolean> => {
      const fullKey = `${_prefix}${key}`;
      const ttl = opts?.ttl ? parseWindow(opts.ttl) : DEFAULT_TTL;
      const tags = opts?.tags ?? [];
      const content = serializer(value);

      try {
        // Try L2 first (native SETNX)
        if (l2?.setnx) {
          const ok = await l2.setnx(fullKey, content, ttl);
          if (!ok) return false;
          if (tags.length > 0) {
            const fullTags = tags.map((t) => `${_prefix}_tag:${t}`);
            await l2.addTags(fullKey, fullTags, ttl);
          }
        } else if (l2) {
          // L2 without native setnx support — check-then-set
          const exists = await l2.has(fullKey);
          if (exists) return false;
          await l2.set(fullKey, content, ttl);
          if (tags.length > 0) {
            const fullTags = tags.map((t) => `${_prefix}_tag:${t}`);
            await l2.addTags(fullKey, fullTags, ttl);
          }
        }

        // Fall back to check-then-set for L1
        if (!l2 || enableL1) {
          const exists = await l1.has(fullKey);
          if (exists) return false;
          const l1TtlVal = !l2 ? ttl : parse(l1Ttl);
          await l1.set(fullKey, content, l1TtlVal);
          if (tags.length > 0) {
            const fullTags = tags.map((t) => `${_prefix}_tag:${t}`);
            await l1.addTags(fullKey, fullTags, l1TtlVal);
          }
        }

        metrics.sets++;
        metrics.keyCount++;
        log(`Cache setnx: ${fullKey}`);
        emitter.emit("set", key, value, ttl);
        return true;
      } catch (err) {
        errorLog(err);
        emitter.emit("error", err);
        return false;
      }
    },

    cas: async <T>(
      key: string,
      expectedValue: T,
      newValue: T,
      opts?: SetFnOpts,
    ): Promise<boolean> => {
      try {
        const current = await cache.get<T>(key);
        if (current === null) return false;
        if (JSON.stringify(current) !== JSON.stringify(expectedValue))
          return false;
        await cache.set(key, newValue, opts);
        return true;
      } catch (err) {
        errorLog(err);
        emitter.emit("error", err);
        return false;
      }
    },

    set: async <T>(key: string, value: T, opts?: SetFnOpts) => {
      const fullKey = `${_prefix}${key}`;
      const ttl = opts?.ttl ? parseWindow(opts.ttl) : DEFAULT_TTL;
      const staleTtlLocal = opts?.staleTtl ? parseWindow(opts.staleTtl) : 0;
      const tags = opts?.tags ?? [];

      const hardTtl = ttl + staleTtlLocal;
      const staleAt = Date.now() + ttl * 1000;

      const dataToStore = staleTtlLocal > 0 ? { v: value, s: staleAt } : value;
      const content = serializer(dataToStore);

      try {
        if (l2) {
          await l2.set(fullKey, content, hardTtl);
          if (tags.length > 0) {
            const fullTags = tags.map((t) => `${_prefix}_tag:${t}`);
            await l2.addTags(fullKey, fullTags, hardTtl);
          }
        }

        if (!l2 || enableL1) {
          const finalL1Ttl = !l2 ? hardTtl : parse(l1Ttl);
          await l1.set(fullKey, content, finalL1Ttl);
          if (tags.length > 0) {
            const fullTags = tags.map((t) => `${_prefix}_tag:${t}`);
            await l1.addTags(fullKey, fullTags, finalL1Ttl);
          }
        }

        metrics.sets++;
        metrics.keyCount++;
        log(
          `Cache set: ${fullKey} (TTL: ${ttl}s${staleTtlLocal > 0 ? `, SWR: ${staleTtlLocal}s` : ""})`,
        );
        emitter.emit("set", key, value, ttl);
      } catch (err) {
        errorLog(err);
        emitter.emit("error", err);
      }
    },

    del: async (key: string) => {
      const fullKey = `${_prefix}${key}`;
      try {
        if (l2) await l2.del(fullKey);
        await l1.del(fullKey);

        metrics.deletes++;
        metrics.keyCount = Math.max(0, metrics.keyCount - 1);
        log(`Cache deleted: ${fullKey}`);
        emitter.emit("del", key);
      } catch (err) {
        errorLog(err);
        emitter.emit("error", err);
      }
    },

    mget: async <T>(keys: string[]): Promise<(T | null)[]> => {
      const results: (T | null)[] = new Array(keys.length).fill(null);
      const missingIndices: number[] = [];
      const missingKeys: string[] = [];

      try {
        // 1. Check L1 for all keys
        for (let i = 0; i < keys.length; i++) {
          const fullKey = `${_prefix}${keys[i]}`;
          const content = await l1.get(fullKey);
          if (content) {
            results[i] = deserializer(content);
            metrics.hits++;
            emitter.emit("hit", keys[i], results[i]);
          } else {
            missingIndices.push(i);
            missingKeys.push(fullKey);
          }
        }

        if (missingKeys.length === 0) return results;

        // 2. Check L2 for missing keys
        if (l2) {
          const l2Values = await l2.mget(missingKeys);
          for (let i = 0; i < l2Values.length; i++) {
            const originalIndex = missingIndices[i];
            const content = l2Values[i];

            if (content) {
              results[originalIndex] = deserializer(content);
              metrics.hits++;
              emitter.emit("hit", keys[originalIndex], results[originalIndex]);

              if (enableL1) {
                await l1.set(missingKeys[i], content, parse(l1Ttl));
              }
            } else {
              metrics.misses++;
              emitter.emit("miss", keys[originalIndex]);
            }
          }
        } else {
          for (let i = 0; i < missingIndices.length; i++) {
            metrics.misses++;
            emitter.emit("miss", keys[missingIndices[i]]);
          }
        }
      } catch (err) {
        errorLog(err);
        emitter.emit("error", err);
      }

      return results;
    },

    mset: async <T>(entries: Record<string, T>, opts?: SetFnOpts) => {
      const ttl = opts?.ttl ? parseWindow(opts.ttl) : DEFAULT_TTL;
      const tags = opts?.tags ?? [];
      const redisEntries: Record<string, string> = {};
      const memEntries: Record<string, string> = {};

      try {
        for (const [key, value] of Object.entries(entries)) {
          const fullKey = `${_prefix}${key}`;
          const content = serializer(value);
          if (l2) redisEntries[fullKey] = content;
          if (!l2 || enableL1) memEntries[fullKey] = content;

          metrics.sets++;
          emitter.emit("set", key, value, ttl);
        }

        if (l2) {
          await l2.mset(redisEntries, ttl);
          if (tags.length > 0) {
            const fullTags = tags.map((t) => `${_prefix}_tag:${t}`);
            for (const fullKey of Object.keys(redisEntries)) {
              await l2.addTags(fullKey, fullTags, ttl);
            }
          }
        }

        if (Object.keys(memEntries).length > 0) {
          const l1TtlVal = !l2 ? ttl : parse(l1Ttl);
          await l1.mset(memEntries, l1TtlVal);
          if (tags.length > 0) {
            const fullTags = tags.map((t) => `${_prefix}_tag:${t}`);
            for (const fullKey of Object.keys(memEntries)) {
              await l1.addTags(fullKey, fullTags, l1TtlVal);
            }
          }
        }

        log(`Cache mset: ${Object.keys(entries).length} keys`);
      } catch (err) {
        errorLog(err);
        emitter.emit("error", err);
      }
    },

    mdel: async (keys: string[]) => {
      const fullKeys = keys.map((k) => `${_prefix}${k}`);
      try {
        if (l2) await l2.mdel(fullKeys);
        await l1.mdel(fullKeys);

        keys.forEach((key) => {
          metrics.deletes++;
          emitter.emit("del", key);
        });
        metrics.keyCount = Math.max(0, metrics.keyCount - keys.length);
        log(`Cache mdel: ${keys.length} keys`);
      } catch (err) {
        errorLog(err);
        emitter.emit("error", err);
      }
    },

    clear: async (pattern: string) => {
      const fullPattern = `${_prefix}${pattern}`;
      try {
        if (l2) await l2.clear(fullPattern);
        await l1.clear(fullPattern);

        metrics.keyCount = 0;
        log(`Cache clear: ${fullPattern}`);
        emitter.emit("clear", pattern);
      } catch (err) {
        errorLog(err);
        emitter.emit("error", err);
      }
    },

    invalidate: async (tag: string) => {
      const fullTag = `${_prefix}_tag:${tag}`;
      try {
        let allKeys: string[] = [];

        if (l2) {
          const keys = await l2.getKeysByTag(fullTag);
          allKeys = [...keys];
        }

        const l1Keys = await l1.getKeysByTag(fullTag);
        allKeys = [...new Set([...allKeys, ...l1Keys])];

        if (allKeys.length > 0) {
          if (l2) await l2.mdel(allKeys);
          await l1.mdel(allKeys);

          allKeys.forEach((k) => {
            const key = k.replace(_prefix, "");
            metrics.deletes++;
            emitter.emit("del", key);
          });
          metrics.keyCount = Math.max(0, metrics.keyCount - allKeys.length);
        }

        if (l2) await l2.delTag(fullTag);
        await l1.delTag(fullTag);

        log(`Cache invalidated by tag: ${tag} (${allKeys.length} keys)`);
      } catch (err) {
        errorLog(err);
        emitter.emit("error", err);
      }
    },

    keys: async (pattern: string): Promise<string[]> => {
      const fullPattern = `${_prefix}${pattern}`;
      let results = new Set<string>();

      try {
        const l1Keys = await l1.keys(fullPattern);
        for (const k of l1Keys) results.add(k.replace(_prefix, ""));

        if (l2) {
          const l2Keys = await l2.keys(fullPattern);
          for (const k of l2Keys) results.add(k.replace(_prefix, ""));
        }
      } catch (err) {
        errorLog(err);
        emitter.emit("error", err);
      }

      return [...results];
    },

    entries: async <T>(pattern: string): Promise<Record<string, T>> => {
      const fullPattern = `${_prefix}${pattern}`;
      const result: Record<string, T> = {};

      try {
        // Prefer L2 for freshness, fall back to L1
        if (l2) {
          const entries = await l2.entries(fullPattern);
          for (const [k, v] of Object.entries(entries)) {
            if (v !== null) {
              result[k.replace(_prefix, "")] = deserializer(v) as T;
            }
          }
        } else {
          const entries = await l1.entries(fullPattern);
          for (const [k, v] of Object.entries(entries)) {
            if (v !== null) {
              result[k.replace(_prefix, "")] = deserializer(v) as T;
            }
          }
        }
      } catch (err) {
        errorLog(err);
        emitter.emit("error", err);
      }

      return result;
    },

    has: async (key: string): Promise<boolean> => {
      const fullKey = `${_prefix}${key}`;
      return (await l1.has(fullKey)) || (l2 ? await l2.has(fullKey) : false);
    },

    ttl: async (key: string): Promise<number> => {
      const fullKey = `${_prefix}${key}`;
      if (l2) return await l2.ttl(fullKey);
      return await l1.ttl(fullKey);
    },

    expire: async (key: string, ttl: TTLWindow): Promise<boolean> => {
      const fullKey = `${_prefix}${key}`;
      let success = false;
      const parsedTTL = parseWindow(ttl);
      if (l2) success = await l2.expire(fullKey, parsedTTL);
      if (await l1.has(fullKey))
        success = (await l1.expire(fullKey, parsedTTL)) || success;
      return success;
    },

    remember: async <T>(
      key: string,
      fn: () => Promise<T>,
      opts?: SetFnOpts,
    ): Promise<T> => {
      const fullKey = `${_prefix}${key}`;
      const staleTtlLocal = opts?.staleTtl ? parseWindow(opts.staleTtl) : 0;

      // 1. Try to get raw wrapper
      let content = await l1.get(fullKey);
      if (!content && l2) {
        content = await l2.get(fullKey);

        if (enableL1 && content) {
          const ttl = await l2.ttl(fullKey);
          const finalL1Ttl =
            ttl > 0 ? Math.min(ttl, parse(l1Ttl)) : parse(l1Ttl);
          await l1.set(fullKey, content, finalL1Ttl);
        }
      }

      if (content) {
        const cached = deserializer(content);
        const isWrapped =
          cached &&
          typeof cached === "object" &&
          "v" in cached &&
          "s" in cached;
        const value = isWrapped ? cached.v : cached;
        const staleAt = isWrapped ? cached.s : 0;

        if (staleTtlLocal > 0 && isWrapped && Date.now() > staleAt) {
          log(`SWR Triggered: ${fullKey}`);
          emitter.emit("swr", key);

          if (!pending[fullKey]) {
            pending[fullKey] = (async () => {
              try {
                const fresh = await fn();
                await cache.set(key, fresh, opts);
                return fresh;
              } finally {
                delete pending[fullKey];
              }
            })();
          }
          return value as T;
        }
        return value as T;
      }

      // 2. Total miss - check for a pending request from a stampede
      if (pending[fullKey]) {
        log(`Stampede protection: waiting for ${fullKey}`);
        return pending[fullKey];
      }

      // 3. Start fresh fetch
      pending[fullKey] = (async () => {
        try {
          const fresh = await fn();
          await cache.set(key, fresh, opts);
          return fresh;
        } finally {
          delete pending[fullKey];
        }
      })();

      return pending[fullKey];
    },

    namespace: (ns: string) =>
      createCache(`${_prefix}${ns}:`, { ...config, client: redis }),

    metrics: {
      get: () => ({
        ...metrics,
        hitRate:
          metrics.hits + metrics.misses > 0
            ? Math.round(
                (metrics.hits / (metrics.hits + metrics.misses)) * 100,
              ) / 100
            : 0,
      }),
      reset: () => {
        metrics.hits = 0;
        metrics.misses = 0;
        metrics.sets = 0;
        metrics.deletes = 0;
        metrics.keyCount = 0;
        metrics.hitRate = 0;
      },
    },

    destroy: async () => {
      await l1.destroy?.();
      await l2?.destroy?.();
      emitter.removeAllListeners();
      log("Cache destroyed");
    },
  }) as CacheInstance;

  return cache;
}
