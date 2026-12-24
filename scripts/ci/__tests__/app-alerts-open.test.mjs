import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { appAlerts, main } from "../app-alerts-open.mjs";
import { DESKTOP_RELEASE_CONFIG, PRODUCTION_DESKTOP_CONFIG, PRODUCTION_LAKE_CONFIG, PRODUCTION_MOBILE_CONFIG } from "../mobile-release-alert.mjs";

import { makeFetchMock } from "./helpers.mjs";

const CONFIGS = [PRODUCTION_MOBILE_CONFIG, PRODUCTION_DESKTOP_CONFIG, PRODUCTION_LAKE_CONFIG];
const issue = (config, state) => ({ number: 1, title: config.alert.title, state });
const github = (issues, status = 200) => makeFetchMock([{ method: "GET", path: "/issues?state=all", status, body: issues }]).fetchImpl;
const ask = (issues, status) => appAlerts({ token: "t", repo: "o/r", fetchImpl: github(issues, status) });

test("`none` only when all of Deploy production's release alerts are closed or absent", async () => {
  assert.equal(await ask([]), "none");
  assert.equal(await ask(CONFIGS.map((config) => issue(config, "closed"))), "none");
  // Desktop release has an alert of its own, which these jobs never close.
  assert.equal(await ask([issue(DESKTOP_RELEASE_CONFIG, "open")]), "none");
  for (const config of CONFIGS) assert.equal(await ask([issue(config, "open")]), "open", config.name);
});

test("a read that fails counts as open", async () => {
  assert.equal(await ask({ message: "no" }, 403), "open");
});

test("hands the answer to the job as app_alerts=", async () => {
  const dir = mkdtempSync(join(tmpdir(), "app-alerts-"));
  try {
    const out = join(dir, "out");
    writeFileSync(out, "");
    const env = { GITHUB_TOKEN: "t", GITHUB_REPOSITORY: "o/r", GITHUB_OUTPUT: out };
    await main({ env, fetchImpl: github([]), log: () => {} });
    await main({ env, fetchImpl: github([issue(PRODUCTION_MOBILE_CONFIG, "open")]), log: () => {} });
    assert.equal(readFileSync(out, "utf8"), "app_alerts=none\napp_alerts=open\n");
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
