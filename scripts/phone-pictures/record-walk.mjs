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
 */
import { chromium } from "playwright";

import { LOCAL_DEMO_EMAIL, LOCAL_DEMO_PASSWORD } from "../demo/seed-demo.mjs";

const URL0 = process.env.PICTURES_WEB_URL ?? "http://localhost:3002";
const browser = await chromium.launch(
  process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {},
);
const page = await browser.newPage({
  viewport: { width: 402, height: 874 },
  isMobile: true,
  hasTouch: true,
});
const step = (what) => console.log(`[walk] ${what}`);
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
  if (new URL(page.url()).pathname === "/welcome-back") {
    step("welcome back");
    await page.getByText("Continue", { exact: true }).last().click();
  }
  if (await hasText("Not now")) await page.getByText("Not now", { exact: true }).click();

  step("channel");
  await page.waitForSelector('[data-testid="composer-field"]', { timeout: 60_000 });
  await page.waitForTimeout(3000);
  await page.getByTestId("composer-field").click();
  await page.getByTestId("composer-field").pressSequentially("Picking up the keys at 6", { delay: 20 });
  await page.waitForTimeout(3000);
  step("done");
} finally {
  await browser.close();
}
