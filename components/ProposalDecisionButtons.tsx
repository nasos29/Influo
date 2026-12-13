"use client";

type Copy = {
  accept: string;
  reject: string;
  rejectConfirm: string;
  rejectConfirmBody: string;
  rejectConfirmYes: string;
  rejectConfirmNo: string;
};

export default function ProposalDecisionButtons({
  busy,
  confirmingReject,
  onAccept,
  onReject,
  onAskReject,
  onCancelReject,
  copy,
  size = "sm",
}: {
  busy: boolean;
  confirmingReject: boolean;
  onAccept: () => void;
  onReject: () => void;
  onAskReject: () => void;
  onCancelReject: () => void;
  copy: Copy;
  size?: "sm" | "md";
}) {
  const btn =
    size === "md"
      ? "inline-flex min-h-11 items-center px-4 font-semibold rounded-lg text-sm"
      : "rounded-lg px-2.5 py-1.5 text-[11px] font-semibold disabled:opacity-50";

  if (confirmingReject) {
    return (
      <div
        className={
          size === "md"
            ? "mt-4 rounded-lg border border-red-200 bg-red-50 p-3"
            : "mt-2 rounded-lg border border-red-200 bg-red-50 p-2"
        }
      >
        <p className={size === "md" ? "text-sm font-medium text-red-900" : "text-xs font-medium text-red-900"}>
          {copy.rejectConfirm}
        </p>
        <p className={size === "md" ? "mt-1 text-xs text-red-700" : "mt-0.5 text-[11px] text-red-700"}>
          {copy.rejectConfirmBody}
        </p>
        <div className={size === "md" ? "mt-3 flex flex-wrap gap-2" : "mt-1.5 flex flex-wrap gap-1.5"}>
          <button
            type="button"
            disabled={busy}
            onClick={onReject}
            className={`${btn} bg-red-600 text-white hover:bg-red-700`}
          >
            {copy.rejectConfirmYes}
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={onCancelReject}
            className={`${btn} text-slate-600 hover:bg-white`}
          >
            {copy.rejectConfirmNo}
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className={size === "md" ? "mt-4 flex flex-wrap gap-2" : "mt-2 flex flex-wrap gap-1.5"}>
      <button
        type="button"
        disabled={busy}
        onClick={onAccept}
        className={`${btn} bg-green-600 text-white hover:bg-green-700`}
      >
        {copy.accept}
      </button>
      <button
        type="button"
        disabled={busy}
        onClick={onAskReject}
        className={`${btn} bg-red-600 text-white hover:bg-red-700`}
      >
        {copy.reject}
      </button>
    </div>
  );
}
