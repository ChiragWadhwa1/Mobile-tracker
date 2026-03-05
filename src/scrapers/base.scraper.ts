import axios, { AxiosInstance } from "axios";
import { wrapper } from "axios-cookiejar-support";
import { CookieJar } from "tough-cookie";

export interface ScrapeResult {
  platform:  string;
  available: boolean;
  price:     string;
  name:      string | null;
  error:     string | null;
}

export interface PincodeScrapeResult extends ScrapeResult {
  pincode:   string;
}

export function emptyResult(platform: string, error: string | null = null): ScrapeResult {
  return { platform, available: false, price: "N/A", name: null, error };
}

const USER_AGENTS = [
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36",
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/121.0.0.0 Safari/537.36",
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.2 Safari/605.1.15",
  "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36",
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:123.0) Gecko/20100101 Firefox/123.0",
];

let uaIndex = 0;
export function nextUA(): string {
  return USER_AGENTS[uaIndex++ % USER_AGENTS.length];
}

export function createAxiosInstance(referer = "", extraHeaders: Record<string, string> = {}): AxiosInstance {
  const jar = new CookieJar();
  const instance = wrapper(
    axios.create({
      jar,
      timeout: 20_000,
      headers: {
        "User-Agent":      nextUA(),
        "Accept-Language": "en-IN,en;q=0.9",
        "Accept-Encoding": "gzip, deflate, br",
        "Connection":      "keep-alive",
        "Cache-Control":   "no-cache",
        "DNT":             "1",
        ...(referer ? { Referer: referer } : {}),
        ...extraHeaders,
      },
    })
  );
  return instance;
}

export async function resolveUrl(url: string): Promise<string> {
  try {
    const client = createAxiosInstance();
    const resp = await client.get(url, {
      maxRedirects: 10,
      timeout: 8_000,
      validateStatus: () => true,
    });
    return (resp.request as { res?: { responseUrl?: string } })?.res?.responseUrl ?? url;
  } catch {
    return url;
  }
}

export function extractPrice(raw: string): string {
  const cleaned = raw
    .replace(/\xa0/g, "")
    .replace(/\u200b/g, "")
    .replace(/₹+/g, "₹")
    .replace(/(\d)\s+(\d)/g, "$1$2")
    .trim();
  if (cleaned && /\d/.test(cleaned)) {
    return cleaned.startsWith("₹") ? cleaned : `₹${cleaned}`;
  }
  return "N/A";
}

export function sleep(ms: number): Promise<void> {
  return new Promise((res) => setTimeout(res, ms));
}
