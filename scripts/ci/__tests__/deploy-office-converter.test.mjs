import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";

import { buildOfficeService, deployOfficeConverter, isCurrent, OFFICE_CONVERTER } from "../deploy-office-converter.mjs";
import { CONVERTER_UNCHANGED } from "../deploy-cloud-run.mjs";
import { REPO_ROOT } from "./helpers/dockerfiles.mjs";

/**
 * The Office converter's deploy (#3889). These pin what keeps a member's file
 * inside it, and that no problem here ever stops the API's deploy.
 */

const PROJECT = "prod-1";
const NAME = `projects/${PROJECT}/locations/us-east5/services/frapp-office`;
const ACCOUNT = `frapp-office@${PROJECT}.iam.gserviceaccount.com`;
const CALLER = `frapp-api-runtime@${PROJECT}.iam.gserviceaccount.com`;
const IMAGE = `us-east5-docker.pkg.dev/${PROJECT}/frapp/office-converter`;
const TREE = "c".repeat(40);
const NOW = 1_700_000_000_000;
const DAY = 24 * 60 * 60 * 1000;
const json = (status, body) => new Response(JSON.stringify(body), { status });

const running = ({ source = TREE, ageDays = 1, ready = true } = {}) => ({
  uri: "https://frapp-office-abc.a.run.app",
  // What it must never be, as if someone had changed it by hand.
  invokerIamDisabled: true,
  template: { labels: { source, built: String((NOW - ageDays * DAY) / 1000) }, containers: [{ image: `${IMAGE}@sha256:${"e".repeat(64)}` }] },
  latestCreatedRevision: "r2",
  latestReadyRevision: ready ? "r2" : "r1",
});

/** Runs the deploy against a fake Google and a fake shell. `fail` names the command, or the write, that breaks. */
async function deploy({ setUp = 200, read = 200, service = null, tree = TREE, fail = null } = {}) {
  const calls = [];
  const commands = [];
  const lines = [];
  let current = service;
  const fetchImpl = async (url, init = {}) => {
    const u = new URL(String(url));
    const method = init.method ?? "GET";
    if (u.host === "token.actions.example") return json(200, { value: "oidc" });
    if (u.host === "sts.googleapis.com") return json(200, { access_token: "federated" });
    if (u.host === "iamcredentials.googleapis.com") return json(200, { accessToken: "deployer-token" });
    const body = init.body ? JSON.parse(init.body) : undefined;
    calls.push({ method, path: u.pathname, body });
    if (u.host === "iam.googleapis.com") return json(setUp, {});
    if (u.pathname.endsWith(":setIamPolicy")) return fail === "policy" ? json(403, { error: "no" }) : json(200, {});
    if (method === "PATCH") {
      if (fail === "write") return json(400, { error: "no" });
      current = { ...body, uri: service?.uri ?? "https://frapp-office-new.a.run.app", latestReadyRevision: "r3" };
      return json(200, { name: "op", done: true });
    }
    if (read !== 200) return json(read, {});
    return current ? json(200, current) : json(404, {});
  };
  const run = (command, args, { input } = {}) => {
    commands.push({ line: [command, ...args].join(" "), input });
    if (command === "git") {
      if (!tree) throw new Error("no such path");
      return tree;
    }
    if (fail === args[0]) throw new Error(`docker ${args[0]} exited 1:\nboom`);
    return args[0] === "inspect" ? `other@sha256:1\n${IMAGE}@sha256:${"d".repeat(64)}` : "";
  };
  const result = await deployOfficeConverter({
    project: PROJECT,
    region: "us-east5",
    deployerAccount: `frapp-deployer@${PROJECT}.iam.gserviceaccount.com`,
    provider: "projects/1/locations/global/workloadIdentityPools/github/providers/x",
    callerAccount: CALLER,
    imageName: IMAGE,
    sha: "a".repeat(40),
    env: { ACTIONS_ID_TOKEN_REQUEST_URL: "https://token.actions.example/id", ACTIONS_ID_TOKEN_REQUEST_TOKEN: "t" },
    fetchImpl,
    run,
    clock: { now: () => 0, sleep: async () => {} },
    logger: { log: (line) => lines.push(line) },
    now: NOW,
  });
  return {
    ...result,
    commands,
    docker: commands.filter(({ line }) => line.startsWith("docker")).map(({ line }) => line),
    written: calls.find(({ method }) => method === "PATCH")?.body,
    policy: calls.find(({ path }) => path.endsWith(":setIamPolicy"))?.body.policy,
    log: lines.join("\n"),
  };
}

describe("what keeps a member's file in", () => {
  const service = buildOfficeService({ image: "i", account: ACCOUNT, source: TREE, builtAt: 1 });

  it("sends everything to the network with no way out, as the account with no roles, holding no secret", () => {
    assert.deepEqual(service.template.vpcAccess, {
      egress: "ALL_TRAFFIC",
      networkInterfaces: [{ network: "frapp-office", subnetwork: "frapp-office" }],
    });
    assert.equal(service.template.serviceAccount, ACCOUNT);
    assert.equal(service.template.containers[0].env, undefined);
  });

  it("keeps Google's check of the caller on, and lets only the API through", async () => {
    assert.equal(service.invokerIamDisabled, false);
    const expected = { bindings: [{ role: "roles/run.invoker", members: [`serviceAccount:${CALLER}`] }] };
    assert.deepEqual((await deploy()).policy, expected);
    // On a run that builds nothing too, so one failed write can't leave it shut.
    assert.deepEqual((await deploy({ service: running() })).policy, expected);
  });

  it("names the account and network the setup script makes", () => {
    const lib = readFileSync(join(REPO_ROOT, "scripts/gcp/lib.sh"), "utf8");
    assert.equal(/^OFFICE_CONVERTER_NAME="(.+)"$/m.exec(lib)[1], OFFICE_CONVERTER);
  });
});

describe("when it builds", () => {
  it("keeps a current one's image, and puts back a setting changed by hand", async () => {
    const out = await deploy({ service: running() });
    assert.equal(out.outcome, "kept");
    assert.equal(out.url, "https://frapp-office-abc.a.run.app");
    assert.deepEqual(out.docker, []);
    const { labels, containers } = running().template;
    assert.deepEqual(out.written, buildOfficeService({ image: containers[0].image, account: ACCOUNT, source: TREE, builtAt: labels.built }));
  });

  it("builds for a change to its folder, a build over 30 days old, one that never got ready, and the first time", () => {
    const at = { source: TREE, now: NOW };
    assert.equal(isCurrent(running(), at), true);
    assert.equal(isCurrent(running({ source: "d".repeat(40) }), at), false);
    assert.equal(isCurrent(running({ ageDays: 31 }), at), false);
    assert.equal(isCurrent(running({ ready: false }), at), false);
    assert.equal(isCurrent({ template: { labels: { source: TREE } }, latestReadyRevision: "r", latestCreatedRevision: "r" }, at), false);
    assert.equal(isCurrent(null, at), false);
  });

  it("proves the image on the sample files with no network before pushing it, and deploys it by digest", async () => {
    const out = await deploy();
    assert.equal(out.outcome, "deployed");
    assert.equal(out.url, "https://frapp-office-new.a.run.app");
    assert.deepEqual(out.docker.map((line) => line.split(" ")[1]), ["pull", "build", "run", "login", "push", "logout", "inspect"]);
    assert.match(out.docker[2], /--network none .*python3 \/check\/check\.py$/);
    assert.equal(out.written.template.containers[0].image, `${IMAGE}@sha256:${"d".repeat(64)}`);
  });

  it("gives docker the token on its input, never on a command line", async () => {
    const { commands, log } = await deploy();
    assert.equal(commands.find(({ line }) => line.startsWith("docker login")).input, "deployer-token");
    assert.ok(!commands.some(({ line }) => line.includes("deployer-token")));
    assert.ok(!log.includes("deployer-token"));
  });
});

describe("it never stops a deploy", () => {
  for (const status of [403, 404]) {
    it(`says it isn't set up when Google answers ${status} for its account, and builds nothing`, async () => {
      const out = await deploy({ setUp: status });
      assert.deepEqual([out.url, out.outcome, out.docker.length], [null, "not-set-up", 0]);
      assert.match(out.log, /^::notice::.*scripts\/gcp\/office-converter\.sh/);
    });
  }

  it("keeps the one running when the deployed commit is from before it", async () => {
    const out = await deploy({ tree: null, service: running() });
    assert.deepEqual([out.url, out.outcome], ["https://frapp-office-abc.a.run.app", "kept"]);
    assert.equal(out.written, undefined);
  });

  for (const fail of ["pull", "build", "run", "push", "write", "policy"]) {
    it(`keeps the one running, and says so on one line, when the ${fail} fails`, async () => {
      const out = await deploy({ service: running({ ageDays: 40 }), fail });
      assert.deepEqual([out.url, out.outcome], ["https://frapp-office-abc.a.run.app", "failed"]);
      assert.match(out.log, /^::error title=The Office converter was not updated::[^\n]*already running stays\.$/m);
    });
  }

  it("has the API keep the one it uses when Google won't say whether there is one", async () => {
    for (const trouble of [{ setUp: 503 }, { read: 503 }]) {
      const out = await deploy({ service: running(), ...trouble });
      assert.deepEqual([out.url, out.outcome], [CONVERTER_UNCHANGED, "failed"]);
    }
  });

  it("names no converter when the first one fails", async () => {
    const out = await deploy({ fail: "build" });
    assert.deepEqual([out.url, out.outcome], [null, "failed"]);
  });

  it("signs docker out even when the push fails", async () => {
    assert.match((await deploy({ fail: "push" })).docker.at(-1), /^docker logout us-east5-docker\.pkg\.dev$/);
  });
});
