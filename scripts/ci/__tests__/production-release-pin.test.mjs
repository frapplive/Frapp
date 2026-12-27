import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import {
  ALERT,
  DEFAULT_HEALTH_URL,
  HEALTH_FETCH_TIMEOUT_MS,
  MOVE_TIMEOUT_MS,
  SHA_PATTERN,
  collectLiveShas,
  evaluatePin,
  isFullSha,
  moveUnderWay,
  readHealthCommitField,
  releaseTags,
  runWatchdog,
  settledVerdict,
  tagsMatchingSha,
} from "../production-release-pin.mjs";
import { ALERT_ASSIGNEE, ALERT_LOOKUP_LABEL } from "../lib/alert-issue.mjs";
import { ghCaller } from "../lib/github.mjs";
import { createClock } from "../lib/polling.mjs";

import { makeFetchMock, quiet } from "./helpers.mjs";
import { installsDependenciesIn } from "./helpers/workflow-yaml.mjs";

const REPO_ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..");
const WORKFLOW = join(REPO_ROOT, ".github", "workflows", "production-release-pin.yml");
const SCRIPT = join(REPO_ROOT, "scripts", "ci", "production-release-pin.mjs");
const REQUIRED_CHECKS = join(REPO_ROOT, "scripts", "ci", "lib", "required-checks.mjs");

const LIVE_SHA = "0ca478e9105105ff7013834615eee81499813d0e";
const OTHER_SHA = "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa";
const TAG_OBJECT_SHA = "bca315f9aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa";
const DECOY_SHA = "bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb";

/** A usual day: the API and beta on the newest merge, stable and landing on what was last promoted. */
const HEALTHY_HOSTS = {
  api: { ok: true, sha: LIVE_SHA },
  beta: { ok: true, sha: LIVE_SHA },
  stable: { ok: true, sha: OTHER_SHA },
  landing: { ok: true, sha: OTHER_SHA },
};
const TAGS = { ok: true, tags: [{ name: "v1.0.0", sha: OTHER_SHA }, { name: "v1.1.0", sha: LIVE_SHA }] };

const deployment = (sha) => ({ id: "dpl_1", target: "production", meta: { githubCommitSha: sha } });
const VERCEL_ROUTES = [
  { method: "GET", path: "/v13/deployments/beta.app.frapp.live", body: deployment(LIVE_SHA) },
  { method: "GET", path: "/v13/deployments/app.frapp.live", body: deployment(OTHER_SHA) },
  { method: "GET", path: "/v13/deployments/www.frapp.live", body: deployment(OTHER_SHA) },
];

/**
 * The Vercel read uses `.json()`. `ghRequest` reads `.text()`. The
 * /health read also uses `.text()`. One helper so a mock cannot satisfy one
 * caller and silently 500 the other.
 */
function dualFetch(routes) {
  const calls = [];
  const fetchImpl = async (url, init = {}) => {
    const method = init.method ?? "GET";
    calls.push({ method, url, body: init.body ?? null, signal: init.signal ?? null });
    const route = routes.find((r) => r.method === method && String(url).includes(r.path));
    if (!route) {
      throw new Error(`unexpected ${method} ${url}`);
    }
    const status = route.status ?? 200;
    const payload = typeof route.body === "function" ? route.body(calls) : (route.body ?? {});
    const text = typeof payload === "string" ? payload : JSON.stringify(payload);
    return {
      ok: status >= 200 && status < 300,
      status,
      text: async () => text,
      json: async () => (typeof payload === "string" ? JSON.parse(payload) : payload),
    };
  };
  return { fetchImpl, calls };
}

function uncommented(text) {
  return text
    .split("\n")
    .filter((line) => !/^\s*#/.test(line))
    .join("\n");
}

describe("isFullSha", () => {
  it("accepts a 40-hex SHA and rejects an abbreviation", () => {
    assert.equal(isFullSha(LIVE_SHA), true);
    assert.equal(SHA_PATTERN.test(LIVE_SHA.slice(0, 8)), false);
    assert.equal(isFullSha("0ca478e9"), false);
  });
});

describe("readHealthCommitField", () => {
  it("reads a missing commit as absent", () => {
    assert.deepEqual(
      readHealthCommitField(JSON.stringify({ status: "ok", database: "connected" })),
      { present: false },
    );
  });

  it("treats non-JSON as absent", () => assert.deepEqual(readHealthCommitField("ok"), { present: false }));

  it("fails a present but abbreviated commit", () => {
    const verdict = readHealthCommitField(JSON.stringify({ commit: "0ca478e9" }));
    assert.equal(verdict.present, true);
    assert.equal(verdict.ok, false);
  });

  it("returns the SHA when present and full-length", () => {
    assert.deepEqual(readHealthCommitField(JSON.stringify({ commit: LIVE_SHA })), {
      present: true,
      ok: true,
      sha: LIVE_SHA,
    });
  });
});

describe("evaluatePin", () => {
  it("passes with the rings on two releases", () => {
    const verdict = evaluatePin({ hosts: HEALTHY_HOSTS, tagsResult: TAGS });
    assert.deepEqual(verdict, { ok: true, reason: "api v1.1.0; beta v1.1.0; stable v1.0.0; landing v1.0.0" });
  });

  it("fails when stable's web app and the landing site disagree, both being releases", () => {
    const verdict = evaluatePin({ hosts: { ...HEALTHY_HOSTS, landing: { ok: true, sha: LIVE_SHA } }, tagsResult: TAGS });
    assert.equal(verdict.ok, false);
    assert.match(verdict.reason, /move together/);
  });

  for (const host of ["api", "beta", "stable", "landing"]) {
    it(`fails when ${host} is unreadable`, () => {
      const verdict = evaluatePin({ hosts: { ...HEALTHY_HOSTS, [host]: { ok: false, reason: "unreadable" } }, tagsResult: TAGS });
      assert.deepEqual(verdict, { ok: false, reason: "unreadable" });
    });
  }

  for (const host of ["api", "beta"]) {
    it(`fails when what ${host} serves has no vX.Y.Z tag`, () => {
      const verdict = evaluatePin({ hosts: { ...HEALTHY_HOSTS, [host]: { ok: true, sha: DECOY_SHA } }, tagsResult: TAGS });
      assert.equal(verdict.ok, false);
      assert.match(verdict.reason, new RegExp(`^${host} serves .* no vX\\.Y\\.Z tag`));
    });
  }

  it("fails when GitHub tags are unreadable — that is not a pass", () => {
    const verdict = evaluatePin({ hosts: HEALTHY_HOSTS, tagsResult: { ok: false, reason: "GitHub tags unreadable (HTTP 500)" } });
    assert.equal(verdict.ok, false);
    assert.match(verdict.reason, /unreadable/);
  });

  it("sorts matching tag names", () => {
    assert.deepEqual(tagsMatchingSha([{ name: "v1.0.1", sha: LIVE_SHA }, { name: "v1.0.0", sha: LIVE_SHA }], LIVE_SHA), [
      "v1.0.0",
      "v1.0.1",
    ]);
  });
});

describe("releaseTags", () => {
  const lsRemote = (...rows) => () => rows.map(([sha, ref]) => `${sha}\t${ref}\n`).join("");

  it("names the commit of an annotated tag and of a plain one, and skips what isn't vX.Y.Z", () => {
    const git = lsRemote(
      [DECOY_SHA, "refs/tags/v1.0.0-rc.1"],
      [TAG_OBJECT_SHA, "refs/tags/v1.0.0"],
      [LIVE_SHA, "refs/tags/v1.0.0^{}"],
      [OTHER_SHA, "refs/tags/v0.1.0"],
      [DECOY_SHA, "refs/tags/very-old"],
    );
    assert.deepEqual(releaseTags({ git }), {
      ok: true,
      tags: [{ name: "v1.0.0", sha: LIVE_SHA }, { name: "v0.1.0", sha: OTHER_SHA }],
    });
  });

  it("asks once, however many tags there are", () => {
    const calls = [];
    releaseTags({ git: (args) => (calls.push(args), "") });
    assert.deepEqual(calls, [["ls-remote", "origin", "refs/tags/v*"]]);
  });

  it("fails when git can't read them, which is not a missing tag", () => {
    const result = releaseTags({ git: () => { throw new Error("exit 128"); } });
    assert.equal(result.ok, false);
    assert.match(evaluatePin({ hosts: HEALTHY_HOSTS, tagsResult: result }).reason, /unreadable: exit 128/);
  });
});

describe("moveUnderWay", () => {
  /** `byWorkflow` is each workflow's run statuses, newest first. */
  const ask = async (byWorkflow) => {
    const { fetchImpl } = makeFetchMock(
      Object.entries(byWorkflow).map(([workflow, statuses]) => ({
        method: "GET",
        path: `/actions/workflows/${workflow}/runs`,
        body: { workflow_runs: statuses.map((status) => ({ status, html_url: `${workflow}#${status}` })) },
      })),
    );
    return moveUnderWay({ gh: ghCaller({ token: "t", fetchImpl }), repo: "o/r" });
  };
  const quietRuns = { "deploy-production.yml": ["completed"], "promote.yml": [], "roll-back.yml": ["completed"] };

  for (const workflow of Object.keys(quietRuns)) {
    it(`names a ${workflow} run that is going, behind a finished one too`, async () => {
      assert.equal(await ask({ ...quietRuns, [workflow]: ["completed", "in_progress"] }), `${workflow}#in_progress`);
      assert.ok(existsSync(join(REPO_ROOT, ".github", "workflows", workflow)));
    });
  }

  it("a job waiting for a machine is still a run that is going", async () => {
    assert.equal(await ask({ ...quietRuns, "deploy-production.yml": ["queued"] }), "deploy-production.yml#queued");
  });

  it("a run waiting for the owner's approval has moved nothing", async () => {
    assert.equal(await ask({ ...quietRuns, "deploy-production.yml": ["waiting"], "promote.yml": ["waiting"] }), null);
  });

  it("throws when GitHub's answer isn't a list of runs", async () => {
    const { fetchImpl } = makeFetchMock([{ method: "GET", path: "/actions/workflows/", body: {} }]);
    await assert.rejects(moveUnderWay({ gh: ghCaller({ token: "t", fetchImpl }), repo: "o/r" }), /no workflow_runs/);
  });
});

describe("settledVerdict", () => {
  const untagged = { ok: false, reason: `api serves ${LIVE_SHA}, which has no vX.Y.Z tag` };
  const tagged = { ok: true, reason: "api v1.1.0" };
  /** Each look takes the next answer of `runs` and `verdicts`, and the last one from then on. */
  const settle = async ({ runs, verdicts }) => {
    let time = 0;
    const order = [];
    const next = (list, name) => async () => {
      order.push(name);
      return list.length > 1 ? list.shift() : list[0];
    };
    const clock = createClock({ now: () => time, sleep: async (ms) => { time += ms; } });
    const verdict = await settledVerdict({ moving: next([...runs], "moving"), read: next([...verdicts], "read"), clock, ...quiet });
    return { verdict, waited: time, order };
  };

  it("a deploy that has yet to mint its tag is read again, and passes (#9242)", async () => {
    const { verdict, waited } = await settle({ runs: ["run"], verdicts: [untagged, untagged, tagged] });
    assert.deepEqual(verdict, tagged);
    assert.equal(waited, 2 * 60_000);
  });

  it("answers at once when production passes, whatever is running", async () => {
    assert.deepEqual(await settle({ runs: ["run"], verdicts: [tagged] }), { verdict: tagged, waited: 0, order: ["moving", "read"] });
  });

  it("an untagged commit with nothing running fails at once", async () => {
    assert.deepEqual(await settle({ runs: [null], verdicts: [untagged] }), { verdict: untagged, waited: 0, order: ["moving", "read"] });
  });

  it("a deploy that ends without a tag fails", async () => {
    const { verdict, waited } = await settle({ runs: ["run", null], verdicts: [untagged] });
    assert.deepEqual(verdict, untagged);
    assert.equal(waited, 60_000);
  });

  it("a deploy that tags and ends between the two reads passes", async () => {
    const { verdict } = await settle({ runs: ["run", null], verdicts: [untagged, tagged] });
    assert.deepEqual(verdict, tagged);
  });

  it("a run that never ends doesn't hold the alert back for good", async () => {
    const { verdict, waited } = await settle({ runs: ["run"], verdicts: [untagged] });
    assert.deepEqual(verdict, untagged);
    assert.equal(waited, MOVE_TIMEOUT_MS);
  });
});

describe("collectLiveShas", () => {
  const collect = (fetchImpl) => collectLiveShas({ vercelApiKey: "v", teamId: "team_test", healthUrl: DEFAULT_HEALTH_URL, fetchImpl });

  it("takes the API's commit from /health and each web address's from the build it answers from", async () => {
    const { fetchImpl, calls } = dualFetch([
      ...VERCEL_ROUTES,
      { method: "GET", path: "/health", body: { status: "ok", commit: LIVE_SHA } },
    ]);
    assert.deepEqual(await collect(fetchImpl), HEALTHY_HOSTS);
    assert.ok(calls.some((c) => c.url.includes("teamId=team_test")));
    const healthCall = calls.find((c) => String(c.url).includes("/health"));
    assert.ok(healthCall?.signal, "a stalled /health must not hold the 10-minute job");
    assert.equal(HEALTH_FETCH_TIMEOUT_MS, 10_000);
  });

  it("an address Vercel can't answer for, or a build with no commit, is a failed host", async () => {
    const { fetchImpl } = dualFetch([
      { method: "GET", path: "/v13/deployments/beta.app.frapp.live", status: 404, body: "not found" },
      { method: "GET", path: "/v13/deployments/app.frapp.live", body: { id: "dpl_1", meta: {} } },
      ...VERCEL_ROUTES,
      { method: "GET", path: "/health", body: { status: "ok", commit: LIVE_SHA } },
    ]);
    const hosts = await collect(fetchImpl);
    assert.match(hosts.beta.reason, /HTTP 404/);
    assert.match(hosts.stable.reason, /names no commit/);
    assert.equal(hosts.landing.ok, true);
  });

  it("a /health with no commit, or that isn't 200, is a failed api SHA, not a pass", async () => {
    const health = async (route) => (await collect(dualFetch([...VERCEL_ROUTES, { method: "GET", path: "/health", ...route }]).fetchImpl)).api;
    assert.match((await health({ body: { status: "ok" } })).reason, /no commit/);
    assert.match((await health({ status: 503, body: { status: "error", commit: LIVE_SHA } })).reason, /HTTP 503/);
  });

  it("a thrown /health fetch is a failed api SHA, not a throw", async () => {
    const { fetchImpl: vercel } = dualFetch(VERCEL_ROUTES);
    const hosts = await collect(async (url, init) => {
      if (String(url).includes("api.vercel.com")) return vercel(url, init);
      throw new Error("ECONNRESET");
    });
    assert.equal(hosts.api.ok, false);
    assert.match(hosts.api.reason, /ECONNRESET/);
    assert.equal(hosts.stable.ok, true);
  });
});

describe("runWatchdog", () => {
  const failVerdict = {
    ok: false,
    reason: `host SHAs disagree: api=${LIVE_SHA} web=${OTHER_SHA} landing=${LIVE_SHA}`,
  };
  const passVerdict = {
    ok: true,
    sha: LIVE_SHA,
    tags: ["v1.0.0"],
    reason: `api=web=landing=${LIVE_SHA} tagged v1.0.0`,
  };

  it("raises one alert on failure and comments on a still-open one", async () => {
    const { fetchImpl, calls } = makeFetchMock([
      { method: "GET", path: "/issues?state=all", body: [] },
      { method: "POST", path: "/issues", body: { number: 42 } },
    ]);
    const created = await runWatchdog({
      verdict: failVerdict,
      token: "t",
      repo: "pdcarlson/Frapp",
      fetchImpl,
    });
    assert.equal(created.outcome, "fail");
    assert.equal(created.alert.action, "created");
    const createdBody = JSON.parse(calls.find((c) => c.method === "POST").body);
    assert.equal(createdBody.title, ALERT.title);
    assert.ok(createdBody.labels.includes(ALERT_LOOKUP_LABEL));
    assert.deepEqual(createdBody.assignees, [ALERT_ASSIGNEE]);
    assert.ok(createdBody.labels.includes("P1"));
    assert.doesNotMatch(createdBody.body, /\b(fixes|closes|close)\s+#/i);

    const { fetchImpl: fetchAgain, calls: later } = makeFetchMock([
      {
        method: "GET",
        path: "/issues?state=all",
        body: [{ number: 42, title: ALERT.title, state: "open" }],
      },
      { method: "PATCH", path: "/issues/42", body: { number: 42 } },
      { method: "POST", path: "/comments", body: {} },
    ]);
    const again = await runWatchdog({
      verdict: failVerdict,
      token: "t",
      repo: "pdcarlson/Frapp",
      fetchImpl: fetchAgain,
    });
    assert.equal(again.outcome, "fail");
    assert.equal(again.alert.action, "commented");
    assert.ok(later.some((c) => c.method === "POST" && c.url.includes("/comments")));
  });

  it("closes the alert on recovery only when lookup succeeded", async () => {
    const { fetchImpl, calls } = makeFetchMock([
      {
        method: "GET",
        path: "/issues?state=all",
        body: [{ number: 42, title: ALERT.title, state: "open" }],
      },
      { method: "PATCH", path: "/issues/42", body: { number: 42 } },
      { method: "POST", path: "/comments", body: {} },
    ]);
    const out = await runWatchdog({
      verdict: passVerdict,
      token: "t",
      repo: "pdcarlson/Frapp",
      fetchImpl,
    });
    assert.equal(out.outcome, "pass");
    assert.equal(out.resolved, true);
    assert.ok(calls.some((c) => c.method === "PATCH" && c.url.includes("/issues/42")));
  });

  it("does not close an alert when the lookup itself failed, and goes red", async () => {
    const { fetchImpl, calls } = makeFetchMock([
      { method: "GET", path: "/issues?state=all", status: 500, body: {} },
    ]);
    const out = await runWatchdog({
      verdict: passVerdict,
      token: "t",
      repo: "pdcarlson/Frapp",
      fetchImpl,
    });
    assert.equal(out.outcome, "fail");
    assert.equal(out.resolved, false);
    assert.equal(out.lookupOk, false);
    assert.equal(
      calls.filter((c) => c.method === "PATCH").length,
      0,
      "a failed lookup must not be treated as no open alert",
    );
  });

  it("does not treat a failed close PATCH as recovery", async () => {
    const { fetchImpl, calls } = makeFetchMock([
      {
        method: "GET",
        path: "/issues?state=all",
        body: [{ number: 42, title: ALERT.title, state: "open" }],
      },
      { method: "POST", path: "/comments", body: {} },
      { method: "PATCH", path: "/issues/42", status: 502, body: {} },
    ]);
    const out = await runWatchdog({
      verdict: passVerdict,
      token: "t",
      repo: "pdcarlson/Frapp",
      fetchImpl,
    });
    assert.equal(out.outcome, "fail");
    assert.equal(out.resolved, false);
    assert.ok(calls.some((c) => c.method === "PATCH" && c.url.includes("/issues/42")));
  });
});

describe("workflow wiring", () => {
  const workflow = readFileSync(WORKFLOW, "utf8");
  const liveYaml = uncommented(workflow);
  const script = readFileSync(SCRIPT, "utf8");
  const roster = readFileSync(REQUIRED_CHECKS, "utf8");

  it("does not name environment: production — a schedule job that did would suspend on #1435", () => {
    assert.doesNotMatch(liveYaml, /^\s*environment:\s*production\s*$/m);
    assert.doesNotMatch(liveYaml, /environment:\s*production/);
    assert.doesNotMatch(liveYaml, /environment:\s*["']production["']/);
    assert.doesNotMatch(liveYaml, /^\s*name:\s*["']?production["']?\s*$/m);
  });

  it("is not a pull_request check, nor a required one", () => {
    assert.doesNotMatch(workflow, /pull_request:/);
    assert.doesNotMatch(roster, /production-release-pin/);
  });

  it("reads /health, never /health/ready", () => {
    assert.match(workflow, /API_HEALTH_URL: https:\/\/api\.frapp\.live\/health$/m);
    assert.doesNotMatch(liveYaml, /health\/ready/);
    assert.equal(DEFAULT_HEALTH_URL, "https://api.frapp.live/health");
  });

  it("the script refuses a GitHub closer in its alert copy", () => {
    assert.doesNotMatch(script, /\b(fixes|closes|close|fix|fixed|resolve|resolves|resolved)\s+#/i);
  });

  it("requires GitHub credentials before collect", () => {
    const main = script.slice(script.indexOf("async function main()"));
    const tokenIdx = main.indexOf('requireEnv("GITHUB_TOKEN")');
    assert.ok(tokenIdx !== -1 && tokenIdx < main.indexOf("await settledVerdict"), "a missing token must not look like a successful watch of production");
  });

  it("may read the runs, and has time to wait for one", () => {
    assert.match(liveYaml, /^\s*actions: read$/m);
    const minutes = Number(/timeout-minutes: (\d+)/.exec(liveYaml)[1]);
    assert.ok(minutes * 60_000 >= MOVE_TIMEOUT_MS + 5 * 60_000, "GitHub would kill the job before it could raise its alert");
  });

  it("runs the pin script with no npm ci", () => {
    assert.match(liveYaml, /node scripts\/ci\/production-release-pin\.mjs/);
    assert.ok(!installsDependenciesIn(liveYaml), "installs dependencies (npm ci, or node-setup `install: ci`)");
  });
});

describe("main() annotates an unreadable tracker as could-not-read, never could-not-close", () => {
  // The annotation lives in main(), which no test runs. Reverting it to a
  // ::warning:: plus a false "could not be closed" error left every other
  // test green.
  const source = readFileSync(new URL("../production-release-pin.mjs", import.meta.url), "utf8");
  const main = source.slice(source.indexOf("async function main()"));

  it("errors, not warns, when the alert issues could not be read", () => {
    assert.match(main, /console\.error\("::error::Could not read the alert issues, so no alert was closed this run"\)/);
    assert.doesNotMatch(main, /::warning::Could not read the alert issues/);
  });

  it("prints 'could not be closed' only when the lookup worked", () => {
    const unread = main.indexOf("watchdog.lookupOk === false");
    const closed = main.indexOf("could not be closed");
    assert.ok(unread !== -1 && closed > unread);
    assert.match(main.slice(unread, closed), /\} else if \(/);
  });
});
