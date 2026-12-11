#!/usr/bin/env node
// The ring proof's cookie check (#7638, for #7340), run by `.github/workflows/ring-proof.yml`
// on the real hosts. Deleted with that workflow once the proof's evidence is posted.
//
// The beta ring's web app is planned at `beta.app.frapp.live` beside `app.frapp.live`, sharing one
// sign-in through a session cookie set with `Domain=app.frapp.live`. This sets such a cookie from
// a page on `app.frapp.live`, then asks Chromium which hosts it would send it to, and records the
// `Cookie` header each host's request actually carried. It passes when the beta host gets it and
// the staging, landing and API hosts do not.
//
// Usage: node scripts/ci/ring-proof-cookies.mjs (prints a Markdown table; exits 1 on a wrong send).

import { chromium } from "playwright";

const NAME = "frapp_ring_proof";
const SET_ON = "https://app.frapp.live/";
export const HOSTS = [
  { url: "https://beta.app.frapp.live/", want: true },
  { url: "https://app.frapp.live/", want: true },
  { url: "https://app.staging.frapp.live/", want: false },
  { url: "https://frapp.live/", want: false },
  { url: "https://api.frapp.live/", want: false },
];

async function main() {
  const browser = await chromium.launch();
  const rows = [];
  let wrong = 0;
  try {
    const context = await browser.newContext();
    const page = await context.newPage();
    await page.goto(SET_ON, { waitUntil: "domcontentloaded" });
    await page.evaluate(
      (name) => {
        document.cookie = `${name}=1; Domain=app.frapp.live; Path=/; Secure; SameSite=Lax; Max-Age=600`;
      },
      NAME,
    );
    for (const { url, want } of HOSTS) {
      const jar = (await context.cookies(url)).some((c) => c.name === NAME);
      let sent = "n/a";
      let reached = "yes";
      try {
        const response = await page.goto(url, { waitUntil: "domcontentloaded", timeout: 20000 });
        const header = (await response?.request().allHeaders())?.cookie ?? "";
        sent = header.split(/;\s*/).some((c) => c.startsWith(`${NAME}=`)) ? "yes" : "no";
      } catch (error) {
        reached = `no (${String(error.message).split("\n")[0]})`;
      }
      const ok = jar === want && (sent === "n/a" || (sent === "yes") === want);
      if (!ok) wrong++;
      rows.push(`| ${url} | ${want ? "yes" : "no"} | ${jar ? "yes" : "no"} | ${sent} | ${reached} | ${ok ? "PASS" : "FAIL"} |`);
    }
    // Leave nothing behind on the production host.
    await page.goto(SET_ON, { waitUntil: "domcontentloaded" }).catch(() => {});
    await page
      .evaluate((name) => {
        document.cookie = `${name}=; Domain=app.frapp.live; Path=/; Secure; Max-Age=0`;
      }, NAME)
      .catch(() => {});
  } finally {
    await browser.close();
  }
  console.log(`Cookie \`${NAME}\` set on ${SET_ON} with \`Domain=app.frapp.live\`:\n`);
  console.log("| Host | Should get it | Chromium's jar sends it | Request carried it | Host reached | Result |");
  console.log("|---|---|---|---|---|---|");
  for (const row of rows) console.log(row);
  if (wrong) process.exitCode = 1;
}

await main();
