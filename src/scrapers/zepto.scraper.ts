import * as cheerio from "cheerio";
import { ScrapeResult, emptyResult, createAxiosInstance } from "./base.scraper";

export async function scrapeZepto(url: string): Promise<ScrapeResult> {
  const result = emptyResult("zepto");
  try {
    const client = createAxiosInstance("https://www.zepto.com/", {
      Accept:          "text/html,application/xhtml+xml,*/*;q=0.8",
      "Sec-Fetch-Dest": "document",
      "Sec-Fetch-Mode": "navigate",
    });

    const resp = await client.get<string>(url, { validateStatus: () => true });
    if (resp.status !== 200) return { ...result, error: `HTTP ${resp.status}` };

    const $ = cheerio.load(resp.data);

    // Try __NEXT_DATA__ JSON embedded in page
    const nextDataEl = $("#__NEXT_DATA__");
    if (nextDataEl.length) {
      try {
        const ndata   = JSON.parse(nextDataEl.html() || "{}");
        const pp      = ndata?.props?.pageProps ?? {};
        let product   = pp?.product || pp?.productDetails || null;

        if (!product) {
          for (const path of [["productData"], ["initialData", "product"]]) {
            let obj = pp;
            for (const k of path) obj = obj?.[k];
            if (obj && typeof obj === "object") { product = obj; break; }
          }
        }

        if (product) {
          result.name = (product.name || product.title || "Zepto Product").slice(0, 80);
          const mrp   = product.discountedSellingPrice ?? product.mrp ?? product.price ?? product.sellingPrice;
          result.price = mrp ? `₹${mrp}` : "N/A";
          const inv   = product.inventoryCount ?? product.inventory_count ?? 0;
          result.available = Boolean(
            product.available || product.inStock || product.isAvailable || Number(inv) > 0
          );
          return result;
        }
      } catch { /* fall through to HTML */ }
    }

    // HTML fallback
    const h1 = $("h1").first();
    result.name = h1.text().trim().slice(0, 80) || "Zepto Product";
    const oos  = $.root().text().match(/out of stock|sold out|notify me/i);
    const add  = $.root().text().match(/add to cart|add item|buy now/i);
    result.available = Boolean(add && !oos);
    if (!add && !oos) result.error = "Could not parse Zepto page";
  } catch (err: unknown) {
    result.error = (err as Error).message;
    console.warn(`[Zepto] ${(err as Error).constructor.name}`);
  }
  return result;
}
