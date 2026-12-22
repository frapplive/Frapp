import { test } from "node:test";
import assert from "node:assert/strict";

import { copyAppUpdate, newestGroup } from "../copy-app-update.mjs";

const SHA = "a".repeat(40);
const GROUP = "dca89d93-8403-4c9a-9a89-0b4edaf9cf94";
// What eas-cli 24.8.0 prints for `update:list --branch <b> --json`.
const listed = (group) => `${JSON.stringify({ name: "production", id: "b1", currentPage: group ? [group] : [] }, null, 2)}\n`;
const theirs = { group: GROUP, message: `"Deploy production ${SHA} https://x/runs/1" (1 minute ago by frapp)`, runtimeVersion: "0.21.0", platforms: "android, ios" };

function eas(output) {
  const calls = [];
  return { calls, run: (args) => (calls.push(args), args[0] === "update:list" ? output : "") };
}
const copy = (run, over = {}) => copyAppUpdate({ from: "production", to: "beta", expect: SHA, runtime: "0.21.0", run, ...over });

test("copies the newest update for this app version to the other ring", () => {
  const { calls, run } = eas(listed(theirs));
  assert.equal(copy(run), GROUP);
  assert.deepEqual(calls[0], ["update:list", "--branch", "production", "--runtime-version", "0.21.0", "--limit", "1", "--json", "--non-interactive"]);
  assert.deepEqual(calls[1].slice(0, 5), ["update:republish", "--group", GROUP, "--destination-channel", "beta"]);
  assert.equal(calls.length, 2);
  // The copy names the commit too, so it can be copied on in turn.
  assert.ok(calls[1][calls[1].indexOf("--message") + 1].includes(SHA));
});

test("copies nothing when the newest update is another commit's, or there is none", () => {
  const other = eas(listed({ ...theirs, message: '"Rolled back by x"' }));
  assert.throws(() => copy(other.run), /not a{40}'s/);
  const none = eas(listed(undefined));
  assert.throws(() => copy(none.run), /no update for version 0\.21\.0/);
  assert.throws(() => copy(eas("").run), /printed no JSON/);
  assert.throws(() => copy(eas(listed(theirs)).run, { to: "production" }), /another ring/);
  for (const { calls } of [other, none]) assert.deepEqual(calls.map(([c]) => c), ["update:list"]);
});

test("reads the list past anything npm prints before it", () => {
  assert.equal(newestGroup(`> eas\n${listed(theirs)}`).group, GROUP);
});
