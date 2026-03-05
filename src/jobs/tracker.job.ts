import Bull from "bull";
import cron from "node-cron";
import dayjs from "dayjs";
import { Telegraf } from "telegraf";
import { User } from "@/models/user.model";
import { scrapeProductAllPincodes } from "@/scrapers";
import { PLATFORM_ICONS, detectPlatform } from "@/utils/platform";
import { DEFAULT_PINCODES } from "@/utils/pincodes";
import { env } from "@/config/env";
import { getRedis } from "@/config/redis";

let isRunning = false;

export function setupTrackerJob(bot: Telegraf): void {
  if (env.TRACKER_ENABLED !== "true") {
    console.log("⏸ Tracker disabled");
    return;
  }

  const redis = getRedis();

  if (redis) {
    const queue = new Bull("stock-tracker", {
      redis: { host: env.REDIS_HOST, port: env.REDIS_PORT, db: env.REDIS_DATABASE_INDEX },
      defaultJobOptions: { removeOnComplete: true, removeOnFail: 50, attempts: 2 },
    });
    queue.process(async () => { await runChecks(bot); });
    queue.on("failed", (_job, err) => console.error("Tracker job failed:", err.message));
    queue.add({}, { repeat: { every: env.CHECK_INTERVAL_MINUTES * 60 * 1000 }, delay: 15_000 });
    console.log(`✅ Tracker queue ready — every ${env.CHECK_INTERVAL_MINUTES} min via Bull`);
  } else {
    cron.schedule(`*/${env.CHECK_INTERVAL_MINUTES} * * * *`, async () => {
      await runChecks(bot);
    });
    console.log(`✅ Tracker cron ready — every ${env.CHECK_INTERVAL_MINUTES} min`);
  }
}

export async function runChecks(bot: Telegraf): Promise<void> {
  if (isRunning) { console.warn("⚠️ Previous check still running — skipping"); return; }
  isRunning = true;
  console.log(`[${dayjs().format("HH:mm:ss")}] 🔍 Starting stock checks...`);

  try {
    const users = await User.find({ isActive: true }).lean();
    let totalChecked = 0, totalAlerts = 0;

    for (const user of users) {
      if (!user.products?.length) continue;

      for (let i = 0; i < user.products.length; i++) {
        const product = user.products[i];
        if (!product?.url) continue;

        try {
          // ── Check all 30 pincodes ──────────────────────────────────────
          const summary = await scrapeProductAllPincodes(product.url, DEFAULT_PINCODES);

          const prevAvailPincodes = product.availablePincodes ?? [];
          const newAvailPincodes  = summary.availablePincodes;
          const isAvailAnywhere   = newAvailPincodes.length > 0;
          const wasAvailAnywhere  = prevAvailPincodes.length > 0;
          const name              = summary.name || product.label || product.url.slice(0, 50);
          const price             = summary.price || "N/A";

          // Update DB
          await User.updateOne(
            { _id: user._id, "products.url": product.url },
            { $set: {
                [`products.${i}.lastCheckedAt`]:     new Date(),
                [`products.${i}.checkCount`]:        (product.checkCount || 0) + 1,
                [`products.${i}.lastPrice`]:         price,
                [`products.${i}.label`]:             name,
                [`products.${i}.lastAvailable`]:     isAvailAnywhere,
                [`products.${i}.availablePincodes`]: newAvailPincodes,
            }}
          );

          totalChecked++;

          // ── Alert when ANY pincode goes from out→in stock ──────────────
          // Also alert if new pincodes became available (even if was available before)
          const newlyAvailPincodes = newAvailPincodes.filter(
            (p) => !prevAvailPincodes.includes(p)
          );

          const shouldAlert = (
            isAvailAnywhere &&
            (!wasAvailAnywhere || newlyAvailPincodes.length > 0)
          );

          if (shouldAlert) {
            const icon      = PLATFORM_ICONS[detectPlatform(product.url)] ?? "🛒";
            const prevPrice = product.lastNotifiedPrice;
            let priceNote   = "";
            if (prevPrice && prevPrice !== price && price !== "N/A") {
              priceNote = `\n💸 _Was ${prevPrice}_`;
            }

            // Show max 5 pincodes
            const displayPincodes = newAvailPincodes.slice(0, 5);
            const moreCount       = newAvailPincodes.length - displayPincodes.length;
            const pincodeList     = displayPincodes.map((p) => `  • ${p}`).join("\n");
            const pincodeSection  =
              `📍 *Available in ${newAvailPincodes.length} pincode(s):*\n${pincodeList}` +
              (moreCount > 0 ? `\n  _...and ${moreCount} more_` : "");

            const msg = [
              `🟢 *IN STOCK!*\n`,
              `${icon}`,
              `📱 *${name}*`,
              `💰 Price: *${price}*${priceNote}`,
              ``,
              pincodeSection,
              ``,
              `🛒 [Buy Now](${product.url})`,
              `⏰ ${dayjs().format("DD MMM YYYY, hh:mm A")}`,
            ].join("\n");

            try {
              const chatId = user.telegramId;
              await bot.telegram.sendMessage(chatId, msg, {
                parse_mode:               "Markdown",
                disable_web_page_preview: false,
              });
              await User.updateOne(
                { _id: user._id, "products.url": product.url },
                { $set: {
                    [`products.${i}.lastNotifiedAt`]:        new Date(),
                    [`products.${i}.lastNotifiedPrice`]:     price,
                    [`products.${i}.lastAvailablePincodes`]: newAvailPincodes,
                }}
              );
              totalAlerts++;
              console.log(`✅ Alerted ${user.telegramId} — ${name} | ${newAvailPincodes.length} pincodes | ${price}`);
            } catch (sendErr: unknown) {
              console.error(`Send failed to ${user.telegramId}: ${(sendErr as Error).message}`);
            }
          }

        } catch (productErr: unknown) {
          console.error(`Product check error (${product.url}): ${(productErr as Error).message}`);
        }
      }
    }

    console.log(`[${dayjs().format("HH:mm:ss")}] ✅ Done — ${totalChecked} checked, ${totalAlerts} alerts`);
  } catch (err: unknown) {
    console.error(`runChecks crash: ${(err as Error).message}`);
  } finally {
    isRunning = false;
  }
}
