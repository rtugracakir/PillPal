import { test } from "node:test";
import assert from "node:assert/strict";
import { expiryStatus, normalizeExpiry } from "../lib/expiry.ts";

test("normalizes printed expiry formats", () => {
  assert.equal(normalizeExpiry("2027-03"), "2027-03");
  assert.equal(normalizeExpiry("03/2027"), "2027-03");
  assert.equal(normalizeExpiry("03.27"), "2027-03");
  assert.equal(normalizeExpiry("15.03.2027"), "2027-03");
  assert.equal(normalizeExpiry("13/2027"), undefined);
});

test("status", () => {
  const now = new Date(2026, 11, 10); // 10 Dec 2026
  assert.equal(expiryStatus("2026-11", now), "expired");
  assert.equal(expiryStatus("2026-12", now), "soon"); // good until 31 Dec
  assert.equal(expiryStatus("2027-01", now), "soon");
  assert.equal(expiryStatus("2027-06", now), "ok");
  assert.equal(expiryStatus(undefined, now), undefined);
});
