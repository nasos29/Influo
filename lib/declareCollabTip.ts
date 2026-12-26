export const DECLARE_COLLAB_TIP_MARKER = "⟦influo:declare-collab⟧";
export const DECLARE_COLLAB_TIP_EL =
  "Μικρή υπενθύμιση: αν συμφωνήσετε συνεργασία, δηλώστε την με πρόταση μέσα στο Influo. Έτσι καταγράφεται επίσημα, μπαίνει στο προφίλ και στις συνεργασίες σας, μπορείτε να αφήσετε αξιολόγηση ο ένας στον άλλον και έχετε ιστορικό της συμφωνίας αν χρειαστεί. Είναι δωρεάν και παίρνει ένα λεπτό.";
export const DECLARE_COLLAB_TIP_EN =
  "A friendly reminder: if you agree on a collaboration, declare it with a proposal inside Influo. That records it officially, adds it to your profile and collaborations, lets you review each other and keeps a history of the agreement. It is free and takes a minute.";
export function isDeclareCollabTipMessage(content: string | null | undefined): boolean {
  return String(content || "").startsWith(DECLARE_COLLAB_TIP_MARKER);
}
export function declareCollabTipBody(lang: "el" | "en" = "el"): string {
  return lang === "en" ? DECLARE_COLLAB_TIP_EN : DECLARE_COLLAB_TIP_EL;
}
export function declareCollabTipContent(): string {
  return `${DECLARE_COLLAB_TIP_MARKER}${DECLARE_COLLAB_TIP_EL}`;
}
