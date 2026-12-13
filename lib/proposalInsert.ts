import { NextResponse } from "next/server";
import { supabaseService } from "@/lib/apiAuth";

export type InsertProposalOptions = {
  /**
   * Creator offers need `initiated_by`. If the column is missing, fail instead of
   * dropping it (brand create drops and retries).
   */
  requireInitiatedBy?: boolean;
};

const INITIATED_BY_UNAVAILABLE =
  "Creator offers are not available yet. Please try again after the latest update.";

/**
 * Insert a proposals row, dropping optional columns that older schemas lack.
 */
export async function insertProposal(
  row: Record<string, unknown>,
  options?: InsertProposalOptions
): Promise<{ id: string | number } | { error: string }> {
  const admin = supabaseService();
  const payload: Record<string, unknown> = { ...row };
  let lastError = "Could not save the proposal";
  for (let attempt = 0; attempt < 5; attempt++) {
    const result = await admin.from("proposals").insert([payload]).select("id").single();
    if (!result.error && result.data) return { id: result.data.id as string | number };
    lastError = result.error?.message || lastError;
    if (/initiated_by/i.test(lastError) && "initiated_by" in payload) {
      if (options?.requireInitiatedBy) {
        return { error: INITIATED_BY_UNAVAILABLE };
      }
      delete payload.initiated_by;
      continue;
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

/** Shared 409 body when a pending proposal already exists for the brand↔creator pair. */
export function duplicatePendingProposalResponse(proposalId: string | number) {
  return NextResponse.json(
    {
      error: "Υπάρχει ήδη εκκρεμής πρόταση με αυτή την επιχείρηση.",
      message: {
        el: "Υπάρχει ήδη εκκρεμής πρόταση με αυτή την επιχείρηση.",
        en: "A pending proposal already exists with this brand.",
      },
      code: "duplicate_pending_proposal",
      proposalId,
    },
    { status: 409 }
  );
}
