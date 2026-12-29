import { expect, test, type Page } from "@playwright/test";

/**
 * The site's geometry, asserted rather than eyeballed (#6138, #8871).
 *
 * These checks read numbers off a production build, so they never go stale
 * the way a pixel baseline does, and store nothing
 * (`.claude/skills/testing/SKILL.md`: no snapshot baselines in this repo).
 *
 *  1. No route opens a horizontal scrollbar at any width from a small phone to
 *     a desktop monitor. The rooms and scenes hold pieces placed by hand, so
 *     one that escapes shows up here first.
 *  2. The fold carries the offer and the action: the headline and the main
 *     button of every page in Home's look sit wholly inside the first screen
 *     at 1440x900 and 390x844. The Compare pages open on no button, so there
 *     it's the way to the other one.
 *  3. A page drawn as two compositions shows one of them on each side of 1024.
 *     Both render in the markup, so a broken media query would show both, or
 *     neither.
 *  4. Under reduced motion every room is already lit and everything in it
 *     shown, with nothing waiting on a scroll.
 *  5. The menu, the questions and the way to start a chapter work from the
 *     keyboard and carry what was typed to the web app.
 *  6. At the end of a page the nav steps aside, so it never sits over the
 *     sign, the form or the footer, and it returns on the way up. The menu
 *     closes when something beside it is pressed.
 *  7. The logo works every time it is pressed, not only the first, and arrives
 *     at once.
 *  8. The number of people on Pricing moves from the keyboard and by touch, and
 *     so do the ticks on Councils that say what the school sees.
 *  9. On Chat's phone the message box is one row until the reply is typed.
 * 10. What a scene on a feature page plays by itself (the poll, the movie
 *     screen, the draft, posting an answer and the rest) can be stepped through
 *     from the keyboard, back to its start, and so can what is there to pick,
 *     the upvotes on Chapters and the switch between the Compare pages.
 * 11. What moves once waits until it's on screen, and pressing something moves
 *     nothing else.
 * 12. On a phone the stylesheet blurs nothing big, moves nothing big without end
 *     and fades in nothing bigger than half the screen, from the top of a page to
 *     its bottom. WebKit draws that again for every frame, and holds whatever lies
 *     over it apart, until the page goes black under a thumb that scrolls (#9224).
 *     The houses on Chapters are drawn by a script, and `live-house.spec.tsx` has
 *     them stand still then.
 */

const ROUTES = [
  "/",
  "/chat",
  "/events",
  "/tasks",
  "/minutes",
  "/documents",
  "/ask",
  "/pricing",
  "/councils",
  "/chapters",
  "/apps",
  "/about",
  "/compare/groupme",
  "/compare/discord",
  "/changelog",
  "/terms",
  "/privacy",
  "/ferpa",
  "/support",
  "/no-such-page",
];

const WIDTHS = [320, 390, 768, 899, 900, 1023, 1024, 1280, 1440, 1920];

async function overflowX(page: Page): Promise<number> {
  // `clientWidth`, not `innerWidth`: the latter counts a classic scrollbar,
  // which would hide an overflow up to the scrollbar's width.
  return page.evaluate(
    () =>
      document.documentElement.scrollWidth -
      document.documentElement.clientWidth,
  );
}

async function open(page: Page, route: string, width: number, height: number) {
  await page.setViewportSize({ width, height });
  await page.goto(route, { waitUntil: "load" });
}

test.describe("no horizontal scroll", () => {
  for (const route of ROUTES) {
    test(`${route} fits every width`, async ({ page }) => {
      for (const width of WIDTHS) {
        await open(page, route, width, 900);
        expect(
          await overflowX(page),
          `${route} at ${width}px scrolls sideways`,
        ).toBeLessThanOrEqual(0);
      }
    });
  }
});

test.describe("an iPhone keeps up with a scroll", () => {
  // The nav's glass, a bonfire's flame and a dot that pulses are under this.
  const BIG = 200 * 200;
  // Something that fades or moves in once may be bigger, up to this: a bus, an open drawer.
  const HALF_A_SCREEN = (390 * 844) / 2;
  for (const route of ROUTES) {
    test(`${route} has nothing big to draw over and over`, async ({ page }) => {
      await open(page, route, 390, 844);
      const heavy = await page.evaluate(
        async ([big, half]) => {
          const size = (el: Element, pseudo?: string | null) => {
            const { width, height } = pseudo
              ? getComputedStyle(el, pseudo)
              : el.getBoundingClientRect();
            return parseFloat(`${width}`) * parseFloat(`${height}`);
          };
          const named = (el: Element) =>
            `${el.tagName.toLowerCase()}.${el.getAttribute("class")}`;
          const blurred = [...document.querySelectorAll("*")].flatMap((el) => {
            const { filter, backdropFilter, willChange } = getComputedStyle(el);
            const why = [
              filter.includes("blur(") && "a blur",
              backdropFilter.includes("blur(") && "a blur of what is behind it",
              willChange !== "auto" && "will-change",
            ].filter(Boolean);
            return why.length && size(el) > big
              ? [`${named(el)} has ${why.join(" and ")}`]
              : [];
          });
          const moving = new Set<string>();
          // A drawing comes up when it is ready, which can be before or after the scroll gets there.
          for (const el of document.querySelectorAll(
            "canvas, :has(> canvas)",
          )) {
            const { transitionDuration } = getComputedStyle(el);
            const fades = transitionDuration
              .split(",")
              .some((time) => parseFloat(time) > 0);
            if (fades && size(el) > half)
              moving.add(`${named(el)} fades or moves in as you reach it`);
          }
          // Much of what moves only starts once it is on screen.
          const end = document.documentElement.scrollHeight;
          for (let y = 0; y < end; y += window.innerHeight / 2) {
            window.scrollTo(0, y);
            await new Promise(requestAnimationFrame);
            await new Promise(requestAnimationFrame);
            for (const { effect } of document.getAnimations()) {
              if (!(effect instanceof KeyframeEffect) || !effect.target)
                continue;
              const { target, pseudoElement } = effect;
              const across = size(target, pseudoElement);
              const what = `${named(target)}${pseudoElement ?? ""}`;
              if (effect.getTiming().iterations === Infinity) {
                if (across > big) moving.add(`${what} never stops moving`);
              } else if (across > half)
                moving.add(`${what} fades or moves in as you reach it`);
            }
          }
          return [...blurred, ...moving];
        },
        [BIG, HALF_A_SCREEN] as const,
      );
      expect(
        heavy,
        "Draw it as a gradient, or let it stand still: see .field in app/site.css and .room in components/building/room.module.css",
      ).toEqual([]);
    });
  }
});

test.describe("the fold", () => {
  for (const [route, link, width, height] of [
    ["/", "Set up your chapter", 1440, 900],
    ["/", "Set up your chapter", 390, 844],
    ["/pricing", "Set up your chapter", 1440, 900],
    ["/pricing", "Set up your chapter", 390, 844],
    ["/councils", "Start a council", 1440, 900],
    ["/councils", "Start a council", 390, 844],
    ["/chat", "Set up your chapter", 1440, 900],
    ["/chat", "Set up your chapter", 390, 844],
    ["/events", "Set up your chapter", 1440, 900],
    ["/events", "Set up your chapter", 390, 844],
    ["/tasks", "Set up your chapter", 1440, 900],
    ["/tasks", "Set up your chapter", 390, 844],
    ["/minutes", "Set up your chapter", 1440, 900],
    ["/minutes", "Set up your chapter", 390, 844],
    ["/documents", "Set up your chapter", 1440, 900],
    ["/documents", "Set up your chapter", 390, 844],
    ["/ask", "Set up your chapter", 1440, 900],
    ["/ask", "Set up your chapter", 390, 844],
    ["/chapters", "Set up your chapter", 1440, 900],
    ["/chapters", "Set up your chapter", 390, 844],
    ["/about", "Set up your chapter", 1440, 900],
    ["/about", "Set up your chapter", 390, 844],
    ["/compare/groupme", "Discord", 1440, 900],
    ["/compare/groupme", "Discord", 390, 844],
    ["/compare/discord", "GroupMe", 1440, 900],
    ["/compare/discord", "GroupMe", 390, 844],
  ] as const) {
    test(`${route}'s headline and "${link}" are inside the first screen at ${width}`, async ({
      page,
    }) => {
      await open(page, route, width, height);
      for (const locator of [
        page.getByRole("heading", { level: 1 }),
        page.locator("main").getByRole("link", { name: link }).first(),
      ]) {
        const box = await locator.boundingBox();
        expect(box, "not rendered").not.toBeNull();
        expect(box!.y).toBeGreaterThanOrEqual(0);
        expect(box!.y + box!.height).toBeLessThanOrEqual(height);
      }
    });
  }
});

test("one composition at a time on each side of 1024", async ({ page }) => {
  for (const [width, wide] of [
    [1023, false],
    [1024, true],
  ] as const) {
    await open(page, "/apps", width, 900);
    await expect(page.locator("main .only-wide").first()).toBeVisible({
      visible: wide,
    });
    await expect(page.locator("main .only-narrow").first()).toBeVisible({
      visible: !wide,
    });
  }
});

test("reduced motion lights every room without a scroll", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  for (const [route, rooms] of [
    ["/pricing", 3],
    ["/councils", 3],
    ["/chapters", 3],
    ["/chat", 4],
    ["/events", 5],
    ["/minutes", 5],
    ["/about", 4],
    // Four rooms, and the couch.
    ["/compare/groupme", 5],
    ["/compare/discord", 5],
  ] as const) {
    await open(page, route, 1440, 900);
    await expect(page.locator("main [data-lit]")).toHaveCount(rooms);
  }
  // What plays by itself is at its end, so nothing is left out.
  for (const [route, ends] of [
    ["/tasks", { "Send it back": 1, "Start over": 1 }],
    ["/documents", { "Start over": 1 }],
    ["/ask", { "Start over": 2 }],
  ] as const) {
    await open(page, route, 1440, 900);
    await expect(page.locator("main section[data-lit]")).toHaveCount(5);
    for (const [name, count] of Object.entries(ends))
      await expect(page.getByRole("button", { name, exact: true })).toHaveCount(
        count,
      );
  }
  await expect(page.locator("main [data-open]").first()).toBeVisible();
  await open(page, "/", 1440, 900);
  const rooms = page.locator("main [data-room]");
  await expect(rooms).toHaveCount(6);
  await expect(page.locator("main [data-room]:not([data-lit])")).toHaveCount(0);
  // Read once each room is lit: nothing is still on its way in.
  const moving = await page.evaluate(
    () =>
      document.getAnimations().filter((a) => a.playState === "running").length,
  );
  expect(moving).toBe(0);
});

for (const [width, height] of [
  [1440, 900],
  [390, 844],
] as const) {
  test(`the couch on Compare waits until it's on screen at ${width}`, async ({
    page,
  }) => {
    await open(page, "/compare/groupme", width, height);
    const tips = () =>
      page.evaluate(
        () =>
          document
            .getAnimations()
            .filter((a) => (a as CSSAnimation).animationName?.endsWith("tip"))
            .length,
      );
    const start = page
      .locator("main")
      .getByRole("link", { name: "Set up your chapter" });
    // Somebody reading the heading, with the couch still under the screen.
    await start.evaluate((el) =>
      window.scrollBy(0, el.getBoundingClientRect().bottom - innerHeight + 8),
    );
    await expect(
      page.locator("section[data-lit]", {
        has: page.getByRole("link", { name: "Set up your chapter" }),
      }),
    ).toHaveCount(1);
    expect(await tips()).toBe(0);
    await start.evaluate((el) =>
      window.scrollBy(0, el.getBoundingClientRect().top - 120),
    );
    await expect.poll(tips).toBeGreaterThan(0);
  });
}

for (const [route, width, height] of [
  ["/", 1440, 700],
  ["/", 390, 664],
  ["/pricing", 390, 664],
  ["/councils", 1440, 700],
  ["/councils", 390, 664],
  ["/chapters", 1440, 700],
  ["/chapters", 390, 664],
  ["/about", 1440, 700],
  ["/compare/groupme", 390, 664],
  // A page that ends on the footer alone.
  ["/support", 390, 664],
] as const) {
  test(`the nav steps aside at the end of ${route} at ${width}`, async ({
    page,
  }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await open(page, route, width, height);
    const nav = page.getByRole("navigation", { name: "Site" });
    await expect(nav).toBeVisible();
    await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
    await expect(nav).toBeHidden();
    await page.evaluate(() => window.scrollTo(0, 300));
    await expect(nav).toBeVisible();
  });
}

test("the nav comes back after a form with more of the page under it", async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await open(page, "/chapters", 1440, 700);
  const nav = page.getByRole("navigation", { name: "Site" });
  await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
  await expect(nav).toBeHidden();
  await page
    .getByRole("heading", { name: "Bring in another chapter" })
    .evaluate((el) => el.scrollIntoView());
  await expect(nav).toBeVisible();
});

test("the sign is clear of the nav while its name is typed", async ({
  page,
}) => {
  // About what an iPhone shows above its keyboard.
  await open(page, "/", 390, 411);
  const sign = page.locator("[data-nav-end]").first();
  await expect(sign).toContainText("Your chapter");
  await sign.evaluate((el) =>
    window.scrollBy(0, el.getBoundingClientRect().top - 40),
  );
  await expect(page.getByRole("navigation", { name: "Site" })).toBeHidden();
});

test("a press beside the open menu closes it", async ({ page }) => {
  await open(page, "/", 390, 844);
  const menu = page
    .getByRole("navigation", { name: "Site" })
    .locator("details")
    .filter({ hasText: "Menu" });
  await menu.locator("summary").click();
  await expect(menu).toHaveAttribute("open", "");
  // The press alone, because iPhone Safari may never send the click.
  await page.locator("h1").dispatchEvent("pointerdown");
  await expect(menu).not.toHaveAttribute("open", "");
});

test("a press on the page you're on goes to the top", async ({ page }) => {
  await open(page, "/pricing", 1440, 900);
  await page.getByRole("contentinfo").scrollIntoViewIfNeeded();
  await page
    .getByRole("contentinfo")
    .getByRole("link", { name: "Pricing" })
    .click();
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(0);
});

test("the logo works every time, and arrives at once", async ({ page }) => {
  await open(page, "/", 1440, 900);
  const logo = page
    .getByRole("navigation", { name: "Site" })
    .getByRole("link", { name: "Frapp", exact: true });
  for (const from of [3000, 900]) {
    await page.evaluate((y) => window.scrollTo(0, y), from);
    await logo.click();
    // One frame: a scroll back through every room is hard to look at.
    await page.evaluate(() => new Promise(requestAnimationFrame));
    expect(await page.evaluate(() => window.scrollY)).toBe(0);
  }
});

for (const [name, heading] of [
  ["Pricing", "The first 25 chapters are free until"],
  ["Councils", "Run recruitment from one list"],
] as const) {
  test(`${name} in the nav opens its page`, async ({ page }) => {
    await open(page, "/", 1440, 900);
    await page
      .getByRole("navigation", { name: "Site" })
      .getByRole("link", { name })
      .click();
    await expect(page).toHaveURL(new RegExp(`/${name.toLowerCase()}$`));
    await expect(page.getByRole("heading", { level: 1 })).toContainText(
      heading,
    );
  });
}

test("Chat's message box is one row until the reply is typed", async ({
  page,
}) => {
  await open(page, "/chat", 390, 844);
  const empty = page.getByText("Message # general");
  await empty.scrollIntoViewIfNeeded();
  const box = empty.locator("..");
  const rowHeight = (await box.boundingBox())!.height;
  const reply = page.getByText("yeah how many");
  await expect(reply).toBeVisible({ timeout: 15_000 });
  await expect(empty).toHaveCount(0);
  await expect
    .poll(async () => (await reply.locator("..").boundingBox())!.height)
    .toBeGreaterThan(rowHeight * 1.5);
});

test.describe("with a finger", () => {
  test.use({ hasTouch: true });

  test("a tap picks the number of people, and scrolling past it doesn't", async ({
    page,
  }) => {
    await open(page, "/pricing", 390, 844);
    const people = page.getByRole("slider", { name: "People in your chapter" });
    await people.evaluate((el) => el.scrollIntoView({ block: "center" }));
    const box = (await people.boundingBox())!;
    const y = box.y + box.height / 2;
    await page.touchscreen.tap(box.x + box.width - 14, y);
    await expect(people).toHaveValue("200");
    await expect(people).toHaveAttribute(
      "aria-valuetext",
      "200 people, 20¢ a person a month",
    );

    // Touches one at a time: Chromium's own scroll gesture moves no page here.
    const scrolled = () => page.evaluate(() => window.scrollY);
    const before = await scrolled();
    const cdp = await page.context().newCDPSession(page);
    const touch = (type: "touchStart" | "touchMove" | "touchEnd", up = 0) =>
      cdp.send("Input.dispatchTouchEvent", {
        type,
        touchPoints: type === "touchEnd" ? [] : [{ x: box.x + 14, y: y - up }],
      });
    await touch("touchStart");
    for (let up = 20; up <= 200; up += 20) await touch("touchMove", up);
    await touch("touchEnd");
    await expect.poll(scrolled).toBeGreaterThan(before + 100);
    await expect(people).toHaveValue("200");
  });
});

test.describe("from the keyboard", () => {
  for (const [width, menu] of [
    [1440, "Features"],
    [390, "Menu"],
  ] as const) {
    test(`${menu} opens with Enter and closes with Escape at ${width}`, async ({
      page,
    }) => {
      await open(page, "/", width, 900);
      const nav = page.getByRole("navigation", { name: "Site" });
      const summary = nav.locator("summary").filter({ hasText: menu });
      const meetings = nav
        .locator("details[open]")
        .getByRole("link", { name: "Meetings" });
      await summary.focus();
      await page.keyboard.press("Enter");
      await expect(meetings).toBeVisible();
      // The menu opens without the page's script, and Escape needs it.
      await expect(async () => {
        await page.keyboard.press("Escape");
        await expect(meetings).toBeHidden({ timeout: 250 });
      }).toPass();
      await expect(summary).toBeFocused();
    });
  }

  test("the number of people changes what it is each", async ({ page }) => {
    await open(page, "/pricing", 1440, 900);
    const people = page.getByRole("slider", { name: "People in your chapter" });
    await people.focus();
    await page.keyboard.press("ArrowRight");
    await expect(people).toHaveAttribute(
      "aria-valuetext",
      "49 people, 80¢ a person a month",
    );
  });

  test("a tick puts names in the school's window, and clearing it takes them out", async ({
    page,
  }) => {
    for (const width of [1440, 390]) {
      await open(page, "/councils", width, 900);
      const names = page.getByRole("checkbox", {
        name: "Candidates' names and class",
      });
      const list = page
        .getByRole("region", { name: "What the school sees" })
        .getByRole("button", { name: "Candidates" });
      await expect(list).toHaveCount(0);
      await names.focus();
      await page.keyboard.press("Space");
      await expect(list).toHaveAttribute("aria-pressed", "true");
      await page.keyboard.press("Space");
      await expect(list).toHaveCount(0);
    }
  });

  for (const width of [1440, 390]) {
    test(`a vote counts at ${width}`, async ({ page }) => {
      await open(page, "/chat", width, 900);
      const tacos = page.getByRole("button", { name: "Vote for tacos" });
      await tacos.focus();
      await page.keyboard.press("Enter");
      await expect(tacos).toHaveAttribute("aria-pressed", "true");
      await expect(page.getByRole("button", { pressed: true })).toHaveCount(1);
    });

    for (const [route, presses] of [
      ["/events", ["Make it an event", "Create event"]],
      ["/minutes", ["Add someone", "Cole Hartman", "Post minutes"]],
      ["/minutes", ["Mark all 24 here"]],
      ["/tasks", ["Approve until Sunday"]],
      ["/documents", ["Post minutes"]],
      ["/ask", ["Post for everyone here", "Send"]],
      ["/ask", ["Create event"]],
    ] as const) {
      test(`${presses[0]} goes to its end and back at ${width}`, async ({
        page,
      }) => {
        await open(page, route, width, 900);
        // Once the keyboard is on it nothing moves by itself, so a button that did nothing would stay as it is.
        const first = page.getByRole("button", { name: presses[0] });
        await first.focus();
        for (const press of [...presses, "Start over"]) {
          await expect(page.locator(":focus")).toHaveAccessibleName(press);
          await page.keyboard.press("Enter");
        }
        await expect(first).toBeFocused();
      });
    }
  }

  for (const width of [1440, 390]) {
    for (const [route, first, other] of [
      ["/documents", "Budget", "Recruitment"],
      ["/ask", "Show source 1", "Show source 2"],
      ["/ask", "Exec board", "New members"],
      ["/ask", "whats on this weekend", "how many points do i have"],
    ] as const) {
      test(`${other} can be picked instead of ${first} at ${width}`, async ({
        page,
      }) => {
        await open(page, route, width, 900);
        const button = (name: string) =>
          page.getByRole("button", { name: new RegExp(`^${name}`) });
        for (const [pick, rest] of [
          [first, other],
          [other, first],
        ] as const) {
          await button(pick).focus();
          await page.keyboard.press("Enter");
          await expect(button(pick)).toHaveAttribute("aria-pressed", "true");
          await expect(button(rest)).toHaveAttribute("aria-pressed", "false");
        }
      });
    }
  }

  for (const width of [320, 390, 900, 1440]) {
    test(`November's windows say what is on at ${width}`, async ({ page }) => {
      await open(page, "/events", width, 900);
      const days = page
        .getByRole("radiogroup", { name: "November" })
        .locator("label");
      await expect(days).toHaveCount(24);
      const cutOff = await days.locator("span").evaluateAll((names) =>
        names
          .map((name) => ({
            is: name.textContent,
            at: name.getBoundingClientRect(),
          }))
          .filter(({ at }) => at.left < 0 || at.right > innerWidth)
          .map(({ is }) => is),
      );
      expect(cutOff).toEqual([]);

      const picked = days.filter({ has: page.locator(":checked") });
      await days.nth(5).click();
      await page.mouse.move(0, 0);
      await expect(picked.locator("span")).toHaveCSS("opacity", "1");
      const was = await picked.innerText();
      await page.keyboard.press("ArrowRight");
      await expect(picked).not.toHaveText(was);
      await expect(picked.locator("span")).toHaveCSS("opacity", "1");
    });
  }

  test("an upvote counts, and can be taken back", async ({ page }) => {
    await open(page, "/chapters", 1440, 900);
    const upvote = page.getByRole("button", {
      name: /^Upvote One playlist everybody can add to for the bus/,
    });
    // The keyboard on it keeps the others from upvoting by themselves.
    await upvote.focus();
    for (const [upvotes, yours] of [
      ["8", "true"],
      ["7", "false"],
    ] as const) {
      await page.keyboard.press("Enter");
      await expect(upvote).toHaveText(upvotes);
      await expect(upvote).toHaveAttribute("aria-pressed", yours);
    }
  });

  test("an upvote moves nothing on the scoreboard", async ({ page }) => {
    for (const width of [1024, 1440]) {
      await open(page, "/chapters", width, 900);
      await page.evaluate(() => document.fonts.ready);
      const upvotes = page.getByRole("button", { name: /^Upvote / });
      const tops = () =>
        upvotes.evaluateAll((all) =>
          all.map((el) => el.getBoundingClientRect().top + window.scrollY),
        );
      const were = await tops();
      expect(were).toHaveLength(4);
      for (const upvote of await upvotes.all()) {
        await upvote.focus();
        await page.keyboard.press("Enter");
        await expect(upvote).toHaveAttribute("aria-pressed", "true");
        expect(await tops(), `at ${width}`).toEqual(were);
      }
    }
  });

  test("the other app is one press away on Compare, and the keyboard stays on it", async ({
    page,
  }) => {
    await open(page, "/compare/groupme", 1440, 900);
    const other = page
      .getByRole("navigation", { name: "Compare with" })
      .getByRole("link", { name: "Discord" });
    await expect(other).not.toHaveAttribute("aria-current", "page");
    await other.focus();
    await page.keyboard.press("Enter");
    await expect(page).toHaveURL(/\/compare\/discord$/);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(
      "Frapp and Discord",
    );
    await expect(other).toHaveAttribute("aria-current", "page");
    await expect(other).toBeFocused();
  });

  test("a question changes the answer", async ({ page }) => {
    await open(page, "/", 1440, 900);
    const question = page.getByRole("button", {
      name: "who's booking the buses",
    });
    await question.focus();
    await page.keyboard.press("Enter");
    await expect(question).toHaveAttribute("aria-pressed", "true");
    await expect(
      page.getByText("they need to be booked by February 12"),
    ).toBeVisible();
  });

  test("a typed name goes to the web app, and starting without one works too", async ({
    page,
  }) => {
    for (const [route, typed] of [
      ["/", "Example chapter"],
      ["/", ""],
      ["/chapters", "Example chapter"],
    ] as const) {
      let asked: URL | null = null;
      await page.route("**/found**", async (route) => {
        asked = new URL(route.request().url());
        await route.fulfill({
          status: 200,
          contentType: "text/html",
          body: "<h1>Start</h1>",
        });
      });
      await open(page, route, 390, 844);
      const name = page.getByRole("textbox", { name: "Your chapter's name" });
      await name.fill(typed);
      await name.press("Enter");
      await expect(page.getByRole("heading", { name: "Start" })).toBeVisible();
      expect(asked!.pathname).toBe("/found");
      expect(asked!.searchParams.get("chapter")).toBe(typed);
    }
  });
});
