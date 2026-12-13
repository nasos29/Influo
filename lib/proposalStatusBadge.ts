type StatusTone = {
  className: string;
  labelKey: "accepted" | "rejected" | "pending" | "raw";
};

const TONES: Record<string, StatusTone> = {
  accepted: { className: "bg-green-100 text-green-800", labelKey: "accepted" },
  rejected: { className: "bg-red-100 text-red-800", labelKey: "rejected" },
  pending: { className: "bg-amber-100 text-amber-900", labelKey: "pending" },
};

const FALLBACK: StatusTone = {
  className: "bg-slate-100 text-slate-600",
  labelKey: "raw",
};

export function proposalStatusTone(status: string | null | undefined): StatusTone {
  const key = String(status || "").toLowerCase();
  return TONES[key] || FALLBACK;
}

export function proposalStatusLabel(
  status: string | null | undefined,
  labels: { accepted: string; rejected: string; pending: string }
): string {
  const tone = proposalStatusTone(status);
  if (tone.labelKey === "accepted") return labels.accepted;
  if (tone.labelKey === "rejected") return labels.rejected;
  if (tone.labelKey === "pending") return labels.pending;
  return String(status || "");
}
