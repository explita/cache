export { createCache } from "./core/cache.js";
export { createMemoryStore } from "./core/stores/memory.js";
export { createRedisStore } from "./core/stores/redis.js";
export type {
  CacheInstance,
  CacheConfig,
  CacheMetrics,
  CacheLogger,
  CacheStore,
  SetFnOpts,
  GetOpts,
  CacheEvents,
  TTLWindow,
} from "./types.js";
