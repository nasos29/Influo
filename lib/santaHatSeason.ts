/** Seasonal wordmark hat: 1 December through 7 January, Europe/Athens. */
export function isSantaHatSeason(
  now: Date = new Date(),
  timeZone = "Europe/Athens",
): boolean {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone,
    month: "numeric",
    day: "numeric",
  }).formatToParts(now);
  const month = Number(parts.find((part) => part.type === "month")?.value);
  const day = Number(parts.find((part) => part.type === "day")?.value);
  return (month === 12 && day >= 1) || (month === 1 && day <= 7);
}
