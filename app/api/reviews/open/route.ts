import { NextResponse } from "next/server";
import { supabaseService } from "@/lib/apiAuth";
import { isCampaignEligibleForReview, isProposalEligibleForReview } from "@/lib/reviewEligibility";
import { publicProfilePath } from "@/lib/profileSlug";
import { parseReviewOpenToken, reviewOpenDestination } from "@/lib/reviewInvite";
import { siteUrl } from "@/lib/proposalMail";

export const runtime = "nodejs";

function requestLang(req: Request): "el" | "en" {
  const lang = new URL(req.url).searchParams.get("lang");
  return lang === "en" ? "en" : "el";
}

function invalidLinkMessage(lang: "el" | "en"): string {
  return lang === "en"
    ? "This review link is invalid or expired."
    : "Ο σύνδεσμος αξιολόγησης δεν είναι έγκυρος.";
}

function notFoundMessage(lang: "el" | "en"): string {
  return lang === "en" ? "This collaboration was not found." : "Η συνεργασία δεν βρέθηκε.";
}

function declinedMessage(lang: "el" | "en"): string {
  return lang === "en"
    ? "You already chose not to review this collaboration."
    : "Έχετε ήδη επιλέξει να μην αξιολογήσετε αυτή τη συνεργασία.";
}

function completionMessage(lang: "el" | "en"): string {
  return lang === "el"
    ? "Μπορείτε να αξιολογήσετε μόνο αφού επιβεβαιωθεί η παράδοση / ολοκληρωθεί πραγματικά η συνεργασία — όχι μόνο μετά την αποδοχή της συμφωνίας."
    : "You can review only after the deliverable has been confirmed or the collaboration is actually completed — not merely after the agreement is accepted.";
}

/** GET ?t=… — validate signed review-open token and return destination path. */
export async function GET(req: Request) {
  try {
    const url = new URL(req.url);
    const t = url.searchParams.get("t") || "";
    const lang = requestLang(req);
    const payload = parseReviewOpenToken(t);
    if (!payload) {
      return NextResponse.json({ error: invalidLinkMessage(lang) }, { status: 400 });
    }

    const admin = supabaseService();
    let profileUrl: string | null = null;
    let eligible = false;
    let declined = false;
    let found = false;

    if (payload.source === "proposal") {
      const { data: proposal } = await admin
        .from("proposals")
        .select(
          "id, influencer_id, status, influencer_agreement_accepted, brand_agreement_accepted, delivery_confirmed_at, auto_completed_at, brand_review_prompts_declined_at, influencer_review_prompts_declined_at"
        )
        .eq("id", payload.id)
        .maybeSingle();

      if (proposal) {
        found = true;
        declined =
          payload.party === "brand"
            ? !!proposal.brand_review_prompts_declined_at
            : !!proposal.influencer_review_prompts_declined_at;
        eligible = isProposalEligibleForReview(proposal);
        if (payload.party === "brand" && proposal.influencer_id) {
          const { data: inf } = await admin
            .from("influencers")
            .select("profile_slug")
            .eq("id", proposal.influencer_id)
            .maybeSingle();
          const slug = typeof inf?.profile_slug === "string" ? inf.profile_slug : null;
          profileUrl = `${siteUrl()}${publicProfilePath(slug, proposal.influencer_id)}`;
        }
      }
    } else {
      const { data: application } = await admin
        .from("campaign_applications")
        .select(
          "id, influencer_id, status, deliverable_status, delivery_confirmed_at, auto_completed_at, brand_review_prompts_declined_at, influencer_review_prompts_declined_at"
        )
        .eq("id", payload.id)
        .maybeSingle();

      if (application) {
        found = true;
        declined =
          payload.party === "brand"
            ? !!application.brand_review_prompts_declined_at
            : !!application.influencer_review_prompts_declined_at;
        eligible = isCampaignEligibleForReview(application);
        if (payload.party === "brand" && application.influencer_id) {
          const { data: inf } = await admin
            .from("influencers")
            .select("profile_slug")
            .eq("id", application.influencer_id)
            .maybeSingle();
          const slug = typeof inf?.profile_slug === "string" ? inf.profile_slug : null;
          profileUrl = `${siteUrl()}${publicProfilePath(slug, application.influencer_id)}`;
        }
      }
    }

    if (!found) {
      return NextResponse.json({ error: notFoundMessage(lang) }, { status: 404 });
    }
    if (declined) {
      return NextResponse.json({ error: declinedMessage(lang) }, { status: 410 });
    }
    if (!eligible) {
      return NextResponse.json({ error: completionMessage(lang) }, { status: 403 });
    }

    const destination = reviewOpenDestination(payload, { profileUrl });
    // Client navigates relative paths; strip site origin if present.
    const path = destination.startsWith("http")
      ? destination.replace(siteUrl(), "") || "/"
      : destination;

    return NextResponse.json({
      ok: true,
      party: payload.party,
      rating: payload.rating,
      source: payload.source,
      proposalId: payload.id,
      applicationId: payload.source === "campaign" ? payload.id : undefined,
      destination: path,
    });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : "Error";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
