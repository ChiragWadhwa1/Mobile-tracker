import * as cheerio from "cheerio";
import {
  ScrapeResult, PincodeScrapeResult,
  emptyResult, createAxiosInstance, extractPrice, nextUA, sleep,
} from "./base.scraper";

// ── Single check (no pincode) ─────────────────────────────────────────────────
export async function scrapeAmazon(url: string): Promise<ScrapeResult> {
  return scrapeAmazonForPincode(url, null);
}

// ── Check with specific pincode ───────────────────────────────────────────────
async function scrapeAmazonForPincode(url: string, pincode: string | null): Promise<ScrapeResult> {
  const result = emptyResult("amazon");
  try {
    const clean = url.replace(/\?.*/, "");

    const extraHeaders: Record<string, string> = {
      Accept:                      "text/html,application/xhtml+xml,*/*;q=0.8",
      "Upgrade-Insecure-Requests": "1",
      "Sec-Fetch-Dest":            "document",
      "Sec-Fetch-Mode":            "navigate",
      "Sec-Fetch-Site":            "none",
      "Sec-Fetch-User":            "?1",
      "Cache-Control":             "max-age=0",
    };

    // Amazon uses pincode via cookie (i-zipcode) and session
    if (pincode) {
      extraHeaders["Cookie"] = `i-zipcode=${pincode}; pincode=${pincode}; delivery-zipcode=${pincode}`;
    }

    const client = createAxiosInstance("https://www.amazon.in/", extraHeaders);
    const resp   = await client.get<string>(clean, {
      headers: { "User-Agent": nextUA() },
      validateStatus: () => true,
    });

    if (resp.status === 503) return { ...result, error: "Amazon blocked (503)" };
    if (resp.status === 404) return { ...result, error: "Product not found (404)" };
    if (resp.status !== 200) return { ...result, error: `HTTP ${resp.status}` };

    const html = resp.data as string;
    const $    = cheerio.load(html);

    // CAPTCHA guard
    if (
      $("form[action='/errors/validateCaptcha']").length ||
      html.toLowerCase().includes("robot check") ||
      html.toLowerCase().includes("enter the characters")
    ) {
      console.warn(`[Amazon] CAPTCHA for pincode ${pincode}`);
      return { ...result, error: "CAPTCHA" };
    }

    // Name
    const nameEl = $("span#productTitle").first();
    result.name  = nameEl.text().trim().slice(0, 80) || "Amazon Product";

    // Price — multiple selectors
    const priceSelectors = [
      "span.a-price-whole",
      "span#priceblock_ourprice",
      "span#priceblock_dealprice",
      "span#priceblock_saleprice",
      "span.a-offscreen",
      "span#sns-base-price",
    ];
    for (const sel of priceSelectors) {
      const el = $(sel).first();
      if (el.length) {
        const p = extractPrice(el.text());
        if (p !== "N/A") { result.price = p; break; }
      }
    }

    // JSON-LD fallback
    if (result.price === "N/A") {
      $("script[type='application/ld+json']").each((_i, el) => {
        try {
          const data   = JSON.parse($(el).html() || "");
          let offers   = data?.offers;
          if (Array.isArray(offers)) offers = offers[0];
          const price  = offers?.price || offers?.lowPrice;
          if (price) { result.price = `₹${price}`; return false; }
        } catch { /* continue */ }
      });
    }

    // Regex last resort
    if (result.price === "N/A") {
      const match = html.match(/₹\s*([\d,]+)/);
      if (match) result.price = `₹${match[1]}`;
    }

    // Availability — check #availability div first (most reliable)
    const avEl = $("#availability").first();
    if (avEl.length) {
      const avText = avEl.text().trim().toLowerCase();
      if (avText.includes("in stock")) {
        result.available = true;
      } else if (avText.includes("unavailable") || avText.includes("out of stock")) {
        result.available = false;
        return result;
      }
    }

    // Fallback: check for add-to-cart / buy button
    if (!result.available) {
      if ($("#add-to-cart-button").length || $("#buy-now-button").length) {
        result.available = true;
      } else {
        result.available = false;
      }
    }

  } catch (err: unknown) {
    result.error = (err as Error).message;
    console.warn(`[Amazon] ${(err as Error).constructor.name}: ${(err as Error).message}`);
  }
  return result;
}

// ── Check across all pincodes ─────────────────────────────────────────────────
export async function scrapeAmazonAllPincodes(
  url: string,
  pincodes: string[]
): Promise<{ results: PincodeScrapeResult[]; name: string | null; price: string }> {
  const results: PincodeScrapeResult[] = [];
  let name:  string | null = null;
  let price: string        = "N/A";

  for (const pincode of pincodes) {
    const r = await scrapeAmazonForPincode(url, pincode);

    if (!name && r.name && r.name !== "Amazon Product") name = r.name;
    if (price === "N/A" && r.price !== "N/A")           price = r.price;

    results.push({ ...r, pincode });
    await sleep(300);
  }

  return { results, name, price };
}
