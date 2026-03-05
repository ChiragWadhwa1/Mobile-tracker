import * as cheerio from "cheerio";
import { ScrapeResult, emptyResult, createAxiosInstance } from "./base.scraper";

export async function scrapeInstamart(url: string): Promise<ScrapeResult> {
  const result = emptyResult("instamart");
  result.name  = "Instamart Product";

  try {
    // Extract item ID from URL
    const idMatch = url.match(/\/item\/([A-Z0-9]+)|\/product\/([A-Z0-9]+)/i);
    const itemId  = idMatch?.[1] || idMatch?.[2] || null;

    if (itemId) {
      const apiUrl  = `https://www.swiggy.com/api/instamart/item/${itemId}?lat=28.7041&lng=77.1025`;
      const client  = createAxiosInstance("https://www.swiggy.com/", {
        Accept:              "application/json, text/plain, */*",
        "X-Requested-With":  "XMLHttpRequest",
      });

      try {
        const resp = await client.get(apiUrl, { timeout: 8_000, validateStatus: () => true });
        if (resp.status === 200 && resp.data && typeof resp.data === "object") {
          const dataObj = resp.data?.data || resp.data;
          const product = dataObj?.product || dataObj?.item || (typeof dataObj === "object" ? dataObj : null);
          if (product) {
            const name = product.name || product.itemName;
            if (name) {
              result.name  = String(name).slice(0, 80);
              const price  = product.price ?? product.discountedPrice ?? product.mrp ?? product.finalPrice;
              result.price = price ? `₹${price}` : "N/A";
              let inStock  = product.inStock || product.available;
              if (typeof inStock === "object") inStock = inStock?.value;
              result.available = Boolean(inStock);
              return result;
            }
          }
        }
      } catch { /* try HTML fallback */ }
    }

    // HTML fallback
    const client = createAxiosInstance("https://www.swiggy.com/", {
      Accept: "text/html,application/xhtml+xml,*/*;q=0.8",
    });

    const resp = await client.get<string>(url, { timeout: 8_000, validateStatus: () => true });
    if (resp.status === 200) {
      const $ = cheerio.load(resp.data);
      const h1 = $("h1").first();
      if (h1.length) result.name = h1.text().trim().slice(0, 80);
      const oos = $.root().text().match(/out of stock|sold out|notify me/i);
      const add = $.root().text().match(/add to cart|add item|buy now/i);
      if (add && !oos) result.available = true;
      return result;
    }

    result.error = "Instamart blocked this server IP";
  } catch (err: unknown) {
    result.error = "Instamart blocked this server IP";
    console.warn(`[Instamart] ${(err as Error).constructor.name}`);
  }
  return result;
}
