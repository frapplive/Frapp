import assert from "node:assert/strict";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { loadSeed } from "../../lib/chapter-directory-seed.mjs";
import {
  applySql,
  listProblems,
  readList,
} from "../../school-email-domains.mjs";

const REPO_ROOT = fileURLToPath(new URL("../../..", import.meta.url));
const universities = new Set(
  loadSeed(REPO_ROOT).rows.map((row) => row.university),
);

test("the list of school addresses holds its shape, and names real schools", () => {
  const list = readList();
  assert.deepEqual(listProblems(list, universities), []);
  assert.deepEqual(list["rpi.edu"], ["Rensselaer Polytechnic Institute"]);
});

test("each way a line can be wrong is named", () => {
  const known = new Set(["A University", "B College"]);
  const problems = (list) => listProblems(list, known);
  assert.deepEqual(problems({ "a.edu": ["A University"] }), []);
  for (const [list, says] of [
    [{ "A.edu": ["A University"] }, /not a lower-case/],
    [{ "a.org": ["A University"] }, /not a lower-case/],
    [{ edu: ["A University"] }, /not a lower-case/],
    [{ "alumni.a.edu": ["A University"] }, /graduate/],
    [{ "b.edu": ["B College"], "a.edu": ["A University"] }, /out of order/],
    [{ "a.edu": [] }, /no school/],
    [{ "a.edu": ["A University", "A University"] }, /named twice/],
    [{ "a.edu": ["A Universty"] }, /isn't in the chapter directory/],
  ]) {
    assert.equal(problems(list).length, 1, JSON.stringify(list));
    assert.match(problems(list)[0], says);
  }
});

test("the printed statement carries the whole list", () => {
  const list = { "a.edu": ["A University"], "b.edu": ['B\'s "College"'] };
  const json = applySql(list).match(/\$list\$([\s\S]*)\$list\$/)[1];
  assert.deepEqual(JSON.parse(json), list);
});
