/**
 * Jobs carry their File and may be enqueued before React re-renders.
 * Skip only when the key was explicitly cancelled/dismissed — never because
 * `items` state (and itemsRef) has not caught up yet.
 */
export function shouldRunTransferJob(jobKey: string, cancelledKeys: ReadonlySet<string>): boolean {
  return !cancelledKeys.has(jobKey);
}
