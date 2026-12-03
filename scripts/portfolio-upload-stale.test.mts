import assert from "node:assert/strict";
import test from "node:test";
import {
  STALE_UPLOADING_SECONDS,
  STALE_UPLOAD_INTERRUPTED_ERROR,
  isStaleUploadingRow,
} from "../lib/portfolioUpload.ts";

test("stale uploading threshold is 30 minutes", () => {
  assert.equal(STALE_UPLOADING_SECONDS, 30 * 60);
  assert.match(STALE_UPLOAD_INTERRUPTED_ERROR, /interrupted/i);
});

test("isStaleUploadingRow: fresh updated_at is not stale", () => {
  const now = Date.parse("2026-12-03T12:00:00.000Z");
  assert.equal(isStaleUploadingRow("2026-12-03T11:45:00.000Z", now), false);
  assert.equal(isStaleUploadingRow("2026-12-03T11:30:00.001Z", now), false);
});

test("isStaleUploadingRow: updated_at at or older than 30 minutes is stale", () => {
  const now = Date.parse("2026-12-03T12:00:00.000Z");
  assert.equal(isStaleUploadingRow("2026-12-03T11:30:00.000Z", now), true);
  assert.equal(isStaleUploadingRow("2026-12-03T11:29:59.000Z", now), true);
  assert.equal(isStaleUploadingRow("2026-12-03T10:00:00.000Z", now), true);
});

test("isStaleUploadingRow: invalid timestamps are not stale", () => {
  assert.equal(isStaleUploadingRow(null), false);
  assert.equal(isStaleUploadingRow(""), false);
  assert.equal(isStaleUploadingRow("not-a-date"), false);
});
