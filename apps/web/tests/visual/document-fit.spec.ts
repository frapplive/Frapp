import { expect, test } from "@playwright/test";
import { DASHBOARD_ROUTES } from "./routes";
import { SIGNED_IN, openScreen, useDemoSession } from "./signed-in";

/**
 * Neither the document nor the shell scrolls on a dashboard route (#4000,
 * #3857).
 *
 * The shell is one viewport tall and each column scrolls inside it. When the
 * shell had no `position`, every `absolute` box in a long page (each `sr-only`
 * label, a Radix control's hidden input) took the initial containing block, so
 * the shell's overflow did not clip it. Those boxes sat at their unscrolled
 * place below the fold, the document grew past the viewport, and scrolling it
 * carried the whole shell up and left a black band below it. Positioning the
 * shell alone moved that overflow into the shell, which `overflow-hidden`
 * still let the skip link, focus or `scrollIntoView` scroll; hence the second
 * check, which tries to scroll the shell and expects it not to move.
 *
 * A short window is what makes it show: 420px puts more of each page below
 * the fold. Since the flip (#6460) the pages are the new Frapp's, measured
 * signed in on `web-app-walk`'s stack against the demo chapter's populated
 * pages (`signed-in.ts`; it skips in `web-responsive-floor`); the shell
 * whose scroll is tried is every box that holds the shell's `<main>`.
 *
 * Deliberately NOT a screenshot: it compares integers.
 */

const WIDTH = 1280;
const HEIGHT = 420;

test.describe("the document stays one window tall", () => {
  test.skip(!SIGNED_IN, "needs a signed-in chapter: APP_WALK=1 or FLOOR_SIGN_IN=1");
  useDemoSession(test);

  for (const route of DASHBOARD_ROUTES) {
    test(`${route}: the document and the shell stay one window tall`, async ({
      page,
    }) => {
      await page.setViewportSize({ width: WIDTH, height: HEIGHT });
      await openScreen(page, route);

      const measured = await page.locator("main").evaluate((main) => {
        // Every scroll a page can cause on its ancestors at once: the last
        // box in the page centred into view, then a direct write to each box
        // that holds the shell.
        const all = main.querySelectorAll("*");
        all[all.length - 1]?.scrollIntoView({ block: "center" });
        const holders: Element[] = [];
        for (let el = main.parentElement; el && el !== document.body; el = el.parentElement) {
          holders.push(el);
        }
        for (const el of holders) el.scrollTop = 10_000;
        window.scrollTo(0, 10_000);
        const moved = holders.find((el) => el.scrollTop > 0);
        return {
          documentHeight: document.scrollingElement?.scrollHeight ?? 0,
          windowScroll: window.scrollY,
          moved: moved
            ? `<${moved.tagName.toLowerCase()} class="${moved.getAttribute("class") ?? ""}"> by ${moved.scrollTop}px`
            : null,
        };
      });
      expect(
        measured.documentHeight,
        `${route}: the document is ${measured.documentHeight}px tall in a ` +
          `${HEIGHT}px window, so it scrolls and carries the shell up. Look for ` +
          "a box positioned outside the window's containing block (#4000).",
      ).toBeLessThanOrEqual(HEIGHT);
      expect(measured.windowScroll, `${route}: the window scrolled`).toBe(0);
      expect(
        measured.moved,
        `${route}: a box that holds the shell scrolled, which slides the ` +
          "sidebar and the page up past the window",
      ).toBeNull();
    });
  }
});
