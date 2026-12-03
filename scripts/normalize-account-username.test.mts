// node --experimental-strip-types --import ./scripts/resolve-ts-imports.mjs --test scripts/normalize-account-username.test.mts
import assert from "node:assert/strict";
import test from "node:test";
import { normalizeAccountUsername } from "../lib/normalizeAccountUsername.ts";

test("TikTok profile URL extracts handle (Annie example)", () => {
  assert.equal(
    normalizeAccountUsername(
      "tiktok",
      "https://www.tiktok.com/@annie_siopi?_r=1&_t=ZN-9BtzW4U0gdS"
    ),
    "annie_siopi"
  );
});

test("Instagram URL drops query string", () => {
  assert.equal(
    normalizeAccountUsername(
      "instagram",
      "https://www.instagram.com/creator.name/?utm_source=share"
    ),
    "creator.name"
  );
});

test("leading @ and surrounding whitespace", () => {
  assert.equal(normalizeAccountUsername("instagram", "  @CreatorName  "), "CreatorName");
  assert.equal(normalizeAccountUsername("tiktok", "\t@annie_siopi\n"), "annie_siopi");
});

test("YouTube URL becomes @handle", () => {
  assert.equal(
    normalizeAccountUsername("youtube", "https://www.youtube.com/@SomeCreator"),
    "@SomeCreator"
  );
});

test("Instagram reserved /p/ path is left unchanged", () => {
  const url = "https://www.instagram.com/p/AbCdEfGhIjK/";
  assert.equal(normalizeAccountUsername("instagram", url), url);
});

test("vm.tiktok.com short link is left unchanged", () => {
  const url = "https://vm.tiktok.com/ZMabcdefg/";
  assert.equal(normalizeAccountUsername("tiktok", url), url);
});

test("bare handle stays a handle", () => {
  assert.equal(normalizeAccountUsername("tiktok", "annie_siopi"), "annie_siopi");
  assert.equal(normalizeAccountUsername("instagram", "creator.name"), "creator.name");
  assert.equal(normalizeAccountUsername("instagram", ""), "");
});

test("m.instagram.com and m.tiktok.com extract handles", () => {
  assert.equal(
    normalizeAccountUsername("instagram", "https://m.instagram.com/creator.name/"),
    "creator.name"
  );
  assert.equal(
    normalizeAccountUsername("tiktok", "https://m.tiktok.com/@annie_siopi?_r=1"),
    "annie_siopi"
  );
});
