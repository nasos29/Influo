import { Resend } from "resend";
import { AGREEMENT_TERMS } from "@/lib/agreementTermsCopy";
import { displayServiceType } from "@/lib/campaignServiceLabel";
import type { CancelledBy } from "@/lib/dealCancelEligibility";
import { logEmail } from "@/lib/deliveryLog";
import { emailNextSteps } from "@/lib/emailNextSteps";
import { formatAthensDateTime, formatDate } from "@/lib/formatDateTime";
import { formatEuroAmount } from "@/lib/formatEuro";
import { formatProposalExtrasLine } from "@/lib/proposalFloor";
import { escapeHtml } from "@/lib/proposalParty";
import { showcaseInlineNoticeHtml, showcaseMissingPostHtml } from "@/lib/showcaseMail";
import { showcaseHelperEmailHtml } from "@/lib/showcaseCopy";

function euroHtml(amount: unknown): string {
  const formatted = formatEuroAmount(amount);
  if (formatted) return formatted;
  const raw = String(amount ?? "").replace(/€/g, "").trim();
  return raw ? `${escapeHtml(raw)} €` : "—";
}

const SENDER = "Influo <noreply@influo.gr>";

export function siteUrl(): string {
  return (process.env.NEXT_PUBLIC_SITE_URL || "https://influo.gr").replace(/\/$/, "");
}

function adminEmail(): string {
  return (process.env.ADMIN_EMAIL || "nd.6@hotmail.com").trim();
}

export function brandLink(email: string, hasAccount: boolean): string {
  const target = hasAccount
    ? `/login?redirect=${encodeURIComponent("/brand/dashboard?tab=proposals")}&email=${encodeURIComponent(email)}`
    : `/brand/signup?email=${encodeURIComponent(email)}`;
  return `${siteUrl()}${target}`;
}

export async function send(type: string, to: string | null | undefined, subject: string, html: string): Promise<void> {
  await sendChecked(type, to, subject, html);
}

/** Like send, but reports the outcome; "quota" = provider daily/rate limit reached. */
export async function sendChecked(
  type: string,
  to: string | null | undefined,
  subject: string,
  html: string,
  opts?: { recipientId?: string | null; dealRef?: string | null; party?: string | null }
): Promise<"ok" | "quota" | "error"> {
  const address = (to || "").trim();
  const key = process.env.RESEND_API_KEY;
  const logFail = () => {
    logEmail(type, false);
    void import("@/lib/emailLogDb").then(({ persistEmailLog }) =>
      persistEmailLog({
        type,
        ok: false,
        recipientId: opts?.recipientId,
        dealRef: opts?.dealRef,
        party: opts?.party,
      })
    );
  };
  if (!address || !address.includes("@") || !key) {
    logFail();
    return "error";
  }
  try {
    const resend = new Resend(key);
    const { error } = await resend.emails.send({
      from: SENDER,
      to: [address],
      subject: subject.replace(/[\r\n]/g, " ").slice(0, 180),
      html,
    });
    if (error) console.error("[mail]", type, error.message);
    const ok = !error;
    logEmail(type, ok);
    void import("@/lib/emailLogDb").then(({ persistEmailLog }) =>
      persistEmailLog({
        type,
        ok,
        recipientId: opts?.recipientId,
        dealRef: opts?.dealRef,
        party: opts?.party,
      })
    );
    if (ok) return "ok";
    const name = String((error as { name?: string }).name || "");
    return /quota|rate_limit|daily/i.test(`${name} ${error.message}`) ? "quota" : "error";
  } catch (err) {
    console.error("[mail]", type, err instanceof Error ? err.message : "send failed");
    logFail();
    return "error";
  }
}

export function shell(title: string, body: string): string {
  return `<div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Arial, sans-serif; font-size: 14px; line-height: 1.6; color: #1f2937; max-width: 600px; margin: 0 auto;">
    <div style="padding: 24px 24px 0;"><h1 style="font-size: 20px; margin: 0;">${title}</h1></div>
    <div style="padding: 16px 24px 24px;">${body}
      <p style="margin-top: 24px; font-size: 12px; color: #9ca3af;">Η ομάδα του Influo</p>
    </div>
  </div>`;
}

type DealInfo = {
  proposalId?: string | number;
  extras?: unknown;
  publishDeadline?: string | null;
};

function creatorProposalsUrl(): string {
  return `${siteUrl()}/dashboard?tab=proposals`;
}

export function todayAthens(): string {
  return formatDate(new Date().toISOString(), "el");
}

/** Shared summary: package (+extras) · X € · date · publish deadline. */
function summaryBlockHtml(input: DealInfo & { service: string; budget: unknown; label?: string }): string {
  const extrasLine = formatProposalExtrasLine(input.extras, "el");
  const extrasText = extrasLine ? extrasLine.replace(/^Extras:\s*/, "") : "";
  const pkg = [displayServiceType(input.service, "el") || input.service, extrasText].filter(Boolean).join(" + ") || "—";
  const amount = formatEuroAmount(input.budget, "el", 0) || euroHtml(input.budget);
  const deadline = formatDate(input.publishDeadline, "el") || "κατόπιν συνεννόησης";
  const id = input.proposalId != null && input.proposalId !== "" ? `<strong>Αριθμός:</strong> #${escapeHtml(String(input.proposalId))}<br/>` : "";
  return `<p style="background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 8px; padding: 12px 14px;">${id}<strong>Πακέτο:</strong> ${escapeHtml(pkg)}<br/>
<strong>${escapeHtml(input.label || "Ποσό")}:</strong> ${escapeHtml(amount)}<br/>
<strong>Ημερομηνία:</strong> ${escapeHtml(todayAthens())}<br/>
<strong>Προθεσμία δημοσίευσης:</strong> ${escapeHtml(deadline)}</p>`;
}

export function tipsHtml(lines: string[]): string {
  return `<p style="margin-top: 16px;"><strong>💡 Συμβουλές:</strong><br/>${lines.map((l) => `• ${l}`).join("<br/>")}</p>`;
}

export function intEuro(amount: unknown): string {
  return formatEuroAmount(amount, "el", 0) || String(amount ?? "").trim();
}

/** Plain admin notice: factual lines and one link to /admin. No tips, no emoji. */
export async function mailAdminEvent(type: string, subject: string, title: string, rows: Array<[string, unknown]>): Promise<void> {
  try {
    const lines = rows
      .filter(([, value]) => value != null && String(value).trim() !== "")
      .map(([label, value]) => `<strong>${escapeHtml(label)}:</strong> ${escapeHtml(String(value))}`)
      .join("<br/>");
    await send(
      type,
      adminEmail(),
      subject,
      `<div style="font-family: Arial, sans-serif; font-size: 14px; line-height: 1.6; color: #1f2937; max-width: 600px;">
        <p><strong>${escapeHtml(title)}</strong></p>
        <p>${lines}</p>
        <p><a href="${siteUrl()}/admin">${siteUrl()}/admin</a></p>
        ${emailNextSteps("admin_event")}
      </div>`
    );
  } catch (err) {
    console.error("[mail admin]", type, err instanceof Error ? err.message : "failed");
  }
}

function adminDealRows(input: DealInfo & { brandName: string; influencerName: string; service: string; budget: unknown }): Array<[string, unknown]> {
  return [
    ["Πρόταση", input.proposalId != null && input.proposalId !== "" ? `#${input.proposalId}` : null],
    ["Επιχείρηση", input.brandName],
    ["Δημιουργός", input.influencerName],
    ["Υπηρεσία", displayServiceType(input.service, "el") || input.service],
    ["Ποσό", intEuro(input.budget)],
    ["Ημερομηνία", todayAthens()],
  ];
}

export async function mailNewProposal(input: DealInfo & {
  influencerId?: string | null;
  influencerEmail: string | null;
  influencerName: string;
  brandEmail: string;
  brandName: string;
  service: string;
  budget: string;
  message: string;
  brandHasAccount?: boolean;
  /** Set when the proposal is a brand invite to one of its campaigns. */
  campaignTitle?: string | null;
}): Promise<void> {
  const influencerName = escapeHtml(input.influencerName);
  const campaignTitle = (input.campaignTitle || "").trim();
  const brandName = escapeHtml(input.brandName);
  const service = escapeHtml(input.service);
  const message = escapeHtml(input.message).replace(/\n/g, "<br/>");
  const note = message
    ? `<p style="margin: 12px 0 0; white-space: pre-wrap;">${message}</p>`
    : "";
  const quote = message ? `<p><strong>Μήνυμα της επιχείρησης:</strong></p><blockquote style="margin: 0; padding-left: 12px; border-left: 3px solid #e2e8f0; color: #475569;">${message}</blockquote>` : "";

  const { sendCheckedCreator } = await import("@/lib/collabCreatorMail");
  await Promise.all([
  sendCheckedCreator(
    input.influencerId,
    "proposal_new",
    input.influencerEmail,
    campaignTitle
      ? `Πρόσκληση σε καμπάνια από ${input.brandName}: ${campaignTitle} – ${intEuro(input.budget)}`
      : `Νέα πρόταση συνεργασίας από ${input.brandName} – ${intEuro(input.budget)}`,
    shell(
      campaignTitle ? "Πρόσκληση σε καμπάνια" : "Νέα πρόταση συνεργασίας",
      `<p>Γεια σου ${influencerName},</p>
       ${campaignTitle
         ? `<p>Η <strong>${brandName}</strong> σε προσκαλεί στην καμπάνια <strong>«${escapeHtml(campaignTitle)}»</strong> (${escapeHtml(todayAthens())}).</p>`
         : `<p>Η <strong>${brandName}</strong> σού έστειλε πρόταση συνεργασίας στις ${escapeHtml(todayAthens())}.</p>`}
       ${summaryBlockHtml(input)}
       ${quote}
       ${buttonHtml(creatorProposalsUrl(), "Δες την πρόταση")}
       ${emailNextSteps("proposal_new_creator")}
       ${tipsHtml([
         "Απάντησε όσο πιο γρήγορα μπορείς.",
         "Αν η τιμή ή τα παραδοτέα δεν σου ταιριάζουν, στείλε αντιπρόταση αντί να απορρίψεις.",
         "Για απορίες γράψε στην επιχείρηση από τα μηνύματα του Influo.",
       ])}`
    )
  ),
  send(
    "proposal_brand_confirmation",
    input.brandEmail,
    `Η πρόταση στάλθηκε στον/στην ${input.influencerName}`,
    shell(
      "Η πρόταση στάλθηκε",
      `<p>Γεια σας ${brandName},</p>
       <p>Η πρότασή σας προς <strong>${influencerName}</strong> στάλθηκε στις ${escapeHtml(todayAthens())}.</p>
       ${summaryBlockHtml(input)}
       <p><strong>Τι ακολουθεί:</strong> ο/η δημιουργός μπορεί να αποδεχτεί, να απορρίψει ή να στείλει αντιπρόταση. Θα ενημερωθείτε με email.</p>
       ${buttonHtml(brandLink(input.brandEmail, input.brandHasAccount ?? true), "Δείτε την πρόταση")}
       ${emailNextSteps("proposal_brand_confirmation")}
       ${tipsHtml([
         "Στείλτε στα μηνύματα ένα σύντομο brief (στόχος, βασικό μήνυμα, hashtags/tags, do &amp; don'ts, παραδείγματα), ώστε το περιεχόμενο να βγει όπως το θέλετε.",
       ])}`
    )
  ),
  (async () => {
    try {
      const { enqueueAdminDigestItem } = await import("@/lib/adminDailyDigest");
      const { supabaseService } = await import("@/lib/apiAuth");
      const queued = await enqueueAdminDigestItem(supabaseService(), "proposal", {
        brandName: input.brandName,
        creatorName: input.influencerName,
        service: input.service,
        campaignTitle: campaignTitle || null,
        budget: input.budget,
      });
      if (queued) return;
    } catch (err) {
      console.error("[proposal_admin digest]", err instanceof Error ? err.message : err);
    }
    await send(
      "proposal_admin",
      adminEmail(),
      campaignTitle
        ? `Πρόσκληση σε καμπάνια: ${input.brandName} προς ${input.influencerName} (${campaignTitle})`
        : `Νέα πρόταση από ${input.brandName} προς ${input.influencerName}`,
      shell(
        campaignTitle ? "Πρόσκληση σε καμπάνια" : "Νέα πρόταση",
        `${campaignTitle ? `<p><strong>Καμπάνια:</strong> ${escapeHtml(campaignTitle)}</p>` : ""}<p><strong>Brand:</strong> ${brandName}<br/>
        <strong>Email:</strong> ${escapeHtml(input.brandEmail)}<br/>
        <strong>Influencer:</strong> ${influencerName}<br/>
        <strong>Υπηρεσία:</strong> ${service}<br/>
        <strong>Budget:</strong> ${euroHtml(input.budget)}</p>
       ${note}
       <p><a href="${siteUrl()}/admin">Admin</a></p>
       ${emailNextSteps("admin_event")}`
      )
    );
  })(),
  ]);
}

export async function mailProposalDecision(input: DealInfo & {
  accepted: boolean;
  brandEmail: string | null;
  brandName: string;
  influencerName: string;
  brandHasAccount: boolean;
  service: string;
  budget: string;
}): Promise<void> {
  const brandName = escapeHtml(input.brandName);
  const influencerName = escapeHtml(input.influencerName);
  const link = brandLink(input.brandEmail || "", input.brandHasAccount);
  const cta = input.brandHasAccount ? "Αποδοχή συμφωνίας" : "Δημιουργία λογαριασμού";
  const body = input.accepted
    ? `<p>Γεια σας ${brandName},</p>
       <p>Ο/Η <strong>${influencerName}</strong> αποδέχτηκε την πρότασή σας στις ${escapeHtml(todayAthens())}.</p>
       ${summaryBlockHtml(input)}
       <p><strong>Επόμενα βήματα:</strong><br/>
       1) Αποδεχτείτε τη σύνοψη συμφωνίας για να κλείσει η συνεργασία.<br/>
       2) Στείλτε brief και υλικό (προϊόν, links, tags) από τα μηνύματα του Influo.<br/>
       3) Συμφωνήστε ημερομηνία παράδοσης/δημοσίευσης και τυχόν έγκριση πριν το post.</p>
       ${buttonHtml(link, cta)}
       ${emailNextSteps("proposal_accepted_brand")}`
    : `<p>Γεια σας ${brandName},</p>
       <p>Ο/Η <strong>${influencerName}</strong> απέρριψε την πρότασή σας στις ${escapeHtml(todayAthens())}.</p>
       ${summaryBlockHtml(input)}
       <p>Η πρόταση έκλεισε. Δείτε παρόμοιους δημιουργούς για την καμπάνια σας.</p>
       ${buttonHtml(`${siteUrl()}/directory`, "Βρες δημιουργούς")}
       ${emailNextSteps("proposal_rejected_brand")}`;
  await send(
    input.accepted ? "proposal_accepted" : "proposal_rejected",
    input.brandEmail,
    input.accepted
      ? `Ο/Η ${input.influencerName} αποδέχτηκε την πρότασή σας`
      : `Ο/Η ${input.influencerName} απέρριψε την πρότασή σας`,
    shell(input.accepted ? "Η πρόταση έγινε αποδεκτή" : "Η πρόταση απορρίφθηκε", body)
  );
  try {
    const { enqueueAdminDigestItem } = await import("@/lib/adminDailyDigest");
    const { supabaseService } = await import("@/lib/apiAuth");
    const queued = await enqueueAdminDigestItem(
      supabaseService(),
      input.accepted ? "proposal_accepted" : "proposal_rejected",
      {
        brandName: input.brandName,
        creatorName: input.influencerName,
        service: displayServiceType(input.service, "el") || input.service,
        budget: intEuro(input.budget),
        proposalId: input.proposalId ?? null,
        accepted: input.accepted,
      }
    );
    if (queued) return;
  } catch (err) {
    console.error("[proposal_decision_admin digest]", err instanceof Error ? err.message : err);
  }
  await mailAdminEvent(
    input.accepted ? "proposal_accepted_admin" : "proposal_rejected_admin",
    `Πρόταση ${input.accepted ? "αποδεκτή" : "απορρίφθηκε"}: ${input.influencerName} / ${input.brandName}`,
    input.accepted ? "Ο δημιουργός αποδέχτηκε πρόταση" : "Ο δημιουργός απέρριψε πρόταση",
    adminDealRows(input)
  );
}

export async function mailCounter(input: DealInfo & {
  brandEmail: string | null;
  brandName: string;
  influencerName: string;
  service: string;
  budget: string;
  counterBudget: string;
  counterMessage: string;
  brandHasAccount: boolean;
}): Promise<void> {
  const link = brandLink(input.brandEmail || "", input.brandHasAccount);
  const comment = input.counterMessage
    ? `<p><strong>Σχόλιο:</strong> ${escapeHtml(input.counterMessage).replace(/\n/g, "<br/>")}</p>`
    : "";
  await send(
    "counter_new",
    input.brandEmail,
    `Αντιπρόταση από ${input.influencerName}: ${intEuro(input.counterBudget)}`,
    shell(
      "Νέα αντιπρόταση",
      `<p>Γεια σας ${escapeHtml(input.brandName)},</p>
       <p>Ο/Η <strong>${escapeHtml(input.influencerName)}</strong> έστειλε αντιπρόταση στις ${escapeHtml(todayAthens())}.</p>
       <p><strong>Αρχική πρόταση:</strong> ${escapeHtml(intEuro(input.budget))} → <strong>Αντιπρόταση:</strong> ${escapeHtml(intEuro(input.counterBudget))}</p>
       ${summaryBlockHtml({ ...input, budget: input.counterBudget, label: "Ποσό αντιπρότασης" })}
       ${comment}
       ${buttonHtml(link, input.brandHasAccount ? "Απαντήστε στην αντιπρόταση" : "Δημιουργία λογαριασμού")}
       ${emailNextSteps("counter_new_brand")}
       ${tipsHtml([
         "Μπορείτε να την αποδεχτείτε ή να την απορρίψετε (η αρχική πρόταση μένει ανοιχτή).",
         "Για αλλαγές στα παραδοτέα συζητήστε το στα μηνύματα του Influo.",
       ])}`
    )
  );
  try {
    const { enqueueAdminDigestItem } = await import("@/lib/adminDailyDigest");
    const { supabaseService } = await import("@/lib/apiAuth");
    const queued = await enqueueAdminDigestItem(supabaseService(), "counter_new", {
      brandName: input.brandName,
      creatorName: input.influencerName,
      counterBudget: intEuro(input.counterBudget),
      proposalId: input.proposalId ?? null,
    });
    if (queued) return;
  } catch (err) {
    console.error("[counter_admin digest]", err instanceof Error ? err.message : err);
  }
  await mailAdminEvent(
    "counter_admin",
    `Αντιπρόταση: ${input.influencerName} / ${input.brandName} – ${intEuro(input.counterBudget)}`,
    "Ο δημιουργός έστειλε αντιπρόταση",
    [...adminDealRows(input), ["Αντιπρόταση", intEuro(input.counterBudget)]]
  );
}

export async function mailCounterDecision(input: DealInfo & {
  accepted: boolean;
  influencerId?: string | null;
  influencerEmail: string | null;
  influencerName: string;
  brandName: string;
  service: string;
  budget: string;
}): Promise<void> {
  const brand = escapeHtml(input.brandName);
  const lead = input.accepted
    ? `<p>Η <strong>${brand}</strong> αποδέχτηκε την αντιπρότασή σου στις ${escapeHtml(todayAthens())}. Νέο ποσό: <strong>${escapeHtml(intEuro(input.budget))}</strong>.</p>
       <p><strong>Επόμενο βήμα:</strong> αποδοχή της σύνοψης συμφωνίας και από τις δύο πλευρές.</p>`
    : `<p>Η <strong>${brand}</strong> απέρριψε την αντιπρότασή σου στις ${escapeHtml(todayAthens())}. Η αρχική πρόταση (${escapeHtml(intEuro(input.budget))}) παραμένει ανοιχτή — μπορείς ακόμη να την αποδεχτείς.</p>`;
  const { sendCheckedCreator } = await import("@/lib/collabCreatorMail");
  await sendCheckedCreator(
    input.influencerId,
    input.accepted ? "counter_accepted" : "counter_rejected",
    input.influencerEmail,
    `Η ${input.brandName} ${input.accepted ? "αποδέχτηκε" : "απέρριψε"} την αντιπρότασή σου`,
    shell(
      input.accepted ? "Η αντιπρόταση έγινε αποδεκτή" : "Η αντιπρόταση απορρίφθηκε",
      `<p>Γεια σου ${escapeHtml(input.influencerName)},</p>
       ${lead}
       ${summaryBlockHtml(input)}
       ${buttonHtml(creatorProposalsUrl(), "Άνοιξε την πρόταση")}
       ${emailNextSteps(input.accepted ? "counter_accepted_creator" : "counter_rejected_creator")}`
    )
  );
  try {
    const { enqueueAdminDigestItem } = await import("@/lib/adminDailyDigest");
    const { supabaseService } = await import("@/lib/apiAuth");
    const queued = await enqueueAdminDigestItem(
      supabaseService(),
      input.accepted ? "counter_accepted" : "counter_rejected",
      {
        brandName: input.brandName,
        creatorName: input.influencerName,
        proposalId: input.proposalId ?? null,
      }
    );
    if (queued) return;
  } catch (err) {
    console.error("[counter_decision_admin digest]", err instanceof Error ? err.message : err);
  }
  await mailAdminEvent(
    input.accepted ? "counter_accepted_admin" : "counter_rejected_admin",
    `Αντιπρόταση ${input.accepted ? "αποδεκτή" : "απορρίφθηκε"}: ${input.brandName} / ${input.influencerName}`,
    input.accepted ? "Η επιχείρηση αποδέχτηκε αντιπρόταση" : "Η επιχείρηση απέρριψε αντιπρόταση",
    adminDealRows(input)
  );
}

function agreementDetailsHtml(input: {
  proposalId: string | number;
  service: string;
  budget: string;
  extras?: unknown;
  publishDeadline?: string | null;
}): string {
  const extrasLine = formatProposalExtrasLine(input.extras, "el");
  const extrasValue = extrasLine ? extrasLine.replace(/^Extras:\s*/, "") : "";
  const extrasRow = extrasValue ? `<br/><strong>Extras:</strong> ${escapeHtml(extrasValue)}` : "";
  const deadline = formatDate(input.publishDeadline, "el");
  const deadlineRow = deadline ? `<br/><strong>Προθεσμία δημοσίευσης:</strong> ${escapeHtml(deadline)}` : "";
  const deliverables = displayServiceType(input.service, "el") || "—";
  return `<p><strong>Αριθμός συμφωνίας:</strong> #${escapeHtml(String(input.proposalId))}<br/>
<strong>Παραδοτέα:</strong> ${escapeHtml(deliverables)}${extrasRow}<br/>
<strong>Συνολική αμοιβή:</strong> ${euroHtml(input.budget)}${deadlineRow}</p>`;
}

/** Full legal terms block (Greek), for the mutual-acceptance confirmation email. */
export function agreementTermsHtml(): string {
  const items = AGREEMENT_TERMS.el
    .map((term) => {
      const split = term.indexOf(". ");
      const heading = split === -1 ? term : term.slice(0, split);
      const body = split === -1 ? "" : term.slice(split + 2);
      return `<li style="margin: 0 0 10px 0;"><strong>${escapeHtml(heading)}.</strong> ${escapeHtml(body)}</li>`;
    })
    .join("");
  return `<div style="margin: 16px 0; padding: 14px 16px; background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 8px;">
    <p style="margin: 0 0 10px 0; font-weight: 700;">Όροι συμφωνίας</p>
    <ol style="margin: 0; padding-left: 20px;">${items}</ol>
  </div>`;
}

/**
 * Safety note for creators: Influo does not escrow/pay, so ask for a deposit.
 * Shown on agreement emails that go to creators.
 */
export function creatorPaymentSafetyHtml(): string {
  return `<div style="margin: 16px 0; padding: 14px 16px; background: #fffbeb; border: 1px solid #fcd34d; border-radius: 8px;">
    <p style="margin: 0 0 8px 0; font-weight: 700; color: #92400e;">Θέματα ασφαλείας &amp; πληρωμής</p>
    <p style="margin: 0; color: #78350f;">Το Influo φέρνει σε επαφή τις δύο πλευρές και καταγράφει τη συμφωνία, αλλά <strong>δεν μπαίνει στη μέση</strong> της συνεργασίας: δεν κρατά χρήματα, δεν πληρώνει για λογαριασμό κανενός και δεν εγγυάται την εκτέλεση. Συμφώνησε καθαρά με την επιχείρηση τον τρόπο πληρωμής και <strong>ζήτησε μέρος της αμοιβής σου ως προκαταβολή</strong> πριν ξεκινήσεις τη δουλειά — το υπόλοιπο μπορεί να καταβληθεί μετά τη δημοσίευση του εγκεκριμένου περιεχομένου.</p>
  </div>`;
}

/** Soft ask to tag/mention Influo after a finished collaboration. */
export function influoMentionHtml(opts?: { profileUrl?: string | null; forCreator?: boolean }): string {
  if (opts?.forCreator) {
    const profile = (opts.profileUrl || "").trim();
    const profileLine = profile
      ? ` ή βάλε τον σύνδεσμο του προφίλ σου στο bio σου: <a href="${escapeHtml(profile)}">${escapeHtml(profile)}</a>.`
      : ".";
    return `<p style="margin-top: 16px;"><strong>Μια μικρή χάρη:</strong> Αν σου άρεσε η εμπειρία μέσω Influo, ανάφερέ μας σε ένα story ή video (tag <strong>@influo.gr</strong>)${profileLine} Αν μας κάνεις tag, θα χαρούμε να το κοινοποιήσουμε κι εμείς.</p>`;
  }
  return `<p style="margin-top: 16px;"><strong>Μοιραστείτε το:</strong> Αν το περιεχόμενο σας άρεσε, μπορείτε να αναφέρετε το Influo στην ανάρτηση ή στο video (π.χ. «Συνεργασία μέσω <strong>@influo.gr</strong>») ή να βάλετε τον σύνδεσμο influo.gr. Θα χαρούμε να το προβάλουμε κι εμείς.</p>`;
}

export async function mailAgreement(input: {
  to: string | null;
  influencerId?: string | null;
  recipientName: string;
  otherName: string;
  service: string;
  budget: string;
  proposalId: string | number;
  extras?: unknown;
  publishDeadline?: string | null;
  toBrand: boolean;
  brandHasAccount: boolean;
}): Promise<void> {
  const link = input.toBrand
    ? brandLink(input.to || "", input.brandHasAccount)
    : creatorProposalsUrl();
  const safety = input.toBrand ? "" : creatorPaymentSafetyHtml();
  const subject = `Αναμένεται η αποδοχή σας – συμφωνία #${input.proposalId}`;
  const html = shell(
    "Αναμένεται η αποδοχή σας",
    `<p>Γεια σας ${escapeHtml(input.recipientName)},</p>
       <p>Ο/Η <strong>${escapeHtml(input.otherName)}</strong> αποδέχτηκε τη σύνοψη συμφωνίας στις ${escapeHtml(todayAthens())}. Αποδεχτείτε κι εσείς για να ξεκινήσει η συνεργασία.</p>
       ${summaryBlockHtml(input)}
       ${safety}
       ${buttonHtml(link, input.toBrand && !input.brandHasAccount ? "Δημιουργία λογαριασμού" : "Αποδοχή συμφωνίας")}
       ${emailNextSteps("agreement_waiting")}
       ${tipsHtml(["Όλη η επικοινωνία μέσα από τα μηνύματα του Influo κρατά ιστορικό για κάθε συμφωνία."])}`
  );
  if (input.toBrand) {
    await send("agreement_accepted", input.to, subject, html);
    return;
  }
  const { sendCheckedCreator } = await import("@/lib/collabCreatorMail");
  await sendCheckedCreator(input.influencerId, "agreement_accepted", input.to, subject, html);
}

/**
 * Reminder (days 1, 3, 6; max 3) to the side that has NOT yet accepted the
 * agreement summary. Returns the send outcome so the cron can release its claim
 * on failure.
 */
export async function mailAgreementReminder(input: {
  to: string | null;
  recipientName: string;
  otherName: string;
  service: string;
  budget: string;
  proposalId: string | number;
  extras?: unknown;
  publishDeadline?: string | null;
  toBrand: boolean;
  brandHasAccount: boolean;
  wave: 1 | 2 | 3;
  influencerId?: string | null;
}): Promise<"ok" | "quota" | "error" | "skipped"> {
  const { agreementReminderEmailType } = await import("@/lib/agreementReminder");
  const type = agreementReminderEmailType(input.wave);
  const isLast = input.wave === 3;
  const link = input.toBrand
    ? brandLink(input.to || "", input.brandHasAccount)
    : creatorProposalsUrl();
  const safety = input.toBrand ? "" : creatorPaymentSafetyHtml();
  const id = escapeHtml(String(input.proposalId));
  const ctaLabel = input.toBrand && !input.brandHasAccount ? "Δημιουργία λογαριασμού & αποδοχή" : "Αποδοχή συμφωνίας";
  const lastLine = isLast ? "<p>Αυτή είναι η τελευταία υπενθύμιση για αυτή τη συμφωνία.</p>" : "";
  const subject = isLast
    ? `Τελευταία υπενθύμιση: η συμφωνία #${input.proposalId} περιμένει την αποδοχή σας`
    : `Υπενθύμιση: η συμφωνία #${input.proposalId} περιμένει την αποδοχή σας`;
  const html = shell(
    isLast ? "Τελευταία υπενθύμιση συμφωνίας" : "Η συμφωνία περιμένει την αποδοχή σας",
    `<p>Γεια σας ${escapeHtml(input.recipientName)},</p>
     <p>Ο/Η <strong>${escapeHtml(input.otherName)}</strong> έχει ήδη αποδεχτεί τη σύνοψη συμφωνίας <strong>#${id}</strong>. Η συνεργασία ξεκινά μόλις την αποδεχτείτε κι εσείς.</p>
     ${summaryBlockHtml(input)}
     ${safety}
     ${lastLine}
     ${buttonHtml(link, ctaLabel)}
     ${emailNextSteps("agreement_reminder")}
     ${tipsHtml(["Αν δεν θέλετε πλέον τη συνεργασία, ενημερώστε την άλλη πλευρά από τα μηνύματα του Influo."])}`
  );
  const opts = {
    recipientId: input.toBrand ? null : (input.influencerId ?? null),
    dealRef: String(input.proposalId),
    party: input.toBrand ? "brand" : "influencer",
  };
  if (!input.toBrand) {
    const { sendCheckedCreator } = await import("@/lib/collabCreatorMail");
    return sendCheckedCreator(input.influencerId, type, input.to, subject, html, opts);
  }
  return sendChecked(type, input.to, subject, html, opts);
}


export async function mailPendingProposalReminder(input: {
  influencerId?: string | null;
  to: string | null;
  recipientName: string;
  brandName: string;
  service: string;
  budget: string;
  proposalId: string | number;
  extras?: unknown;
  publishDeadline?: string | null;
  createdAt?: string | null;
  wave: 1 | 2 | 3;
}): Promise<"ok" | "quota" | "error" | "skipped"> {
  const { sendCheckedCreator } = await import("@/lib/collabCreatorMail");
  const { proposalReminderEmailType } = await import("@/lib/proposalReminder");
  const type = proposalReminderEmailType(input.wave);
  const brandName = escapeHtml(input.brandName);
  const recipientName = escapeHtml(input.recipientName);
  const created = formatDate(input.createdAt, "el") || todayAthens();
  const isLast = input.wave === 3;
  const subject = isLast
    ? `Τελευταία υπενθύμιση: η πρόταση από ${input.brandName} περιμένει την απάντησή σου`
    : `Υπενθύμιση: η πρόταση από ${input.brandName} περιμένει την απάντησή σου`;
  const lastLine = isLast
    ? "<p>Αυτή είναι η τελευταία υπενθύμιση για αυτή την πρόταση.</p>"
    : "";
  return sendCheckedCreator(
    input.influencerId,
    type,
    input.to,
    subject,
    shell(
      isLast ? "Τελευταία υπενθύμιση πρότασης" : "Υπενθύμιση πρότασης συνεργασίας",
      `<p>Γεια σου ${recipientName},</p>
       <p>Η πρόταση συνεργασίας από την <strong>${brandName}</strong> στις ${escapeHtml(created)} είναι ακόμα αναπάντητη.</p>
       ${summaryBlockHtml({
         ...input,
         label: "Ποσό",
       })}
       <p>Άνοιξε την πρόταση για να την αποδεχτείς, να την απορρίψεις ή να στείλεις αντιπρόταση.</p>
       ${lastLine}
       ${buttonHtml(creatorProposalsUrl(), "Δες την πρόταση")}
       ${emailNextSteps("proposal_reminder_creator")}
       ${tipsHtml([
         "Απάντησε όσο πιο γρήγορα μπορείς, ώστε να μην μείνει η πρόταση χωρίς εξέλιξη.",
         "Αν η τιμή ή τα παραδοτέα δεν σου ταιριάζουν, στείλε αντιπρόταση αντί να απορρίψεις.",
       ])}`
    ),
    {
      recipientId: input.influencerId ?? null,
      dealRef: String(input.proposalId),
      party: "influencer",
    }
  );
}


export async function mailCounterReminder(input: {
  to: string | null;
  brandName: string;
  influencerName: string;
  service: string;
  budget: string;
  counterBudget: string;
  counterMessage: string;
  proposalId: string | number;
  extras?: unknown;
  publishDeadline?: string | null;
  createdAt?: string | null;
  brandHasAccount: boolean;
  wave: 1 | 2 | 3;
}): Promise<"ok" | "quota" | "error"> {
  const { counterReminderEmailType } = await import("@/lib/counterReminder");
  const type = counterReminderEmailType(input.wave);
  const isLast = input.wave === 3;
  const subject = isLast
    ? `Τελευταία υπενθύμιση: αντιπρόταση από ${input.influencerName}`
    : `Υπενθύμιση: αντιπρόταση από ${input.influencerName}`;
  const lastLine = isLast
    ? "<p>Αυτή είναι η τελευταία υπενθύμιση για αυτή την αντιπρόταση.</p>"
    : "";
  const comment = input.counterMessage
    ? `<p><strong>Σχόλιο:</strong> ${escapeHtml(input.counterMessage).replace(/\n/g, "<br/>")}</p>`
    : "";
  const created = formatDate(input.createdAt, "el") || todayAthens();
  return sendChecked(
    type,
    input.to,
    subject,
    shell(
      isLast ? "Τελευταία υπενθύμιση αντιπρότασης" : "Υπενθύμιση αντιπρότασης",
      `<p>Γεια σας ${escapeHtml(input.brandName)},</p>
       <p>Η αντιπρόταση του/της <strong>${escapeHtml(input.influencerName)}</strong> στις ${escapeHtml(created)} είναι ακόμα αναπάντητη.</p>
       <p><strong>Αρχική πρόταση:</strong> ${escapeHtml(intEuro(input.budget))} → <strong>Αντιπρόταση:</strong> ${escapeHtml(intEuro(input.counterBudget))}</p>
       ${summaryBlockHtml({ ...input, budget: input.counterBudget, label: "Ποσό αντιπρότασης" })}
       ${comment}
       <p>Αποδεχτείτε ή απορρίψτε την αντιπρόταση από τις Προτάσεις.</p>
       ${lastLine}
       ${buttonHtml(brandLink(input.to || "", input.brandHasAccount), input.brandHasAccount ? "Απαντήστε στην αντιπρόταση" : "Δημιουργία λογαριασμού")}
       ${emailNextSteps("counter_reminder_brand")}
       ${tipsHtml(["Η αρχική πρόταση μένει ανοιχτή μέχρι να απαντήσετε στην αντιπρόταση."])}`
    ),
    {
      dealRef: String(input.proposalId),
      party: "brand",
    }
  );
}

export async function mailPeerChatReminder(input: {
  side: "brand" | "influencer";
  to: string | null;
  recipientName: string;
  counterpartName: string;
  unreadCount: number;
  preview: string;
  link: string;
  conversationId: string;
  wave: 1 | 2 | 3;
  influencerId?: string | null;
  brandHasAccount?: boolean;
}): Promise<"ok" | "quota" | "error" | "skipped"> {
  const { chatReminderEmailType } = await import("@/lib/brandChatReminder");
  const type = chatReminderEmailType(input.side, input.wave);
  const isLast = input.wave === 3;
  const countLine =
    input.unreadCount === 1
      ? `Έχετε <strong>1 αναπάντητο μήνυμα</strong> από τον/την <strong>${escapeHtml(input.counterpartName)}</strong>.`
      : `Έχετε <strong>${input.unreadCount} αναπάντητα μηνύματα</strong> από τον/την <strong>${escapeHtml(input.counterpartName)}</strong>.`;
  const subject = isLast
    ? `Τελευταία υπενθύμιση: αναπάντητο μήνυμα από ${input.counterpartName}`
    : `Υπενθύμιση: αναπάντητο μήνυμα από ${input.counterpartName}`;
  const lastLine = isLast
    ? "<p>Αυτή είναι η τελευταία υπενθύμιση για αυτή τη συνομιλία.</p>"
    : "";
  const preview = input.preview
    ? `<p style="margin: 0 0 16px 0; padding: 12px 14px; background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 8px; color: #334155;">${escapeHtml(input.preview)}</p>`
    : "";
  const html = shell(
    isLast ? "Τελευταία υπενθύμιση μηνύματος" : "Υπενθύμιση αδιάβαστου μηνύματος",
    `<p>Γεια σας ${escapeHtml(input.recipientName)},</p>
     <p>${countLine} Δεν έχει υπάρξει ακόμα απάντηση από την πλευρά σας.</p>
     ${preview}
     ${lastLine}
     ${buttonHtml(input.link, "Άνοιγμα συνομιλίας")}
     ${emailNextSteps(input.side === "brand" ? "brand_chat_reminder" : "creator_chat_reminder")}
     ${tipsHtml(["Η πρώτη ειδοποίηση για νέα μηνύματα στέλνεται λίγη ώρα αφού η συνομιλία μείνει ήσυχη. Αυτό είναι υπενθύμιση αν δεν έχετε απαντήσει ακόμα."])}`
  );
  const log = {
    dealRef: String(input.conversationId),
    party: input.side === "brand" ? "brand" : "influencer",
    recipientId: input.side === "influencer" ? input.influencerId ?? null : null,
  };
  if (input.side === "influencer") {
    const { sendCheckedCreator } = await import("@/lib/collabCreatorMail");
    return sendCheckedCreator(input.influencerId, type, input.to, subject, html, log);
  }
  return sendChecked(type, input.to, subject, html, log);
}

export async function mailBrandChatReminder(input: {
  to: string | null;
  brandName: string;
  creatorName: string;
  unreadCount: number;
  preview: string;
  link: string;
  conversationId: string;
  wave: 1 | 2 | 3;
  brandHasAccount: boolean;
}): Promise<"ok" | "quota" | "error" | "skipped"> {
  return mailPeerChatReminder({
    side: "brand",
    to: input.to,
    recipientName: input.brandName,
    counterpartName: input.creatorName,
    unreadCount: input.unreadCount,
    preview: input.preview,
    link: input.link,
    conversationId: input.conversationId,
    wave: input.wave,
    brandHasAccount: input.brandHasAccount,
  });
}

/** Admin inbox only, after both sides have accepted. */
export async function mailAdminAgreementComplete(input: {
  proposalId: string | number;
  brandName: string;
  brandEmail: string;
  creatorName: string;
  profileUrl: string;
  service: string;
  budget: string;
  extras?: unknown;
  publishDeadline?: string | null;
  brandAcceptedAt?: string | null;
  creatorAcceptedAt?: string | null;
}): Promise<void> {
  const extrasLine = formatProposalExtrasLine(input.extras, "el");
  const extras = extrasLine ? extrasLine.replace(/^Extras:\s*/, "") : "";
  const deadline = formatDate(input.publishDeadline, "el") || "κατόπιν συνεννόησης";
  const id = escapeHtml(String(input.proposalId));
  try {
    const { enqueueAdminDigestItem } = await import("@/lib/adminDailyDigest");
    const { supabaseService } = await import("@/lib/apiAuth");
    const queued = await enqueueAdminDigestItem(supabaseService(), "agreement_complete", {
      proposalId: input.proposalId,
      brandName: input.brandName,
      creatorName: input.creatorName,
    });
    if (queued) return;
  } catch (err) {
    console.error("[agreement_complete_admin digest]", err instanceof Error ? err.message : err);
  }
  await send(
    "agreement_complete_admin",
    adminEmail(),
    `Η συνεργασία ξεκίνησε #${input.proposalId}`,
    shell(
      `Η συνεργασία ξεκίνησε · συμφωνία #${id}`,
      `<p>Και οι δύο πλευρές αποδέχτηκαν τη συμφωνία. Η συνεργασία είναι πλέον σε εξέλιξη (όχι ακόμα ολοκληρωμένη παράδοση).</p>
       <p><strong>Αριθμός συμφωνίας:</strong> #${id}<br/>
        <strong>Επιχείρηση:</strong> ${escapeHtml(input.brandName)}<br/>
        <strong>Email επιχείρησης:</strong> ${escapeHtml(input.brandEmail)}<br/>
        <strong>Δημιουργός:</strong> ${escapeHtml(input.creatorName)}<br/>
        <strong>Προφίλ:</strong> <a href="${escapeHtml(input.profileUrl)}">${escapeHtml(input.profileUrl)}</a><br/>
        <strong>Παραδοτέα:</strong> ${escapeHtml(displayServiceType(input.service, "el") || "—")}<br/>
        <strong>Extras:</strong> ${escapeHtml(extras || "—")}<br/>
        <strong>Συνολική αμοιβή:</strong> ${euroHtml(input.budget)}<br/>
        <strong>Προθεσμία δημοσίευσης:</strong> ${escapeHtml(deadline)}<br/>
        <strong>Αποδοχή επιχείρησης:</strong> ${escapeHtml(formatAthensDateTime(input.brandAcceptedAt))}<br/>
        <strong>Αποδοχή δημιουργού:</strong> ${escapeHtml(formatAthensDateTime(input.creatorAcceptedAt))}</p>
       <p><a href="${siteUrl()}/admin">Άνοιγμα διαχείρισης</a></p>
       ${emailNextSteps("agreement_complete_admin")}`
    )
  );
}

/** Brand withdrew a pending proposal (work has not started). */
export async function mailProposalWithdrawn(input: {
  influencerId: string;
  to: string | null | undefined;
  creatorName: string;
  brandName: string;
  proposalId: string | number;
  reason?: string | null;
}): Promise<void> {
  const brand = escapeHtml(input.brandName);
  const reason =
    input.reason && input.reason.trim()
      ? `<p><strong>Σχόλιο:</strong> ${escapeHtml(input.reason.trim()).replace(/\n/g, "<br/>")}</p>`
      : "";
  const { sendCheckedCreator } = await import("@/lib/collabCreatorMail");
  await sendCheckedCreator(
    input.influencerId,
    "proposal_withdrawn",
    input.to,
    `${input.brandName} απέσυρε την πρόταση #${input.proposalId}`,
    shell(
      "Απόσυρση πρότασης",
      `<p>Γεια σου ${escapeHtml(input.creatorName)},</p>
       <p>Η <strong>${brand}</strong> απέσυρε την πρόταση συνεργασίας <strong>#${escapeHtml(String(input.proposalId))}</strong> πριν την αποδοχή της — η συνεργασία δεν ξεκίνησε.</p>
       ${reason}
       ${buttonHtml(creatorProposalsUrl(), "Δες τις προτάσεις σου")}
       ${emailNextSteps("proposal_new_creator")}`
    )
  );
}

function cancelledByLabel(by: Exclude<CancelledBy, "system">, lang: "el" | "en"): string {
  if (by === "admin") return lang === "en" ? "Influo admin" : "Ομάδα Influo";
  if (by === "brand") return lang === "en" ? "Brand" : "Επιχείρηση";
  return lang === "en" ? "Creator" : "Δημιουργός";
}

function dealCancelledLeadParagraph(
  cancelledBy: CancelledBy,
  proposalId: string | number,
  otherParty: string
): string {
  const id = escapeHtml(String(proposalId));
  const other = escapeHtml(otherParty);
  if (cancelledBy === "system") {
    return `<p>Η συμφωνία <strong>#${id}</strong> με <strong>${other}</strong>: <strong>Ακυρώθηκε αυτόματα – δεν υποβλήθηκε παραδοτέο</strong>.</p>`;
  }
  const who = escapeHtml(cancelledByLabel(cancelledBy, "el"));
  return `<p>Η συμφωνία <strong>#${id}</strong> με <strong>${other}</strong> ακυρώθηκε από: <strong>${who}</strong>.</p>`;
}

/** Optional: gated by DEAL_CANCEL_EMAILS_ENABLED in dealCancel. */
export async function mailDealCancelled(input: {
  to: string | null | undefined;
  toBrand: boolean;
  recipientName: string;
  proposalId: string | number;
  service: string;
  budget: string;
  extras?: unknown;
  publishDeadline?: string | null;
  reason: string;
  cancelledBy: CancelledBy;
  brandName: string;
  creatorName: string;
  ctaUrl: string;
}): Promise<void> {
  const id = escapeHtml(String(input.proposalId));
  const other =
    input.cancelledBy === "brand"
      ? input.creatorName
      : input.cancelledBy === "influencer"
        ? input.brandName
        : `${input.brandName} / ${input.creatorName}`;
  const greeting = input.toBrand
    ? `<p>Γεια σας ${escapeHtml(input.recipientName)},</p>`
    : `<p>Γεια σου ${escapeHtml(input.recipientName)},</p>`;
  await send(
    "deal_cancelled",
    input.to,
    `Ακύρωση συμφωνίας #${input.proposalId}`,
    shell(
      `Ακύρωση συμφωνίας #${id}`,
      `${greeting}
       ${dealCancelledLeadParagraph(input.cancelledBy, input.proposalId, other)}
       ${summaryBlockHtml({ proposalId: input.proposalId, service: input.service, budget: input.budget, extras: input.extras, publishDeadline: input.publishDeadline })}
       <p><strong>Λόγος:</strong> ${escapeHtml(input.reason)}</p>
       ${buttonHtml(input.ctaUrl, input.toBrand ? "Άνοιξε τις προτάσεις" : "Άνοιξε το dashboard")}`
    )
  );
}

export function buttonHtml(href: string, label: string): string {
  return `<p style="margin: 20px 0;"><a href="${escapeHtml(href)}" style="display: inline-block; background: #2563eb; color: #ffffff; text-decoration: none; font-weight: 600; padding: 10px 18px; border-radius: 8px;">${escapeHtml(label)}</a></p>`;
}

/** Five clickable stars that deep-link into the review form with that rating preselected. */
export function reviewStarsHtml(starUrls: string[]): string {
  const cells = [1, 2, 3, 4, 5]
    .map((n) => {
      const href = starUrls[n - 1] || "#";
      return `<a href="${escapeHtml(href)}" style="display:inline-block;margin:0 4px;font-size:28px;line-height:1;text-decoration:none;color:#f59e0b;" title="${n}/5">★</a>`;
    })
    .join("");
  return `<p style="margin:16px 0 8px;font-size:13px;color:#64748b;">Πατήστε τα αστέρια για να αξιολογήσετε:</p>
    <p style="margin:0 0 16px;text-align:center;">${cells}</p>`;
}

export function reviewDeclineLinkHtml(href: string, label = "Όχι, ευχαριστώ"): string {
  return `<p style="margin:12px 0 0;font-size:11px;line-height:1.4;color:#9ca3af;"><a href="${escapeHtml(href)}" style="color:#9ca3af;text-decoration:underline;font-weight:400;">${escapeHtml(label)}</a> — δεν θα ξαναρωτήσουμε για αυτή τη συνεργασία.</p>`;
}

type DealMailBits = {
  proposalId: string | number;
  service: string;
  budget: string;
  extras?: unknown;
  publishDeadline?: string | null;
};

function ignoreIfStillOngoing(forCreator: boolean): string {
  return forCreator
    ? `<p>Αν η συνεργασία δεν έχει τελειώσει ακόμη, μπορείς να αγνοήσεις αυτό το μήνυμα προς το παρόν.</p>`
    : `<p>Αν η συνεργασία δεν έχει τελειώσει ακόμη, αγνοήστε αυτό το μήνυμα προς το παρόν.</p>`;
}

/** Shared locked-agreement body: details + terms (+ optional creator safety) + CTA. */
function lockedAgreementBody(opts: {
  greetingHtml: string;
  leadHtml: string;
  deal: DealMailBits;
  safety: boolean;
  nextStepsHtml: string;
  ctaUrl: string;
  nextStepsKey: "deal_complete_creator" | "deal_complete_brand";
  closing: string;
  showcaseOptOutUrl?: string | null;
  showcaseParty?: "brand" | "influencer";
  /** Signed add-post URL when published post link is missing (creator). */
  addPostUrl?: string | null;
}): string {
  const party = opts.showcaseParty || (opts.nextStepsKey === "deal_complete_brand" ? "brand" : "influencer");
  const showcaseNotice = opts.showcaseOptOutUrl
    ? showcaseInlineNoticeHtml(opts.showcaseOptOutUrl, party)
    : "";
  const missingPost =
    party === "influencer" && opts.addPostUrl
      ? showcaseMissingPostHtml(opts.addPostUrl, {
          source: "proposal",
          id: String(opts.deal.proposalId || ""),
        })
      : "";
  return `${opts.greetingHtml}
       ${opts.leadHtml}
       ${agreementDetailsHtml(opts.deal)}
       ${agreementTermsHtml()}
       ${opts.safety ? creatorPaymentSafetyHtml() : ""}
       ${opts.nextStepsHtml}
       ${buttonHtml(opts.ctaUrl, "Άνοιξε το dashboard")}
       ${showcaseHelperEmailHtml(party)}
       ${missingPost}
       ${showcaseNotice}
       ${emailNextSteps(opts.nextStepsKey)}
       <p>${opts.closing}</p>`;
}

/** Shared post-project wrap-up: details + CTA + mention (+ optional review button). */
function projectWrapUpBody(opts: {
  greetingHtml: string;
  leadHtml: string;
  deal: DealMailBits;
  ctaUrl: string;
  ctaLabel: string;
  nextStepsKey: "review_reminder_brand" | "review_reminder_creator";
  mention: { forCreator: boolean; profileUrl?: string };
  closing: string;
  starUrls?: string[];
  declineUrl?: string | null;
  helperHtml?: string;
}): string {
  const stars = opts.starUrls && opts.starUrls.length === 5 ? reviewStarsHtml(opts.starUrls) : "";
  const decline = opts.declineUrl ? reviewDeclineLinkHtml(opts.declineUrl) : "";
  const helper = opts.helperHtml || "";
  return `${opts.greetingHtml}
       ${opts.leadHtml}
       ${agreementDetailsHtml(opts.deal)}
       ${stars}
       ${buttonHtml(opts.ctaUrl, opts.ctaLabel)}
       ${helper}
       ${emailNextSteps(opts.nextStepsKey)}
       ${influoMentionHtml(opts.mention)}
       ${ignoreIfStillOngoing(opts.mention.forCreator)}
       ${decline}
       <p>${opts.closing}</p>`;
}

/** Creator email once both sides accepted the agreement (start of work — not a review ask). */
export async function mailCreatorDealComplete(input: {
  influencerId?: string | null;
  to: string | null;
  creatorName: string;
  brandName: string;
  completedAt: string;
  proposalId: string | number;
  service: string;
  budget: string;
  extras?: unknown;
  publishDeadline?: string | null;
  dashboardUrl: string;
  /** When influencer showcase consent is true. */
  showcaseOptOutUrl?: string | null;
  /** When published_post_url is missing — signed add-post page. */
  addPostUrl?: string | null;
}): Promise<void> {
  const brand = escapeHtml(input.brandName);
  const date = escapeHtml(formatDate(input.completedAt, "el"));
  const deal: DealMailBits = {
    proposalId: input.proposalId,
    service: input.service,
    budget: input.budget,
    extras: input.extras,
    publishDeadline: input.publishDeadline,
  };
  const { sendCheckedCreator } = await import("@/lib/collabCreatorMail");
  await sendCheckedCreator(
    input.influencerId,
    "deal_complete_creator",
    input.to,
    `Η συνεργασία ξεκίνησε με ${input.brandName} – #${input.proposalId}`,
    shell(
      "Η συνεργασία ξεκίνησε",
      lockedAgreementBody({
        greetingHtml: `<p>Γεια σου ${escapeHtml(input.creatorName)},</p>`,
        leadHtml: `<p>Και οι δύο πλευρές αποδέχτηκαν τη συμφωνία στις ${date}. Η συνεργασία με την <strong>${brand}</strong> ξεκίνησε — οι όροι και η προθεσμία κλειδώθηκαν.</p>
        <p style="font-size:13px;color:#64748b;">The collaboration with <strong>${brand}</strong> has started — terms and deadline are locked.</p>`,
        deal,
        safety: true,
        nextStepsHtml:
          "<p><strong>Επόμενο βήμα:</strong> συντόνισε brief και υλικό στο chat. Όταν είσαι έτοιμος, ανέβασε το παραδοτέο από το πεδίο <strong>Παραδοτέο</strong> στο dashboard (link reel/TikTok/post) ή επιβεβαίωσε event/παρουσία — όχι μόνο στο chat.</p>" +
          "<p style=\"font-size:13px;color:#64748b;\"><strong>Next step:</strong> upload the deliverable via <strong>Deliverable</strong> on the dashboard, or confirm the event.</p>",
        ctaUrl: input.dashboardUrl,
        nextStepsKey: "deal_complete_creator",
        closing: "Καλή συνεργασία,",
        showcaseOptOutUrl: input.showcaseOptOutUrl,
        showcaseParty: "influencer",
        addPostUrl: input.addPostUrl,
      })
    )
  );
}

/** Brand email once both sides accepted the agreement (start of work — not a review ask). */
export async function mailBrandDealComplete(input: {
  to: string | null;
  brandName: string;
  creatorName: string;
  completedAt: string;
  proposalId: string | number;
  service: string;
  budget: string;
  extras?: unknown;
  publishDeadline?: string | null;
  dashboardUrl: string;
  /** When brand showcase consent is true. */
  showcaseOptOutUrl?: string | null;
}): Promise<void> {
  const creator = escapeHtml(input.creatorName);
  const date = escapeHtml(formatDate(input.completedAt, "el"));
  const deal: DealMailBits = {
    proposalId: input.proposalId,
    service: input.service,
    budget: input.budget,
    extras: input.extras,
    publishDeadline: input.publishDeadline,
  };
  await send(
    "deal_complete_brand",
    input.to,
    `Η συνεργασία ξεκίνησε με ${input.creatorName} – #${input.proposalId}`,
    shell(
      "Η συνεργασία ξεκίνησε",
      lockedAgreementBody({
        greetingHtml: `<p>Γεια σας ${escapeHtml(input.brandName)},</p>`,
        leadHtml: `<p>Και οι δύο πλευρές αποδέχτηκαν τη συμφωνία με τον/την <strong>${creator}</strong> στις ${date}. Η συνεργασία ξεκίνησε — όροι και προθεσμία είναι κλειδωμένα.</p>
        <p style="font-size:13px;color:#64748b;">The collaboration with <strong>${creator}</strong> has started — terms and deadline are locked.</p>`,
        deal,
        safety: false,
        nextStepsHtml:
          "<p><strong>Επόμενα βήματα:</strong> στείλτε brief και υλικό από τα μηνύματα του Influo. Όταν ο δημιουργός ανεβάσει παραδοτέο από το πεδίο <strong>Παραδοτέο</strong> (ή δηλώσει event), εγκρίνετε το link ή επιβεβαιώστε ότι έγινε.</p>" +
          "<p style=\"font-size:13px;color:#64748b;\"><strong>Next:</strong> when the creator uploads via <strong>Deliverable</strong> (or marks an event), approve the link or confirm presence.</p>",
        ctaUrl: input.dashboardUrl,
        nextStepsKey: "deal_complete_brand",
        closing: "Με εκτίμηση,",
        showcaseOptOutUrl: input.showcaseOptOutUrl,
        showcaseParty: "brand",
      })
    )
  );
}

/** Delayed review ask for the brand after the project window (publish deadline or fallback days). */
export async function mailBrandReviewReminder(input: {
  to: string | null;
  brandName: string;
  creatorName: string;
  creatorFemale: boolean | null;
  proposalId: string | number;
  service: string;
  budget: string;
  extras?: unknown;
  publishDeadline?: string | null;
  reviewUrl: string;
  starUrls?: string[];
  declineUrl?: string | null;
  helperHtml?: string;
  /** When true, subject/body note this is the final reminder. */
  isSecond?: boolean;
  source?: "proposal" | "campaign";
  dealRef?: string | number;
}): Promise<"ok" | "quota" | "error"> {
  const creator = escapeHtml(input.creatorName);
  const article = input.creatorFemale == null ? "τον/την" : input.creatorFemale ? "την" : "τον";
  const id = escapeHtml(String(input.proposalId));
  const subject = input.isSecond
    ? `Υπενθύμιση: αξιολόγηση συνεργασίας με ${input.creatorName}`
    : `Πώς πήγε η συνεργασία με ${input.creatorName};`;
  const leadExtra = input.isSecond
    ? " Αυτή είναι η τελευταία υπενθύμιση."
    : "";
  const type = input.isSecond ? "review_reminder_brand_2" : "review_reminder_brand";
  return sendChecked(
    type,
    input.to,
    subject,
    shell(
      "Ώρα για μια σύντομη αξιολόγηση",
      projectWrapUpBody({
        greetingHtml: `<p>Γεια σας ${escapeHtml(input.brandName)},</p>`,
        leadHtml: `<p>Η συμφωνημένη περίοδος για τη συνεργασία με τον/την <strong>${creator}</strong> (συμφωνία <strong>#${id}</strong>) έχει περάσει. Αν το έργο ολοκληρώθηκε, μια σύντομη αξιολόγηση βοηθά άλλες επιχειρήσεις να βρουν τον κατάλληλο δημιουργό.${leadExtra}</p>`,
        deal: {
          proposalId: input.proposalId,
          service: input.service,
          budget: input.budget,
          extras: input.extras,
          publishDeadline: input.publishDeadline,
        },
        ctaUrl: input.reviewUrl,
        ctaLabel: `Αξιολογήστε ${article} ${input.creatorName}`,
        nextStepsKey: "review_reminder_brand",
        mention: { forCreator: false },
        closing: "Με εκτίμηση,",
        starUrls: input.starUrls,
        declineUrl: input.declineUrl,
        helperHtml: input.helperHtml,
      })
    ),
    {
      dealRef: String(input.dealRef ?? input.proposalId),
      party: "brand",
    }
  );
}

/** Delayed wrap-up for the creator: thank-you + CTA to rate the brand (deep-links the review modal). */
export async function mailCreatorReviewReminder(input: {
  to: string | null;
  creatorName: string;
  brandName: string;
  proposalId: string | number;
  service: string;
  budget: string;
  extras?: unknown;
  publishDeadline?: string | null;
  profileUrl: string;
  dashboardUrl: string;
  starUrls?: string[];
  declineUrl?: string | null;
  helperHtml?: string;
  isSecond?: boolean;
  influencerId?: string;
  source?: "proposal" | "campaign";
  dealRef?: string | number;
}): Promise<"ok" | "quota" | "error" | "skipped"> {
  const brand = escapeHtml(input.brandName);
  const id = escapeHtml(String(input.proposalId));
  const subject = input.isSecond
    ? `Υπενθύμιση: αξιολόγηση συνεργασίας με ${input.brandName}`
    : `Πώς πήγε η συνεργασία με ${input.brandName};`;
  const leadExtra = input.isSecond
    ? " Αυτή είναι η τελευταία υπενθύμιση."
    : "";
  const type = input.isSecond ? "review_reminder_creator_2" : "review_reminder_creator";
  const html = shell(
    "Ώρα για μια σύντομη αξιολόγηση",
    projectWrapUpBody({
      greetingHtml: `<p>Γεια σου ${escapeHtml(input.creatorName)},</p>`,
      leadHtml: `<p>Η συμφωνημένη περίοδος για τη συνεργασία σου με την <strong>${brand}</strong> (συμφωνία <strong>#${id}</strong>) έχει περάσει. Αν όλα πήγαν καλά, μια σύντομη αξιολόγηση βοηθά άλλους creators.${leadExtra}</p>`,
      deal: {
        proposalId: input.proposalId,
        service: input.service,
        budget: input.budget,
        extras: input.extras,
        publishDeadline: input.publishDeadline,
      },
      ctaUrl: input.dashboardUrl,
      ctaLabel: `Αξιολόγησε την ${input.brandName}`,
      nextStepsKey: "review_reminder_creator",
      mention: { forCreator: true, profileUrl: input.profileUrl },
      closing: "Καλή συνέχεια,",
      starUrls: input.starUrls,
      declineUrl: input.declineUrl,
      helperHtml: input.helperHtml,
    })
  );
  const { sendCheckedCreator } = await import("@/lib/collabCreatorMail");
  return sendCheckedCreator(input.influencerId, type, input.to, subject, html, {
    recipientId: input.influencerId,
    dealRef: String(input.dealRef ?? input.proposalId),
    party: "influencer",
  });
}
