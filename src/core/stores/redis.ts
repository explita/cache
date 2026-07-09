import type { Redis } from "ioredis";
import { CacheStore } from "../../types.js";

/** Shared SCAN helper for pattern-based key lookup. */
async function scanKeys(client: any, pattern: string): Promise<string[]> {
  const matched: string[] = [];
  let cursor = "0";
  do {
    const [nextCursor, keys] = await client.scan(
      cursor,
      "MATCH",
      pattern,
      "COUNT",
      100,
    );
    matched.push(...keys);
    cursor = nextCursor;
  } while (cursor !== "0");
  return matched;
}

/**
 * Redis storage implementation for Cache.
 * Wraps an ioredis client.
 */
export function createRedisStore(client: Redis): CacheStore {
  return {
    async get(key: string): Promise<string | null> {
      return await client.get(key);
    },

    async mget(keys: string[]): Promise<(string | null)[]> {
      if (keys.length === 0) return [];
      return await client.mget(...keys);
    },

    async set(key: string, value: string, ttl: number): Promise<void> {
      await client.set(key, value, "EX", ttl);
    },

    async mset(entries: Record<string, string>, ttl: number): Promise<void> {
      const keys = Object.keys(entries);
      if (keys.length === 0) return;

      const pipeline = client.pipeline();
      for (const [key, value] of Object.entries(entries)) {
        pipeline.set(key, value, "EX", ttl);
      }
      await pipeline.exec();
    },

    async del(key: string): Promise<void> {
      await client.del(key);
    },

    async mdel(keys: string[]): Promise<void> {
      if (keys.length === 0) return;
      await client.del(...keys);
    },

    async has(key: string): Promise<boolean> {
      const exists = await client.exists(key);
      return exists === 1;
    },

    async ttl(key: string): Promise<number> {
      return await client.ttl(key);
    },

    async expire(key: string, ttl: number): Promise<boolean> {
      const result = await client.expire(key, ttl);
      return result === 1;
    },

    async clear(pattern: string): Promise<void> {
      const matched = await scanKeys(client, pattern);
      if (matched.length > 0) {
        await client.del(...matched);
      }
    },

    async keys(pattern: string): Promise<string[]> {
      return await scanKeys(client, pattern);
    },

    async entries(pattern: string): Promise<Record<string, string | null>> {
      const matched = await scanKeys(client, pattern);
      if (matched.length === 0) return {};
      const values = await client.mget(...matched);
      const result: Record<string, string | null> = {};
      for (let i = 0; i < matched.length; i++) {
        result[matched[i]] = values[i];
      }
      return result;
    },

    async setnx(key: string, value: string, ttl: number): Promise<boolean> {
      const result = await client.set(key, value, "EX", ttl, "NX");
      return result === "OK";
    },

    async addTags(key: string, tags: string[], ttl: number): Promise<void> {
      if (tags.length === 0) return;
      const pipeline = client.pipeline();
      for (const tag of tags) {
        pipeline.sadd(tag, key);
        pipeline.expire(tag, ttl);
      }
      await pipeline.exec();
    },

    async getKeysByTag(tag: string): Promise<string[]> {
      return await client.smembers(tag);
    },

    async delTag(tag: string): Promise<void> {
      await client.del(tag);
    },
  };
}
