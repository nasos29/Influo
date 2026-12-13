import { NextResponse } from "next/server";
import { supabaseService } from "@/lib/apiAuth";
import {
  brandHasAccount,
  guardProposalAction,
  influencerContact,
  isGuardFailure,
  loadProposal,
} from "@/lib/proposalAccess";
import { mailProposalDecision } from "@/lib/proposalMail";
import { deferAfterResponse, pushParty } from "@/lib/proposalNotify";
import { refreshInfluencerTrustMetrics } from "@/lib/influencerMetrics";
import { acceptRejectPreferredParty, isCreatorInitiated } from "@/lib/proposalParty";

export async function POST(request: Request) {
  try {
    const body = await request.json().catch(() => ({}));
    const preview = body.proposalId != null ? await loadProposal(String(body.proposalId).trim()) : null;
    const preferred = acceptRejectPreferredParty(preview);
    const guarded = await guardProposalAction(request, body.proposalId, "accept", preferred);
    if (isGuardFailure(guarded)) return guarded;

    const { error } = await supabaseService()
      .from("proposals")
      .update({ status: "accepted" })
      .eq("id", guarded.proposal.id);
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });

    const proposal = guarded.proposal;
    const creatorOffer = isCreatorInitiated(proposal);
    deferAfterResponse(async () => {
      const influencer = await influencerContact(proposal.influencer_id);
      const email = proposal.brand_email;
      if (creatorOffer) {
        await Promise.all([
          pushParty({
            type: "proposal_accepted",
            side: "influencer",
            influencerId: proposal.influencer_id,
            brandEmail: email,
            payload: {
              title: "Η προσφορά έγινε αποδεκτή",
              body: `${proposal.brand_name || "Επιχείρηση"} αποδέχτηκε την προσφορά σας.`,
              url: "/dashboard",
              tag: "proposal-accepted",
            },
          }),
          refreshInfluencerTrustMetrics(supabaseService(), String(proposal.influencer_id)),
        ]);
        return;
      }
      await Promise.all([
        mailProposalDecision({
          accepted: true,
          brandEmail: email,
          brandName: proposal.brand_name || "Επιχείρηση",
          influencerName: influencer.name,
          brandHasAccount: email ? await brandHasAccount(email) : false,
          service: proposal.service_type || "",
          budget: proposal.budget || "",
          proposalId: proposal.id,
          extras: proposal.selected_extras,
          publishDeadline: proposal.publish_deadline,
        }),
        pushParty({
          type: "proposal_accepted",
          side: "brand",
          influencerId: proposal.influencer_id,
          brandEmail: email,
          payload: {
            title: "Η πρόταση εγκρίθηκε",
            body: `${influencer.name} αποδέχτηκε την πρότασή σας.`,
            url: "/brand/dashboard",
            tag: "proposal-accepted",
          },
        }),
        refreshInfluencerTrustMetrics(supabaseService(), String(proposal.influencer_id)),
      ]);
    });
    return NextResponse.json({ success: true });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Could not accept the proposal";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
