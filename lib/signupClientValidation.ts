import {
  creatorPricesHaveInvalid,
  FIXED_PRICE_MESSAGE,
  isPositivePriceInput,
  packagesForSave,
  packagesFromCreatorPrices,
  type CreatorServicePrices,
} from "@/lib/servicePackages";

const PACKAGE_REQUIRED = {
  el: "Προσθέστε τουλάχιστον ένα πακέτο με τιμή.",
  en: "Add at least one package with a price.",
} as const;

const YOUTUBE_PRICE_REQUIRED = {
  el: "Όταν το YouTube είναι συνδεδεμένο, βάλε τιμή για YouTube Video.",
  en: "A YouTube Video price is required when YouTube is connected.",
} as const;

function platformKey(account: unknown): string {
  if (!account || typeof account !== "object") return "";
  return String((account as { platform?: unknown }).platform || "")
    .trim()
    .toLowerCase()
    .replace(/\s+/g, "");
}

/** True when this accounts row is an officially connected YouTube channel. */
export function accountIsYouTubeOauthConnected(account: unknown): boolean {
  if (!account || typeof account !== "object") return false;
  const platform = platformKey(account);
  if (platform !== "youtube" && platform !== "yt") return false;
  return (account as { oauth_connected?: unknown }).oauth_connected === true;
}

export function youtubeOauthConnected(accounts: unknown): boolean {
  if (!Array.isArray(accounts)) return false;
  return accounts.some((account) => accountIsYouTubeOauthConnected(account));
}

/**
 * Client-side package/price errors for creator signup.
 * Runs before auth so a missing price never creates an orphan user.
 * Returns null when the prices can be saved.
 */
export function creatorSignupPriceError(
  prices: CreatorServicePrices,
  accounts: unknown,
  lang: "el" | "en"
): string | null {
  if (creatorPricesHaveInvalid(prices, accounts)) return FIXED_PRICE_MESSAGE[lang];
  if (youtubeOauthConnected(accounts)) {
    const youtube = String(prices.youtube ?? "").trim();
    if (!youtube || !isPositivePriceInput(youtube)) return YOUTUBE_PRICE_REQUIRED[lang];
  }
  const packages = packagesForSave(packagesFromCreatorPrices(prices, accounts));
  if (packages.length < 1) return PACKAGE_REQUIRED[lang];
  return null;
}
