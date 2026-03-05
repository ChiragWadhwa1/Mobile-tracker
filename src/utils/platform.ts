export type Platform =
  | "flipkart"
  | "amazon"
  | "zepto"
  | "bigbasket"
  | "instamart"
  | "unknown";

export const PLATFORM_ICONS: Record<Platform, string> = {
  flipkart:  "🛒 Flipkart",
  amazon:    "📦 Amazon",
  zepto:     "⚡ Zepto",
  bigbasket: "🧺 BigBasket",
  instamart: "🟠 Instamart",
  unknown:   "❓ Unknown",
};

export function detectPlatform(url: string): Platform {
  const u = url.toLowerCase();
  if (u.includes("flipkart.com"))                        return "flipkart";
  if (u.includes("amazon.in") || u.includes("amzn.in")) return "amazon";
  if (u.includes("zepto.com") || u.includes("zeptonow.com")) return "zepto";
  if (u.includes("bigbasket.com"))                       return "bigbasket";
  if (u.includes("swiggy.com"))                          return "instamart";
  return "unknown";
}

export const SUPPORTED_PLATFORMS: Platform[] = [
  "flipkart", "amazon", "zepto", "bigbasket", "instamart",
];

export function isSupportedPlatform(url: string): boolean {
  return detectPlatform(url) !== "unknown";
}
