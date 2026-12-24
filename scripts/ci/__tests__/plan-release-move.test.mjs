// What Promote and Roll back move, and what each refuses (plan-release-move.mjs, #7341), against a
// real git history so the ancestry questions are git's own answers.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, describe, it } from "node:test";
import { releaseBefore, releases, stableReleases } from "../lib/release-rings.mjs";
import { planMove, readServedCommit, summary } from "../plan-release-move.mjs";

const dir = mkdtempSync(join(tmpdir(), "release-move-"));
const git = (args) => execFileSync("git", ["-c", "user.name=t", "-c", "user.email=t@example.com", ...args], { cwd: dir, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });
const sha = {};

before(() => {
  git(["init", "-q"]);
  for (const version of ["v0.8.0", "v0.9.0", "v0.10.0", "v0.11.0"]) {
    if (version === "v0.11.0") {
      mkdirSync(join(dir, ".github", "workflows"), { recursive: true });
      writeFileSync(join(dir, ".github", "workflows", "promote.yml"), "");
      git(["add", "."]);
    }
    git(["commit", "-q", "--allow-empty", "-m", `Ship ${version}`]);
    git(["tag", "-a", version, "-m", version]);
    sha[version] = git(["rev-parse", "HEAD"]).trim();
  }
  git(["commit", "-q", "--allow-empty", "-m", "Merged, not shipped"]);
  sha.unshipped = git(["rev-parse", "HEAD"]).trim();
});
after(() => rmSync(dir, { recursive: true, force: true }));

const running = (now) => async (what) => sha[now[what]] ?? null;
const plan = (move, now, to) => planMove({ move, to, git, served: running(now) });
const USUAL = { api: "v0.11.0", beta: "v0.11.0", stable: "v0.9.0" };

let clock = Date.UTC(2027, 0, 1) / 1000;
/** Runs `body` with these tags as record-release-move.mjs leaves them, each a day after the one before. */
async function tagged(names, body) {
  for (const name of names) {
    clock += 86400;
    execFileSync("git", ["-c", "user.name=t", "-c", "user.email=t@example.com", "tag", "-f", "-a", name, "-m", name, sha[name.split("/")[1]]], { cwd: dir, env: { ...process.env, GIT_COMMITTER_DATE: `${clock} +0000` }, stdio: "ignore" });
  }
  try {
    await body();
  } finally {
    for (const name of new Set(names)) git(["tag", "-d", name]);
  }
}
const only = async (...args) => {
  const { tag, rings, taken, unproven } = await plan(...args);
  return { tag, rings, taken: taken.map((release) => release.tag), unproven };
};

describe("Promote", () => {
  it("gives stable what beta runs, or an earlier release beta has had", async () => {
    assert.deepEqual(await plan("promote", USUAL), { tag: "v0.11.0", sha: sha["v0.11.0"], from: sha["v0.9.0"], newest: true, rings: ["stable"], taken: [], unproven: false });
    const earlier = await plan("promote", USUAL, "v0.10.0");
    // Beta's desktop app is newer than this release.
    assert.deepEqual([earlier.sha, earlier.newest], [sha["v0.10.0"], false]);
    assert.equal((await plan("promote", USUAL, sha["v0.10.0"])).tag, "v0.10.0");
  });

  it("refuses what beta hasn't run, what isn't a release, and going back", async () => {
    await assert.rejects(plan("promote", { ...USUAL, beta: "v0.10.0" }, "v0.11.0"), /Stable only gets what beta has run/);
    await assert.rejects(plan("promote", USUAL, sha.unshipped), /is not a release/);
    await assert.rejects(plan("promote", { ...USUAL, beta: "unshipped" }), /is not a release/);
    await assert.rejects(plan("promote", USUAL, "v0.8.0"), /To go back, run Roll back/);
    await tagged(["taken-back/v0.11.0"], () => assert.rejects(plan("promote", USUAL), /was rolled back once/));
  });

  // Its phones may have failed after its web app moved.
  it("can be run again for the release stable already serves", async () => {
    assert.equal((await plan("promote", { ...USUAL, stable: "v0.11.0" }, "v0.11.0")).tag, "v0.11.0");
  });
});

describe("Roll back", () => {
  it("takes beta to the release before the one it runs, by version and not by spelling", async () => {
    assert.deepEqual(await only("beta", USUAL), { tag: "v0.10.0", rings: ["beta"], taken: ["v0.11.0"], unproven: false });
    // v0.9.0 sorts after v0.10.0 as text.
    assert.equal((await plan("beta", { ...USUAL, beta: "v0.10.0" })).tag, "v0.9.0");
  });

  it("takes the API back with the apps that would be newer than it, and leaves the others", async () => {
    assert.deepEqual((await plan("api", USUAL)).rings, ["beta"]);
    assert.deepEqual((await plan("api", USUAL, "v0.8.0")).rings, ["beta", "stable"]);
    // Beta was already taken back.
    assert.deepEqual((await plan("api", { ...USUAL, beta: "v0.10.0" })).rings, []);
  });

  it("takes stable to what was promoted before, not to the deploy before", async () => {
    await tagged(["stable/v0.8.0", "stable/v0.11.0"], async () => {
      // Stable never had v0.9.0 and v0.10.0, so nothing is held against them.
      assert.deepEqual(await only("stable", { ...USUAL, stable: "v0.11.0" }), { tag: "v0.8.0", rings: ["stable"], taken: ["v0.11.0"], unproven: false });
    });
  });

  it("asks for a release when nothing was promoted before", async () => {
    await assert.rejects(plan("stable", USUAL), /Nothing older than what stable's apps run .* The newest are v0\.11\.0, v0\.10\.0/);
    assert.equal((await plan("stable", USUAL, "v0.8.0")).tag, "v0.8.0");
  });

  it("refuses a newer one for the apps, and going back past the first", async () => {
    await assert.rejects(plan("stable", USUAL, "v0.10.0"), /is newer than what stable's apps run .* Promote moves them forward/);
    await assert.rejects(plan("beta", { ...USUAL, beta: "v0.10.0" }, "v0.11.0"), /The next deploy moves them forward/);
    await assert.rejects(plan("beta", { ...USUAL, beta: "v0.8.0" }), /Nothing older/);
    await assert.rejects(plan("everything", USUAL), /MOVE must be/);
  });

  it("never picks a release that was taken back, unless it is named", async () => {
    await tagged(["taken-back/v0.10.0"], async () => {
      assert.equal((await plan("beta", USUAL)).tag, "v0.9.0");
      assert.equal((await plan("beta", USUAL, "v0.10.0")).tag, "v0.10.0");
    });
  });

  it("finishes a run that stopped half way when it is run again with the same release", async () => {
    // The API moved and beta's apps didn't.
    assert.deepEqual(await only("api", { ...USUAL, api: "v0.10.0" }, "v0.10.0"), { tag: "v0.10.0", rings: ["beta"], taken: [], unproven: false });
    assert.deepEqual(await only("beta", { ...USUAL, beta: "v0.10.0" }, "v0.10.0"), { tag: "v0.10.0", rings: ["beta"], taken: [], unproven: false });
  });

  it("works while the API doesn't answer, once a release is named", async () => {
    const down = { beta: "v0.11.0", stable: "v0.9.0" };
    await assert.rejects(plan("api", down), /The API doesn't answer.*The newest are v0\.11\.0/);
    assert.deepEqual(await only("api", down, "v0.10.0"), { tag: "v0.10.0", rings: ["beta"], taken: ["v0.11.0"], unproven: true });
    assert.match(summary({ move: "api", git, ...(await plan("api", down, "v0.10.0")) }), /The API doesn't answer, so what it runs now is unknown/);
  });

  it("says when the API's build is not proven to start: further back than one, or forward again", async () => {
    assert.equal((await plan("api", USUAL)).unproven, false);
    assert.equal((await plan("api", USUAL, "v0.9.0")).unproven, true);
    const forward = await plan("api", { ...USUAL, api: "v0.9.0", beta: "v0.9.0" }, "v0.10.0");
    assert.deepEqual([forward.tag, forward.taken, forward.unproven], ["v0.10.0", [], true]);
    assert.match(summary({ move: "api", git, ...forward }), /What comes back:\n\n- Ship v0\.10\.0\n\n\*\*Not proven to start/);
  });
});

it("a commit git can't read is an error, never a no", async () => {
  await assert.rejects(planMove({ move: "beta", git, served: async () => "0".repeat(40) }), (error) => error.status === 128);
});

it("lists the kinds of tag apart", async () => {
  await tagged(["stable/v0.9.0", "taken-back/v0.8.0"], async () => {
    assert.deepEqual(releases({ git }).map((r) => r.tag), ["v0.11.0", "v0.10.0", "v0.9.0", "v0.8.0"]);
    assert.deepEqual(releases({ git, kind: "stable/" }), [{ tag: "stable/v0.9.0", sha: sha["v0.9.0"] }]);
  });
});

describe("what an API change must not break on stable", () => {
  const tags = () => stableReleases({ git }).map(({ tag }) => tag);

  it("is the release stable runs and the one it would go back to", async () => {
    await tagged(["stable/v0.8.0", "stable/v0.9.0", "stable/v0.11.0"], () => assert.deepEqual(tags(), ["stable/v0.11.0", "stable/v0.9.0"]));
  });

  it("follows a rollback: by date and not by version, and past what was taken back", async () => {
    await tagged(["stable/v0.8.0", "stable/v0.9.0", "stable/v0.11.0", "taken-back/v0.11.0", "stable/v0.9.0"], () => {
      assert.deepEqual(tags(), ["stable/v0.9.0", "stable/v0.8.0"]);
      assert.equal(releaseBefore({ git, sha: sha.unshipped, history: releases({ git }) }).tag, "v0.10.0");
    });
  });

  it("is the last release from before Promote existed, until the first Promote", () => {
    // v0.11.0 is the first release that has the workflow.
    assert.deepEqual(tags(), ["v0.10.0"]);
  });
});

it("the summary lists what is given or taken back", async () => {
  const promote = summary({ move: "promote", git, ...(await plan("promote", USUAL)) });
  assert.match(promote, /What stable gets:\n\n- Ship v0\.11\.0\n- Ship v0\.10\.0\n\n\[New errors on beta/);
  const api = summary({ move: "api", git, ...(await plan("api", USUAL)) });
  assert.match(api, /### Put the API on v0\.10\.0[\s\S]*What is taken back:\n\n- Ship v0\.11\.0\n\nThe beta apps move with it/);
});

describe("readServedCommit", () => {
  const response = (status, body) => ({ ok: status < 300, status, json: async () => body });

  it("reads /health's commit", async () => {
    const sha = "2".repeat(40);
    assert.equal(await readServedCommit("u", { fetchImpl: async () => response(200, { commit: sha }) }), sha);
  });

  it("is null, never a throw, for a failed, empty or thrown read", async () => {
    assert.equal(await readServedCommit("u", { fetchImpl: async () => response(503, {}) }), null);
    assert.equal(await readServedCommit("u", { fetchImpl: async () => response(200, { status: "ok" }) }), null);
    assert.equal(await readServedCommit("u", { fetchImpl: async () => { throw new Error("ECONNRESET"); } }), null);
  });
});
