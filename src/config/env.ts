import { z } from "zod";
import dotenv from "dotenv";

dotenv.config();

const envSchema = z.object({
  BOT_TOKEN:                z.string().min(10, "BOT_TOKEN is required"),
  BOT_WEBHOOK_URL:          z.string().url().optional().or(z.literal("")),
  MONGO_URI:                z.string().min(10, "MONGO_URI is required"),
  REDIS_HOST:               z.string().default("localhost"),
  REDIS_PORT:               z.coerce.number().default(6379),
  REDIS_DATABASE_INDEX:     z.coerce.number().default(0),
  TRACKER_ENABLED:          z.string().default("true"),
  CHECK_INTERVAL_MINUTES:   z.coerce.number().default(5),
  NODE_ENV:                 z.enum(["development", "production", "local"]).default("production"),
  PORT:                     z.coerce.number().default(3000),
});

const parsed = envSchema.safeParse(process.env);

if (!parsed.success) {
  console.error("❌ Invalid environment variables:");
  console.error(parsed.error.flatten().fieldErrors);
  process.exit(1);
}

export const env = parsed.data;
export const isProduction = env.NODE_ENV === "production";
