import { NextResponse } from "next/server";
import { supabaseService } from "@/lib/apiAuth";
import { requireActor } from "@/lib/proposalAccess";
import { validateProposalFloor } from "@/lib/proposalCreateValidate";
import { proposalExtrasChatLine } from "@/lib/proposalFloor";
import { deferAfterResponse, pushParty } from "@/lib/proposalNotify";
import { parsePublishDeadline } from "@/lib/publishDeadline";
import { cleanBudget, clipText, normEmail } from "@/lib/proposalParty";
import { formatEuroAmount } from "@/lib/formatEuro";

async function insertProposal(row: Record<string, unknown>): Promise<{ id: string | number } | { error: string }> {
  const admin = supabaseService();
  const payload: Record<string, unknown> = { ...row };
  let lastError = "Could not save the proposal";
  for (let attempt = 0; attempt < 5; attempt++) {
    const result = await admin.from("proposals").insert([payload]).select("id").single();
    if (!result.error && result.data) return { id: result.data.id as string | number };
    lastError = result.error?.message || lastError;
    if (/initiated_by/i.test(lastError) && "initiated_by" in payload) {
      // Column not migrated yet — creator offers require it.
      return {
        error:
          "Creator offers are not available yet. Please try again after the latest update.",
      };
    }
    if (/brand_id/i.test(lastError) && "brand_id" in payload) {
      delete payload.brand_id;
      continue;
    }
    if (/counter_proposal_status/i.test(lastError) && "counter_proposal_status" in payload) {
      delete payload.counter_proposal_status;
      continue;
    }
    break;
  }
  return { error: lastError };
}

async function insertInfluencerMessage(row: Record<string, unknown>): Promise<void> {
  const admin = supabaseService();
  const payload: Record<string, unknown> = { ...row };
  for (let attempt = 0; attempt < 5; attempt++) {
    const result = await admin.from("messages").insert([payload]);
    if (!result.error) return;
    const message = result.error.message || "";
    if (/attachments/i.test(message) && "attachments" in payload) {
      delete payload.attachments;
      continue;
    }
    if (/email_sent/i.test(message) && "email_sent" in payload) {
      delete payload.email_sent;
      continue;
    }
    if (/admin_notified/i.test(message) && "admin_notified" in payload) {
      delete payload.admin_notified;
      continue;
    }
    if (/sent_via_email/i.test(message) && "sent_via_email" in payload) {
      delete payload.sent_via_email;
      continue;
    }
    throw new Error(message || "Could not save the offer message");
  }
}

async function resolveBrandAccount(email: string): Promise<{
  brandId: string;
  brandEmail: string;
  brandName: string;
} | null> {
  const normalized = normEmail(email);
  if (!normalized) return null;
  const admin = supabaseService();
  const priv = await admin
    .from("brand_private")
    .select("brand_id, contact_email")
    .ilike("contact_email", normalized)
    .maybeSingle();
  if (!priv.error && priv.data?.brand_id) {
    const brand = await admin
      .from("brands")
      .select("id, brand_name")
      .eq("id", priv.data.brand_id)
      .maybeSingle();
    if (brand.data?.id) {
      return {
        brandId: String(brand.data.id),
        brandEmail: normalized,
        brandName: brand.data.brand_name || normalized,
      };
    }
  }
  const legacy = await admin
    .from("brands")
    .select("id, brand_name, contact_email")
    .ilike("contact_email", normalized)
    .maybeSingle();
  if (!legacy.error && legacy.data?.id) {
    return {
      brandId: String(legacy.data.id),
      brandEmail: normalized,
      brandName: legacy.data.brand_name || normalized,
    };
  }
  return null;
}

export async function POST(request: Request) {
  try {
    const session = await requireActor(request);
    if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    if (!session.actor.influencerId) {
      return NextResponse.json(
        {
          error: "Συνδεθείτε ως δημιουργός για να στείλετε προσφορά.",
          message: {
            el: "Συνδεθείτε ως δημιουργός για να στείλετε προσφορά.",
            en: "Sign in as a creator to send an offer.",
          },
        },
        { status: 403 }
      );
    }

    const body = await request.json().catch(() => ({}));
    const conversationId = clipText(body.conversationId, 80);
    const service = clipText(body.serviceType, 120);
    const budget = cleanBudget(body.budget);
    const message = clipText(body.message, 4000);
    const deadline = parsePublishDeadline(body.publishDeadline);
    if (!deadline.ok) {
      return NextResponse.json(
        {
          error: "Η προθεσμία δημοσίευσης δεν είναι έγκυρη ημερομηνία.",
          message: {
            el: "Η προθεσμία δημοσίευσης δεν είναι έγκυρη ημερομηνία.",
            en: "The publication deadline is not a valid date.",
          },
        },
        { status: 400 }
      );
    }
    if (!conversationId || !service || !budget) {
      return NextResponse.json(
        {
          error: "Συμπληρώστε υπηρεσία, budget και συνομιλία.",
          message: {
            el: "Συμπληρώστε υπηρεσία, budget και συνομιλία.",
            en: "Enter a service, budget, and conversation.",
          },
        },
        { status: 400 }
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
      return NextResponse.json(
        {
          error: "Η επιχείρηση δεν έχει λογαριασμό στην πλατφόρμα.",
          message: {
            el: "Η επιχείρηση δεν έχει λογαριασμό στην πλατφόρμα.",
            en: "This brand does not have an account on the platform.",
          },
        },
        { status: 400 }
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

    // Refuse a duplicate pending proposal between the same brand and creator.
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
    if (pendingError) {
      // brand_id may be missing on older schemas — fall back to email.
      const fallback = await admin
        .from("proposals")
        .select("id")
        .eq("influencer_id", influencerId)
        .ilike("brand_email", brand.brandEmail)
        .eq("status", "pending")
        .limit(1);
      if ((fallback.data?.length || 0) > 0) {
        return NextResponse.json(
          {
            error: "Υπάρχει ήδη εκκρεμής πρόταση με αυτή την επιχείρηση.",
            message: {
              el: "Υπάρχει ήδη εκκρεμής πρόταση με αυτή την επιχείρηση.",
              en: "A pending proposal already exists with this brand.",
            },
            code: "duplicate_pending_proposal",
            proposalId: fallback.data![0].id,
          },
          { status: 409 }
        );
      }
    } else if ((pendingRows?.length || 0) > 0) {
      return NextResponse.json(
        {
          error: "Υπάρχει ήδη εκκρεμής πρόταση με αυτή την επιχείρηση.",
          message: {
            el: "Υπάρχει ήδη εκκρεμής πρόταση με αυτή την επιχείρηση.",
            en: "A pending proposal already exists with this brand.",
          },
          code: "duplicate_pending_proposal",
          proposalId: pendingRows![0].id,
        },
        { status: 409 }
      );
    }

    const selectedExtras = floorCheck.extras;
    const brandName = conversation.brand_name || brand.brandName;
    const saved = await insertProposal({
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
    });
    if ("error" in saved) return NextResponse.json({ error: saved.error }, { status: 500 });

    const content = `Νέα προσφορά: ${service} | Budget: ${formatEuroAmount(budget) || budget}${proposalExtrasChatLine(selectedExtras)}${message ? `\n\n${message}` : ""}`;
    const now = new Date().toISOString();
    try {
      await admin.from("conversations").update({ proposal_id: saved.id, closed_at: null }).eq("id", conversationId);
      await insertInfluencerMessage({
        conversation_id: conversationId,
        sender_id: influencerId,
        sender_type: "influencer",
        content: content.slice(0, 5000),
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
        .eq("id", conversationId);
    } catch (error) {
      console.error("[creator-offer chat]", error instanceof Error ? error.message : "failed");
    }

    const creatorName = profile.data.display_name || "Influencer";
    deferAfterResponse(async () => {
      await pushParty({
        type: "proposal_new",
        side: "brand",
        influencerId,
        brandEmail: brand.brandEmail,
        conversationId,
        payload: {
          title: "Νέα προσφορά συνεργασίας",
          body: `${creatorName}: ${service} | ${formatEuroAmount(budget) || budget}`,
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
