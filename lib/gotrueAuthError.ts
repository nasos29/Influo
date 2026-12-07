/**
 * GoTrue 422 when the email is already in auth.users.
 * Prefer error_code `user_already_exists` (supabase-js exposes it as `code`).
 * Keep the older "already registered" message as a fallback.
 */
export function isGoTrueUserAlreadyExists(error: unknown): boolean {
  if (!error || typeof error !== "object") return false;
  const rec = error as {
    code?: unknown;
    error_code?: unknown;
    status?: unknown;
    message?: unknown;
  };
  const code = errorCode(rec.code) || errorCode(rec.error_code);
  if (code === "user_already_exists") return true;
  const message = typeof rec.message === "string" ? rec.message : "";
  return /already registered/i.test(message);
}

function errorCode(value: unknown): string {
  if (typeof value === "string") return value.trim().toLowerCase();
  if (typeof value === "number" && Number.isFinite(value)) return String(value);
  return "";
}
