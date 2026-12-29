import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";

import {
  CANDIDATE_TAG,
  defaultWalk,
  KNOWN_GOOD_TAG,
  knownGoodFor,
  trafficForPromotion,
  assertDigestRef,
  buildService,
  candidateHealthUrl,
  injectedNames,
  deployCloudRun,
  deployOptions,
  pinnedSecrets,
  revisionName,
  servingTargets,
  trafficForDeploy,
  writeService,
} from "../deploy-cloud-run.mjs";
import { googleAccessToken, providerAudience } from "../lib/gcp.mjs";
import { REPO_ROOT } from "./helpers/dockerfiles.mjs";

/**
 * The staging API's Cloud Run deploy (#5228). These pin what keeps a bad
 * revision from taking traffic: the candidate tag at 0%, the check before the
 * traffic move, and the pinned secret versions.
 */

const SHA = "0123456789abcdef0123456789abcdef01234567";
const PROVIDER = "projects/123/locations/global/workloadIdentityPools/github/providers/frapplive-frapp";
const DEPLOYER = "frapp-deployer@nonprod-1.iam.gserviceaccount.com";
const SERVICE_NAME = "projects/nonprod-1/locations/us-east4/services/frapp-api";
const OIDC_ENV = {
  ACTIONS_ID_TOKEN_REQUEST_URL: "https://token.actions.example/id?api-version=2.0",
  ACTIONS_ID_TOKEN_REQUEST_TOKEN: "request-token",
};

const json = (status, body) => new Response(body === undefined ? "" : JSON.stringify(body), { status });
const noSleep = { now: () => 0, sleep: async () => {} };
const quiet = { log() {} };

/** A fake Google: routes by method and URL, records every call. */
function fakeGoogle({ service = null, secrets = [], versions = {}, tagOn = null } = {}) {
  const calls = [];
  let current = service;
  const fetchImpl = async (url, init = {}) => {
    const method = (init.method ?? "GET").toUpperCase();
    const body = init.body ? JSON.parse(init.body) : undefined;
    calls.push({ method, url: String(url), body });
    const u = new URL(String(url));
    if (u.host === "token.actions.example") return json(200, { value: "oidc-jwt" });
    if (u.host === "sts.googleapis.com") return json(200, { access_token: "federated" });
    if (u.host === "iamcredentials.googleapis.com") return json(200, { accessToken: "deployer-token" });
    if (u.host === "secretmanager.googleapis.com") {
      if (u.pathname.endsWith("/secrets")) return json(200, { secrets: secrets.map((id) => ({ name: `projects/1/secrets/${id}` })) });
      const id = u.pathname.split("/secrets/")[1].split("/")[0];
      const version = versions[id];
      if (!version) return json(404, { error: { message: "not found" } });
      return json(200, { name: `projects/1/secrets/${id}/versions/${version.n}`, state: version.state ?? "ENABLED" });
    }
    if (u.host === "run.googleapis.com") {
      if (method === "GET" && u.pathname.includes("/operations/")) return json(200, { name: "op", done: true });
      if (method === "GET") return current ? json(200, current) : json(404, {});
      if (method === "PATCH") {
        const revision = body.template.revision;
        // `tagOn` stands in for Cloud Run leaving the tag on some other revision.
        const traffic = body.traffic.map((t) => ({
          ...t,
          revision: t.type.endsWith("LATEST") ? revision : t.tag && tagOn ? tagOn : t.revision,
        }));
        current = {
          ...body,
          name: SERVICE_NAME,
          etag: '"e2"',
          latestReadyRevision: `${SERVICE_NAME}/revisions/${revision}`,
          trafficStatuses: traffic,
        };
        return json(200, { name: "projects/nonprod-1/locations/us-east4/operations/op", done: false });
      }
    }
    throw new Error(`unexpected ${method} ${url}`);
  };
  return { fetchImpl, calls };
}

const baseArgs = (overrides = {}) => ({
  project: "nonprod-1",
  region: "us-east4",
  service: "frapp-api",
  runtimeAccount: "frapp-api-runtime@nonprod-1.iam.gserviceaccount.com",
  deployerAccount: DEPLOYER,
  provider: PROVIDER,
  minInstances: 0,
  maxInstances: 1,
  watched: true,
  image: `us-east4-docker.pkg.dev/nonprod-1/frapp/api@sha256:${"a".repeat(64)}`,
  sha: SHA,
  healthUrl: "https://api-staging.frapp.live/health",
  resolveHost: async () => ({ address: "203.0.113.7" }),
  walk: async () => {},
  env: OIDC_ENV,
  clock: noSleep,
  logger: quiet,
  now: () => 1_700_000_000_000,
  ...overrides,
});

/** What `_deploy.yml` gives its Cloud Run step. */
const STEP_ENV = {
  GCP_PROJECT_ID: "nonprod-1",
  GCP_REGION: "us-east4",
  CLOUD_RUN_SERVICE: "frapp-api",
  CLOUD_RUN_RUNTIME: "runtime@example",
  CLOUD_RUN_DEPLOYER: DEPLOYER,
  CLOUD_RUN_PROVIDER: PROVIDER,
  CLOUD_RUN_MIN_INSTANCES: "0",
  CLOUD_RUN_MAX_INSTANCES: "1",
  API_WATCH_MINUTES: "10",
  IMAGE_REF: baseArgs().image,
  DEPLOY_SHA: SHA,
  API_HEALTHCHECK_URL: "https://api.frapp.live/health",
};

describe("sign-in", () => {
  it("trades GitHub's token for the deployer's, through the provider's default audience", async () => {
    const { fetchImpl, calls } = fakeGoogle();
    assert.equal(await googleAccessToken({ provider: PROVIDER, serviceAccount: DEPLOYER, env: OIDC_ENV, fetchImpl }), "deployer-token");
    const oidc = new URL(calls[0].url);
    assert.equal(oidc.searchParams.get("audience"), providerAudience(PROVIDER));
    assert.equal(oidc.searchParams.get("api-version"), "2.0");
    assert.equal(calls[1].body.audience, `//iam.googleapis.com/${PROVIDER}`);
    assert.equal(calls[1].body.subjectToken, "oidc-jwt");
    assert.match(calls[2].url, /serviceAccounts\/frapp-deployer%40nonprod-1\.iam\.gserviceaccount\.com:generateAccessToken$/);
  });

  it("asks for Google Cloud's scope, or the one an API outside it needs", async () => {
    for (const [scope, asked] of [
      [undefined, "https://www.googleapis.com/auth/cloud-platform"],
      ["https://www.googleapis.com/auth/webmasters", "https://www.googleapis.com/auth/webmasters"],
    ]) {
      const { fetchImpl, calls } = fakeGoogle();
      await googleAccessToken({ provider: PROVIDER, serviceAccount: DEPLOYER, scope, env: OIDC_ENV, fetchImpl });
      assert.deepEqual(calls[2].body.scope, [asked]);
      // Google's token exchange takes the token that asks for the other one, which is always Google Cloud's.
      assert.equal(calls[1].body.scope, "https://www.googleapis.com/auth/cloud-platform");
    }
  });

  it("names the missing permission when GitHub gave the job no token URL", async () => {
    await assert.rejects(googleAccessToken({ provider: PROVIDER, serviceAccount: DEPLOYER, env: {} }), /id-token: write/);
  });
});

describe("pinnedSecrets", () => {
  it("pins each secret to its current version, leaving out PORT and any without an enabled version", async () => {
    const { fetchImpl } = fakeGoogle({
      secrets: ["PORT", "SUPABASE_URL", "EMPTY_ONE", "OLD_ONE", "API_URL"],
      versions: { PORT: { n: 1 }, SUPABASE_URL: { n: 4 }, API_URL: { n: 2 }, OLD_ONE: { n: 3, state: "DISABLED" } },
    });
    const { pinned, skipped } = await pinnedSecrets({ project: "nonprod-1", token: "t", fetchImpl });
    assert.deepEqual(pinned, [
      { id: "API_URL", version: "2" },
      { id: "SUPABASE_URL", version: "4" },
    ]);
    assert.deepEqual(
      skipped.map((s) => s.id),
      ["EMPTY_ONE", "OLD_ONE", "PORT"],
    );
  });
});

describe("the Office converter's address", () => {
  const envOf = (converterUrl, secrets = []) =>
    buildService({ runtimeAccount: "r", image: "i", revision: "v", sha: SHA, minInstances: 0, maxInstances: 1, secrets, traffic: [], converterUrl })
      .template.containers[0].env.filter(({ name }) => name === "OFFICE_CONVERTER_URL");

  it("reaches the API when there is a converter, whatever Infisical holds under that name", () => {
    const url = "https://frapp-office-abc.a.run.app";
    assert.deepEqual(envOf(url, [{ id: "OFFICE_CONVERTER_URL", version: "1" }]), [{ name: "OFFICE_CONVERTER_URL", value: url }]);
  });
  it("is left out when there is none", () => {
    assert.deepEqual(envOf(null), []);
  });

  // One broken link here and every Office file quietly has no preview.
  it("goes from its own step's output to the service that is written", async () => {
    const workflow = readFileSync(join(REPO_ROOT, ".github/workflows/_deploy.yml"), "utf8");
    assert.match(workflow, /^ +id: office-converter$/m);
    assert.match(workflow, /^ +CONVERTER_URL: \$\{\{ steps\.office-converter\.outputs\.url \}\}$/m);

    const written = async (CONVERTER_URL, service = null) => {
      const { fetchImpl, calls } = fakeGoogle({ service, secrets: ["API_URL"], versions: { API_URL: { n: 1 } } });
      const { converterUrl } = deployOptions({ ...STEP_ENV, CONVERTER_URL });
      await deployCloudRun(baseArgs({ fetchImpl, verify: async () => {}, converterUrl }));
      return calls.find(({ method }) => method === "PATCH").body.template.containers[0].env.find(({ name }) => name === "OFFICE_CONVERTER_URL")?.value;
    };
    assert.equal(await written("https://new.a.run.app"), "https://new.a.run.app");
    const has = (value) => ({ template: { containers: [{ env: [{ name: "OFFICE_CONVERTER_URL", value }] }] } });
    assert.equal(await written("unchanged", has("https://old.a.run.app")), "https://old.a.run.app");
    assert.equal(await written("unchanged"), undefined);
    assert.equal(await written("", has("https://old.a.run.app")), undefined);
  });
});

describe("what the API never gets", () => {
  it("leaves the offsite backup's bucket and token out of the API", async () => {
    const { fetchImpl } = fakeGoogle({
      secrets: ["API_URL", "BACKUP_S3_BUCKET", "BACKUP_S3_SECRET_ACCESS_KEY"],
      versions: { API_URL: { n: 2 }, BACKUP_S3_BUCKET: { n: 1 }, BACKUP_S3_SECRET_ACCESS_KEY: { n: 1 } },
    });
    const { pinned, skipped } = await pinnedSecrets({ project: "p", token: "t", fetchImpl });
    assert.deepEqual(pinned, [{ id: "API_URL", version: "2" }]);
    assert.deepEqual(skipped.map((s) => s.id), ["BACKUP_S3_BUCKET", "BACKUP_S3_SECRET_ACCESS_KEY"]);
  });
});

describe("what the deploy takes", () => {
  it("takes an image by digest only", () => {
    const digest = `us-east4-docker.pkg.dev/p/frapp/api@sha256:${"b".repeat(64)}`;
    assert.equal(assertDigestRef(digest), digest);
    assert.throws(() => assertDigestRef("us-east4-docker.pkg.dev/p/frapp/api:abc123"), /by digest, not tag/);
  });

  it("leaves out a secret Infisical no longer holds", async () => {
    const { fetchImpl } = fakeGoogle({
      secrets: ["API_URL", "GONE"],
      versions: { API_URL: { n: 2 }, GONE: { n: 1 } },
    });
    const infisicalKeys = injectedNames({ PATH: "/bin", HOME: "/h", API_URL: "x" }, JSON.stringify(["HOME", "PATH"]));
    assert.deepEqual([...infisicalKeys], ["API_URL"]);
    const { pinned, skipped } = await pinnedSecrets({ project: "p", token: "t", infisicalKeys, fetchImpl });
    assert.deepEqual(pinned, [{ id: "API_URL", version: "2" }]);
    assert.deepEqual(skipped, [{ id: "GONE", reason: "no longer in Infisical" }]);
  });
});

describe("traffic", () => {
  it("sends a first deploy straight to the latest revision", () => {
    assert.deepEqual(trafficForDeploy(null, "frapp-api-new", { watched: true }), [{ type: "TRAFFIC_TARGET_ALLOCATION_TYPE_LATEST", percent: 100 }]);
  });

  it("keeps traffic where it is and tags the new revision at 0%", () => {
    const existing = {
      latestReadyRevision: `${SERVICE_NAME}/revisions/frapp-api-old`,
      trafficStatuses: [{ type: "TRAFFIC_TARGET_ALLOCATION_TYPE_LATEST", percent: 100 }],
    };
    // With no known-good tag yet, the revision serving before the move gets
    // it, so the first watch has somewhere to roll back to (#7641).
    assert.deepEqual(trafficForDeploy(existing, "frapp-api-new", { watched: true }), [
      { type: "TRAFFIC_TARGET_ALLOCATION_TYPE_REVISION", revision: "frapp-api-old", percent: 100, tag: KNOWN_GOOD_TAG },
      { type: "TRAFFIC_TARGET_ALLOCATION_TYPE_REVISION", revision: "frapp-api-new", percent: 0, tag: CANDIDATE_TAG },
    ]);
  });

  it("keeps the known-good tag on its revision at 0% when another serves", () => {
    const existing = {
      trafficStatuses: [
        { type: "TRAFFIC_TARGET_ALLOCATION_TYPE_REVISION", revision: "frapp-api-b", percent: 100 },
        { type: "TRAFFIC_TARGET_ALLOCATION_TYPE_REVISION", revision: "frapp-api-a", tag: KNOWN_GOOD_TAG },
      ],
    };
    assert.equal(knownGoodFor(existing), "frapp-api-a");
    assert.deepEqual(trafficForDeploy(existing, "frapp-api-c", { watched: true }), [
      { type: "TRAFFIC_TARGET_ALLOCATION_TYPE_REVISION", revision: "frapp-api-b", percent: 100 },
      { type: "TRAFFIC_TARGET_ALLOCATION_TYPE_REVISION", revision: "frapp-api-a", percent: 0, tag: KNOWN_GOOD_TAG },
      { type: "TRAFFIC_TARGET_ALLOCATION_TYPE_REVISION", revision: "frapp-api-c", percent: 0, tag: CANDIDATE_TAG },
    ]);
  });

  it("calls no revision of a split known-good", () => {
    const existing = {
      trafficStatuses: [
        { type: "TRAFFIC_TARGET_ALLOCATION_TYPE_REVISION", revision: "frapp-api-a", percent: 50 },
        { type: "TRAFFIC_TARGET_ALLOCATION_TYPE_REVISION", revision: "frapp-api-b", percent: 50 },
      ],
    };
    assert.equal(knownGoodFor(existing), null);
    assert.ok(trafficForDeploy(existing, "frapp-api-c", { watched: true }).every((t) => t.tag !== KNOWN_GOOD_TAG));
  });

  it("keeps no known-good on a service nothing watches, and drops one it finds (#7643)", () => {
    const existing = {
      trafficStatuses: [
        { type: "TRAFFIC_TARGET_ALLOCATION_TYPE_REVISION", revision: "frapp-api-b", percent: 100 },
        { type: "TRAFFIC_TARGET_ALLOCATION_TYPE_REVISION", revision: "frapp-api-a", tag: KNOWN_GOOD_TAG },
      ],
    };
    const traffic = trafficForDeploy(existing, "frapp-api-c", { watched: false });
    assert.deepEqual(traffic, [
      { type: "TRAFFIC_TARGET_ALLOCATION_TYPE_REVISION", revision: "frapp-api-b", percent: 100 },
      { type: "TRAFFIC_TARGET_ALLOCATION_TYPE_REVISION", revision: "frapp-api-c", percent: 0, tag: CANDIDATE_TAG },
    ]);
    assert.deepEqual(trafficForPromotion(traffic, "frapp-api-c"), [
      { type: "TRAFFIC_TARGET_ALLOCATION_TYPE_REVISION", revision: "frapp-api-c", percent: 100 },
    ]);
  });

  it("moves all traffic on promotion and keeps known-good where it was", () => {
    const traffic = [
      { type: "TRAFFIC_TARGET_ALLOCATION_TYPE_REVISION", revision: "frapp-api-old", percent: 100, tag: KNOWN_GOOD_TAG },
      { type: "TRAFFIC_TARGET_ALLOCATION_TYPE_REVISION", revision: "frapp-api-new", percent: 0, tag: CANDIDATE_TAG },
    ];
    assert.deepEqual(trafficForPromotion(traffic, "frapp-api-new"), [
      { type: "TRAFFIC_TARGET_ALLOCATION_TYPE_REVISION", revision: "frapp-api-new", percent: 100 },
      { type: "TRAFFIC_TARGET_ALLOCATION_TYPE_REVISION", revision: "frapp-api-old", percent: 0, tag: KNOWN_GOOD_TAG },
    ]);
  });

  it("treats a service with no ready revision as serving nothing", () => {
    const existing = { trafficStatuses: [{ type: "TRAFFIC_TARGET_ALLOCATION_TYPE_LATEST", percent: 100 }] };
    assert.deepEqual(servingTargets(existing), []);
  });
});

describe("buildService", () => {
  it("is public without an IAM binding, keeps the CPU on, and reads each secret at its pinned version", () => {
    const body = buildService({
      runtimeAccount: "rt@p.iam.gserviceaccount.com",
      image: "img@sha256:x",
      revision: "frapp-api-0123456-abc",
      sha: SHA.toUpperCase(),
      minInstances: 0,
      maxInstances: 1,
      secrets: [
        { id: "API_URL", version: "2" },
        { id: "DEPLOYED_GIT_COMMIT", version: "1" },
        { id: "RENDER_GIT_COMMIT", version: "1" },
      ],
      traffic: [],
    });
    assert.equal(body.invokerIamDisabled, true);
    // Only the balancer reaches it: one public path, one chain to trust (#5269).
    assert.equal(body.ingress, "INGRESS_TRAFFIC_INTERNAL_LOAD_BALANCER");
    // The minimum is the service's, which follows traffic, so a revision kept
    // only for its known-good tag runs (and bills) nothing (#7641).
    assert.deepEqual(body.scaling, { minInstanceCount: 0 });
    assert.deepEqual(body.template.scaling, { maxInstanceCount: 1 });
    assert.equal(body.template.labels.commit, SHA);
    const [container] = body.template.containers;
    assert.equal(container.resources.cpuIdle, false);
    assert.deepEqual(container.ports, [{ name: "http1", containerPort: 3001 }]);
    // The commit /health reports comes from the deploy, so an image from
    // before #5203 still verifies, and no secret can stand in for it.
    assert.deepEqual(container.env, [
      { name: "DEPLOYED_GIT_COMMIT", value: SHA },
      { name: "RENDER_GIT_COMMIT", value: SHA },
      { name: "API_URL", valueSource: { secretKeyRef: { secret: "API_URL", version: "2" } } },
    ]);
  });

  it("names revisions after the service and the commit, short enough for Cloud Run", () => {
    const name = revisionName("frapp-api", SHA, 1_700_000_000_000);
    assert.match(name, /^frapp-api-0123456-[a-z0-9]{1,6}$/);
    assert.ok(name.length <= 63);
  });
});

describe("deployCloudRun", () => {
  const existingService = () => ({
    name: SERVICE_NAME,
    etag: '"e1"',
    latestReadyRevision: `${SERVICE_NAME}/revisions/frapp-api-old`,
    trafficStatuses: [{ type: "TRAFFIC_TARGET_ALLOCATION_TYPE_REVISION", revision: "frapp-api-old", percent: 100 }],
  });
  const google = () => fakeGoogle({ service: existingService(), secrets: ["API_URL"], versions: { API_URL: { n: 2 } } });

  it("checks the tagged revision through the balancer, then moves traffic", async () => {
    const { fetchImpl, calls } = google();
    const checked = [];
    const verify = async ({ healthUrl }) => (checked.push(healthUrl), { status: "success", message: "ok" });
    const result = await deployCloudRun(baseArgs({ fetchImpl, verify }));
    // Never a run.app address: the service refuses those from outside Google.
    // The API host itself is the workflow's next step.
    assert.deepEqual(checked, ["https://candidate.api-staging.frapp.live/health"]);
    const writes = calls.filter((c) => c.method === "PATCH");
    assert.equal(writes.length, 2);
    assert.equal(new URL(writes[0].url).searchParams.get("allowMissing"), "true");
    assert.equal(writes[0].body.traffic.find((t) => t.tag === CANDIDATE_TAG).percent, 0);
    assert.deepEqual(writes[1].body.traffic, [
      { type: "TRAFFIC_TARGET_ALLOCATION_TYPE_REVISION", revision: result.revision, percent: 100 },
      { type: "TRAFFIC_TARGET_ALLOCATION_TYPE_REVISION", revision: "frapp-api-old", percent: 0, tag: KNOWN_GOOD_TAG },
    ]);
    // The first write carries the etag of the read its traffic came from, so
    // a rollback in between refuses it rather than being undone (#7641).
    assert.equal(writes[0].body.etag, '"e1"');
    // The same template, so no second revision, and the etag of the read it
    // was made from, so a change made in between refuses the write.
    assert.deepEqual(writes[1].body.template, writes[0].body.template);
    assert.equal(writes[1].body.etag, '"e2"');
    assert.equal(result.url, "https://api-staging.frapp.live/health");
  });

  it("leaves only the new revision on a service nothing watches (#7643)", async () => {
    const { fetchImpl, calls } = google();
    const verify = async () => ({ status: "success", message: "ok" });
    const result = await deployCloudRun(baseArgs({ fetchImpl, verify, watched: false }));
    const writes = calls.filter((c) => c.method === "PATCH");
    assert.deepEqual(writes[1].body.traffic, [
      { type: "TRAFFIC_TARGET_ALLOCATION_TYPE_REVISION", revision: result.revision, percent: 100 },
    ]);
  });

  it("leaves traffic on the old revision, and drops the tag, when the new one never serves the commit", async () => {
    const { fetchImpl, calls } = google();
    const verify = async () => ({ status: "failure", message: "did not serve it." });
    await assert.rejects(deployCloudRun(baseArgs({ fetchImpl, verify })), /previous revision still serves/);
    const writes = calls.filter((c) => c.method === "PATCH");
    assert.equal(writes.length, 2);
    // The failed revision, which holds every secret, answers on no public host.
    // The known-good tag stays.
    assert.deepEqual(writes[1].body.traffic, [
      { type: "TRAFFIC_TARGET_ALLOCATION_TYPE_REVISION", revision: "frapp-api-old", percent: 100, tag: KNOWN_GOOD_TAG },
    ]);
    assert.equal(writes[1].body.etag, '"e2"');
  });

  it("walks the candidate after it serves the commit and before traffic moves (#7640)", async () => {
    const { fetchImpl, calls } = google();
    const order = [];
    const verify = async () => (order.push("verify"), { status: "success", message: "ok" });
    const walk = async ({ apiOrigin }) => {
      order.push(`walk ${apiOrigin} after ${calls.filter((c) => c.method === "PATCH").length} writes`);
    };
    await deployCloudRun(baseArgs({ fetchImpl, verify, walk }));
    // Verify, then walk on the candidate's own origin while only the tagging
    // write has landed, then the traffic move.
    assert.deepEqual(order, ["verify", "walk https://candidate.api-staging.frapp.live after 1 writes"]);
    assert.equal(calls.filter((c) => c.method === "PATCH").length, 2);
  });

  it("leaves traffic on the old revision, and drops the tag, when the walk fails (#7640)", async () => {
    const { fetchImpl, calls } = google();
    const verify = async () => ({ status: "success", message: "ok" });
    const walk = async () => {
      throw new Error("Deploy walk failed: GET /bootstrap as the member: expected HTTP 200, got 500.");
    };
    await assert.rejects(
      deployCloudRun(baseArgs({ fetchImpl, verify, walk })),
      /Deploy walk failed: GET \/bootstrap.*previous revision still serves/,
    );
    const writes = calls.filter((c) => c.method === "PATCH");
    assert.equal(writes.length, 2);
    assert.deepEqual(writes[1].body.traffic, [
      { type: "TRAFFIC_TARGET_ALLOCATION_TYPE_REVISION", revision: "frapp-api-old", percent: 100, tag: KNOWN_GOOD_TAG },
    ]);
  });

  it("never walks a candidate that doesn't serve the commit (#7640)", async () => {
    const { fetchImpl } = google();
    let walked = false;
    const verify = async () => ({ status: "failure", message: "did not serve it." });
    const walk = async () => {
      walked = true;
    };
    await assert.rejects(deployCloudRun(baseArgs({ fetchImpl, verify, walk })), /did not serve it/);
    assert.equal(walked, false);
  });

  it("fails the default walk, before any request, without the job's Supabase project (#7640)", async () => {
    await assert.rejects(defaultWalk({ apiOrigin: "https://candidate.api-staging.frapp.live", env: {}, label: "x" }), /SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY/);
  });

  it("reads the service again and writes once more when its etag is refused (the watch moved a tag in between)", async () => {
    const { fetchImpl: inner, calls } = google();
    let refused = false;
    const fetchImpl = async (url, init = {}) => {
      if ((init.method ?? "GET") === "PATCH" && !refused) {
        refused = true;
        calls.push({ method: "PATCH", url: String(url), body: JSON.parse(init.body) });
        return json(409, { error: { message: "etag mismatch" } });
      }
      return inner(url, init);
    };
    const verify = async () => ({ status: "success", message: "ok" });
    await deployCloudRun(baseArgs({ fetchImpl, verify }));
    const writes = calls.filter((c) => c.method === "PATCH");
    assert.equal(writes.length, 3);
    assert.equal(writes[0].body.template.revision, writes[1].body.template.revision);
  });

  it("does not retry a first write refused for any other reason", async () => {
    const { fetchImpl: inner, calls } = google();
    const fetchImpl = async (url, init = {}) => {
      if ((init.method ?? "GET") === "PATCH") {
        calls.push({ method: "PATCH" });
        return json(400, { error: { message: "bad" } });
      }
      return inner(url, init);
    };
    await assert.rejects(deployCloudRun(baseArgs({ fetchImpl })), /HTTP 400/);
    assert.equal(calls.filter((c) => c.method === "PATCH").length, 1);
  });

  it("refuses to check when the tag landed on another revision", async () => {
    const { fetchImpl, calls } = fakeGoogle({ service: existingService(), secrets: ["API_URL"], versions: { API_URL: { n: 2 } }, tagOn: "frapp-api-old" });
    const verify = async () => ({ status: "success", message: "ok" });
    await assert.rejects(deployCloudRun(baseArgs({ fetchImpl, verify })), /no candidate tag on frapp-api-0123456-/);
    assert.equal(calls.filter((c) => c.method === "PATCH").length, 1);
  });

  it("writes nothing while the candidate host has no DNS record", async () => {
    const { fetchImpl, calls } = google();
    const resolveHost = async () => {
      throw Object.assign(new Error("not found"), { code: "ENOTFOUND" });
    };
    await assert.rejects(deployCloudRun(baseArgs({ fetchImpl, resolveHost })), /candidate\.api-staging\.frapp\.live doesn't resolve \(ENOTFOUND\).*Nothing was written/);
    assert.equal(calls.filter((c) => c.method === "PATCH").length, 0);
  });

  it("refuses a plain-HTTP API address before writing anything", async () => {
    const { fetchImpl, calls } = google();
    await assert.rejects(deployCloudRun(baseArgs({ fetchImpl, healthUrl: "http://api-staging.frapp.live/health" })), /must be https/);
    assert.equal(calls.length, 0);
  });

  it("refuses to deploy with no secrets, before writing anything", async () => {
    const { fetchImpl, calls } = fakeGoogle({ service: existingService() });
    await assert.rejects(deployCloudRun(baseArgs({ fetchImpl })), /holds no usable secret/);
    assert.equal(calls.filter((c) => c.method === "PATCH").length, 0);
  });

  it("sends a first deploy's traffic at once, needing no candidate host", async () => {
    const { fetchImpl, calls } = fakeGoogle({ secrets: ["API_URL"], versions: { API_URL: { n: 1 } } });
    const checked = [];
    const verify = async ({ healthUrl }) => (checked.push(healthUrl), { status: "success", message: "ok" });
    const resolveHost = async () => {
      throw new Error("not asked");
    };
    await deployCloudRun(baseArgs({ fetchImpl, verify, resolveHost }));
    assert.deepEqual(checked, []);
    assert.equal(calls.filter((c) => c.method === "PATCH").length, 1);
  });
});

describe("deployOptions", () => {
  it("a deploy is watched, and so keeps known-good, exactly when its environment sets minutes", () => {
    assert.equal(deployOptions(STEP_ENV).watched, true);
    assert.equal(deployOptions({ ...STEP_ENV, API_WATCH_MINUTES: "0" }).watched, false);
    assert.throws(() => deployOptions({ ...STEP_ENV, API_WATCH_MINUTES: "ten" }), /API_WATCH_MINUTES must be a whole number/);
  });
});

describe("writeService (#7641)", () => {
  const capture = () => {
    const urls = [];
    const fetchImpl = async (url) => {
      urls.push(new URL(String(url)));
      return json(200, { name: "op", done: true });
    };
    return { urls, fetchImpl };
  };

  it("writes traffic alone when given updateMask, never creating a service", async () => {
    const { urls, fetchImpl } = capture();
    await writeService({ name: SERVICE_NAME, body: { traffic: [] }, token: "t", what: "w", updateMask: "traffic", fetchImpl, clock: noSleep, logger: quiet });
    assert.equal(urls[0].searchParams.get("updateMask"), "traffic");
    assert.equal(urls[0].searchParams.has("allowMissing"), false);
  });

  it("writes the whole service, creating it if missing, without one", async () => {
    const { urls, fetchImpl } = capture();
    await writeService({ name: SERVICE_NAME, body: {}, token: "t", what: "w", fetchImpl, clock: noSleep, logger: quiet });
    assert.equal(urls[0].searchParams.get("allowMissing"), "true");
    assert.equal(urls[0].searchParams.has("updateMask"), false);
  });
});

describe("candidateHealthUrl", () => {
  it("puts candidate. in front of the API's host, the name the balancer sends to the tagged revision", () => {
    assert.equal(candidateHealthUrl("https://api-staging.frapp.live/health"), "https://candidate.api-staging.frapp.live/health");
    assert.equal(candidateHealthUrl("https://api.frapp.live/health"), "https://candidate.api.frapp.live/health");
  });

  it("refuses a plain-HTTP address", () => {
    assert.throws(() => candidateHealthUrl("http://api-staging.frapp.live/health"), /must be https/);
  });
});
