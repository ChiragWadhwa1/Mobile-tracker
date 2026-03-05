import * as cheerio from "cheerio";
import { ScrapeResult, emptyResult, createAxiosInstance } from "./base.scraper";

export async function scrapeBigBasket(url: string): Promise<ScrapeResult> {
  const result = emptyResult("bigbasket");
  try {
    const clean  = url.replace(/\?.*/, "");
    const client = createAxiosInstance("https://www.bigbasket.com/", {
      Accept: "text/html,application/xhtml+xml,*/*;q=0.8",
    });

    const resp = await client.get<string>(clean, { validateStatus: () => true });
    if (resp.status !== 200) return { ...result, error: `HTTP ${resp.status}` };

    const $ = cheerio.load(resp.data);

    const nextDataEl = $("#__NEXT_DATA__");
    if (nextDataEl.length) {
      try {
        const ndata   = JSON.parse(nextDataEl.html() || "{}");
        const pp      = ndata?.props?.pageProps ?? {};
        let product   = pp?.product || pp?.productDetails || null;

        if (!product) {
          for (const path of [["productData"], ["pdpData", "product"]]) {
            let obj = pp;
            for (const k of path) obj = obj?.[k];
            if (obj && typeof obj === "object") { product = obj; break; }
          }
        }

        if (product) {
          result.name  = (product.desc || product.name || "BigBasket Product").slice(0, 80);
          const sp     = product.sp ?? product.discountedPrice ?? product.sellingPrice ?? product.mrp ?? product.price;
          result.price = sp ? `₹${sp}` : "N/A";
          let inStock  = product.in_stock ?? product.available;
          if (inStock == null) inStock = Number(product.inventory_count ?? 0) > 0;
          result.available = Boolean(inStock);
          return result;
        }
      } catch { /* fall through */ }
    }

    // HTML fallback
    result.name = $("h1").first().text().trim().slice(0, 80) || "BigBasket Product";
    const oos   = $.root().text().match(/out of stock|not available|notify me|sold out/i);
    const add   = $.root().text().match(/add to basket|add to cart/i);
    if (add && !oos) {
      result.available = true;
    } else {
      result.available = false;
      result.error = "BigBasket blocked or could not parse";
    }
  } catch (err: unknown) {
    result.available = false;
    result.error     = "BigBasket blocked this server IP";
    console.warn(`[BigBasket] ${(err as Error).constructor.name}`);
  }
  return result;
}
