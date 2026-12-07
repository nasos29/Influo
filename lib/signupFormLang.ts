import type { Language } from "@/lib/language";

/**
 * Signup copy language.
 * An explicit lang from the page wins (header toggle).
 * Otherwise /en is English. Any other path uses the stored choice, defaulting to Greek.
 */
export function resolveSignupFormLang(
  explicit: Language | null | undefined,
  pathname: string | null | undefined,
  stored: Language | null | undefined = "el"
): Language {
  if (explicit === "el" || explicit === "en") return explicit;
  if (typeof pathname === "string" && pathname.startsWith("/en")) return "en";
  if (stored === "en" || stored === "el") return stored;
  return "el";
}
