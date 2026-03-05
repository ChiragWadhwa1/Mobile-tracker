import { Telegraf, Markup } from "telegraf";
import dayjs from "dayjs";
import { User } from "@/models/user.model";
import { scrapeProduct, scrapeProductAllPincodes } from "@/scrapers";
import { detectPlatform, isSupportedPlatform, PLATFORM_ICONS } from "@/utils/platform";
import { DEFAULT_PINCODES } from "@/utils/pincodes";

const MAX_PRODUCTS = 10;

function formatPincodes(pincodes: string[]): string {
  if (!pincodes || pincodes.length === 0) return "";
  const display  = pincodes.slice(0, 5);
  const moreCount = pincodes.length - display.length;
  const list     = display.map((p) => `  • ${p}`).join("\n");
  return `📍 Available in ${pincodes.length} pincode(s):\n${list}` +
         (moreCount > 0 ? `\n  _...and ${moreCount} more_` : "");
}

export function registerCommands(bot: Telegraf): void {

  // ── /start ─────────────────────────────────────────────────────────────────
  bot.start(async (ctx) => {
    await User.findOneAndUpdate(
      { telegramId: ctx.from.id },
      { $setOnInsert: {
          telegramId: ctx.from.id,
          username:   ctx.from.username ?? null,
          firstName:  ctx.from.first_name ?? null,
          products:   [],
          isActive:   true,
      }},
      { upsert: true, new: true }
    );

    await ctx.reply(
      `👋 *Stock Tracker Bot*\n\n` +
      `Send me any product link and I'll track it *forever* across *30 Gurgaon pincodes*.\n\n` +
      `🔔 Alert only when IN STOCK in *any* pincode\n` +
      `📍 Shows *which pincodes* have stock (max 5)\n` +
      `💰 Price shown at every notification\n` +
      `❌ No spam — no out-of-stock messages\n\n` +
      `✅ *Supported:*\n` +
      `🛒 Flipkart  |  📦 Amazon.in\n\n` +
      `📋 *Commands:*\n` +
      `/list — All tracked products\n` +
      `/stop — Stop tracking a product\n` +
      `/checkNow — Check all right now\n` +
      `/status — Bot status\n` +
      `/pincodes — See all tracked pincodes`,
      { parse_mode: "Markdown" }
    );
  });

  bot.help(async (ctx) => ctx.reply(
    `/list — See all tracked products\n` +
    `/stop — Remove a product\n` +
    `/checkNow — Force check now\n` +
    `/status — Bot stats\n` +
    `/pincodes — View all 30 Gurgaon pincodes`
  ));

  // ── /pincodes ──────────────────────────────────────────────────────────────
  bot.command("pincodes", async (ctx) => {
    const list = DEFAULT_PINCODES.map((p, i) => `${i + 1}. ${p}`).join("\n");
    await ctx.reply(
      `📍 *Tracking ${DEFAULT_PINCODES.length} Gurgaon Pincodes:*\n\n${list}`,
      { parse_mode: "Markdown" }
    );
  });

  // ── /list ──────────────────────────────────────────────────────────────────
  bot.command("list", async (ctx) => {
    const user = await User.findOne({ telegramId: ctx.from.id }).lean();
    const products = user?.products ?? [];

    if (!products.length) {
      return ctx.reply("📭 No products tracked yet.\n\nSend me a product link to start!");
    }

    const lines = [`📋 *Tracking ${products.length} product(s) across ${DEFAULT_PINCODES.length} pincodes*\n`];

    for (const [i, p] of products.entries()) {
      const icon     = PLATFORM_ICONS[detectPlatform(p.url)] ?? "🛒";
      const name     = (p.label || p.url).slice(0, 45);
      const price    = p.lastPrice || "N/A";
      const avail    = p.lastAvailable;
      const pincodes = p.availablePincodes ?? [];
      const checked  = p.lastCheckedAt ? dayjs(p.lastCheckedAt).format("DD MMM, HH:mm") : "never";
      const notified = p.lastNotifiedAt
        ? `\n   🔔 Alerted: ${dayjs(p.lastNotifiedAt).format("DD MMM, HH:mm")}`
        : "";

      let stockStr: string;
      if (avail === true && pincodes.length > 0) {
        const display   = pincodes.slice(0, 3).join(", ");
        const more      = pincodes.length > 3 ? ` +${pincodes.length - 3} more` : "";
        stockStr = `🟢 In Stock | 📍 ${display}${more}`;
      } else if (avail === false) {
        stockStr = "🔴 Out of Stock in all 30 pincodes";
      } else {
        stockStr = "❓ Checking...";
      }

      lines.push(
        `${i + 1}. ${icon}\n` +
        `   📱 *${name}*\n` +
        `   ${stockStr}\n` +
        `   💰 *${price}* | 🔄 ${p.checkCount} checks · _${checked}_${notified}\n`
      );
    }

    return ctx.reply(lines.join("\n"), { parse_mode: "Markdown" });
  });

  // ── /stop ──────────────────────────────────────────────────────────────────
  bot.command("stop", async (ctx) => {
    const user = await User.findOne({ telegramId: ctx.from.id }).lean();
    const products = user?.products ?? [];
    if (!products.length) return ctx.reply("No products being tracked.");

    const buttons = products.map((p, i) => {
      const icon  = PLATFORM_ICONS[detectPlatform(p.url)] ?? "🛒";
      const label = (p.label || p.url).slice(0, 30);
      const dot   = p.lastAvailable === true ? "🟢" : p.lastAvailable === false ? "🔴" : "❓";
      return [Markup.button.callback(`${dot} ${icon}: ${label}`, `stop_${i}`)];
    });

    return ctx.reply("Tap a product to stop tracking:", Markup.inlineKeyboard(buttons));
  });

  bot.action(/^stop_(\d+)$/, async (ctx) => {
    try {
      await ctx.answerCbQuery();
      const idx  = parseInt((ctx.match as RegExpMatchArray)[1], 10);
      const user = await User.findOne({ telegramId: ctx.from!.id });
      if (!user) return ctx.editMessageText("User not found.");

      if (idx < 0 || idx >= user.products.length) {
        return ctx.editMessageText("Product not found — may have already been removed.");
      }
      const removed = user.products.splice(idx, 1)[0];
      await user.save();
      return ctx.editMessageText(
        `🛑 Stopped tracking:\n*${(removed.label || removed.url).slice(0, 60)}*`,
        { parse_mode: "Markdown" }
      );
    } catch (err: unknown) {
      console.error(`stop callback: ${(err as Error).message}`);
      return ctx.editMessageText("❌ Error. Try /stop again.");
    }
  });

  // ── /status ────────────────────────────────────────────────────────────────
  bot.command("status", async (ctx) => {
    const user = await User.findOne({ telegramId: ctx.from.id }).lean();
    const products = user?.products ?? [];
    let inStock = 0, outStock = 0;
    const counts: Record<string, number> = {};

    for (const p of products) {
      const pl = detectPlatform(p.url);
      counts[pl] = (counts[pl] ?? 0) + 1;
      if (p.lastAvailable === true)  inStock++;
      if (p.lastAvailable === false) outStock++;
    }

    const breakdown = Object.entries(counts)
      .map(([pl, c]) => `   ${PLATFORM_ICONS[pl as keyof typeof PLATFORM_ICONS] ?? pl}: ${c}`)
      .join("\n") || "   None";

    return ctx.reply(
      `📊 *Your Status*\n\n` +
      `📦 Tracking: ${products.length} product(s)\n${breakdown}\n\n` +
      `🟢 In Stock (any pincode): ${inStock}\n` +
      `🔴 Out of Stock (all pincodes): ${outStock}\n\n` +
      `📍 Checking ${DEFAULT_PINCODES.length} Gurgaon pincodes\n` +
      `🔔 Alert mode: IN STOCK only\n♾️ Tracking forever`,
      { parse_mode: "Markdown" }
    );
  });

  // ── /checkNow ─────────────────────────────────────────────────────────────
  bot.command("checkNow", async (ctx) => {
    const user = await User.findOne({ telegramId: ctx.from.id }).lean();
    if (!user?.products?.length) return ctx.reply("No products tracked. Send a link to start!");

    const msg = await ctx.reply(
      `🔍 Checking ${user.products.length} product(s) across ${DEFAULT_PINCODES.length} pincodes...\n_This may take a minute._`,
      { parse_mode: "Markdown" }
    );

    try {
      const lines = [`📊 *Report — ${dayjs().format("DD MMM, hh:mm A")}*\n`];
      const updatedUser = await User.findOne({ telegramId: ctx.from.id });
      if (!updatedUser) return;

      for (let i = 0; i < updatedUser.products.length; i++) {
        const product = updatedUser.products[i];
        if (!product?.url) continue;

        const summary    = await scrapeProductAllPincodes(product.url, DEFAULT_PINCODES);
        const isAvail    = summary.availablePincodes.length > 0;
        const price      = summary.price || "N/A";
        const name       = summary.name || product.label || "Unknown";
        const icon       = PLATFORM_ICONS[detectPlatform(product.url)] ?? "🛒";
        const pincodes   = summary.availablePincodes;

        product.lastAvailable     = isAvail;
        product.lastPrice         = price;
        product.label             = name;
        product.lastCheckedAt     = new Date();
        product.checkCount        = (product.checkCount || 0) + 1;
        product.availablePincodes = pincodes;

        let st: string;
        if (isAvail) {
          const display = pincodes.slice(0, 3).join(", ");
          const more    = pincodes.length > 3 ? ` +${pincodes.length - 3} more` : "";
          st = `🟢 IN STOCK — 📍 ${display}${more}`;
        } else {
          st = "🔴 Out of Stock (all pincodes)";
        }

        lines.push(`${st}\n   ${icon}\n   📱 ${name.slice(0, 40)}\n   💰 *${price}*\n`);
      }

      await updatedUser.save();

      let text = lines.join("\n");
      if (text.length > 4000) text = text.slice(0, 3990) + "\n...(truncated)";

      await ctx.telegram.editMessageText(
        ctx.chat!.id, msg.message_id, undefined, text,
        { parse_mode: "Markdown" }
      );
    } catch (err: unknown) {
      console.error(`checkNow: ${(err as Error).message}`);
      await ctx.telegram.editMessageText(
        ctx.chat!.id, msg.message_id, undefined,
        `❌ Error: ${(err as Error).message}`
      );
    }
  });

  // ── /pause / /resume ──────────────────────────────────────────────────────
  bot.command("pause",  async (ctx) => {
    await User.updateOne({ telegramId: ctx.from.id }, { isActive: false });
    ctx.reply("⏸ Paused. Use /resume to re-enable.");
  });
  bot.command("resume", async (ctx) => {
    await User.updateOne({ telegramId: ctx.from.id }, { isActive: true });
    ctx.reply("▶️ Resumed!");
  });

  // ── URL handler ───────────────────────────────────────────────────────────
  bot.on("text", async (ctx) => {
    const text = ctx.message.text.trim();
    const m    = text.match(/https?:\/\/\S+/);
    if (!m) return;

    const url = m[0].replace(/[).,]+$/, "");
    if (!isSupportedPlatform(url)) {
      return ctx.reply(
        "⚠️ Unsupported site.\n\nCurrently tracking: *Flipkart* and *Amazon.in* across 30 Gurgaon pincodes.",
        { parse_mode: "Markdown" }
      );
    }

    const platform = detectPlatform(url);
    if (platform !== "flipkart" && platform !== "amazon") {
      return ctx.reply(
        "⚠️ Zepto, BigBasket and Instamart are blocked on cloud servers.\n\n" +
        "Please send a *Flipkart* or *Amazon.in* link.",
        { parse_mode: "Markdown" }
      );
    }

    const user = await User.findOneAndUpdate(
      { telegramId: ctx.from.id },
      { $setOnInsert: {
          telegramId: ctx.from.id,
          username:   ctx.from.username,
          firstName:  ctx.from.first_name,
          products:   [],
          isActive:   true,
      }},
      { upsert: true, new: true }
    );

    if (user.products.some((p) => p.url === url)) {
      return ctx.reply("ℹ️ Already tracking this product.");
    }
    if (user.products.length >= MAX_PRODUCTS) {
      return ctx.reply(`⚠️ Max ${MAX_PRODUCTS} products. Use /stop to remove one.`);
    }

    const waitMsg = await ctx.reply(
      `🔍 Checking across *${DEFAULT_PINCODES.length} Gurgaon pincodes*...\n_This may take 1-2 minutes._`,
      { parse_mode: "Markdown" }
    );

    try {
      const summary    = await scrapeProductAllPincodes(url, DEFAULT_PINCODES);
      const name       = summary.name || url.slice(0, 60);
      const price      = summary.price || "N/A";
      const pincodes   = summary.availablePincodes;
      const isAvail    = pincodes.length > 0;
      const icon       = PLATFORM_ICONS[platform] ?? "🛒";

      user.products.push({
        url,
        label:             name,
        platform,
        addedAt:           new Date(),
        lastAvailable:     isAvail,
        lastPrice:         price,
        lastCheckedAt:     new Date(),
        lastNotifiedAt:    null,
        lastNotifiedPrice: null,
        checkCount:        1,
        availablePincodes:     pincodes,
        lastAvailablePincodes: [],
      });
      await user.save();

      let stockLine: string;
      if (isAvail) {
        stockLine = `📦 *IN STOCK right now!* 🟢\n\n${formatPincodes(pincodes)}\n\n🛒 [Buy Now](${url})`;
      } else {
        stockLine = `📦 🔴 Out of Stock in all ${DEFAULT_PINCODES.length} pincodes\n_Will notify when any pincode gets stock_`;
      }

      await ctx.telegram.editMessageText(
        ctx.chat.id, waitMsg.message_id, undefined,
        `✅ *Now tracking forever!*\n\n` +
        `${icon}\n📱 *${name}*\n💰 Price: *${price}*\n\n` +
        `${stockLine}\n\n` +
        `🔄 Checking every ${DEFAULT_PINCODES.length} pincodes every few minutes\n` +
        `🔔 Alert when ANY pincode has stock`,
        { parse_mode: "Markdown", disable_web_page_preview: true }
      );
    } catch (err: unknown) {
      console.error(`handle_url: ${(err as Error).message}`);
      await ctx.telegram.editMessageText(
        ctx.chat.id, waitMsg.message_id, undefined,
        `❌ Error: ${(err as Error).message}\nPlease try again.`
      );
    }
  });

  console.log("✅ Bot commands registered");
}
