#!/usr/bin/env node

// Put the Office converter (services/office-converter, #3889) on its own small
// Cloud Run service: Word, Excel and PowerPoint in, a PDF out.
//
// ── When it does anything ───────────────────────────────────────────────────
// Its folder rarely changes, so most deploys keep the running image and only
// write its settings again, which puts back any changed by hand and changes
// nothing otherwise. It builds when the folder's git tree differs from the one
// the running copy names, or when that copy is over REBUILD_AFTER_DAYS old: a
// rebuild is how LibreOffice's security fixes arrive.
//
// ── What keeps a member's file in ───────────────────────────────────────────
//  - The service runs as `frapp-office`, an account with no role anywhere, and
//    holds no secret and no variable.
//  - Everything it sends goes to the `frapp-office` network, which has no way
//    out (scripts/gcp/office-converter.sh), so a file that tries to call home,
//    or to break out through LibreOffice, reaches nothing.
//  - Google checks the caller before the converter sees a request, and only
//    the API's own identity may call. The API's service has that check off
//    (`invokerIamDisabled`); this one must never have.
//
// ── It never stops a deploy ─────────────────────────────────────────────────
// Until the setup script has run there is no `frapp-office` account, and it
// says so and stops. When a build or a write fails, the copy already running
// stays, the run shows an error annotation, and the rest of the deploy goes on:
// previews aren't worth holding back a fix to the API. Either way the `url`
// output names the converter the API may use, is empty for none, or is
// `unchanged` when Google wouldn't say, so the API keeps the one it has.
//
// Env inputs: GCP_PROJECT_ID, GCP_REGION, CLOUD_RUN_DEPLOYER,
// CLOUD_RUN_PROVIDER, CLOUD_RUN_RUNTIME, CLOUD_RUN_IMAGE, DEPLOY_SHA (the
// checked-out commit), GITHUB_OUTPUT.
//
// Unit tests: `scripts/ci/__tests__/deploy-office-converter.test.mjs`.

import { spawnSync } from "node:child_process";
import { appendFileSync, readFileSync } from "node:fs";

import { authed, CONVERTER_UNCHANGED, getService, LATEST, RUN_API, shortName, writeService } from "./deploy-cloud-run.mjs";
import { requireEnv } from "./lib/env.mjs";
import { googleAccessToken, readGoogleJson } from "./lib/gcp.mjs";
import { fetchWithRetry } from "./lib/http.mjs";
import { isInvokedDirectly } from "./lib/invoked-directly.mjs";
import { createClock } from "./lib/polling.mjs";

/** The service, its account, its network and its subnet: one name, scripts/gcp/lib.sh's OFFICE_CONVERTER_NAME. */
export const OFFICE_CONVERTER = "frapp-office";
const SOURCE = "services/office-converter";
const REBUILD_AFTER_DAYS = 30;
const DAY_MS = 24 * 60 * 60 * 1000;
/** As _deploy.yml's for the API image's base: the mirror's quota is counted by the minute (#6736). */
const PULL_WAITS_MS = [0, 20_000, 40_000, 60_000];
/** What the commands get between them. A whole build takes about four minutes. */
const COMMANDS_LIMIT_MS = 15 * 60 * 1000;

/** The converter's service, whole on every write, so a setting changed by hand is put back. */
export function buildOfficeService({ image, account, source, builtAt }) {
  return {
    // The API reaches it over Google's front door, not through a network of
    // ours; the invoker check is what keeps everyone else out.
    ingress: "INGRESS_TRAFFIC_ALL",
    invokerIamDisabled: false,
    // It sleeps when nobody opens a file.
    scaling: { minInstanceCount: 0 },
    template: {
      labels: { source, built: String(builtAt) },
      serviceAccount: account,
      // Longer than server.py's own limit, so a slow file gets its answer.
      timeout: "60s",
      // One file at a time in a copy, two copies at most: the API asks for no
      // more at once (document-preview.service.ts).
      maxInstanceRequestConcurrency: 1,
      scaling: { maxInstanceCount: 2 },
      vpcAccess: {
        egress: "ALL_TRAFFIC",
        networkInterfaces: [{ network: OFFICE_CONVERTER, subnetwork: OFFICE_CONVERTER }],
      },
      containers: [
        {
          name: "converter",
          image,
          ports: [{ name: "http1", containerPort: 8080 }],
          resources: { limits: { cpu: "1", memory: "1Gi" }, cpuIdle: true, startupCpuBoost: true },
        },
      ],
    },
    traffic: [{ type: LATEST, percent: 100 }],
  };
}

/** Whether the running copy was built from this source, recently enough, and is ready. */
export function isCurrent(existing, { source, now }) {
  const labels = existing?.template?.labels ?? {};
  return (
    labels.source === source &&
    now - Number(labels.built) * 1000 < REBUILD_AFTER_DAYS * DAY_MS &&
    Boolean(existing.latestReadyRevision) &&
    existing.latestReadyRevision === existing.latestCreatedRevision
  );
}

const commandsStarted = Date.now();

function runCommand(command, args, { input } = {}) {
  const { status, stdout, stderr, error } = spawnSync(command, args, {
    encoding: "utf8",
    input,
    maxBuffer: 64 * 1024 * 1024,
    // Never 0, which Node reads as no limit.
    timeout: Math.max(1, commandsStarted + COMMANDS_LIMIT_MS - Date.now()),
  });
  if (error) throw new Error(`${command} ${args[0]}: ${error.message}`);
  if (status !== 0) throw new Error(`${command} ${args[0]} exited ${status}: ${(stderr || stdout).trim().slice(-1500)}`);
  return stdout.trim();
}

/** Builds the image, proves it on the sample files with no network, and pushes it. Returns its digest reference. */
async function buildImage({ tag, token, run, clock }) {
  const base = /^FROM (\S+)/m.exec(readFileSync(`${SOURCE}/Dockerfile`, "utf8"))[1];
  for (const [index, wait] of PULL_WAITS_MS.entries()) {
    await clock.sleep(wait);
    try {
      run("docker", ["pull", "--quiet", base]);
      break;
    } catch (error) {
      if (index === PULL_WAITS_MS.length - 1) throw error;
    }
  }
  run("docker", ["build", "--tag", tag, SOURCE]);
  run("docker", [
    ...["run", "--rm", "--network", "none", "--memory", "1g", "--cpus", "1"],
    ...["--volume", `${process.cwd()}/${SOURCE}:/check:ro`, tag, "python3", "/check/check.py"],
  ]);
  const registry = tag.split("/")[0];
  run("docker", ["login", "--username", "oauth2accesstoken", "--password-stdin", registry], { input: token });
  try {
    run("docker", ["push", "--quiet", tag]);
  } finally {
    run("docker", ["logout", registry]);
  }
  const name = tag.slice(0, tag.lastIndexOf(":"));
  const digest = run("docker", ["inspect", "--format", "{{range .RepoDigests}}{{println .}}{{end}}", tag])
    .split("\n")
    .find((ref) => ref.startsWith(`${name}@sha256:`));
  if (!digest) throw new Error(`Pushed ${tag}, but docker reports no digest for it.`);
  return digest;
}

/** Lets the API call the converter, and nobody else: it replaces the whole policy, so nobody added by hand keeps a way in. */
async function admitOnlyTheApi({ name, callerAccount, token, fetchImpl }) {
  await readGoogleJson(
    await fetchWithRetry(
      `${RUN_API}/${name}:setIamPolicy`,
      authed(token, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          policy: { bindings: [{ role: "roles/run.invoker", members: [`serviceAccount:${callerAccount}`] }] },
        }),
      }),
      { fetchImpl, retryMethods: new Set(["POST"]) },
    ),
    "Letting only the API call the Office converter",
  );
}

/** Resolves to `{ url, outcome }`; `url` is null when there is no converter to use, {@link CONVERTER_UNCHANGED} when that isn't known. Never throws. */
export async function deployOfficeConverter({
  project,
  region,
  deployerAccount,
  provider,
  callerAccount,
  imageName,
  sha,
  env = process.env,
  fetchImpl = fetch,
  run = runCommand,
  clock = createClock(),
  logger = console,
  now = Date.now(),
}) {
  let existing;
  try {
    const token = await googleAccessToken({ provider, serviceAccount: deployerAccount, env, fetchImpl });
    const account = `${OFFICE_CONVERTER}@${project}.iam.gserviceaccount.com`;
    // The setup script lets the deployer run things as this account, which is
    // also what lets it read it. Before that, Google answers 403 or 404.
    const setUp = await fetchWithRetry(
      `https://iam.googleapis.com/v1/projects/${project}/serviceAccounts/${account}`,
      authed(token),
      { fetchImpl },
    );
    if (setUp.status === 403 || setUp.status === 404) {
      logger.log(`::notice::The Office converter isn't set up yet, so Office files have no preview. Run scripts/gcp/office-converter.sh once.`);
      return { url: null, outcome: "not-set-up" };
    }
    await readGoogleJson(setUp, `Reading ${account}`);

    const name = `projects/${project}/locations/${region}/services/${OFFICE_CONVERTER}`;
    existing = await getService({ name, token, fetchImpl });
    let source;
    try {
      source = run("git", ["rev-parse", "--verify", "--quiet", `${sha}:${SOURCE}`]);
    } catch {
      logger.log(`${sha} is from before the Office converter, so the one running stays.`);
      return { url: existing?.uri ?? null, outcome: "kept" };
    }
    const current = isCurrent(existing, { source, now });
    const builtAt = current ? Number(existing.template.labels.built) : Math.floor(now / 1000);
    const image = current
      ? existing.template.containers[0].image
      : await buildImage({ tag: `${imageName}:${source}-${builtAt}`, token, run, clock });
    await writeService({
      name,
      body: buildOfficeService({ image, account, source, builtAt }),
      token,
      what: "Deploying the Office converter",
      fetchImpl,
      clock,
      logger,
    });
    await admitOnlyTheApi({ name, callerAccount, token, fetchImpl });
    const written = await getService({ name, token, fetchImpl });
    logger.log(`✅ The Office converter runs ${image} (${shortName(written.latestReadyRevision)}).`);
    return { url: written.uri, outcome: current ? "kept" : "deployed" };
  } catch (error) {
    // Undefined: it failed before Google said whether there is one.
    const left = existing === null ? "Office files have no preview until this works." : "Any already running stays.";
    logger.log(`::error title=The Office converter was not updated::${error.message.replaceAll("\n", " ")} ${left}`);
    return { url: existing === undefined ? CONVERTER_UNCHANGED : (existing?.uri ?? null), outcome: "failed" };
  }
}

async function main() {
  const { url } = await deployOfficeConverter({
    project: requireEnv("GCP_PROJECT_ID"),
    region: requireEnv("GCP_REGION"),
    deployerAccount: requireEnv("CLOUD_RUN_DEPLOYER"),
    provider: requireEnv("CLOUD_RUN_PROVIDER"),
    callerAccount: requireEnv("CLOUD_RUN_RUNTIME"),
    // Beside the API's image, in the repository bootstrap.sh made.
    imageName: requireEnv("CLOUD_RUN_IMAGE").replace(/\/api$/, "/office-converter"),
    sha: requireEnv("DEPLOY_SHA"),
  });
  appendFileSync(requireEnv("GITHUB_OUTPUT"), `url=${url ?? ""}\n`);
}

if (isInvokedDirectly(import.meta.url)) {
  main().catch((error) => {
    console.error(`::error::${error.message}`);
    process.exit(1);
  });
}
