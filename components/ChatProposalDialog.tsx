"use client";

import { useEffect, useState, type FormEvent } from "react";
import ResponsiveDialog from "@/components/ResponsiveDialog";
import DmyDateField from "@/components/DmyDateField";
import { formatEuro, parseEuroNumber } from "@/lib/formatEuro";
import { budgetFloorMessage } from "@/lib/proposalFloor";
import { parsePublishDeadline } from "@/lib/publishDeadline";
import { sessionFetch } from "@/lib/sessionFetch";
import {
  EXTRA_LABEL,
  budgetAfterExtraToggle,
  budgetAfterServiceSelect,
  composerBudgetFloor,
  findPackageById,
  findPackageByTitle,
  hirePackagesFromOffers,
  isBudgetTooLow,
  proposalExtrasFromOffers,
  proposalServiceTitles,
  type ComposerExtra,
  type ComposerPackage,
} from "@/lib/proposalComposer";

type Mode = "brand" | "creator";
type Lang = "el" | "en";

const COPY = {
  el: {
    brandTitle: "Στείλε πρόταση",
    creatorTitle: "Στείλε προσφορά",
    brandSub: "Πρόταση συνεργασίας από τη συνομιλία",
    creatorSub: "Η προσφορά σου προς την επιχείρηση",
    service: "Υπηρεσία",
    budget: "Budget (€)",
    deadline: "Προθεσμία δημοσίευσης",
    deadlineHint: "Προαιρετικό — μπορείτε να το συμφωνήσετε αργότερα.",
    deadlineInvalid: "Η προθεσμία δεν είναι έγκυρη ημερομηνία.",
    extras: "Επιπλέον",
    note: "Σημείωση",
    send: "Αποστολή",
    sending: "Αποστολή...",
    close: "Κλείσιμο",
    loadError: "Δεν φορτώθηκαν οι υπηρεσίες. Δοκίμασε ξανά.",
    sendError: "Κάτι πήγε στραβά. Παρακαλώ δοκίμασε ξανά.",
    loading: "Φόρτωση...",
  },
  en: {
    brandTitle: "Send proposal",
    creatorTitle: "Send offer",
    brandSub: "Collaboration proposal from this chat",
    creatorSub: "Your offer to the brand",
    service: "Service",
    budget: "Budget (€)",
    deadline: "Publication deadline",
    deadlineHint: "Optional — you can agree on it later.",
    deadlineInvalid: "The deadline is not a valid date.",
    extras: "Extras",
    note: "Note",
    send: "Send",
    sending: "Sending...",
    close: "Close",
    loadError: "Could not load services. Try again.",
    sendError: "Something went wrong. Please try again.",
    loading: "Loading...",
  },
} as const;

type Copy = (typeof COPY)[Lang];

function responseText(
  result: { error?: string; message?: { el?: string; en?: string } | string },
  lang: Lang,
  fallback: string
): string {
  const bilingual = result.message;
  if (bilingual && typeof bilingual === "object") {
    const text = lang === "en" ? bilingual.en : bilingual.el;
    if (text) return text;
  }
  if (typeof bilingual === "string" && bilingual.trim()) return bilingual;
  if (typeof result.error === "string" && result.error.trim()) return result.error;
  return fallback;
}

type CommercialLoad = {
  packages: ComposerPackage[];
  extras: ComposerExtra[];
  minRate: unknown;
  type: string;
  packageId: string | null;
  budget: string;
};

async function loadCommercialOffers(
  influencerId: string,
  lang: Lang
): Promise<CommercialLoad | null> {
  const res = await sessionFetch(
    `/api/influencers/commercial?id=${encodeURIComponent(influencerId)}`,
    { cache: "no-store" }
  );
  const json = await res.json().catch(() => ({}));
  if (!res.ok || !json.data) return null;
  const row = json.data as {
    service_packages?: unknown;
    service_extras?: unknown;
    min_rate?: unknown;
  };
  const hire = hirePackagesFromOffers(row.service_packages);
  const priced = proposalExtrasFromOffers(row.service_extras);
  const titles = proposalServiceTitles(hire, lang);
  const selected = budgetAfterServiceSelect({
    packages: hire,
    title: titles[0] || "",
    extras: priced,
    selectedKeys: [],
    minRate: row.min_rate ?? null,
  });
  return {
    packages: hire,
    extras: priced,
    minRate: row.min_rate ?? null,
    type: selected.type,
    packageId: selected.packageId,
    budget: selected.budget,
  };
}

function buildSubmitPayload(args: {
  mode: Mode;
  influencerId: string;
  conversationId?: string | null;
  proposalType: string;
  packageId: string | null;
  selectedExtraKeys: string[];
  budget: string;
  publishDeadline: string | null;
  message: string;
}) {
  const shared = {
    serviceType: args.proposalType,
    packageId: args.packageId,
    extras: args.selectedExtraKeys,
    budget: args.budget,
    publishDeadline: args.publishDeadline,
    message: args.message,
  };
  if (args.mode === "brand") {
    return { influencerId: args.influencerId, ...shared };
  }
  return { conversationId: args.conversationId, ...shared };
}

function ServicePicker({
  services,
  proposalType,
  onSelect,
  label,
}: {
  services: string[];
  proposalType: string;
  onSelect: (type: string) => void;
  label: string;
}) {
  return (
    <div>
      <label className="mb-1 block text-[11px] font-bold uppercase tracking-wide text-slate-500">
        {label}
      </label>
      <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-3">
        {services.map((type) => (
          <button
            key={type}
            type="button"
            onClick={() => onSelect(type)}
            className={`inline-flex min-h-10 items-center justify-center rounded-lg border px-1.5 py-1.5 text-[11px] font-bold leading-tight ${
              proposalType === type
                ? "border-blue-500 bg-blue-50 text-blue-700"
                : "border-slate-200 text-slate-700 hover:border-blue-300"
            }`}
          >
            {type}
          </button>
        ))}
      </div>
    </div>
  );
}

function ExtrasPicker({
  extras,
  selectedExtraKeys,
  lang,
  label,
  onToggle,
}: {
  extras: ComposerExtra[];
  selectedExtraKeys: string[];
  lang: Lang;
  label: string;
  onToggle: (key: string, price: number) => void;
}) {
  if (extras.length === 0) return null;
  return (
    <fieldset>
      <legend className="mb-1.5 block text-[11px] font-bold uppercase tracking-wide text-slate-500">
        {label}
      </legend>
      <div className="space-y-1.5">
        {extras.map((extra) => {
          const checked = selectedExtraKeys.includes(extra.key);
          return (
            <label
              key={extra.key}
              className="flex items-center gap-2 rounded-lg border border-slate-200 px-2.5 py-2 text-xs text-slate-800"
            >
              <input
                type="checkbox"
                checked={checked}
                onChange={() => onToggle(extra.key, extra.price)}
                className="h-4 w-4 rounded border-slate-300"
              />
              <span className="min-w-0 flex-1">{EXTRA_LABEL[extra.key][lang]}</span>
              <span className="shrink-0 font-semibold tabular-nums">
                {formatEuro(extra.price, lang)}
              </span>
            </label>
          );
        })}
      </div>
    </fieldset>
  );
}

function ComposerFormFields({
  lang,
  txt,
  packages,
  extras,
  minRate,
  proposalType,
  packageId,
  selectedExtraKeys,
  budget,
  publishDeadline,
  message,
  error,
  setProposalType,
  setPackageId,
  setSelectedExtraKeys,
  setBudget,
  setPublishDeadline,
  setMessage,
}: {
  lang: Lang;
  txt: Copy;
  packages: ComposerPackage[];
  extras: ComposerExtra[];
  minRate: unknown;
  proposalType: string;
  packageId: string | null;
  selectedExtraKeys: string[];
  budget: string;
  publishDeadline: string;
  message: string;
  error: string;
  setProposalType: (v: string) => void;
  setPackageId: (v: string | null) => void;
  setSelectedExtraKeys: (v: string[]) => void;
  setBudget: (v: string) => void;
  setPublishDeadline: (v: string) => void;
  setMessage: (v: string) => void;
}) {
  const services = proposalServiceTitles(packages, lang);
  const activePackage =
    findPackageById(packages, packageId) ||
    (proposalType ? findPackageByTitle(packages, proposalType) : null);
  const floor = composerBudgetFloor({
    pkg: activePackage,
    extras,
    selectedKeys: selectedExtraKeys,
    minRate,
  });
  const budgetTooLow = isBudgetTooLow(budget, floor);

  return (
    <>
      <ServicePicker
        services={services}
        proposalType={proposalType}
        label={txt.service}
        onSelect={(type) => {
          const next = budgetAfterServiceSelect({
            packages,
            title: type,
            extras,
            selectedKeys: selectedExtraKeys,
            minRate,
          });
          setProposalType(next.type);
          setPackageId(next.packageId);
          setBudget(next.budget);
        }}
      />

      <div>
        <label
          htmlFor="chat-proposal-budget"
          className="mb-1 block text-[11px] font-bold uppercase tracking-wide text-slate-500"
        >
          {txt.budget}
        </label>
        <input
          id="chat-proposal-budget"
          required
          type="number"
          min={floor > 0 ? floor : 1}
          step={1}
          aria-invalid={budgetTooLow}
          className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
          value={budget}
          onChange={(e) => setBudget(e.target.value)}
        />
        {budgetTooLow ? (
          <p className="mt-1 text-xs text-red-600" role="alert">
            {budgetFloorMessage(floor, lang)}
          </p>
        ) : null}
      </div>

      <div>
        <label
          htmlFor="chat-proposal-deadline"
          className="mb-1 block text-[11px] font-bold uppercase tracking-wide text-slate-500"
        >
          {txt.deadline}
        </label>
        <DmyDateField
          id="chat-proposal-deadline"
          lang={lang}
          value={publishDeadline}
          onChange={setPublishDeadline}
          className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
        />
        <p className="mt-1 text-[11px] text-slate-500">{txt.deadlineHint}</p>
      </div>

      <ExtrasPicker
        extras={extras}
        selectedExtraKeys={selectedExtraKeys}
        lang={lang}
        label={txt.extras}
        onToggle={(key, price) => {
          const next = budgetAfterExtraToggle({
            pkg: activePackage,
            extras,
            selectedKeys: selectedExtraKeys,
            key,
            price,
            currentBudget: budget,
            minRate,
          });
          setSelectedExtraKeys(next.selectedKeys);
          setBudget(next.budget);
        }}
      />

      <div>
        <label
          htmlFor="chat-proposal-note"
          className="mb-1 block text-[11px] font-bold uppercase tracking-wide text-slate-500"
        >
          {txt.note}
        </label>
        <textarea
          id="chat-proposal-note"
          rows={3}
          className="w-full resize-none rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
          value={message}
          onChange={(e) => setMessage(e.target.value)}
        />
      </div>

      {error ? (
        <p className="text-xs text-red-600" role="alert">
          {error}
        </p>
      ) : null}
    </>
  );
}

function DialogBody({
  loading,
  loadError,
  lang,
  txt,
  ...fields
}: {
  loading: boolean;
  loadError: string;
  lang: Lang;
  txt: Copy;
} & Omit<
  Parameters<typeof ComposerFormFields>[0],
  "lang" | "txt"
>) {
  if (loading) {
    return <p className="text-sm text-slate-500">{txt.loading}</p>;
  }
  if (loadError) {
    return (
      <p className="text-sm text-red-600" role="alert">
        {loadError}
      </p>
    );
  }
  return <ComposerFormFields lang={lang} txt={txt} {...fields} />;
}

export default function ChatProposalDialog({
  open,
  onClose,
  mode,
  lang,
  influencerId,
  conversationId,
  counterpartyName,
  onSuccess,
}: {
  open: boolean;
  onClose: () => void;
  mode: Mode;
  lang: Lang;
  influencerId: string;
  conversationId?: string | null;
  counterpartyName?: string;
  onSuccess: (proposalId: string | number) => void;
}) {
  const txt = COPY[lang];
  const [packages, setPackages] = useState<ComposerPackage[]>([]);
  const [extras, setExtras] = useState<ComposerExtra[]>([]);
  const [minRate, setMinRate] = useState<unknown>(null);
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState("");
  const [proposalType, setProposalType] = useState("");
  const [packageId, setPackageId] = useState<string | null>(null);
  const [selectedExtraKeys, setSelectedExtraKeys] = useState<string[]>([]);
  const [budget, setBudget] = useState("");
  const [publishDeadline, setPublishDeadline] = useState("");
  const [message, setMessage] = useState("");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");

  const activePackage =
    findPackageById(packages, packageId) ||
    (proposalType ? findPackageByTitle(packages, proposalType) : null);
  const floor = composerBudgetFloor({
    pkg: activePackage,
    extras,
    selectedKeys: selectedExtraKeys,
    minRate,
  });
  const budgetTooLow = isBudgetTooLow(budget, floor);
  const titleId = mode === "brand" ? "chat-proposal-title" : "chat-offer-title";
  const heading = mode === "brand" ? txt.brandTitle : txt.creatorTitle;
  const subtitle = mode === "brand" ? txt.brandSub : txt.creatorSub;

  useEffect(() => {
    if (!open || !influencerId) return;
    let cancelled = false;
    setLoading(true);
    setLoadError("");
    setError("");
    setSelectedExtraKeys([]);
    setPublishDeadline("");
    setMessage("");
    void (async () => {
      try {
        const loaded = await loadCommercialOffers(influencerId, lang);
        if (cancelled) return;
        if (!loaded) {
          setLoadError(txt.loadError);
          setPackages([]);
          setExtras([]);
          return;
        }
        setPackages(loaded.packages);
        setExtras(loaded.extras);
        setMinRate(loaded.minRate);
        setProposalType(loaded.type);
        setPackageId(loaded.packageId);
        setBudget(loaded.budget);
      } catch {
        if (!cancelled) setLoadError(txt.loadError);
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [open, influencerId, lang, txt.loadError]);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (sending || budgetTooLow || !proposalType) return;
    const amount = parseEuroNumber(budget);
    if (amount == null || amount <= 0) return;
    const deadline = parsePublishDeadline(publishDeadline);
    if (!deadline.ok) {
      setError(txt.deadlineInvalid);
      return;
    }
    setSending(true);
    setError("");
    try {
      const endpoint = mode === "brand" ? "/api/proposals" : "/api/proposals/creator-offer";
      const payload = buildSubmitPayload({
        mode,
        influencerId,
        conversationId,
        proposalType,
        packageId,
        selectedExtraKeys,
        budget,
        publishDeadline: deadline.date,
        message: message.trim(),
      });
      const response = await sessionFetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok || !result.success) {
        setError(responseText(result, lang, txt.sendError));
        return;
      }
      onSuccess(result.proposalId);
      onClose();
    } catch {
      setError(txt.sendError);
    } finally {
      setSending(false);
    }
  };

  return (
    <ResponsiveDialog open={open} onClose={onClose} labelledBy={titleId} size="md" frame>
      <form onSubmit={submit} className="flex min-h-0 flex-1 flex-col">
        <div className="shrink-0 border-b border-slate-100 px-4 pb-3 pt-4 sm:px-5">
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <h2 id={titleId} className="text-lg font-bold text-slate-900">
                {heading}
                {counterpartyName ? (
                  <span className="font-semibold text-slate-600"> · {counterpartyName}</span>
                ) : null}
              </h2>
              <p className="mt-0.5 text-xs text-slate-500">{subtitle}</p>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label={txt.close}
              className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-xl text-slate-400 hover:bg-slate-100"
            >
              ×
            </button>
          </div>
        </div>

        <div className="min-h-0 flex-1 space-y-3 overflow-y-auto px-4 py-3 sm:px-5">
          <DialogBody
            loading={loading}
            loadError={loadError}
            lang={lang}
            txt={txt}
            packages={packages}
            extras={extras}
            minRate={minRate}
            proposalType={proposalType}
            packageId={packageId}
            selectedExtraKeys={selectedExtraKeys}
            budget={budget}
            publishDeadline={publishDeadline}
            message={message}
            error={error}
            setProposalType={setProposalType}
            setPackageId={setPackageId}
            setSelectedExtraKeys={setSelectedExtraKeys}
            setBudget={setBudget}
            setPublishDeadline={setPublishDeadline}
            setMessage={setMessage}
          />
        </div>

        <div className="shrink-0 border-t border-slate-100 bg-white px-4 py-3 sm:px-5">
          <button
            type="submit"
            disabled={sending || loading || !!loadError || budgetTooLow || !proposalType}
            className="w-full rounded-xl bg-slate-900 py-2.5 text-sm font-bold text-white hover:bg-black disabled:opacity-50"
          >
            {sending ? txt.sending : txt.send}
          </button>
        </div>
      </form>
    </ResponsiveDialog>
  );
}
