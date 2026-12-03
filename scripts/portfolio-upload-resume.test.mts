import assert from "node:assert/strict";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import {
  RESUMABLE_UPLOAD_WINDOW_SECONDS,
  STALE_UPLOADING_SECONDS,
  UPLOAD_CHUNK_BYTES,
  UPLOAD_NO_PROGRESS_FAIL_MS,
  bytesForChunkIndexes,
  chunkCount,
  isResumableUploadMatch,
  missingChunkIndexes,
  shouldFailUploadRetries,
} from "../lib/portfolioUpload.ts";
import {
  createChunkPumpState,
  pickNextChunkIndex,
  syncPumpWithChunksReceived,
} from "../lib/portfolioUploadChunkPump.ts";

test("resumable window matches stale uploading threshold (30 min)", () => {
  assert.equal(RESUMABLE_UPLOAD_WINDOW_SECONDS, STALE_UPLOADING_SECONDS);
  assert.equal(RESUMABLE_UPLOAD_WINDOW_SECONDS, 30 * 60);
  assert.equal(UPLOAD_NO_PROGRESS_FAIL_MS, 10 * 60 * 1000);
});

test("isResumableUploadMatch: same file within window", () => {
  const now = Date.parse("2026-12-03T12:00:00.000Z");
  const row = {
    status: "uploading",
    file_name: "clip.mp4",
    total_bytes: 12345,
    media_type: "video",
    updated_at: "2026-12-03T11:45:00.000Z",
  };
  assert.equal(
    isResumableUploadMatch(row, { fileName: "clip.mp4", totalBytes: 12345, mediaType: "video" }, now),
    true
  );
});

test("isResumableUploadMatch: rejects different name/size/type/status or stale updated_at", () => {
  const now = Date.parse("2026-12-03T12:00:00.000Z");
  const base = {
    status: "uploading",
    file_name: "clip.mp4",
    total_bytes: 12345,
    media_type: "video",
    updated_at: "2026-12-03T11:45:00.000Z",
  };
  assert.equal(
    isResumableUploadMatch(base, { fileName: "other.mp4", totalBytes: 12345, mediaType: "video" }, now),
    false
  );
  assert.equal(
    isResumableUploadMatch(base, { fileName: "clip.mp4", totalBytes: 999, mediaType: "video" }, now),
    false
  );
  assert.equal(
    isResumableUploadMatch(base, { fileName: "clip.mp4", totalBytes: 12345, mediaType: "photo" }, now),
    false
  );
  assert.equal(
    isResumableUploadMatch(
      { ...base, status: "failed" },
      { fileName: "clip.mp4", totalBytes: 12345, mediaType: "video" },
      now
    ),
    false
  );
  assert.equal(
    isResumableUploadMatch(
      { ...base, updated_at: "2026-12-03T11:29:59.000Z" },
      { fileName: "clip.mp4", totalBytes: 12345, mediaType: "video" },
      now
    ),
    false
  );
});

test("missingChunkIndexes skips every received index including gaps", () => {
  assert.deepEqual(missingChunkIndexes(5, [0, 1, 3]), [2, 4]);
  assert.deepEqual(missingChunkIndexes(3, [0, 1, 2]), []);
  assert.deepEqual(missingChunkIndexes(2, []), [0, 1]);
});

test("bytesForChunkIndexes sums full and last-chunk sizes", () => {
  const total = UPLOAD_CHUNK_BYTES * 2 + 11;
  assert.equal(bytesForChunkIndexes([0, 2], total, UPLOAD_CHUNK_BYTES), UPLOAD_CHUNK_BYTES + 11);
  assert.equal(bytesForChunkIndexes([0, 1, 2], total, UPLOAD_CHUNK_BYTES), total);
});

test("shouldFailUploadRetries after ~10 minutes without success", () => {
  const start = Date.parse("2026-12-03T12:00:00.000Z");
  assert.equal(shouldFailUploadRetries(start, start + UPLOAD_NO_PROGRESS_FAIL_MS - 1), false);
  assert.equal(shouldFailUploadRetries(start, start + UPLOAD_NO_PROGRESS_FAIL_MS), true);
});

test("syncPumpWithChunksReceived marks gaps complete and requeues missing", () => {
  const total = 5;
  const state = createChunkPumpState(total, 2, 0);
  // Simulate having walked past index 0 before learning 0 and 2 are on disk.
  state.nextIndex = 3;
  syncPumpWithChunksReceived(state, [0, 2]);
  assert.equal(state.completed.has(0), true);
  assert.equal(state.completed.has(2), true);
  assert.equal(state.nextIndex, 0);
  assert.equal(pickNextChunkIndex(state), 1);
  assert.equal(pickNextChunkIndex(state), 3);
});

test("staging listChunksReceived includes non-contiguous full parts", async () => {
  const { chunkPartPath, ensureUploadDir, expectedChunkLength, listChunksReceived } = await import(
    "../lib/portfolioUploadStaging.ts"
  );
  const root = await mkdtemp(path.join(os.tmpdir(), "influo-chunks-"));
  const prev = process.env.PORTFOLIO_UPLOAD_STAGING_DIR;
  process.env.PORTFOLIO_UPLOAD_STAGING_DIR = root;
  try {
    const inf = "11111111-2222-3333-4444-555555555555";
    const up = "aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee";
    const dir = await ensureUploadDir(inf, up);
    const total = UPLOAD_CHUNK_BYTES * 2 + 11;
    assert.equal(chunkCount(total), 3);
    await writeFile(chunkPartPath(dir, 0), Buffer.alloc(expectedChunkLength(0, total, UPLOAD_CHUNK_BYTES), 1));
    await writeFile(chunkPartPath(dir, 2), Buffer.alloc(expectedChunkLength(2, total, UPLOAD_CHUNK_BYTES), 3));
    assert.deepEqual(await listChunksReceived(dir, total, UPLOAD_CHUNK_BYTES), [0, 2]);
  } finally {
    if (prev === undefined) delete process.env.PORTFOLIO_UPLOAD_STAGING_DIR;
    else process.env.PORTFOLIO_UPLOAD_STAGING_DIR = prev;
    await rm(root, { recursive: true, force: true });
  }
});
