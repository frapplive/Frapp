import { test } from "node:test";
import assert from "node:assert/strict";

import { decodeJwtPayload } from "../lib/jwt.mjs";

test("decodeJwtPayload reads a real base64url payload and survives garbage", () => {
  const payload = Buffer.from(JSON.stringify({ active_chapter_id: "abc" })).toString("base64url");
  assert.deepEqual(decodeJwtPayload(`h.${payload}.s`), { active_chapter_id: "abc" });
  assert.equal(decodeJwtPayload("not-a-jwt"), null);
  assert.equal(decodeJwtPayload(""), null);
});
