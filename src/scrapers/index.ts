import { ScrapeResult, PincodeScrapeResult, emptyResult } from "./base.scraper";
import { scrapeFlipkart, scrapeFlipkartAllPincodes } from "./flipkart.scraper";
import { scrapeAmazon,   scrapeAmazonAllPincodes   } from "./amazon.scraper";
import { scrapeZepto }     from "./zepto.scraper";
import { scrapeBigBasket } from "./bigbasket.scraper";
import { scrapeInstamart } from "./instamart.scraper";
import { detectPlatform }  from "@/utils/platform";

export { ScrapeResult, PincodeScrapeResult };

// ── Single check (used when user first adds a link) ───────────────────────────
export async function scrapeProduct(url: string): Promise<ScrapeResult> {
  try {
    const platform = detectPlatform(url);
    switch (platform) {
      case "flipkart":  return await scrapeFlipkart(url);
      case "amazon":    return await scrapeAmazon(url);
      case "zepto":     return await scrapeZepto(url);
      case "bigbasket": return await scrapeBigBasket(url);
      case "instamart": return await scrapeInstamart(url);
      default:          return emptyResult("unknown", "Unsupported site");
    }
  } catch (err: unknown) {
    console.error(`scrapeProduct crash: ${(err as Error).message}`);
    return emptyResult("unknown", (err as Error).message);
  }
}

// ── Pincode-aware check (used by tracker job) ─────────────────────────────────
export interface PincodeCheckSummary {
  name:             string | null;
  price:            string;
  availablePincodes: string[];   // all pincodes where in stock
  results:          PincodeScrapeResult[];
}

export async function scrapeProductAllPincodes(
  url: string,
  pincodes: string[]
): Promise<PincodeCheckSummary> {
  try {
    const platform = detectPlatform(url);
    let raw: { results: PincodeScrapeResult[]; name: string | null; price: string };

    if (platform === "flipkart") {
      raw = await scrapeFlipkartAllPincodes(url, pincodes);
    } else if (platform === "amazon") {
      raw = await scrapeAmazonAllPincodes(url, pincodes);
    } else {
      // Zepto/BigBasket/Instamart — single check, no pincode logic
      const r = await scrapeProduct(url);
      return {
        name:              r.name,
        price:             r.price,
        availablePincodes: r.available ? ["N/A"] : [],
        results:           [{ ...r, pincode: "N/A" }],
      };
    }

    const availablePincodes = raw.results
      .filter((r) => r.available && !r.error)
      .map((r) => r.pincode);

    return {
      name:             raw.name,
      price:            raw.price,
      availablePincodes,
      results:          raw.results,
    };
  } catch (err: unknown) {
    console.error(`scrapeProductAllPincodes crash: ${(err as Error).message}`);
    return { name: null, price: "N/A", availablePincodes: [], results: [] };
  }
}
