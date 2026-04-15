import { createRequire } from "module";
import type { RedisOptions, Redis } from "ioredis";

const require = createRequire(import.meta.url);

let defaultRedisClient: Redis | null = null;

export function getRedisClient() {
  if (!process.env.REDIS_HOST || !process.env.REDIS_PORT) {
    return null;
  }

  if (!defaultRedisClient) {
    try {
      const { Redis: RedisConstructor } = require("ioredis");

      const redisOptions: RedisOptions = {
        host: process.env.REDIS_HOST,
        port: Number(process.env.REDIS_PORT),
        password: process.env.REDIS_PASSWORD,
        maxRetriesPerRequest: null,
      };

      defaultRedisClient = new RedisConstructor(redisOptions);
    } catch (e) {
      return null;
    }
  }

  return defaultRedisClient;
}
