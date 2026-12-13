/**
 * Shared floor validation for brand POST /api/proposals and creator-offer.
 * Server remains the authority; callers still insert with the returned extras.
 */

import { parseEuroNumber } from "@/lib/formatEuro";
import {
  budgetFloorMessage,
  collaborationFloor,
  type StoredProposalExtra,
} from "@/lib/proposalFloor";

export type ProposalFloorOk = {
  ok: true;
  extras: StoredProposalExtra[];
};

export type ProposalFloorFail = {
  ok: false;
  status: 400;
  body: {
    error: string;
    message: { el: string; en: string };
  };
};

export function validateProposalFloor(input: {
  packages: unknown;
  rateCard: unknown;
  serviceType: string;
  packageId?: string | null;
  extraKeys?: unknown;
  minRate?: unknown;
  budget: string;
}): ProposalFloorOk | ProposalFloorFail {
  const floor = collaborationFloor({
    packages: input.packages,
    rateCard: input.rateCard,
    serviceType: input.serviceType,
    packageId: input.packageId,
    extraKeys: input.extraKeys,
    minRate: input.minRate,
  });

  if (floor && !floor.ok) {
    const unknownPackage = floor.reason === "unknown_package";
    return {
      ok: false,
      status: 400,
      body: {
        error: unknownPackage ? "Unknown package" : "Unknown extra",
        message: unknownPackage
          ? { el: "Το πακέτο δεν βρέθηκε.", en: "That package was not found." }
          : { el: "Κάποιο extra δεν είναι διαθέσιμο.", en: "One of the extras is not available." },
      },
    };
  }

  if (floor && floor.ok && floor.floor > 0) {
    const amount = parseEuroNumber(input.budget);
    if (amount == null || amount < floor.floor) {
      return {
        ok: false,
        status: 400,
        body: {
          error: budgetFloorMessage(floor.floor, "en"),
          message: {
            el: budgetFloorMessage(floor.floor, "el"),
            en: budgetFloorMessage(floor.floor, "en"),
          },
        },
      };
    }
  }

  return { ok: true, extras: floor && floor.ok ? floor.extras : [] };
}
