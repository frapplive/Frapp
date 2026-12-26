import { expect, test, type Page } from "@playwright/test";

import { dismissNewAppDialogs } from "./demo-sign-in";
import { DASHBOARD_ROUTES } from "./routes";
import { SIGNED_IN, openScreen, useDemoSession } from "./signed-in";

/**
 * The 375px floor, asserted rather than eyeballed.
 *
 * `spec/ui/web-dashboard/README.md`: "375px is the floor. Every dashboard route
 * MUST render without horizontal scroll down to 375px." Nothing enforced it.
 * The retired snapshot suite pinned every shot to 1440×960 and
 * `playwright.config.ts` sets no viewport, so the entire class of defect was
 * invisible to CI — seven routes had breached the floor by the time #1142 was
 * filed, and the shell had regressed without anyone noticing.
 *
 * This is deliberately NOT a screenshot test. It stores no baseline, so it
 * cannot go stale, cannot drift with a Chromium revision, and needs no
 * regeneration ritual when a page legitimately changes. It asserts one number.
 *
 * **It blocks**: it runs signed in, in the required `web-app-walk` job
 * (below). It was split out of the advisory `web-visual-regression` in #1152
 * so it could be required, and the snapshot suite it was split from has since been deleted:
 * baselines pinned to CI's Chromium build drifted with every bump, and an
 * advisory pixel gate nobody could act on cost more than it caught. This suite
 * survived that deletion because its failure mode is nothing like theirs — it
 * reads one integer and compares it to 375.
 *
 * With the snapshot suite gone, `test:floor` runs this whole directory rather
 * than a `--grep` slice of it, so a NEW spec added here joins the required job
 * by default instead of falling through into no job at all.
 *
 * On failure it names the widest element inside `<main>` and its classes,
 * because "scrollWidth is 426" on its own sends the next person back to the
 * DevTools session this test was supposed to replace.
 *
 * **Signed in, since the flip (#6460).** Every page past sign-in is now the
 * new Frapp, whose gate draws no page until the account's reads answer, so
 * the sessionless harness this ran on until then measured a blank window.
 * The floor runs instead on the signed-in stack of `web-app-walk`, a
 * required job (`scripts/ci/web-walk.sh app-walk`, `APP_WALK=1`),
 * against the demo chapter's populated pages, which the old harness never
 * reached; in `npm run test:floor` it skips. By hand, on the cloud
 * sandbox's stack with the demo seeded and the API and web app up, from
 * `apps/web`:
 *
 *   PLAYWRIGHT_BASE_URL=http://localhost:3000 FLOOR_SIGN_IN=1 \
 *     npx playwright test responsive-floor document-fit
 */

const FLOOR = 375;

test.describe("dashboard routes hold the 375px floor", () => {
  test.skip(
    !SIGNED_IN,
    "needs a signed-in chapter: APP_WALK=1 or FLOOR_SIGN_IN=1",
  );
  useDemoSession(test);

  test.beforeEach(async ({ page }) => {
    await page.setViewportSize({ width: FLOOR, height: 800 });
  });

  for (const route of DASHBOARD_ROUTES) {
    test(`${route} does not scroll horizontally at ${FLOOR}px`, async ({
      page,
    }) => {
      // Signed in, the route under test must be the one that drew, with the
      // shell's <main> on screen: a gate that sent the page elsewhere would
      // measure another page (`openScreen`).
      await openScreen(page, route);

      const measured = await page.evaluate((floor) => {
        const main = document.querySelector("main");
        // Deliberately NOT `main.clientWidth`. When the overflow is bad enough
        // `<main>` is itself stretched — it measured 523px on the Points page that #5950 removed — and
        // comparing children against that inflated number finds no offender at
        // all. The budget is what `<main>` is *supposed* to get: the floor, less
        // its own horizontal padding.
        const style = main ? getComputedStyle(main) : null;
        const budget =
          floor -
          (style
            ? parseFloat(style.paddingLeft) + parseFloat(style.paddingRight)
            : 0);

        // A scroll container's `scrollWidth` is its *content* width, so a wide
        // table inside `ui/table.tsx`'s `overflow-auto` wrapper measures huge
        // while contributing nothing to the document's overflow. Reporting it
        // would name an innocent element and advise "scroll it in its own
        // container" at something already doing exactly that.
        const clipped = (el: Element): boolean => {
          for (
            let node: Element | null = el;
            node && node !== main;
            node = node.parentElement
          ) {
            const overflowX = getComputedStyle(node).overflowX;
            if (
              overflowX === "auto" ||
              overflowX === "scroll" ||
              overflowX === "hidden"
            ) {
              return true;
            }
          }
          return false;
        };

        const widest = [...(main?.querySelectorAll("*") ?? [])]
          .filter((el) => el.scrollWidth > budget && !clipped(el))
          .sort((a, b) => b.scrollWidth - a.scrollWidth)[0];

        return {
          scrollWidth: document.documentElement.scrollWidth,
          budget,
          widest: widest
            ? {
                width: widest.scrollWidth,
                tag: widest.tagName.toLowerCase(),
                className: widest.getAttribute("class") ?? "",
              }
            : null,
        };
      }, FLOOR);

      expect(
        measured.scrollWidth,
        measured.widest
          ? `${route} overflows by ${measured.scrollWidth - FLOOR}px. The widest ` +
              `element inside <main> is <${measured.widest.tag}> at ` +
              `${measured.widest.width}px against a ${measured.budget}px budget: ` +
              `class="${measured.widest.className}". Give it a way to shrink — wrap it, ` +
              "stack it below `sm`, add `min-w-0`, or scroll it in its own container."
          : `${route} overflows by ${measured.scrollWidth - FLOOR}px, but every element ` +
              `inside <main> fits the ${measured.budget}px budget — so the cause is the ` +
              "shell, not the page. Check the header row, and that the content column " +
              "still carries `min-w-0`: a flex item without it cannot shrink below its " +
              "min-content width, which was six of the seven routes in #1142.",
      ).toBeLessThanOrEqual(FLOOR);
    });
  }
});

/**
 * A page header keeps its title at a phone's width (#6763).
 *
 * At 375 and 390 the new look's conversation header showed only "26
 * members" and its symbols, Recruitment's title measured 0px with its count
 * running under the Board menu, and the Directory's controls ran past the
 * right edge. `PaneHeader` now gives the title a floor and, below 472,
 * puts the panes' symbols and then the views behind one "..." while they
 * still crowd it.
 * This asserts what a person sees: the title is at least 64px wide (or
 * whole, when it is shorter), and no item in the header overlaps another or
 * runs past the header's edge.
 *
 * The new look sits behind a signed-in account previewing it, which the
 * sessionless harness above can't be, so this runs against the local demo:
 * start the stack, seed it (`scripts/demo/setup-demo.sh`), boot the API and
 * `next dev`, then from `apps/web`
 *
 *   PLAYWRIGHT_BASE_URL=http://localhost:3000 PANE_HEADER_SIGN_IN=1 \
 *     npx playwright test responsive-floor
 *
 * Deliberately NOT a screenshot: it compares rectangles.
 */
const PANE_HEADER_SIGN_IN = process.env.PANE_HEADER_SIGN_IN === "1";

const PHONE_WIDTHS = [375, 390] as const;

/** The least a title that doesn't fit is drawn at: about four letters. */
const TITLE_LEAST = 64;

/** Each page with a wide header, and how to reach it. */
const WIDE_HEADERS: ReadonlyArray<{
  name: string;
  open: (page: Page) => Promise<void>;
}> = [
  {
    name: "a channel's conversation",
    open: async (page) => {
      // Opened from the sidebar at desktop width, where it is a row, then
      // reloaded at the phone's width on the conversation's own address.
      await page.setViewportSize({ width: 1440, height: 900 });
      await page.goto("/chat");
      await page.waitForLoadState("networkidle");
      await dismissNewAppDialogs(page);
      await page
        .getByRole("navigation")
        .first()
        .getByRole("button", { name: /^general\b/ })
        .click();
      await expect(
        page.getByRole("heading", { level: 1, name: "# general" }),
      ).toBeVisible({ timeout: 15_000 });
    },
  },
  { name: "Recruitment", open: (page) => page.goto("/rush").then(() => {}) },
  {
    name: "the Directory",
    open: (page) => page.goto("/members").then(() => {}),
  },
];

test.describe("a page header keeps its title at a phone's width", () => {
  test.skip(
    !SIGNED_IN && !PANE_HEADER_SIGN_IN,
    "needs a signed-in chapter: APP_WALK=1, FLOOR_SIGN_IN=1 or PANE_HEADER_SIGN_IN=1",
  );
  useDemoSession(test);

  for (const width of PHONE_WIDTHS) {
    for (const { name, open } of WIDE_HEADERS) {
      test(`${name}'s header at ${width}px`, async ({ page }) => {
        await open(page);
        await page.setViewportSize({ width, height: 844 });
        await page.reload();
        await page.waitForLoadState("networkidle");
        // The empty frame has a header too: wait for the page's own.
        await expect(page.locator("[data-app-frame]")).toHaveCount(0, {
          timeout: 20_000,
        });
        await dismissNewAppDialogs(page);
        const header = page.locator("header:has(h1)").first();
        await expect(header).toBeVisible({ timeout: 15_000 });

        const measured = await header.evaluate((el) => {
          const box = el.getBoundingClientRect();
          const title = el.querySelector("h1");
          const titleBox = title?.getBoundingClientRect();
          // A title drawn for screen readers only (a page under another,
          // whose crumb stands in for it) is a pixel: its crumb is measured.
          const shown =
            title && titleBox && titleBox.width > 1
              ? title
              : el.querySelector<HTMLElement>("button[aria-hidden='true']");
          const shownBox = shown?.getBoundingClientRect();
          // A slot's box of no box (`display: contents`) puts its controls
          // in the row itself: they are measured, not it.
          const rowItems = (parent: Element): Element[] =>
            [...parent.children].flatMap((child) =>
              getComputedStyle(child).display === "contents"
                ? rowItems(child)
                : [child],
            );
          const items = rowItems(el)
            .map((child) => ({
              tag: child.tagName.toLowerCase(),
              label:
                child.getAttribute("aria-label") ??
                (child.textContent ?? "").trim().slice(0, 24),
              rect: child.getBoundingClientRect(),
            }))
            .filter(({ rect }) => rect.width > 1 && rect.height > 1);
          const overlaps: string[] = [];
          items.forEach((a, i) => {
            for (const b of items.slice(i + 1)) {
              const across =
                Math.min(a.rect.right, b.rect.right) -
                Math.max(a.rect.left, b.rect.left);
              const down =
                Math.min(a.rect.bottom, b.rect.bottom) -
                Math.max(a.rect.top, b.rect.top);
              if (across > 0.5 && down > 0.5) {
                overlaps.push(
                  `<${a.tag}> "${a.label}" and <${b.tag}> "${b.label}"`,
                );
              }
            }
          });
          const past = items
            .filter(
              ({ rect }) =>
                rect.left < box.left - 0.5 || rect.right > box.right + 0.5,
            )
            .map(({ tag, label }) => `<${tag}> "${label}"`);
          return {
            title: (shown?.textContent ?? "").trim(),
            titleWidth: shownBox?.width ?? 0,
            // The title's whole width, so a short one isn't held to the floor.
            titleWhole: shown?.scrollWidth ?? 0,
            overlaps,
            past,
          };
        });

        expect(
          measured.titleWidth,
          `the title "${measured.title}" is ${Math.round(measured.titleWidth)}px wide`,
        ).toBeGreaterThanOrEqual(
          Math.min(TITLE_LEAST, measured.titleWhole) - 0.5,
        );
        expect(measured.overlaps, "header items that overlap").toEqual([]);
        expect(measured.past, "header items past its edge").toEqual([]);
      });
    }
  }
});

/**
 * The Directory's own row of search, sort and Filter, under its header
 * (#8088). At 390 it ran past the pane and squeezed the search to a circle;
 * below a phone's width the search now keeps its own line and sort and
 * Filter go under it. This asserts that nothing in the row runs past the
 * pane's content edge and that the search keeps a usable width. Same
 * signed-in local demo as the header check above.
 */
const SEARCH_LEAST = 160;

test.describe("the Directory's search, sort and Filter fit at a phone's width", () => {
  test.skip(
    !SIGNED_IN && !PANE_HEADER_SIGN_IN,
    "needs a signed-in chapter: APP_WALK=1, FLOOR_SIGN_IN=1 or PANE_HEADER_SIGN_IN=1",
  );
  useDemoSession(test);

  for (const width of PHONE_WIDTHS) {
    test(`the Directory's tools at ${width}px`, async ({ page }) => {
      await page.setViewportSize({ width, height: 844 });
      await openScreen(page, "/members");
      await page.waitForLoadState("networkidle");
      await dismissNewAppDialogs(page);
      const tools = page.getByTestId("directory-tools");
      await expect(tools).toBeVisible({ timeout: 15_000 });

      const measured = await tools.evaluate((el) => {
        const box = el.getBoundingClientRect();
        const controls = [
          ...el.querySelectorAll<HTMLElement>("input, button"),
        ].filter((control) => {
          const rect = control.getBoundingClientRect();
          return rect.width > 1 && rect.height > 1;
        });
        const past = controls
          .filter((control) => {
            const rect = control.getBoundingClientRect();
            return rect.left < box.left - 0.5 || rect.right > box.right + 0.5;
          })
          .map(
            (control) =>
              control.getAttribute("aria-label") ??
              (control.textContent ?? "").trim().slice(0, 24),
          );
        const search = el.querySelector<HTMLElement>("[role='searchbox']");
        return {
          past,
          searchWidth: search?.getBoundingClientRect().width ?? 0,
        };
      });

      expect(measured.past, "controls past the pane's edge").toEqual([]);
      expect(
        measured.searchWidth,
        `the search field is ${Math.round(measured.searchWidth)}px wide`,
      ).toBeGreaterThanOrEqual(SEARCH_LEAST);
    });
  }
});

/**
 * A row keeps its name in a phone's window (#9000). At 375 a folder's date
 * left its name one letter, and the bell's panel ran off the right edge. The
 * floor above missed both: each was cut inside its own box.
 */
const NAME_LEAST = 90;

test.describe("rows keep their names at a phone's width", () => {
  test.skip(
    !SIGNED_IN,
    "needs a signed-in chapter: APP_WALK=1 or FLOOR_SIGN_IN=1",
  );
  useDemoSession(test);

  test.beforeEach(async ({ page }) => {
    await page.setViewportSize({ width: FLOOR, height: 800 });
  });

  for (const route of ["/documents", "/members"]) {
    test(`${route} at ${FLOOR}px`, async ({ page }) => {
      await openScreen(page, route);
      const titles = page
        .locator("main [role='listitem']")
        .locator("a[href], button.fr\\:truncate");
      await expect(titles.first()).toBeVisible({ timeout: 15_000 });
      const cut = await titles.evaluateAll(
        (rows, least) =>
          rows
            .filter((row) => row.getBoundingClientRect().width > 1)
            // A name that fits is whole, however short.
            .filter(
              (row) =>
                row.scrollWidth > row.clientWidth && row.clientWidth < least,
            )
            .map((row) => `"${row.textContent}" in ${row.clientWidth}px`),
        NAME_LEAST,
      );
      expect(cut, "names cut to a few letters").toEqual([]);
    });
  }

  test(`a file still says which term it is from at ${FLOOR}px`, async ({
    page,
  }) => {
    await openScreen(page, "/documents?view=backwork");
    const terms = page.locator("main").getByText(/(Spring|Fall) \d{4}/);
    await expect(terms.filter({ visible: true }).first()).toBeVisible({
      timeout: 15_000,
    });
  });

  test(`the bell's panel stays in the window at ${FLOOR}px`, async ({
    page,
  }) => {
    await openScreen(page, "/events");
    await page
      .getByRole("button", { name: /^Notifications/ })
      .first()
      .click();
    const readAll = page.getByRole("button", { name: "Mark all read" });
    await expect(readAll).toBeVisible();
    const box = await readAll.boundingBox();
    expect((box?.x ?? 0) + (box?.width ?? 0)).toBeLessThanOrEqual(FLOOR);
    // Its rows too: each ends in when it came.
    const days = page.getByRole("region", {
      name: /^(Today|Yesterday|Earlier)/,
    });
    await expect(days.first()).toBeVisible();
    const past = await days.evaluateAll(
      (sections) =>
        sections.filter((day) => day.scrollWidth > day.clientWidth).length,
    );
    expect(past, "days wider than the panel").toBe(0);
  });
});

/**
 * Settings at a phone's width shows its list or a page, never both (#8859):
 * the list kept its full width and left the page 56 pixels. Every page in
 * the list opens, fits the window and is left again by its arrow.
 */
test.describe("Settings opens every page at a phone's width", () => {
  test.skip(
    !SIGNED_IN,
    "needs a signed-in chapter: APP_WALK=1 or FLOOR_SIGN_IN=1",
  );
  useDemoSession(test);

  test(`each page opens and is left again at ${FLOOR}px`, async ({ page }) => {
    await page.setViewportSize({ width: FLOOR, height: 800 });
    await page.goto("/settings");
    const list = page.getByRole("navigation", { name: "Settings" });
    await expect(
      list.getByRole("heading", { name: /^Chapter settings/ }),
    ).toBeVisible({ timeout: 15_000 });
    const rows = list.getByRole("group").getByRole("button");
    const names = await rows.allTextContents();
    expect(names.length).toBeGreaterThan(15);
    const window = page.getByRole("dialog", { name: "Settings" });
    for (const [index, name] of names.entries()) {
      await rows.nth(index).click();
      const title = window.getByRole("heading", { level: 1 });
      await expect(title).toHaveText(name);
      await expect(list).toBeHidden();
      // Its own content, once it is in.
      await expect(
        window.getByRole("status", { name: /^Loading/ }),
      ).toHaveCount(0, {
        timeout: 15_000,
      });
      const wide = await window.evaluate((node) =>
        [node, ...node.querySelectorAll("section, h1")]
          .filter((each) => each.scrollWidth > each.clientWidth)
          .map((each) => `${each.tagName} ${each.scrollWidth}`),
      );
      expect.soft(wide, `${name} is wider than its window`).toEqual([]);
      await window.getByRole("button", { name: "Back to Settings" }).click();
      await expect(rows.nth(index)).toBeFocused();
    }
    // A link straight to a page opens it, and the arrow finds the list.
    await page.goto("/settings/chapter/members");
    await window.getByRole("button", { name: "Back to Settings" }).click();
    await expect(list).toBeVisible();
    await window.getByRole("button", { name: "Close settings" }).click();
    await expect(window).toHaveCount(0);
  });
});
