/**
 * Shared pure helpers for building a collaboration proposal/offer form.
 * Same rules as the profile «Συνεργασία» modal: packages minus facebook,
 * packageTitle labels, extras the creator offers, collaborationMinimum floor.
 */

import { parseEuroNumber } from "@/lib/formatEuro";
import {
  collaborationMinimum,
  integerEuro,
  packageTitles,
} from "@/lib/proposalFloor";
import {
  EXTRA_LABEL,
  packageTitle,
  type PackagePlatform,
  type PackageType,
  type RateCardExtraKey,
} from "@/lib/servicePackages";

export type ComposerPackage = {
  id: string;
  platform?: string | null;
  type?: string | null;
  quantity?: number | null;
  price?: unknown;
  title?: string | null;
  from_price?: number | null;
};

export type ComposerExtra = {
  key: RateCardExtraKey;
  price: number;
};

const FALLBACK_SERVICES = ["Story", "Post", "Reel"] as const;

function normalizePackage(item: unknown): ComposerPackage | null {
  if (!item || typeof item !== "object") return null;
  const row = item as Record<string, unknown>;
  const id = typeof row.id === "string" && row.id.trim() ? row.id.trim() : "";
  if (!id) return null;
  return {
    id,
    platform: typeof row.platform === "string" ? row.platform : null,
    type: typeof row.type === "string" ? row.type : null,
    quantity: typeof row.quantity === "number" ? row.quantity : 1,
    price: row.price ?? row.from_price,
    title: typeof row.title === "string" ? row.title : null,
    from_price: typeof row.from_price === "number" ? row.from_price : null,
  };
}

function asPackages(value: unknown): ComposerPackage[] {
  if (!Array.isArray(value)) return [];
  const out: ComposerPackage[] = [];
  for (const item of value) {
    const pkg = normalizePackage(item);
    if (pkg) out.push(pkg);
  }
  return out;
}

/** Same list as the profile hire modal: all packages except facebook. */
export function hirePackagesFromOffers(packages: unknown): ComposerPackage[] {
  return asPackages(packages).filter((pkg) => pkg.platform !== "facebook");
}

function packageLabel(pkg: ComposerPackage, lang: "el" | "en"): string | null {
  if (pkg.platform && pkg.type) {
    return packageTitle(
      pkg.platform as PackagePlatform,
      pkg.type as PackageType,
      pkg.quantity || 1,
      lang
    );
  }
  if (pkg.title?.trim()) return pkg.title.trim();
  return null;
}

/** Unique service titles for the picker; falls back to Story/Post/Reel when empty. */
export function proposalServiceTitles(packages: ComposerPackage[], lang: "el" | "en"): string[] {
  const labels = packages
    .map((pkg) => packageLabel(pkg, lang))
    .filter((label): label is string => !!label);
  const unique = [...new Set(labels)].slice(0, 12);
  return unique.length ? unique : [...FALLBACK_SERVICES];
}

/** Priced extras the creator offers (same shape the profile modal uses). */
export function proposalExtrasFromOffers(extras: unknown): ComposerExtra[] {
  if (!Array.isArray(extras)) return [];
  const out: ComposerExtra[] = [];
  for (const item of extras) {
    if (!item || typeof item !== "object") continue;
    const row = item as { key?: unknown; price?: unknown; from_price?: unknown };
    const key = typeof row.key === "string" ? row.key : "";
    if (!(key in EXTRA_LABEL)) continue;
    const price = integerEuro(row.price ?? row.from_price);
    if (!price) continue;
    out.push({ key: key as RateCardExtraKey, price });
  }
  return out;
}

export function packagePriceEuro(pkg: ComposerPackage | null | undefined): number {
  if (!pkg) return 0;
  return integerEuro(pkg.price ?? pkg.from_price) ?? 0;
}

export function findPackageByTitle(packages: ComposerPackage[], title: string): ComposerPackage | null {
  return packages.find((pkg) => packageTitles(pkg).includes(title)) ?? null;
}

export function findPackageById(packages: ComposerPackage[], id: string | null): ComposerPackage | null {
  if (!id) return null;
  return packages.find((pkg) => pkg.id === id) ?? null;
}

export function selectedExtraTotal(extras: ComposerExtra[], selectedKeys: string[]): number {
  return extras.reduce((sum, extra) => sum + (selectedKeys.includes(extra.key) ? extra.price : 0), 0);
}

export function composerBudgetFloor(input: {
  pkg: ComposerPackage | null;
  extras: ComposerExtra[];
  selectedKeys: string[];
  minRate: unknown;
}): number {
  return collaborationMinimum({
    hasPackage: !!input.pkg,
    packagePrice: packagePriceEuro(input.pkg),
    extraTotal: selectedExtraTotal(input.extras, input.selectedKeys),
    minRate: input.minRate,
  });
}

/** Prefill budget when the user picks a service. */
export function budgetAfterServiceSelect(input: {
  packages: ComposerPackage[];
  title: string;
  extras: ComposerExtra[];
  selectedKeys: string[];
  minRate: unknown;
}): { type: string; packageId: string | null; budget: string } {
  const match = findPackageByTitle(input.packages, input.title);
  const floor = composerBudgetFloor({
    pkg: match,
    extras: input.extras,
    selectedKeys: input.selectedKeys,
    minRate: input.minRate,
  });
  return {
    type: input.title,
    packageId: match?.id ?? null,
    budget: String(floor),
  };
}

/** Adjust budget when toggling an extra checkbox. */
export function budgetAfterExtraToggle(input: {
  pkg: ComposerPackage | null;
  extras: ComposerExtra[];
  selectedKeys: string[];
  key: string;
  price: number;
  currentBudget: string;
  minRate: unknown;
}): { selectedKeys: string[]; budget: string } {
  const selected = input.selectedKeys.includes(input.key);
  const nextKeys = selected
    ? input.selectedKeys.filter((item) => item !== input.key)
    : [...input.selectedKeys, input.key];
  const nextFloor = composerBudgetFloor({
    pkg: input.pkg,
    extras: input.extras,
    selectedKeys: nextKeys,
    minRate: input.minRate,
  });
  const current = parseEuroNumber(input.currentBudget) ?? 0;
  const delta = selected ? -input.price : input.price;
  return {
    selectedKeys: nextKeys,
    budget: String(Math.max(nextFloor, current + delta)),
  };
}

export function isBudgetTooLow(budget: string, floor: number): boolean {
  if (floor <= 0 || budget.trim() === "") return false;
  const parsed = parseEuroNumber(budget);
  return parsed == null || parsed < floor;
}

export { EXTRA_LABEL };
