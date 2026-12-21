import assert from "node:assert/strict";
import { test } from "node:test";

import { isBackfillRead } from "../../phone-pictures/backfill-read.mjs";

const CHANNEL = "/v1/channels/c0ffee00-0000-4000-8000-4000000000b2";
const read = (over = {}) => ({
  backend: "api",
  method: "GET",
  url: `${CHANNEL}/messages?limit=100&since=450db61e-688e-4c0e-b727-b5c91fa389ea`,
  signedIn: true,
  ...over,
});

test("a signed-in read after a message is the backfill read", () => {
  assert.equal(isBackfillRead(read()), true);
  assert.equal(isBackfillRead(read({ url: `${CHANNEL}/messages?since=abc` })), true);
});

test("a read nobody is signed in for is not: the API would refuse it", () => {
  assert.equal(isBackfillRead(read({ signedIn: false })), false);
});

test("the other pages of a channel still need a recording", () => {
  assert.equal(isBackfillRead(read({ url: `${CHANNEL}/messages?limit=50` })), false);
  assert.equal(isBackfillRead(read({ url: `${CHANNEL}/messages?limit=50&before=abc` })), false);
});

test("a read after a message anywhere else still needs a recording", () => {
  assert.equal(isBackfillRead(read({ url: `${CHANNEL}/threads/abc/messages?since=abc` })), false);
  assert.equal(isBackfillRead(read({ url: `${CHANNEL}/important?since=abc` })), false);
  assert.equal(isBackfillRead(read({ url: "/v1/threads?since=abc" })), false);
  assert.equal(isBackfillRead(read({ backend: "supabase" })), false);
});

test("a write is never the backfill read", () => {
  assert.equal(isBackfillRead(read({ method: "POST" })), false);
});
