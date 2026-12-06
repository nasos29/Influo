import assert from "node:assert/strict";
import test from "node:test";
import { isSantaHatSeason } from "../lib/santaHatSeason.ts";

test("Santa hat is on from 1 Dec through 7 Jan, Europe/Athens", () => {
  // Winter is UTC+2 in Athens (EET).
  assert.equal(isSantaHatSeason(new Date("2026-11-30T21:59:59.000Z")), false);
  assert.equal(isSantaHatSeason(new Date("2026-11-30T22:00:00.000Z")), true);
  assert.equal(isSantaHatSeason(new Date("2026-12-07T00:00:00.000Z")), true);
  assert.equal(isSantaHatSeason(new Date("2026-12-31T22:00:00.000Z")), true);
  assert.equal(isSantaHatSeason(new Date("2027-01-07T21:59:59.000Z")), true);
  assert.equal(isSantaHatSeason(new Date("2027-01-07T22:00:00.000Z")), false);
  assert.equal(isSantaHatSeason(new Date("2027-06-15T12:00:00.000Z")), false);
});
