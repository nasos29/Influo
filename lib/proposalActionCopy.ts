export type ProposalDecision = "accept" | "reject";

const FAIL: Record<"el" | "en", Record<ProposalDecision, string>> = {
  el: { accept: "Αποτυχία αποδοχής", reject: "Αποτυχία απόρριψης" },
  en: { accept: "Could not accept", reject: "Could not decline" },
};

const SUCCESS: Record<"el" | "en", Record<ProposalDecision, string>> = {
  el: {
    accept: "Η προσφορά έγινε αποδεκτή.",
    reject: "Η προσφορά απορρίφθηκε.",
  },
  en: {
    accept: "The offer was accepted.",
    reject: "The offer was declined.",
  },
};

const SENT: Record<"el" | "en", { brand: string; creator: string }> = {
  el: { brand: "Η πρόταση στάλθηκε.", creator: "Η προσφορά στάλθηκε." },
  en: { brand: "Proposal sent.", creator: "Offer sent." },
};

export function proposalDecisionFailMessage(
  lang: "el" | "en",
  action: ProposalDecision
): string {
  return FAIL[lang][action];
}

export function proposalDecisionSuccessMessage(
  lang: "el" | "en",
  action: ProposalDecision
): string {
  return SUCCESS[lang][action];
}

export function proposalSentMessage(
  lang: "el" | "en",
  mode: "brand" | "creator"
): string {
  return SENT[lang][mode];
}

export function proposalErrorPrefix(lang: "el" | "en"): string {
  return lang === "el" ? "Σφάλμα: " : "Error: ";
}
