// What Promote and Roll back move, and what each refuses (plan-release-move.mjs, #7341), against a
// real git history so the ancestry questions are git's own answers.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, describe, it } from "node:test";
import { releases, releasesBefore, releasesOnGitHub, stableReleases } from "../lib/release-rings.mjs";
import { planMove, readServedCommit, run, summary, whyStop } from "../plan-release-move.mjs";

const dir = mkdtempSync(join(tmpdir(), "release-move-"));
const git = (args) => execFileSync("git", ["-c", "user.name=t", "-c", "user.email=t@example.com", ...args], { cwd: dir, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });
const sha = {};

before(() => {
  git(["init", "-q"]);
  for (const version of ["v0.8.0", "v0.9.0", "v0.10.0", "v0.11.0"]) {
    git(["commit", "-q", "--allow-empty", "-m", `Ship ${version}`]);
    git(["tag", "-a", version, "-m", version]);
    sha[version] = git(["rev-parse", "HEAD"]).trim();
  }
  git(["commit", "-q", "--allow-empty", "-m", "Merged, not shipped"]);
  sha.unshipped = git(["rev-parse", "HEAD"]).trim();
});
after(() => rmSync(dir, { recursive: true, force: true }));

const running = (now) => async (what) => sha[now[what]] ?? null;
/**
 * The routes each release's API has, and `main`'s. As #8962 did it: a route comes after what stable
 * runs and goes before any release with it was promoted. v0.11.0 is live until `main` deploys.
 */
const ROUTES = {
  "v0.8.0": ["/events"],
  "v0.9.0": ["/events"],
  "v0.10.0": ["/events", "/councils"],
  "v0.11.0": ["/events", "/councils", "/alumni-email"],
  unshipped: ["/events", "/councils"],
};
const comparing = (main) => ({ from, to }) => {
  const routes = (at) => (at === "origin/main" ? main : ROUTES[Object.keys(sha).find((version) => sha[version] === at)]);
  return routes(from).filter((route) => !routes(to).includes(route)).map((route) => `GET ${route} removed`);
};
/** `main` drops nothing unless it is given its routes. */
const plan = (move, now, to, main = ROUTES["v0.11.0"]) => planMove({ move, to, git, served: running(now), compare: comparing(main) });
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
    assert.deepEqual(await plan("promote", USUAL), { move: "promote", tag: "v0.11.0", sha: sha["v0.11.0"], from: sha["v0.9.0"], newest: true, rings: ["stable"], taken: [], unproven: false, breaks: [], instead: undefined, unchecked: "" });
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
    assert.match(summary({ git, ...(await plan("api", down, "v0.10.0")) }), /The API doesn't answer, so what it runs now is unknown/);
  });

  it("says when the API's build is not proven to start: further back than one, or forward again", async () => {
    assert.equal((await plan("api", USUAL)).unproven, false);
    assert.equal((await plan("api", USUAL, "v0.9.0")).unproven, true);
    const forward = await plan("api", { ...USUAL, api: "v0.9.0", beta: "v0.9.0" }, "v0.10.0");
    assert.deepEqual([forward.tag, forward.taken, forward.unproven], ["v0.10.0", [], true]);
    assert.match(summary({ git, ...forward }), /What comes back:\n\n- Ship v0\.10\.0\n\n\*\*Not proven to start/);
  });
});

// #8990: v0.58.0 was promoted just after `main` had removed three routes it calls.
describe("a release whose apps call what the API has dropped", () => {
  const DROPPED = ROUTES.unshipped;
  const stops = async (...args) => whyStop(await plan(...args));

  it("is not promoted, before the deploy that drops it too, and an earlier one without the call is named", async () => {
    const stopped = await plan("promote", USUAL, "", DROPPED);
    assert.deepEqual([stopped.breaks, stopped.instead.tag], [["`GET /alumni-email removed`, from the next deploy"], "v0.10.0"]);
    assert.equal(whyStop(stopped), 'v0.11.0 would break on stable, so nothing was promoted. Run Promote again with v0.10.0 in "to", or wait for the next release to reach beta and promote that.');
    assert.match(summary({ git, ...stopped }), /### Promote v0\.11\.0 to everyone\n\n\*\*Stopped\.\*\* v0\.11\.0 would break on stable[\s\S]*\n- `GET \/alumni-email removed`, from the next deploy\n/);
    assert.equal(await stops("promote", USUAL, "v0.10.0", DROPPED), "");
  });

  it("is not promoted once the API without it is live, and a newer one is named", async () => {
    git(["tag", "-a", "v0.12.0", "-m", "v0.12.0", sha.unshipped]);
    try {
      const now = { ...USUAL, api: "unshipped", beta: "unshipped" };
      const stopped = await plan("promote", now, "v0.11.0", DROPPED);
      // Gone now and on `main`, so said once.
      assert.deepEqual([stopped.breaks, stopped.instead.tag], [["`GET /alumni-email removed`"], "v0.12.0"]);
      assert.equal(await stops("promote", now, "", DROPPED), "");
    } finally {
      git(["tag", "-d", "v0.12.0"]);
    }
  });

  it("is only swapped for one that Promote takes: not rolled back, not older than stable's, not stable's own", async () => {
    await tagged(["taken-back/v0.10.0"], async () => {
      const stopped = await plan("promote", USUAL, "", DROPPED);
      assert.equal(stopped.instead, undefined);
      assert.match(whyStop(stopped), /No recent release beta has run is free of this, so wait for the next one/);
    });
  });

  // Its web app moved and its phones didn't.
  it("can still be promoted again where stable already runs it", async () => {
    const again = await plan("promote", { ...USUAL, stable: "v0.11.0" }, "v0.11.0", DROPPED);
    assert.equal(whyStop(again), "");
    assert.match(summary({ git, ...again }), /\*\*v0\.11\.0's apps\*\* can call these, which the API has dropped or changed:/);
  });

  it("is still gone back to, and the plan says what it calls and which release doesn't, or that none is", async () => {
    const now = { ...USUAL, stable: "v0.11.0" };
    await tagged(["stable/v0.8.0", "stable/v0.10.0", "stable/v0.11.0"], async () => {
      const back = await plan("stable", now, "", ["/events", "/alumni-email"]);
      assert.deepEqual([back.tag, back.breaks, back.instead.tag, whyStop(back)], ["v0.10.0", ["`GET /councils removed`, from the next deploy"], "v0.8.0", ""]);
      assert.match(summary({ git, ...back }), /v0\.10\.0's apps\*\* can call these[\s\S]*\nv0\.8\.0 has none of these\. To go back to that instead, run this again with it in "to"\.\n/);
      assert.match(summary({ git, ...(await plan("stable", now, "", [])) }), /\nNo recent release is free of these\.\n/);
    });
  });

  it("is compared with `main` only where the next deploy leaves the apps behind", async () => {
    // Beta gets new apps with that deploy.
    assert.deepEqual((await plan("beta", USUAL, "", [])).breaks, []);
    assert.deepEqual((await plan("api", USUAL, "", [])).breaks, []);
    // Stable's apps go back with the API here, to a release that has all they call until the next deploy.
    const both = await plan("api", USUAL, "v0.8.0", []);
    assert.deepEqual([both.rings, both.breaks], [["beta", "stable"], ["`GET /events removed`, from the next deploy"]]);
    assert.match(summary({ git, ...both }), /No other release was looked at, because an API further back isn't proven to start\./);
  });

  describe("when part of it can't be compared", () => {
    /** `compare`, except that it throws for whatever `fails` picks. */
    const failing = (move, fails, main = ROUTES["v0.11.0"], now = USUAL) =>
      planMove({ move, git, served: running(now), compare: (pair) => {
        if (fails(pair)) throw new Error("no oasdiff.");
        return comparing(main)(pair);
      } });

    it("stops a Promote and never a rollback", async () => {
      assert.equal(whyStop(await failing("promote", ({ to }) => to === "origin/main")), "v0.11.0 couldn't be compared with the API, so nothing was promoted. Run Promote again. no oasdiff.");
      const back = await failing("beta", () => true);
      assert.deepEqual([back.tag, back.unchecked, whyStop(back)], ["v0.10.0", "no oasdiff.", ""]);
      assert.match(summary({ git, ...back }), /\*\*Not fully compared with the API\.\*\* no oasdiff\./);
    });

    // The live API may be one that was rolled back, and lack what `main` still has.
    it("stops a Promote while the API doesn't answer, whether or not `main` has all it calls", async () => {
      const down = { beta: "v0.11.0", stable: "v0.9.0" };
      assert.match(await stops("promote", down), /couldn't be compared with the API, .* Run Promote again\. The API doesn't answer\./);
      const broken = await plan("promote", down, "", DROPPED);
      assert.match(whyStop(broken), /would break on stable/);
      // The live one may have dropped it already, so the plan doesn't say when.
      assert.deepEqual(broken.breaks, ["`GET /alumni-email removed`"]);
    });

    it("keeps the breaks it found when another release can't be compared, and doesn't name that one", async () => {
      const stopped = await failing("promote", ({ from }) => from === sha["v0.10.0"], DROPPED);
      assert.deepEqual([stopped.breaks.length, stopped.instead, stopped.unchecked], [1, undefined, ""]);
    });
  });

  // A rollback waits for the search, and every deploy adds a release.
  it("looks at ten others and no more", async () => {
    const names = Array.from({ length: 12 }, (_, i) => `v0.7.${i}`);
    for (const name of names) git(["tag", "-a", name, "-m", name, sha["v0.8.0"]]);
    try {
      const compared = [];
      await planMove({ move: "beta", git, served: running(USUAL), compare: ({ from }) => {
        compared.push(from);
        return ["GET /events removed"];
      } });
      // The one it goes back to, then ten more.
      assert.equal(compared.length, 11);
    } finally {
      for (const name of names) git(["tag", "-d", name]);
    }
  });
});

describe("the run", () => {
  const files = { summaryFile: join(dir, "summary.md"), outputFile: join(dir, "outputs") };
  const go = async (move, main, deploys = async () => []) => {
    for (const file of Object.values(files)) rmSync(file, { force: true });
    await run({ move, to: "", git, served: running(USUAL), compare: comparing(main), deploys, ...files, log: () => {} });
  };

  it("fails a Promote that would break stable, with the summary written and nothing for the next jobs", async () => {
    await assert.rejects(go("promote", ROUTES.unshipped), /^Error: v0\.11\.0 would break on stable, so nothing was promoted\./);
    assert.match(readFileSync(files.summaryFile, "utf8"), /\*\*Stopped\.\*\*/);
    assert.equal(existsSync(files.outputFile), false);
  });

  it("reads the same releases from GitHub, annotated and plain, and no other tag", async () => {
    git(["remote", "add", "origin", dir]);
    git(["tag", "v0.12.0", sha.unshipped]);
    git(["tag", "v0.12.0-rc.1", sha.unshipped]);
    const byTag = (list) => list.toSorted((a, b) => a.tag.localeCompare(b.tag));
    try {
      await tagged(["stable/v0.9.0"], () => {
        const calls = [];
        const found = releasesOnGitHub({ git: (args) => (calls.push(args), git(args)) });
        assert.equal(found.length, 5);
        assert.deepEqual(byTag(found), byTag(releases({ git })));
        assert.equal(calls.length, 1, "each release its own request would use up the token's hourly limit");
      });
    } finally {
      git(["tag", "-d", "v0.12.0", "v0.12.0-rc.1"]);
      git(["remote", "remove", "origin"]);
    }
  });

  it("hands the next jobs what moves, and names a deploy that would undo a rollback", async () => {
    await go("promote", ROUTES["v0.11.0"]);
    assert.equal(readFileSync(files.outputFile, "utf8"), `sha=${sha["v0.11.0"]}\ntag=v0.11.0\nnewest=true\nrings=["stable"]\ntaken=[]\n`);
    await go("beta", ROUTES["v0.11.0"], async () => ["https://run"]);
    assert.match(readFileSync(files.summaryFile, "utf8"), /Cancel this deploy before you approve,\*\* .*: https:\/\/run/);
    await go("beta", ROUTES["v0.11.0"], async () => { throw new Error("no GitHub"); });
    assert.match(readFileSync(files.outputFile, "utf8"), /^tag=v0\.10\.0$/m);
  });
});

it("a commit git can't read is an error, never a no", async () => {
  await assert.rejects(planMove({ move: "beta", git, served: async () => "0".repeat(40), compare: () => [] }), (error) => error.status === 128);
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
      assert.equal(releasesBefore({ git, sha: sha.unshipped, history: releases({ git }) }).next().value.tag, "v0.10.0");
    });
  });

  it("is nothing in a checkout without the tags, which the check refuses", () => {
    assert.deepEqual(tags(), []);
  });
});

it("the summary lists what is given or taken back", async () => {
  const promote = summary({ git, ...(await plan("promote", USUAL)) });
  assert.match(promote, /What stable gets:\n\n- Ship v0\.11\.0\n- Ship v0\.10\.0\n\n\[New errors on beta/);
  const api = summary({ git, ...(await plan("api", USUAL)) });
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
