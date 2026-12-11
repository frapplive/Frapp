import { expect, test, type Locator, type Page } from "@playwright/test";
import { dismissNewAppDialogs, signInAsDemoPresident } from "./demo-sign-in";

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
 * With the layer fix taken out (and this file's gallery sample kept), the
 * dialog case fails on its first check: the point under the list's middle
 * is the dialog's scrim, not the list.
 */

const SIGN_IN = process.env.PICKER_SCROLL_SIGN_IN === "1";

function escapeRegExp(text: string) {
  return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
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
  await expect(page).toHaveURL(new RegExp(escapeRegExp(path)));
  await dismissNewAppDialogs(page);
}

/** Wheels over the middle of the open list: it is on top, and it moves. */
async function wheelOver(page: Page, list: Locator) {
  const box = await list.boundingBox();
  if (!box) throw new Error("the list has no box");
  const middle = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
  const onTop = await list.evaluate(
    (node, point) => node.contains(document.elementFromPoint(point.x, point.y)),
    middle,
  );
  // Under a dialog's scrim the wheel lands on the scrim, so say that first.
  expect(onTop, "the list is the top layer under the pointer").toBe(true);
  const before = await list.evaluate((node) => node.scrollTop);
  await page.mouse.move(middle.x, middle.y);
  await page.mouse.wheel(0, 300);
  await expect
    .poll(() => list.evaluate((node) => node.scrollTop))
    .not.toBe(before);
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
    await wheelOver(page, page.locator("[cmdk-list]"));
  });

  test("a time inside a dialog opens over it", async ({ page }) => {
    await open(page, "/gallery");

    await page.getByRole("button", { name: "Remind me" }).click();
    const dialog = page.getByRole("dialog", { name: "Remind me" });
    await dialog.getByRole("button", { name: /^Time/ }).click();
    await wheelOver(page, page.locator("[cmdk-list]"));

    // The keyboard still works the list, and Escape closes it, not the dialog.
    const highlighted = page.locator("[cmdk-item][data-selected=true]");
    const first = await highlighted.innerText();
    await page.keyboard.press("ArrowDown");
    await expect(highlighted).not.toHaveText(first);
    await page.keyboard.press("Escape");
    await expect(page.locator("[cmdk-list]")).toHaveCount(0);
    await expect(dialog).toBeVisible();
  });
});
