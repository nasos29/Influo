/**
 * ApproveNew: when Instagram OAuth already supplied audience demographics,
 * treat analytics as verified and skip Gemini insights vision.
 */

import { hasAudienceDemographics } from "@/lib/audience";

export function shouldTrustInstagramOauthAudience(opts: {
  hasActiveInstagramConnection: boolean;
  audience_male_percent?: number | null;
  audience_female_percent?: number | null;
  audience_top_age?: string | null;
}): boolean {
  if (!opts.hasActiveInstagramConnection) return false;
  return hasAudienceDemographics({
    audience_male_percent: opts.audience_male_percent,
    audience_female_percent: opts.audience_female_percent,
    audience_top_age: opts.audience_top_age,
  });
}

/** Synthetic insights-check result when OAuth Instagram audience is trusted. */
export function instagramOauthAudienceInsightsResult(): {
  passed: boolean;
  analytics_verified: boolean;
  reason: string;
  note: string | null;
} {
  return {
    passed: true,
    analytics_verified: true,
    reason: "instagram_oauth_audience",
    note: null,
  };
}
