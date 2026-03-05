import "./config/env"; // validate env first, exits on failure
import { Telegraf } from "telegraf";
import express from "express";
import { connectDB } from "@/config/db";
import { env, isProduction } from "@/config/env";
import { registerCommands } from "@/bot/commands";
import { setupTrackerJob } from "@/jobs/tracker.job";

async function main(): Promise<void> {
  // 1. Database
  await connectDB();

  // 2. Bot
  const bot = new Telegraf(env.BOT_TOKEN);

  // Global error handler — prevents crashes from unhandled promise rejections
  bot.catch((err, ctx) => {
    console.error(`Bot error for ${ctx.updateType}:`, err);
  });

  // 3. Register all commands
  registerCommands(bot);

  // 4. Start tracker job (Bull queue or cron fallback)
  setupTrackerJob(bot);

  // 5. Launch bot — webhook in prod if URL set, else long-polling
  const webhookUrl = env.BOT_WEBHOOK_URL;

  if (isProduction && webhookUrl) {
    const app = express();
    app.use(express.json());

    // Health check endpoint for Railway
    app.get("/health", (_req, res) => {
      res.json({ status: "ok", uptime: process.uptime() });
    });

    // Webhook endpoint
    app.use(bot.webhookCallback("/webhook"));
    await bot.telegram.setWebhook(`${webhookUrl}/webhook`);

    app.listen(env.PORT, () => {
      console.log(`✅ Server listening on port ${env.PORT}`);
      console.log(`✅ Webhook set to ${webhookUrl}/webhook`);
    });
  } else {
    // Long polling — simpler, great for Railway without a custom domain
    await bot.launch({ dropPendingUpdates: true });
    console.log("✅ Bot started (long polling)");
  }

  // Graceful shutdown
  process.once("SIGINT",  () => { bot.stop("SIGINT");  process.exit(0); });
  process.once("SIGTERM", () => { bot.stop("SIGTERM"); process.exit(0); });
}

main().catch((err) => {
  console.error("Fatal error:", err);
  process.exit(1);
});
