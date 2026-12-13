import { NextResponse } from "next/server";
import { supabaseService } from "@/lib/apiAuth";
import { requireActor, resolveBrandAccount, type BrandAccount } from "@/lib/proposalAccess";
import { insertMessage } from "@/lib/proposalChat";
import { proposalChatMessageContent } from "@/lib/proposalChatContent";
import { validateProposalFloor } from "@/lib/proposalCreateValidate";
import { duplicatePendingProposalResponse, insertProposal } from "@/lib/proposalInsert";
import { deferAfterResponse, pushParty } from "@/lib/proposalNotify";
import { parsePublishDeadline } from "@/lib/publishDeadline";
import { cleanBudget, clipText } from "@/lib/proposalParty";
import { formatEuroAmount } from "@/lib/formatEuro";

const CREATOR_OFFER_NO_STORE = { "Cache-Control": "private, no-store" } as const;

function jsonNoStore(body: Record<string, unknown>, status: number) {
  return NextResponse.json(body, { status, headers: CREATOR_OFFER_NO_STORE });
}

function bilingualJson(
  el: string,
  en: string,
  status: number,
  extra?: Record<string, unknown>
) {
  return NextResponse.json(
    { error: el, message: { el, en }, ...extra },
    { status }
  );
}

async function findPendingProposalId(
  influencerId: string,
  brand: BrandAccount
): Promise<string | number | null> {
  const admin = supabaseService();
  let pendingQuery = admin
    .from("proposals")
    .select("id")
    .eq("influencer_id", influencerId)
    .eq("status", "pending")
    .limit(1);
  if (brand.brandId) {
    pendingQuery = pendingQuery.eq("brand_id", brand.brandId);
  } else {
    pendingQuery = pendingQuery.ilike("brand_email", brand.brandEmail);
  }
  const { data: pendingRows, error: pendingError } = await pendingQuery;
  if (!pendingError) {
    return pendingRows?.[0]?.id ?? null;
  }
  // brand_id may be missing on older schemas — fall back to email.
  const fallback = await admin
    .from("proposals")
    .select("id")
    .eq("influencer_id", influencerId)
    .ilike("brand_email", brand.brandEmail)
    .eq("status", "pending")
    .limit(1);
  return fallback.data?.[0]?.id ?? null;
}

async function attachOfferToConversation(args: {
  conversationId: string;
  influencerId: string;
  proposalId: string | number;
  content: string;
}): Promise<void> {
  const admin = supabaseService();
  const now = new Date().toISOString();
  await admin
    .from("conversations")
    .update({ proposal_id: args.proposalId, closed_at: null })
    .eq("id", args.conversationId);
  await insertMessage({
    conversation_id: args.conversationId,
    sender_id: args.influencerId,
    sender_type: "influencer",
    content: args.content.slice(0, 5000),
    read: false,
    sent_via_email: false,
    email_sent: false,
    admin_notified: false,
  });
  await admin
    .from("conversations")
    .update({
      last_message_at: now,
      last_activity_influencer: now,
      closed_at: null,
    })
    .eq("id", args.conversationId);
}

function parseOfferBody(body: Record<string, unknown>) {
  const conversationId = clipText(body.conversationId, 80);
  const service = clipText(body.serviceType, 120);
  const budget = cleanBudget(body.budget);
  const message = clipText(body.message, 4000);
  const deadline = parsePublishDeadline(body.publishDeadline);
  return { conversationId, service, budget, message, deadline, body };
}

export async function GET(request: Request) {
  try {
    const session = await requireActor(request);
    if (!session) return jsonNoStore({ error: "Unauthorized" }, 401);
    if (!session.actor.influencerId) return jsonNoStore({ error: "Forbidden" }, 403);

    const conversationId = clipText(new URL(request.url).searchParams.get("conversationId"), 80);
    if (!conversationId) return jsonNoStore({ error: "conversationId required" }, 400);

    const admin = supabaseService();
    const { data: conversation, error: convError } = await admin
      .from("conversations")
      .select("id, influencer_id, brand_email")
      .eq("id", conversationId)
      .maybeSingle();
    if (convError || !conversation) {
      return jsonNoStore({ error: "Conversation not found" }, 404);
    }
    if (String(conversation.influencer_id) !== session.actor.influencerId) {
      return jsonNoStore({ error: "Forbidden" }, 403);
    }

    const brand = await resolveBrandAccount(String(conversation.brand_email || ""));
    return jsonNoStore({ available: brand != null }, 200);
  } catch (error) {
    const message = error instanceof Error ? error.message : "Could not check offer availability";
    console.error("[creator-offer GET]", message);
    return jsonNoStore({ error: message }, 500);
  }
}

export async function POST(request: Request) {
  try {
    const session = await requireActor(request);
    if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    if (!session.actor.influencerId) {
      return bilingualJson(
        "Συνδεθείτε ως δημιουργός για να στείλετε προσφορά.",
        "Sign in as a creator to send an offer.",
        403
      );
    }

    const raw = await request.json().catch(() => ({}));
    const { conversationId, service, budget, message, deadline, body } = parseOfferBody(
      raw as Record<string, unknown>
    );
    if (!deadline.ok) {
      return bilingualJson(
        "Η προθεσμία δημοσίευσης δεν είναι έγκυρη ημερομηνία.",
        "The publication deadline is not a valid date.",
        400
      );
    }
    if (!conversationId || !service || !budget) {
      return bilingualJson(
        "Συμπληρώστε υπηρεσία, budget και συνομιλία.",
        "Enter a service, budget, and conversation.",
        400
      );
    }

    const admin = supabaseService();
    const { data: conversation, error: convError } = await admin
      .from("conversations")
      .select("id, influencer_id, brand_email, brand_name, closed_at, proposal_id")
      .eq("id", conversationId)
      .maybeSingle();
    if (convError || !conversation) {
      return NextResponse.json({ error: "Conversation not found" }, { status: 404 });
    }
    if (String(conversation.influencer_id) !== session.actor.influencerId) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const brand = await resolveBrandAccount(String(conversation.brand_email || ""));
    if (!brand) {
      return bilingualJson(
        "Η επιχείρηση δεν έχει λογαριασμό στην πλατφόρμα.",
        "This brand does not have an account on the platform.",
        400
      );
    }

    const influencerId = session.actor.influencerId;
    const profile = await admin
      .from("influencers")
      .select("id, display_name, service_packages, rate_card, min_rate")
      .eq("id", influencerId)
      .maybeSingle();
    if (!profile.data) return NextResponse.json({ error: "Influencer not found" }, { status: 404 });

    const floorCheck = validateProposalFloor({
      packages: profile.data.service_packages,
      rateCard: profile.data.rate_card,
      serviceType: service,
      packageId: typeof body.packageId === "string" ? body.packageId : null,
      extraKeys: body.extras,
      minRate: profile.data.min_rate,
      budget,
    });
    if (!floorCheck.ok) {
      return NextResponse.json(floorCheck.body, { status: floorCheck.status });
    }

    const pendingId = await findPendingProposalId(influencerId, brand);
    if (pendingId != null) {
      return duplicatePendingProposalResponse(pendingId);
    }

    const selectedExtras = floorCheck.extras;
    const brandName = conversation.brand_name || brand.brandName;
    const saved = await insertProposal(
      {
        influencer_id: influencerId,
        brand_name: brandName,
        brand_email: brand.brandEmail,
        brand_id: brand.brandId,
        service_type: service,
        budget,
        message: message || null,
        status: "pending",
        counter_proposal_status: "none",
        selected_extras: selectedExtras,
        publish_deadline: deadline.date,
        initiated_by: "creator",
      },
      { requireInitiatedBy: true }
    );
    if ("error" in saved) return NextResponse.json({ error: saved.error }, { status: 500 });

    const content = proposalChatMessageContent({
      kind: "offer",
      service,
      budget,
      extras: selectedExtras,
      message,
    });
    try {
      await attachOfferToConversation({
        conversationId,
        influencerId,
        proposalId: saved.id,
        content,
      });
    } catch (error) {
      console.error("[creator-offer chat]", error instanceof Error ? error.message : "failed");
    }

    const creatorName = profile.data.display_name || "Influencer";
    const pushBody = `${creatorName}: ${service} | ${formatEuroAmount(budget) || budget}`;
    deferAfterResponse(async () => {
      await pushParty({
        type: "proposal_new",
        side: "brand",
        influencerId,
        brandEmail: brand.brandEmail,
        conversationId,
        payload: {
          title: "Νέα προσφορά συνεργασίας",
          body: pushBody,
          url: "/brand/dashboard?tab=proposals",
          tag: "proposal",
        },
      });
    });

    return NextResponse.json({ success: true, proposalId: saved.id });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Could not send the offer";
    console.error("[creator-offer]", message);
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
