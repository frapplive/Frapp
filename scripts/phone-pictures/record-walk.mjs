#!/usr/bin/env node
/**
 * Walks the phone app's web build through the same steps as the picture
 * check's iPhone walk (apps/mobile/pictures/flow.yaml), so record-proxy.mjs
 * records every answer that walk will ask for (#8381). Change the two
 * together: a step only in flow.yaml asks for something nobody recorded,
 * and the check fails naming it.
 *
 * Run by record.sh, which builds the web app against the recording proxy.
 *
 *   PICTURES_WEB_URL (default http://localhost:3002)
 *   PICTURES_ANON_KEY  the local stack's anon key (record.sh passes it)
 */
import { readFileSync } from "node:fs";

import { chromium } from "playwright";

import { LOCAL_DEMO_EMAIL, LOCAL_DEMO_PASSWORD, TEMPLATE_NAMESPACE, demoIds } from "../demo/seed-demo.mjs";

const URL0 = process.env.PICTURES_WEB_URL ?? "http://localhost:3002";
/** record-proxy.mjs's API port: what is asked here is recorded. */
const API = process.env.PICTURES_API_URL ?? "http://localhost:3101";
const SUPABASE = process.env.PICTURES_SUPABASE_URL ?? "http://127.0.0.1:54421";
const ANON_KEY = process.env.PICTURES_ANON_KEY ?? "";

/**
 * What only the phone build asks for, so the web walk never does: asked
 * here directly, with the walk's own sign-in, after the walk.
 *   /v1/settings: notification settings, read where a phone can push.
 *   /v1/bootstrap with every section: see everySectionBootstrap.
 */
const PHONE_ONLY_GETS = ["/v1/settings", everySectionBootstrap()];
/**
 * The app asks /v1/bootstrap for whichever sections it has no fresh copy of,
 * and that set changes from walk to walk (a slow tick on the iPhone asked for
 * permissions, events, geofences and documents_any, which this walk never
 * did, and the channel drew without its block list or roster). So one read
 * asks for every section the API knows; the replay answers any mix from it.
 * The names are read from the API's own list so a new section is recorded
 * the next time anyone records.
 */
function everySectionBootstrap() {
  const source = readFileSync(
    new URL("../../apps/api/src/application/services/bootstrap.service.ts", import.meta.url),
    "utf8",
  );
  const list = /export const BOOTSTRAP_SECTION_NAMES = \[([^\]]+)\]/.exec(source);
  if (!list) throw new Error("BOOTSTRAP_SECTION_NAMES not found in bootstrap.service.ts");
  const names = [...list[1].matchAll(/'([a-z_]+)'/g)].map((m) => m[1]);
  return `/v1/bootstrap?include=${encodeURIComponent(names.join(","))}`;
}
const DEMO_CHAPTER_ID = demoIds(TEMPLATE_NAMESPACE).chapterId;
const browser = await chromium.launch(
  process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {},
);
const page = await browser.newPage({
  viewport: { width: 402, height: 874 },
  isMobile: true,
  hasTouch: true,
  // The sign-in is recorded as the iPhone's own: the app names the device a
  // member signed in on ("Signed in on this iPhone").
  userAgent:
    "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1",
});
const step = (what) => console.log(`[walk] ${what}`);

/**
 * Reads still in flight to the API or Supabase. Each step waits for them to
 * finish, so the recording holds every answer a screen asks for, not only
 * the ones that happened to come back before the walk moved on.
 */
const inFlight = new Set();
const ours = (request) => request.url().startsWith(API) || request.url().startsWith(SUPABASE);
page.on("request", (r) => ours(r) && inFlight.add(r));
page.on("requestfinished", (r) => inFlight.delete(r));
page.on("requestfailed", (r) => inFlight.delete(r));
async function settle(quietMs = 2000, timeout = 60_000) {
  const end = Date.now() + timeout;
  let quietSince = Date.now();
  while (Date.now() < end) {
    if (inFlight.size) quietSince = Date.now();
    else if (Date.now() - quietSince >= quietMs) return;
    await page.waitForTimeout(100);
  }
  throw new Error(`reads still open after ${timeout} ms: ${[...inFlight].map((r) => r.url()).join(", ")}`);
}
const hasText = (text) => page.evaluate((t) => document.body.innerText.includes(t), text);
const waitForText = (text, timeout = 60_000) =>
  page.waitForFunction((t) => document.body.innerText.includes(t), text, { timeout });

try {
  await page.goto(`${URL0}/sign-in`, { waitUntil: "domcontentloaded", timeout: 120_000 });
  await waitForText("Have a password?", 120_000);
  step("sign in");
  await page.getByText("Have a password?", { exact: true }).first().click();
  await page.waitForSelector('input[type="password"]');
  await page.locator('input[type="email"], input[inputmode="email"]').first().fill(LOCAL_DEMO_EMAIL);
  await page.locator('input[type="password"]').first().fill(LOCAL_DEMO_PASSWORD);
  await page.getByText("Sign in", { exact: true }).last().click();

  await page.waitForFunction(
    () => location.pathname === "/welcome-back" || Boolean(document.querySelector('[data-testid="composer-field"]')),
    null,
    { timeout: 60_000 },
  );
  await settle();
  if (new URL(page.url()).pathname === "/welcome-back") {
    step("welcome back");
    await page.getByText("Continue", { exact: true }).last().click();
  }
  await settle();
  if (await hasText("Not now")) await page.getByText("Not now", { exact: true }).click();

  step("channel");
  await page.waitForSelector('[data-testid="composer-field"]', { timeout: 60_000 });
  await settle();
  await page.getByTestId("composer-field").click();
  await page.getByTestId("composer-field").pressSequentially("Picking up the keys at 6", { delay: 20 });
  await settle();
  step("@ list");
  await page.getByTestId("composer-field").fill("");
  await page.getByTestId("composer-field").pressSequentially("@", { delay: 20 });
  await settle();
  step("@ list, a two-word name and return");
  await page.getByTestId("composer-field").fill("");
  await page.getByTestId("composer-field").pressSequentially("@new members", { delay: 20 });
  await settle();
  await page.getByTestId("composer-field").press("Enter");
  await settle();
  step("@ list, a name tapped");
  await page.getByTestId("composer-field").fill("");
  await page.getByTestId("composer-field").pressSequentially("@new mem", { delay: 20 });
  await settle();
  await page.getByText("New members", { exact: true }).first().click();
  await settle();
  await page.getByTestId("composer-field").fill("");
  // The plus menu reads nothing, and on the web it waits for a keyboard
  // that never goes down, so the walk leaves it to the iPhone.
  step("chat tab");
  await page.getByLabel(/^Back/).first().click();
  await settle();
  // Back into the channel for the composer's sends and photos. Those are
  // answered by the replay server itself (composer-sends.mjs), so the walk
  // records only the channel opening again.
  step("channel again");
  await page.getByText("general", { exact: true }).first().click();
  await page.getByTestId("composer-field").waitFor({ timeout: 30_000 });
  await settle();
  // A sign-in of its own, through the proxy like the app's.
  const signIn = await fetch(`${SUPABASE}/auth/v1/token?grant_type=password`, {
    method: "POST",
    headers: { apikey: ANON_KEY, "content-type": "application/json" },
    body: JSON.stringify({ email: LOCAL_DEMO_EMAIL, password: LOCAL_DEMO_PASSWORD }),
  });
  const auth = await signIn.json();
  if (!auth.access_token) throw new Error(`sign-in for the phone-only answers failed: ${signIn.status}`);
  for (const route of PHONE_ONLY_GETS) {
    const res = await fetch(`${API}${route}`, {
      headers: { authorization: `Bearer ${auth.access_token}`, "x-chapter-id": DEMO_CHAPTER_ID },
    });
    step(`${route}: ${res.status}`);
  }
  step("done");
} catch (error) {
  // Where the walk stood, to see why without walking it again by hand.
  const shot = process.env.RECORD_FAILED_SHOT ?? "/tmp/record-walk-failed.png";
  await page.screenshot({ path: shot }).catch(() => {});
  console.error(`[walk] stopped at ${page.url()}; picture: ${shot}`);
  throw error;
} finally {
  await browser.close();
}
