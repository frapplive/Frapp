import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";

import { actionFiles, externalUses, WORKFLOW_DIR, workflowFiles } from "./helpers/workflow-yaml.mjs";

// Keeps every action this repo runs on a release that runs on Node 24 (#3108).
//
// GitHub forces a `runs.using: node20` action onto Node 24 with a deprecation
// warning on every run, Deploy production included, and has announced Node 20's
// removal from the runner, after which such an action stops running. #3108 moved
// nine actions off node20; nothing else stops the next workflow from copying
// `actions/checkout@v4` out of an old snippet, or a bump from moving all three
// setup-node sites back together, and CI stays green either way.
//
// FLOORS holds, per action, the oldest release verified to run on Node 24: for
// a JavaScript action the first release whose own `action.yml` (at that tag)
// declares `runs.using: node24`, for a composite one the release whose steps,
// and everything they nest, were read. Any ref at or above its floor passes, so
// a forward bump needs no edit here. An action with no floor fails, because
// nobody has read its runtime yet: read `runs.using` in its `action.yml` at the
// tag you'd pin (`git fetch --depth 1 <repo> refs/tags/<tag>`, then
// `git show FETCH_HEAD:action.yml`), not its release notes, and add the entry.
const FLOORS = {
  "actions/cache": { floor: "v5", checked: "v4 node20, v5 node24; `cache/restore` the same" },
  "actions/checkout": { floor: "v5", checked: "v4 node20, v5 node24" },
  "actions/create-github-app-token": { floor: "v3", checked: "v2 node20, v3 node24" },
  "actions/download-artifact": { floor: "v7", checked: "v6 node20, v7 node24" },
  "actions/setup-node": { floor: "v5", checked: "v4 node20, v5 node24" },
  "actions/upload-artifact": { floor: "v6", checked: "v5 node20, v6 node24" },
  "docker/build-push-action": { floor: "v7", checked: "v6 node20, v7 node24" },
  "docker/setup-buildx-action": { floor: "v4", checked: "v3 node20, v4 node24" },
  "dorny/paths-filter": { floor: "v4", checked: "v3 node20, v4 node24" },
  "infisical/secrets-action": { floor: "v1.0.16", checked: "v1.0.15 node20, v1.0.16 node24" },
  "lycheeverse/lychee-action": { floor: "v2", checked: "composite at v2, nesting no action" },
  "supabase/setup-cli": { floor: "v2.1.2", checked: "composite at v2.1.2, nesting oven-sh/setup-bun@0c5077e (node24)" },
  "reactivecircus/android-emulator-runner": { floor: "v2.37.0", checked: "v2.37.0 and v2.38.0 node24 (#8066); older not read" },
};

const SHA_RE = /^[0-9a-f]{40}$/;

/** `{ where, ref, comment }` for every external `uses:` (not `./` or `docker://`) in workflows and composite actions. */
function externalRefs() {
  const files = [
    ...workflowFiles().map((name) => ({
      where: `.github/workflows/${name}`,
      text: readFileSync(join(WORKFLOW_DIR, name), "utf8"),
    })),
    ...actionFiles().map((a) => ({ where: `.github/actions/${a.name}/${a.file}`, text: a.text })),
  ];
  return files.flatMap(({ where, text }) =>
    externalUses(text).map(({ line, ref, comment }) => ({ where: `${where}:${line}`, ref, comment })),
  );
}

/**
 * `owner/repo`, lowercased (GitHub resolves it case-insensitively), the commit a
 * ref pins, and that commit's version, which its trailing comment carries. Both
 * are null for a ref in any other form: a tag, a branch, or a bare SHA.
 */
function parse({ ref, comment }) {
  const [path, pinned = ""] = ref.split("@");
  const action = path.split("/").slice(0, 2).join("/").toLowerCase();
  const version = comment.match(/#\s*(v\d+(?:\.\d+)*)\b/)?.[1];
  return SHA_RE.test(pinned) && version ? { action, sha: pinned, version } : { action, sha: null, version: null };
}

/** The actions whose refs name more than one commit or version, each with where every pin is used. */
function splitPins(refs) {
  const byAction = new Map();
  for (const u of refs) {
    const { action, sha, version } = parse(u);
    if (!sha) continue;
    const pins = byAction.get(action) ?? new Map();
    const pin = `${sha} # ${version}`;
    pins.set(pin, [...(pins.get(pin) ?? []), u.where]);
    byAction.set(action, pins);
  }
  return [...byAction]
    .filter(([, pins]) => pins.size > 1)
    .map(([action, pins]) => `${action}: ${[...pins].map(([pin, at]) => `${pin} (${at.join(", ")})`).join(" vs ")}`);
}

/** `a` is at or above `b`, comparing `v1.2.3` component-wise; a missing component is 0. */
function atLeast(a, b) {
  const [x, y] = [a, b].map((v) => v.slice(1).split(".").map(Number));
  for (let i = 0; i < Math.max(x.length, y.length); i++) {
    if ((x[i] ?? 0) !== (y[i] ?? 0)) return (x[i] ?? 0) > (y[i] ?? 0);
  }
  return true;
}

describe("action runtime floor (#3108)", () => {
  it("reads every external action ref", () => {
    // 68 refs at #3108. Far fewer means the reader broke, and every check below
    // would pass over the refs it missed.
    assert.ok(externalRefs().length >= 50, `expected the repo's external action refs, saw ${externalRefs().length}`);
  });

  it("every ref pins a commit, with the version it can be checked by as a comment", () => {
    const bad = externalRefs()
      .filter((u) => parse(u).version === null)
      .map((u) => `${u.where}: ${u.ref}`);
    assert.deepEqual(bad, [], "pin `@<40-hex sha> # vN.N.N`");
  });

  // A tag was hard to get wrong. A SHA is 40 characters nobody reads, and one
  // mistyped or left behind in a workflow that runs only on a rollback or a
  // promotion would first fail there.
  it("every ref to one action pins the same commit and version (#9347)", () => {
    assert.deepEqual(
      splitPins(externalRefs()),
      [],
      "refs to one action name different commits: copy the newer pin, comment included, to the others",
    );
  });

  it("every action has a recorded floor", () => {
    const unknown = [...new Set(externalRefs().map((u) => parse(u).action))].filter((a) => !FLOORS[a]);
    assert.deepEqual(
      unknown,
      [],
      "read `runs.using` in each new action's action.yml at the tag you pin, and add its floor to FLOORS",
    );
  });

  it("every ref is at or above its action's node24 floor", () => {
    const below = externalRefs()
      .map((u) => ({ ...u, ...parse(u) }))
      .filter((u) => u.version && FLOORS[u.action] && !atLeast(u.version, FLOORS[u.action].floor))
      .map((u) => `${u.where}: ${u.ref} is below ${u.action}'s floor ${FLOORS[u.action].floor} (${FLOORS[u.action].checked})`);
    assert.deepEqual(below, [], "these releases run on Node 20, which GitHub is removing from its runners");
  });

  it("compares versions component-wise", () => {
    assert.ok(atLeast("v7", "v5"));
    assert.ok(atLeast("v5", "v5"));
    assert.ok(!atLeast("v4", "v5"));
    assert.ok(atLeast("v1.0.18", "v1.0.16"));
    assert.ok(!atLeast("v1.0.15", "v1.0.16"));
    assert.ok(atLeast("v2", "v1.9.9"));
    assert.ok(atLeast("v1.0.16", "v1.0.16"));
    assert.ok(!atLeast("v1", "v1.0.16"));
  });

  it("reads a pin only from a commit with its version beside it", () => {
    const a = "a".repeat(40);
    assert.deepEqual(parse({ ref: `Owner/Repo/sub@${a}`, comment: " # v1.2.3" }), {
      action: "owner/repo",
      sha: a,
      version: "v1.2.3",
    });
    for (const [ref, comment] of [
      [`owner/repo@${a}`, ""],
      ["owner/repo@v6", ""],
      ["owner/repo@v6", " # v6.1.0"],
      ["owner/repo@main", ""],
      ["owner/repo", ""],
    ]) {
      assert.deepEqual(parse({ ref, comment }), { action: "owner/repo", sha: null, version: null }, `${ref}${comment}`);
    }
  });

  it("finds an action pinned two ways, across its sub-paths", () => {
    const [a, b] = ["a", "b"].map((c) => c.repeat(40));
    const at = (where, ref, comment) => ({ where, ref, comment });
    const same = [at("x:1", `o/cache@${a}`, " # v1.0.0"), at("y:2", `O/cache/save@${a}`, " # v1.0.0")];
    assert.deepEqual(splitPins(same), []);
    assert.deepEqual(splitPins([...same, at("z:3", `o/cache/restore@${b}`, " # v1.0.0")]), [
      `o/cache: ${a} # v1.0.0 (x:1, y:2) vs ${b} # v1.0.0 (z:3)`,
    ]);
    assert.equal(splitPins([...same, at("z:3", `o/cache@${a}`, " # v1.0.1")]).length, 1, "same commit, two versions");
  });
});
