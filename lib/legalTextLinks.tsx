import { type ReactNode } from "react";

const LEGAL_LINK_CLASS = "text-blue-600 hover:text-blue-700 underline break-all";
export const SUPPORT_EMAIL = "support@influo.gr";
const LEGAL_TOKEN_RE = /(https:\/\/[^\s)]+|support@influo\.gr)/g;

/** Turn bare https URLs and the support email in legal copy into links. */
export function withLegalText(text: string): ReactNode {
  const parts = text.split(LEGAL_TOKEN_RE);
  if (parts.length === 1) return text;
  let offset = 0;
  return parts.map((part) => {
    const key = `${offset}:${part}`;
    offset += part.length;
    if (part === SUPPORT_EMAIL) {
      return (
        <a key={key} href={`mailto:${SUPPORT_EMAIL}`} className={LEGAL_LINK_CLASS}>
          {SUPPORT_EMAIL}
        </a>
      );
    }
    if (part.startsWith("https://")) {
      return (
        <a
          key={key}
          href={part}
          target="_blank"
          rel="noopener noreferrer"
          className={LEGAL_LINK_CLASS}
        >
          {part}
        </a>
      );
    }
    return part;
  });
}
