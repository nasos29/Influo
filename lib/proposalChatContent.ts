import { formatEuroAmount } from "@/lib/formatEuro";
import { proposalExtrasChatLine, type SavedProposalExtra } from "@/lib/proposalFloor";

/** Chat message body for a new brand proposal or creator offer. */
export function proposalChatMessageContent(args: {
  kind: "proposal" | "offer";
  service: string;
  budget: string;
  extras: SavedProposalExtra[];
  message?: string | null;
}): string {
  const label = args.kind === "offer" ? "Νέα προσφορά" : "Νέα πρόταση";
  const amount = formatEuroAmount(args.budget) || args.budget;
  const extras = proposalExtrasChatLine(args.extras);
  const note = args.message?.trim();
  const noteBlock = note ? `\n\n${note}` : "";
  return `${label}: ${args.service} | Budget: ${amount}${extras}${noteBlock}`;
}
