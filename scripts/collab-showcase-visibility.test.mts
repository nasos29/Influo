// node --experimental-strip-types --import ./scripts/resolve-ts-imports.mjs --test scripts/collab-showcase-visibility.test.mts
import assert from "node:assert/strict";
import test from "node:test";
import {
  COLLAB_HOSTED_INGEST_GRACE_MS,
  isCollabCardPubliclyVisible,
} from "../lib/collabShowcaseVisibility.ts";
import {
  parseTikTokDeletedFromHtml,
  tikTokPageIndicatesDeleted,
} from "../lib/tikTokPageStatus.ts";

test("visibility: youtube without hosted media stays visible", () => {
  assert.equal(
    isCollabCardPubliclyVisible({
      postProvider: "youtube",
      hostedMedia: null,
      completedAt: "2020-01-01T00:00:00.000Z",
      creatorMediaStatus: null,
      creatorMediaIngestAt: null,
    }),
    true
  );
});

test("visibility: IG/TT with hosted playUrl stays visible", () => {
  assert.equal(
    isCollabCardPubliclyVisible({
      postProvider: "tiktok",
      hostedMedia: { playUrl: "https://media.example.com/v.mp4" } as never,
      completedAt: null,
      creatorMediaStatus: "failed",
      creatorMediaIngestAt: null,
    }),
    true
  );
});

test("visibility: failed ingest is hidden", () => {
  assert.equal(
    isCollabCardPubliclyVisible({
      postProvider: "instagram",
      hostedMedia: null,
      completedAt: "2026-01-01T00:00:00.000Z",
      creatorMediaStatus: "failed",
      creatorMediaIngestAt: "2026-01-02T00:00:00.000Z",
    }),
    false
  );
});

test("visibility: pending inside 24h grace may show preparing", () => {
  const now = Date.parse("2026-06-02T12:00:00.000Z");
  assert.equal(
    isCollabCardPubliclyVisible(
      {
        postProvider: "tiktok",
        hostedMedia: null,
        completedAt: "2026-06-01T13:00:00.000Z",
        creatorMediaStatus: "pending",
        creatorMediaIngestAt: "2026-06-01T13:00:00.000Z",
      },
      now
    ),
    true
  );
});

test("visibility: pending past 24h is hidden", () => {
  const now = Date.parse("2026-06-03T12:00:00.000Z");
  assert.equal(
    isCollabCardPubliclyVisible(
      {
        postProvider: "tiktok",
        hostedMedia: null,
        completedAt: "2026-06-01T00:00:00.000Z",
        creatorMediaStatus: "pending",
        creatorMediaIngestAt: "2026-06-01T00:00:00.000Z",
      },
      now
    ),
    false
  );
  assert.equal(COLLAB_HOSTED_INGEST_GRACE_MS, 24 * 60 * 60 * 1000);
});

const DELETED_HTML = `<script id="__UNIVERSAL_DATA_FOR_REHYDRATION__" type="application/json">{"__DEFAULT_SCOPE__":{"webapp.video-detail":{"statusCode":10204,"statusMsg":"status_deleted"}}}</script>`;

test("tiktok page: detects status_deleted in rehydration json", () => {
  assert.equal(parseTikTokDeletedFromHtml(DELETED_HTML), true);
  assert.equal(
    tikTokPageIndicatesDeleted({
      statusCode: 10204,
      nested: { statusMsg: "status_deleted" },
    }),
    true
  );
});