/**
 * Summarize Instagram follower_demographics (age + gender) into Influo audience fields
 * that pass validateAudienceInput / hasAudienceDemographics.
 */

import { isValidAgeRange } from "@/lib/audience";

export type AudienceDemographicsSummary = {
  malePercent: number;
  femalePercent: number;
  topAge: string;
};

type DemoResult = {
  dimension_values?: unknown;
  value?: unknown;
};

type BreakdownBlock = {
  dimension_keys?: unknown;
  results?: unknown;
};

function asNumber(v: unknown): number | null {
  if (typeof v === "number" && Number.isFinite(v) && v >= 0) return v;
  if (typeof v === "string" && /^\d+(\.\d+)?$/.test(v.trim())) {
    const n = Number(v);
    return Number.isFinite(n) && n >= 0 ? n : null;
  }
  return null;
}

/** Stringify only scalar dimension values — never `[object Object]`. */
function asScalarString(v: unknown): string | null {
  if (typeof v === "string") return v;
  if (typeof v === "number" || typeof v === "boolean" || typeof v === "bigint") {
    return String(v);
  }
  return null;
}

/** Extract results[] from Meta insights payload (data[] wrapper or bare total_value). */
export function extractDemographicsResults(raw: unknown): DemoResult[] {
  if (!raw || typeof raw !== "object") return [];
  const root = raw as {
    data?: Array<{ total_value?: { breakdowns?: BreakdownBlock[] } }>;
    total_value?: { breakdowns?: BreakdownBlock[] };
    breakdowns?: BreakdownBlock[];
  };

  const breakdowns =
    root.data?.[0]?.total_value?.breakdowns ??
    root.total_value?.breakdowns ??
    (Array.isArray(root.breakdowns) ? root.breakdowns : undefined);

  if (!Array.isArray(breakdowns)) return [];
  const out: DemoResult[] = [];
  for (const b of breakdowns) {
    if (!Array.isArray(b?.results)) continue;
    for (const r of b.results) {
      if (r && typeof r === "object") out.push(r as DemoResult);
    }
  }
  return out;
}

function normalizeGenderKey(raw: string): "male" | "female" | "other" | null {
  const s = raw.trim().toLowerCase();
  if (!s) return null;
  if (s === "m" || s === "male" || s === "man" || s === "men") return "male";
  if (s === "f" || s === "female" || s === "woman" || s === "women") return "female";
  // U / unknown / other — ignored for percent split
  return "other";
}

function pickByDimensionKeys(
  values: unknown[],
  keys: string[],
  want: "age" | "gender"
): string | null {
  if (keys.length !== values.length) return null;
  for (let i = 0; i < keys.length; i++) {
    const key = asScalarString(keys[i])?.toLowerCase() ?? "";
    if (!key || key === "timeframe") continue;
    if (want === "age" && (key === "age" || key.includes("age"))) {
      return asScalarString(values[i]) ?? "";
    }
    if (want === "gender" && (key === "gender" || key.includes("gender"))) {
      return asScalarString(values[i]) ?? "";
    }
  }
  return null;
}

function pickByHeuristic(values: unknown[], want: "age" | "gender"): string | null {
  for (const v of values) {
    const s = asScalarString(v)?.trim() ?? "";
    if (!s || s.toLowerCase() === "this_month" || s.startsWith("last_")) continue;
    if (want === "age" && (isValidAgeRange(s) || /^\d{1,2}(-\d{1,2}|\+)$/.test(s))) return s;
    if (want === "gender" && /^(m|f|u|male|female|men|women|man|woman)$/i.test(s)) return s;
  }
  return null;
}

function pickBreakdownValue(
  values: unknown[],
  keys: string[] | null,
  want: "age" | "gender"
): string | null {
  if (!Array.isArray(values) || values.length === 0) return null;
  if (keys) {
    const byKey = pickByDimensionKeys(values, keys, want);
    if (byKey != null) return byKey;
  }
  return pickByHeuristic(values, want);
}

function breakdownKeysFromRaw(raw: unknown): string[] | null {
  if (!raw || typeof raw !== "object") return null;
  const root = raw as {
    data?: Array<{ total_value?: { breakdowns?: BreakdownBlock[] } }>;
    total_value?: { breakdowns?: BreakdownBlock[] };
    breakdowns?: BreakdownBlock[];
  };
  const blocks =
    root.data?.[0]?.total_value?.breakdowns ??
    root.total_value?.breakdowns ??
    root.breakdowns;
  const keys = Array.isArray(blocks) ? blocks[0]?.dimension_keys : null;
  if (!Array.isArray(keys)) return null;
  return keys
    .map((k) => asScalarString(k))
    .filter((k): k is string => k != null);
}

/**
 * Map Meta age breakdown → topAge (highest count, valid Influo age range).
 */
export function summarizeAgeDemographics(raw: unknown): string | null {
  const results = extractDemographicsResults(raw);
  const keys = breakdownKeysFromRaw(raw);
  let bestLabel: string | null = null;
  let bestCount = -1;
  for (const r of results) {
    const values = Array.isArray(r.dimension_values) ? r.dimension_values : [];
    const label = pickBreakdownValue(values, keys, "age");
    const count = asNumber(r.value);
    if (!label || count == null) continue;
    const normalized = label.replace(/\s+/g, "").replace("–", "-");
    if (!isValidAgeRange(normalized) && !isValidAgeRange(label)) continue;
    const stored = isValidAgeRange(normalized) ? normalized : label.trim();
    if (count > bestCount) {
      bestCount = count;
      bestLabel = stored;
    }
  }
  return bestLabel;
}

/**
 * Map Meta gender breakdown → male/female percents that sum to 100 (U ignored).
 * Returns null when there is no usable M/F mass.
 */
export function summarizeGenderDemographics(
  raw: unknown
): { malePercent: number; femalePercent: number } | null {
  const results = extractDemographicsResults(raw);
  const keys = breakdownKeysFromRaw(raw);
  let male = 0;
  let female = 0;
  for (const r of results) {
    const values = Array.isArray(r.dimension_values) ? r.dimension_values : [];
    const gRaw = pickBreakdownValue(values, keys, "gender");
    const count = asNumber(r.value);
    if (!gRaw || count == null) continue;
    const g = normalizeGenderKey(gRaw);
    if (g === "male") male += count;
    else if (g === "female") female += count;
  }
  const total = male + female;
  if (total <= 0) return null;
  let malePercent = Math.round((male / total) * 100);
  if (malePercent < 0) malePercent = 0;
  if (malePercent > 100) malePercent = 100;
  const femalePercent = 100 - malePercent;
  return { malePercent, femalePercent };
}

/**
 * Combine age + gender insight payloads into a compact audience summary.
 * Returns null if either side is missing / invalid for Influo storage.
 */
export function summarizeFollowerDemographics(
  ageRaw: unknown,
  genderRaw: unknown
): AudienceDemographicsSummary | null {
  const topAge = summarizeAgeDemographics(ageRaw);
  const gender = summarizeGenderDemographics(genderRaw);
  if (!topAge || !gender) return null;
  return {
    malePercent: gender.malePercent,
    femalePercent: gender.femalePercent,
    topAge,
  };
}

/** Map YouTube Analytics ageGroup dimension (e.g. age18-24, age65-) → Influo age range. */
export function mapYouTubeAgeGroup(raw: string | null | undefined): string | null {
  const s = String(raw || "")
    .trim()
    .toLowerCase()
    .replace(/^age/, "");
  if (!s) return null;
  if (s.endsWith("-") || s.endsWith("+")) {
    const n = Number(s.replace(/[-+]$/, ""));
    if (!Number.isInteger(n) || n < 13 || n > 80) return null;
    const label = `${n}+`;
    return isValidAgeRange(label) ? label : null;
  }
  const m = /^(\d{1,2})-(\d{1,2})$/.exec(s);
  if (!m) return null;
  const label = `${m[1]}-${m[2]}`;
  return isValidAgeRange(label) ? label : null;
}

export type YouTubeAnalyticsPercentRow = {
  dimensions: string[];
  viewerPercentage: number;
};

/**
 * Map YouTube Analytics ageGroup,gender rows (viewerPercentage) into Influo audience shape.
 * Male/female only (genderUserSpecified / genderUnknown ignored). Returns null when incomplete.
 */
function viewerPercentageOrNaN(value: unknown): number {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  return Number.NaN;
}

function accumulateYouTubeAgeGenderRow(
  row: YouTubeAnalyticsPercentRow,
  totals: { male: number; female: number; ageTotals: Map<string, number> }
): void {
  const pct = viewerPercentageOrNaN(row.viewerPercentage);
  if (!Number.isFinite(pct) || pct < 0) return;
  const dims = Array.isArray(row.dimensions) ? row.dimensions : [];
  // Expect [ageGroup, gender] from dimensions=ageGroup,gender
  const age = mapYouTubeAgeGroup(String(dims[0] ?? ""));
  const g = normalizeGenderKey(String(dims[1] ?? ""));
  if (g === "male") totals.male += pct;
  else if (g === "female") totals.female += pct;
  if (age && (g === "male" || g === "female")) {
    totals.ageTotals.set(age, (totals.ageTotals.get(age) || 0) + pct);
  }
}

function topAgeFromTotals(ageTotals: Map<string, number>): string | null {
  let bestAge: string | null = null;
  let bestPct = -1;
  for (const [age, pct] of ageTotals) {
    if (pct > bestPct) {
      bestPct = pct;
      bestAge = age;
    }
  }
  if (!bestAge || !isValidAgeRange(bestAge)) return null;
  return bestAge;
}

function clampMalePercent(male: number, genderTotal: number): number {
  let malePercent = Math.round((male / genderTotal) * 100);
  if (malePercent < 0) malePercent = 0;
  if (malePercent > 100) malePercent = 100;
  return malePercent;
}

export type YouTubeCountryShare = {
  code: string;
  percent: number;
};

/** Top country rows from YouTube Analytics (viewerPercentage), highest first. */
export function summarizeYouTubeCountryDemographics(
  countryRows: YouTubeAnalyticsPercentRow[] | null | undefined,
  limit = 8
): YouTubeCountryShare[] {
  if (!Array.isArray(countryRows) || countryRows.length === 0) return [];
  const totals = new Map<string, number>();
  for (const row of countryRows) {
    const pct = viewerPercentageOrNaN(row.viewerPercentage);
    if (!Number.isFinite(pct) || pct <= 0) continue;
    const code = String(row.dimensions?.[0] ?? "")
      .trim()
      .toUpperCase();
    if (!/^[A-Z]{2}$/.test(code)) continue;
    totals.set(code, (totals.get(code) || 0) + pct);
  }
  const cap = Number.isFinite(limit) && limit > 0 ? Math.floor(limit) : 8;
  return [...totals.entries()]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, cap)
    .map(([code, percent]) => ({
      code,
      percent: Math.round(percent * 10) / 10,
    }));
}

export function summarizeYouTubeAudienceDemographics(
  ageGenderRows: YouTubeAnalyticsPercentRow[] | null | undefined
): AudienceDemographicsSummary | null {
  if (!Array.isArray(ageGenderRows) || ageGenderRows.length === 0) return null;

  const totals = { male: 0, female: 0, ageTotals: new Map<string, number>() };
  for (const row of ageGenderRows) {
    accumulateYouTubeAgeGenderRow(row, totals);
  }

  const genderTotal = totals.male + totals.female;
  if (genderTotal <= 0) return null;

  const bestAge = topAgeFromTotals(totals.ageTotals);
  if (!bestAge) return null;

  const malePercent = clampMalePercent(totals.male, genderTotal);
  return {
    malePercent,
    femalePercent: 100 - malePercent,
    topAge: bestAge,
  };
}
