import { expect, test, type Locator, type Page } from "@playwright/test";
import { signInAsDemoPresident } from "./demo-sign-in";

/**
 * A picker's list takes the wheel, on a page and inside a dialog (#7685).
 *
 * A float (a picker's list, a menu) portals into the Window's one layer
 * host. Its layer used to sit below a dialog's scrim, so a picker opened
 * inside a dialog (Remind's time, a task dialog's date) drew dimmed under
 * the scrim, and every press and wheel over it went to the scrim, which
 * Radix's scroll lock cancels. `useFloatLayerClass` in
 * `frapp/ui/layer-host.tsx` now lifts a float opened inside a dialog above
 * it. jsdom has no layout and no wheel default action, so only a browser
 * can measure this; `ui/layer-host.spec.tsx` pins the class in CI.
 *
 * **Signed in, new Frapp on.** The new tree needs the account's preview
 * switch, so CI's sessionless harness skips this. Against the local demo
 * seed (`scripts/demo/setup-demo.sh`), with the demo president's switch on
 * (`new_frapp_preview.switched_on`), from `apps/web`:
 *
 *   PLAYWRIGHT_BASE_URL=http://localhost:3000 PICKER_SCROLL_SIGN_IN=1 \
 *     npx playwright test picker-scroll
 *
 * It fails on `main` before #7685's fix: inside a dialog the list's
 * `scrollTop` doesn't move, and the point under its middle is the scrim.
 */

const SIGN_IN = process.env.PICKER_SCROLL_SIGN_IN === "1";

/**
 * Agrees to the Terms where the new app asks (`demo-sign-in.ts` answers
 * today's prompt only), and closes what the shell opens on its own (the
 * preview notice, What's new).
 */
async function dismissDialogs(page: Page) {
  const agree = page.getByRole("button", { name: "Agree and continue" });
  if (await agree.isVisible().catch(() => false)) {
    await page.getByRole("checkbox").first().check();
    await agree.click();
    await agree.waitFor({ state: "detached" });
  }
  const gotIt = page.getByRole("button", { name: "Got it" });
  if (await gotIt.isVisible().catch(() => false)) await gotIt.click();
  for (let tries = 0; tries < 3; tries += 1) {
    if (!(await page.getByRole("dialog").count())) return;
    await page.keyboard.press("Escape");
  }
}

/**
 * Opens a page of the new app. The first visit after signing in sets the
 * preview cookie and is sent on to the app's home, so it asks again.
 */
async function open(page: Page, path: string) {
  for (let tries = 0; tries < 3; tries += 1) {
    await page.goto(path).catch(() => undefined);
    await page.waitForLoadState("networkidle");
    if (page.url().includes(path)) break;
  }
  await expect(page).toHaveURL(new RegExp(path.replace("?", "\\?")));
  await dismissDialogs(page);
}

/** Wheels over the middle of the open list and says what moved. */
async function wheelOver(page: Page, list: Locator) {
  const box = await list.boundingBox();
  if (!box) throw new Error("the list has no box");
  const middle = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
  const onTop = await list.evaluate(
    (node, point) => node.contains(document.elementFromPoint(point.x, point.y)),
    middle,
  );
  const before = await list.evaluate((node) => node.scrollTop);
  await page.mouse.move(middle.x, middle.y);
  await page.mouse.wheel(0, 300);
  await expect
    .poll(() => list.evaluate((node) => node.scrollTop))
    .not.toBe(before);
  return { onTop };
}

test.describe("a picker's list scrolls with the wheel", () => {
  test.skip(!SIGN_IN, "needs a signed-in chapter: PICKER_SCROLL_SIGN_IN=1");

  // A dev server compiles each route on its first visit.
  test.setTimeout(120_000);

  test.beforeEach(async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await signInAsDemoPresident(page);
  });

  test("New event's start time, in its pane", async ({ page }) => {
    await open(page, "/events?new=1");

    await page.getByRole("button", { name: /^Starts/ }).click();
    const { onTop } = await wheelOver(page, page.locator("[cmdk-list]"));
    expect(onTop).toBe(true);
  });

  test("a time inside a dialog opens over it", async ({ page }) => {
    await open(page, "/gallery");

    await page.getByRole("button", { name: "Remind me" }).click();
    const dialog = page.getByRole("dialog", { name: "Remind me" });
    await dialog.getByRole("button", { name: /^Time/ }).click();
    const { onTop } = await wheelOver(page, page.locator("[cmdk-list]"));
    expect(onTop).toBe(true);

    // The keyboard still works the list, and Escape closes it, not the dialog.
    await page.keyboard.press("ArrowDown");
    await page.keyboard.press("Escape");
    await expect(page.locator("[cmdk-list]")).toHaveCount(0);
    await expect(dialog).toBeVisible();
  });
});
