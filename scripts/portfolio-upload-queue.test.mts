import assert from "node:assert/strict";
import test from "node:test";
import { shouldRunTransferJob } from "../lib/portfolioUploadQueue.ts";

test("queued transfer runs even when React items state has not caught up", () => {
  const cancelled = new Set<string>();
  assert.equal(shouldRunTransferJob("fresh-key", cancelled), true);
});

test("cancelled or dismissed keys are skipped", () => {
  const cancelled = new Set<string>(["gone"]);
  assert.equal(shouldRunTransferJob("gone", cancelled), false);
  assert.equal(shouldRunTransferJob("other", cancelled), true);
});
