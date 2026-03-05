import Redis from "ioredis";
import { env } from "@/config/env";

let redisClient: Redis | null = null;

export function getRedis(): Redis | null {
  if (redisClient) return redisClient;
  try {
    redisClient = new Redis({
      host:     env.REDIS_HOST,
      port:     env.REDIS_PORT,
      db:       env.REDIS_DATABASE_INDEX,
      maxRetriesPerRequest: 3,
      lazyConnect: true,
    });
    redisClient.on("error", (err) => {
      console.warn("Redis error (non-fatal, falling back to cron):", err.message);
      redisClient = null;
    });
    console.log("✅ Redis connected");
    return redisClient;
  } catch {
    console.warn("⚠️  Redis unavailable — using cron fallback");
    return null;
  }
}
