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
    const guarded = await guardProposalAction(request, body.proposalId, "reject", preferred);
    if (isGuardFailure(guarded)) return guarded;

    const proposal = guarded.proposal;
    const patch: Record<string, unknown> = { status: "rejected" };
    if ((proposal.counter_proposal_status || "").toLowerCase() === "pending") {
      patch.counter_proposal_status = "rejected";
    }
    const { error } = await supabaseService().from("proposals").update(patch).eq("id", proposal.id);
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });

    const creatorOffer = isCreatorInitiated(proposal);
    deferAfterResponse(async () => {
      const influencer = await influencerContact(proposal.influencer_id);
      const email = proposal.brand_email;
      if (creatorOffer) {
        await Promise.all([
          pushParty({
            type: "proposal_rejected",
            side: "influencer",
            influencerId: proposal.influencer_id,
            brandEmail: email,
            payload: {
              title: "Η προσφορά απορρίφθηκε",
              body: `${proposal.brand_name || "Επιχείρηση"} απέρριψε την προσφορά σας.`,
              url: "/dashboard",
              tag: "proposal-rejected",
            },
          }),
          refreshInfluencerTrustMetrics(supabaseService(), String(proposal.influencer_id)),
        ]);
        return;
      }
      await Promise.all([
        mailProposalDecision({
          accepted: false,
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
          type: "proposal_rejected",
          side: "brand",
          influencerId: proposal.influencer_id,
          brandEmail: email,
          payload: {
            title: "Η πρόταση απορρίφθηκε",
            body: `${influencer.name} απέρριψε την πρότασή σας.`,
            url: "/brand/dashboard",
            tag: "proposal-rejected",
          },
        }),
        refreshInfluencerTrustMetrics(supabaseService(), String(proposal.influencer_id)),
      ]);
    });
    return NextResponse.json({ success: true });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Could not reject the proposal";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
