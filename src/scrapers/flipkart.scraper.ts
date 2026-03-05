import * as cheerio from "cheerio";
import {
  ScrapeResult, PincodeScrapeResult,
  emptyResult, createAxiosInstance, resolveUrl, extractPrice, sleep,
} from "./base.scraper";

const NAME_SELECTORS  = [".B_NuCI", ".VU-ZEz", ".yhB1nd", ".G6XhIU", ".mEh187", "h1"];
const PRICE_SELECTORS = ["._30jeq3", ".Nx9bqj", "._16Jk6d", ".CEmiEU", ".hl05u8", ".Tgcs8"];
const OOS_KEYWORDS    = [
  "out of stock", "currently unavailable", "sold out",
  "notify me", "coming soon", "temporarily unavailable",
];

// ── Single URL check (no pincode) ─────────────────────────────────────────────
export async function scrapeFlipkart(url: string): Promise<ScrapeResult> {
  return scrapeFlipkartForPincode(url, null);
}

// ── Check with specific pincode cookie ────────────────────────────────────────
async function scrapeFlipkartForPincode(url: string, pincode: string | null): Promise<ScrapeResult> {
  const result = emptyResult("flipkart");
  try {
    const finalUrl = await resolveUrl(url);

    const extraHeaders: Record<string, string> = {
      Accept:                      "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
      "Upgrade-Insecure-Requests": "1",
      "Sec-Fetch-Dest":            "document",
      "Sec-Fetch-Mode":            "navigate",
      "Sec-Fetch-Site":            "none",
    };

    // Flipkart uses pincode via cookie
    if (pincode) {
      extraHeaders["Cookie"] = `T=pincode%3D${pincode}; FLIPKART_PINCODE=${pincode}`;
    }

    const client = createAxiosInstance("https://www.flipkart.com/", extraHeaders);
    const resp   = await client.get<string>(finalUrl, { validateStatus: () => true });

    if (resp.status === 503) return { ...result, error: "Flipkart blocked (503)" };
    if (resp.status !== 200) return { ...result, error: `HTTP ${resp.status}` };

    const $ = cheerio.load(resp.data);

    // Captcha / login wall
    if ($("form[action*='login'], form[action*='captcha']").length) {
      return { ...result, error: "Flipkart login wall" };
    }

    // Name
    for (const sel of NAME_SELECTORS) {
      const el = $(sel).first();
      if (el.length && el.text().trim()) {
        result.name = el.text().trim().slice(0, 80);
        break;
      }
    }
    if (!result.name) result.name = "Flipkart Product";

    // Price
    for (const sel of PRICE_SELECTORS) {
      const el = $(sel).first();
      if (el.length) {
        const p = extractPrice(el.text());
        if (p !== "N/A") { result.price = p; break; }
      }
    }
    if (result.price === "N/A") {
      const match = $.root().text().match(/₹\s*([\d,]+)/);
      if (match) result.price = `₹${match[1]}`;
    }

    // Availability
    const pageText = $.root().text().toLowerCase();
    const isOOS    = OOS_KEYWORDS.some((kw) => pageText.includes(kw));
    const hasBuyBtn = (
      $("button:contains('Add to Cart')").length > 0 ||
      $("button:contains('Buy Now')").length > 0 ||
      $("a:contains('Add to Cart')").length > 0
    );

    if (hasBuyBtn && !isOOS) {
      result.available = true;
    } else if (isOOS) {
      result.available = false;
    } else {
      result.available = false;
      result.error = "Could not confirm availability";
    }

  } catch (err: unknown) {
    result.error = (err as Error).message;
    console.warn(`[Flipkart] ${(err as Error).constructor.name}: ${(err as Error).message}`);
  }
  return result;
}

// ── Check across all pincodes, return per-pincode results ─────────────────────
export async function scrapeFlipkartAllPincodes(
  url: string,
  pincodes: string[]
): Promise<{ results: PincodeScrapeResult[]; name: string | null; price: string }> {
  const results: PincodeScrapeResult[] = [];
  let name:  string | null = null;
  let price: string        = "N/A";

  for (const pincode of pincodes) {
    const r = await scrapeFlipkartForPincode(url, pincode);

    // Capture name/price from first successful result
    if (!name  && r.name)           name  = r.name;
    if (price === "N/A" && r.price !== "N/A") price = r.price;

    results.push({ ...r, pincode });

    // Small delay between pincode checks to avoid rate limiting
    await sleep(300);
  }

  return { results, name, price };
}
