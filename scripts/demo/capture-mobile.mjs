#!/usr/bin/env node
/**
 * Capture mobile (Signet) imagery for marketing / showcase use.
 *
 * Real screens off the running Expo app (react-native-web), into mobile-app/.
 * The pass that also shot the old design reference board was removed with that
 * board on 2026-12-01 (#6441); the cutover's boards live in spec/ui/reference/
 * with their own PNGs.
 *
 * The signed-in screens come from the running app. That needs the app to hold a
 * session on web, which `expo-secure-store` cannot do — its web entry point is
 * `export default {}` — so `lib/secure-store.web.ts` swaps in a localStorage
 * adapter when `EXPO_PUBLIC_WEB_SECURE_STORE=1`. Start Expo with that set or
 * every route below redirects to `/sign-in`; the landed-route assertion turns
 * that into a loud failure rather than a folder of identical sign-in screens.
 *
 *   scripts/demo/setup-demo.sh                        # seed the demo chapter
 *   npx expo start --web --port 3002                  # from apps/mobile
 *   node scripts/demo/capture-mobile.mjs
 *
 * ## Store sets (`--store`, or `STORE=1`)
 *
 * The owner approved renders of the real app as the store screenshots
 * (#2454), and the store set shows no Ask until the listing, review notes
 * and privacy answers cover AI (#3297), so the store set is a
 * different list from the marketing one above, not a subset of its output.
 * Each screen is captured once, at the iPhone viewport App Store Connect takes, then framed by
 * `store-frames.mjs` (caption, phone, one lifted card) for both stores:
 *
 *   store-raw/         the seven bare captures, 1206x2622 (402x874 at 3x)
 *   app-store/         the framed set, 1206x2622
 *   google-play/       the framed set, 1242x2208 (9:16; Play caps the long
 *                      side at 2x the short, which the App Store size passes)
 *
 * No Ask shot, no reference board, and a hard stop: if an AI surface is in a
 * shot (see `ASK_ON_SCREEN`), which takes an API with an AI provider
 * configured, the run deletes all three folders and exits non-zero. Run it against
 * the default stack, where AI is off. Until 2026-11-12 the entry was a header
 * pill behind a build flag, `EXPO_PUBLIC_ASK_ENABLED`, and this stop saw it on
 * every tab. For a day the entry was a bar inside the + panel, which no shot
 * opens; from #4702 until #5983 it was the Frapp Intelligence bar above the tab
 * bar, on every tab, and since #5983 it is back in the + panel, which no shot
 * opens, so the stop now sees only the rows and words below.
 * The presets and the checks each file must pass live in
 * `store-screenshots.mjs`; any failed check deletes the folders, like the Ask
 * refusal. Procedure and the sizes' provenance:
 * `frapp-internal/releases/store-screenshots.mdx` § 6.4 and § 6.5.
 *
 * Env: MOBILE_URL (default http://localhost:3002), OUT_ROOT, CHROMIUM_PATH,
 *      DEMO_EMAIL, DEMO_PASSWORD, EVENT_ID, STORE=1, STORE_TZ
 */
import { chromium } from "playwright";
import { mkdir, rm, readFile } from "node:fs/promises";
import path from "node:path";

import { LOCAL_DEMO_EMAIL, LOCAL_DEMO_PASSWORD, TEMPLATE_NAMESPACE, demoIds } from "./seed-demo.mjs";
import { APP_STORE_PRESET, STORE_SCALE, storeSetProblems } from "./store-screenshots.mjs";
import { composeProblems, composeStoreFrames } from "./store-frames.mjs";

const MOBILE_URL = process.env.MOBILE_URL ?? "http://localhost:3002";
const OUT_ROOT = process.env.OUT_ROOT ?? "screenshots";
const APP_DIR = path.join(OUT_ROOT, "mobile-app");

const STORE = process.argv.includes("--store") || process.env.STORE === "1";
for (const [retired, env] of [["--app-store", "APP_STORE"], ["--google-play", "GOOGLE_PLAY"]]) {
  if (process.argv.includes(retired) || process.env[env] === "1") {
    throw new Error(`${retired} (${env}=1) is retired: --store captures once and frames both store sets.`);
  }
}

// The local login setup-demo.sh creates; seed-demo.mjs owns the values.
const EMAIL = process.env.DEMO_EMAIL ?? LOCAL_DEMO_EMAIL;
const PASSWORD = process.env.DEMO_PASSWORD ?? LOCAL_DEMO_PASSWORD;

/**
 * The demo seed's last posted Chapter Meeting (Sunday a week back), whose
 * People tab has attendance marked: the officer's view the store set shows.
 */
const EVENT_ID = process.env.EVENT_ID ?? `${demoIds(TEMPLATE_NAMESPACE).prefix}3000000000f1`;

/** The demo chapter's #general. */
const GENERAL_ID = `${demoIds(TEMPLATE_NAMESPACE).prefix}4000000000b2`;


/** iPhone 16 Pro logical size, in points. */
const PHONE = { width: 402, height: 874 };
const SCALE = 3;

const FREEZE_CSS = `
  *, *::before, *::after {
    animation-duration: 0s !important;
    transition-duration: 0s !important;
    caret-color: transparent !important;
  }
  html { scrollbar-width: none; }
  ::-webkit-scrollbar { display: none; }
`;

/**
 * Metro's dev-only error toast, hidden for the shot.
 *
 * `expo-camera`'s web build fetches a wasm barcode decoder that the sandbox has
 * no network for, and the rejection lands in the LogBox toast as a red
 * "Aborted(...)" pill across the tab bar. It is a dev-server artifact of the
 * web target — the native build neither loads that wasm nor renders a toast —
 * so it is chrome to suppress, not a defect the screenshot should record.
 *
 * `#error-toast` is the same toast in the current Expo web runtime: a direct
 * child of `<body>` that draws inside its own shadow root, which no selector
 * here can reach, so the host itself is what gets hidden. Seen 2026-09-22 over
 * the chat thread's tab bar, reporting a dev-only React DOM warning ("Received
 * `false` for a non-boolean attribute `accessible`") that the native build
 * never raises.
 */
const HIDE_DEV_OVERLAY_CSS = `
  #metro-error-overlay,
  #error-toast,
  [data-testid="logbox-toast"],
  div[role="alert"]:has(> div > div > span) { display: none !important; }
`;

const failures = [];

/**
 * Poll `read(arg)` in the page until it returns truthy, or throw with `label`
 * on timeout. `arg` is how a value reaches `read`, which runs in the browser
 * and sees none of this script's variables.
 */
async function waitFor(page, label, read, timeoutMs = 30_000, arg) {
  const deadline = Date.now() + timeoutMs;
  for (;;) {
    if (await page.evaluate(read, arg).catch(() => false)) return;
    if (Date.now() > deadline)
      throw new Error(`timed out waiting for ${label}`);
    await page.waitForTimeout(400);
  }
}

const bodyText = () => document.body.innerText;

/**
 * Chat's channel list has loaded: the #general row, not a section header.
 * Which headers draw depends on how the seed files its channels, while every
 * chapter always has #general. The new look labels a row with the channel's
 * bare name, and an unread one as "name, N unread messages". Runs in the
 * page, so it is self-contained; the waits that combine this check with
 * others restate the selector inline.
 */
const GENERAL_ROW_SHOWN = () =>
  Boolean(document.querySelector('[aria-label="Channels"]')) &&
  Boolean(document.querySelector('[aria-label="general"], [aria-label^="general, "]'));

/**
 * The #general thread has drawn: its message list, which only this route
 * draws, holding at least one message row ("Name, time, text").
 */
const GENERAL_THREAD_SHOWN = () =>
  Boolean(document.querySelector('[aria-label="Messages in general"]')) &&
  document.querySelectorAll('[aria-label*=" AM, "], [aria-label*=" PM, "]').length > 3;

/**
 * Chat opens the member's last channel over the list on launch (#7153), so
 * a shot of the list itself steps back from it first.
 */
async function backToChannels(page) {
  await page.waitForTimeout(1500);
  const back = page.locator('[aria-label="Back to Channels"]').first();
  if (await back.isVisible().catch(() => false)) {
    await back.click();
    await page.waitForTimeout(2000);
  }
}

/**
 * The "Signed in on this ..." card a fresh sign-in leaves in the first
 * channel is the operator's session, not the product: dismiss it if shown.
 */
async function dismissSignedInCard(page) {
  const dismiss = page.locator('[aria-label="Dismiss"]').first();
  if (await dismiss.isVisible().catch(() => false)) {
    await dismiss.click();
    await page.waitForTimeout(800);
  }
}

/**
 * The signed-in screens, in capture order.
 *
 * `ready` runs in the page and gates the shot on content the screen only shows
 * once its queries have landed — a fixed sleep photographs skeletons on a slow
 * bundle and wastes seconds on a fast one. `act` runs before it, for screens
 * that need a tap to reach the state worth showing.
 */
const APP_SCREENS = [
  {
    slug: "01-home-chat",
    route: "/chat",
    label: "Chat — the chapter's channels and Up next",
    act: backToChannels,
    ready: GENERAL_ROW_SHOWN,
  },
  // There is no `02-ask-answer` shot since 2026-11-12: the seeded demo stack
  // runs with AI off, so it has no Ask to shoot. The later slugs keep their
  // numbers so existing sets line up.
  {
    slug: "03-chat-thread",
    route: `/channel?channel=${GENERAL_ID}`,
    label: "Chat thread, #general",
    act: dismissSignedInCard,
    ready: GENERAL_THREAD_SHOWN,
  },
];

/**
 * The store set: what the listing sells (`apps/mobile/store/README.md`
 * § Description), in the order a browser of the listing should meet it, in
 * the new look the app runs since the flip (#6460, 2026-12-17). Most visitors
 * judge a listing by its first three frames, so those carry the daily loop:
 * talk (Chat), plan (Calendar), show up (attendance at the meeting). The rest
 * of the member's week follows. The slugs are the framed files' names too,
 * and `store-frames.mjs` keys its captions on them. Every screen here ships
 * in the store binary; there is deliberately no Ask shot until the listing
 * covers AI (#3297).
 *
 * Rebuilt 2026-12-18 (#8191): the earlier set shot the old look's Events,
 * Host check-in, Tasks and Study screens, which the new look doesn't have.
 *
 * Same shape as `APP_SCREENS`. `ready` gates on content that only arrives
 * once the screen's queries have landed, so no shot is of a skeleton or an
 * empty state.
 */
const STORE_SCREENS = [
  {
    slug: "01-chat-home",
    route: "/chat",
    label: "Chat — channels, unread marks, Up next",
    act: backToChannels,
    // The channel rows are one query, Up next another, the unread marks a
    // third: wait for all three.
    ready: () =>
      Boolean(document.querySelector('[aria-label="Channels"]')) &&
      Boolean(document.querySelector('[aria-label="Up next"]')) &&
      Boolean(document.querySelector('[aria-label$=" unread messages"], [aria-label$=" unread message"]')),
  },
  {
    slug: "02-calendar",
    route: "/calendar",
    label: "Calendar — the schedule, with tasks due",
    ready: () =>
      document.body.innerText.includes("Chapter Meeting") &&
      document.body.innerText.includes("Due "),
  },
  {
    slug: "03-attendance",
    route: `/event?id=${EVENT_ID}&tab=people`,
    label: "Attendance — the meeting's People tab (officer)",
    ready: () =>
      /\d+ here · \d+ excused/.test(document.body.innerText) &&
      document.body.innerText.includes("Marked here"),
  },
  {
    slug: "04-chat-thread",
    route: `/channel?channel=${GENERAL_ID}`,
    label: "Chat thread — #general",
    act: dismissSignedInCard,
    ready: GENERAL_THREAD_SHOWN,
  },
  {
    slug: "05-resources",
    route: "/resources",
    label: "Resources — minutes and the chapter's documents",
    ready: () =>
      document.body.innerText.includes("Changed lately") &&
      document.body.innerText.includes("Meeting Minutes"),
  },
  {
    slug: "06-profile",
    route: "/profile",
    label: "Profile — points and service hours",
    ready: () =>
      document.body.innerText.includes("Points") &&
      document.body.innerText.includes("Service hours"),
  },
  {
    slug: "07-directory",
    route: "/directory",
    label: "Directory — the chapter's members, searchable by name",
    ready: () => document.body.innerText.includes("Graduates"),
  },
];

/**
 * Whether an AI surface is in the shot. From #4702 until #5983 Ask's entry was
 * a bar above the tab bar that read "What do you need?", on every tab; it is in
 * the + panel now, which no shot opens, and the match is kept in case one does. Also matched: a row that only exists with AI on (the Tasks
 * tab's "N suggested tasks"), the words "Frapp Intelligence" (the sheet's
 * title, should a shot ever open one), and every name the entry had before
 * (the ✦ glyph, bare "Ask", and "Ask Frapp" / "Ask Frapp anything" until
 * #5945), so an old bundle is still refused. Runs in the page.
 */
const ASK_ON_SCREEN = () =>
  document.body.innerText.includes("✦") ||
  Boolean(
    document.querySelector(
      '[aria-label="Ask"], [aria-label="Ask Frapp"], [aria-label="Frapp Intelligence"], [aria-label="What do you need?"]',
    ),
  ) ||
  [...document.querySelectorAll("body *")].some((el) => {
    if (el.childElementCount !== 0) return false;
    const text = el.textContent.trim();
    return (
      text === "Ask" ||
      text === "Ask Frapp" ||
      text === "Ask Frapp anything" ||
      text === "Frapp Intelligence" ||
      text === "What do you need?" ||
      /^\d+ suggested tasks?$/.test(text)
    );
  });

class AskOnScreenError extends Error {}

async function signIn(page) {
  await page.goto(`${MOBILE_URL}/sign-in`, {
    waitUntil: "domcontentloaded",
    timeout: 120_000,
  });
  // Sign-in keeps the password form under the address, behind "Have a
  // password?" (`SIGN_IN_WORDS`, `frapp/onboarding/join/sign-in-ways.tsx`).
  await waitFor(page, "sign-in screen", () =>
    document.body.innerText.includes("Continue with email"),
  60_000);
  await page.getByText("Continue with email", { exact: true }).first().click();
  await waitFor(page, "the address step", () =>
    document.body.innerText.includes("Have a password?"),
  );
  await page.getByText("Have a password?", { exact: true }).first().click();
  await waitFor(page, "sign-in form", () =>
    Boolean(document.querySelector('input[type="password"]')),
  );

  await page
    .locator('input[type="email"], input[inputmode="email"]')
    .first()
    .fill(EMAIL);
  await page.locator('input[type="password"]').first().fill(PASSWORD);
  await page.getByText("Sign in", { exact: true }).last().click();

  // A seeded login has accepted no Terms (#2302), so the auth gate may ask
  // first; a returning account is shown Welcome back once. Both are passed
  // through to the chapter, which is what the shots are of.
  const atChapter = () =>
    location.pathname === "/welcome-back" ||
    Boolean(document.querySelector('[aria-label="Channels"]'));
  await waitFor(
    page,
    "signed-in app or the Terms prompt (is EXPO_PUBLIC_WEB_SECURE_STORE=1 set?)",
    (prompt) => {
      const chapter =
        location.pathname === "/welcome-back" ||
        Boolean(document.querySelector('[aria-label="Channels"]'));
      return chapter || document.body.innerText.includes(prompt);
    },
    60_000,
    TERMS_PROMPT_TITLE,
  );
  await agreeToTermsIfAsked(page);
  await waitFor(page, "signed-in app", atChapter, 60_000);
  if (new URL(page.url()).pathname === "/welcome-back") {
    await page.getByText("Continue", { exact: true }).last().click();
  }
  await waitFor(page, "chapter's channels", () =>
    Boolean(document.querySelector('[aria-label="Channels"]')),
  60_000);
}

/**
 * The Terms prompt's title and button, from `TERMS_PROMPT_COPY` in
 * `@repo/validation` (this script imports no workspace package, so a change
 * there must be made here too; the capture fails loudly if it isn't).
 */
const TERMS_PROMPT_TITLE = "Agree to the Terms to continue";
const TERMS_PROMPT_CTA = "Agree and continue";

/**
 * Tick the Terms prompt for the demo login when the gate shows it (#2302). The
 * login is the operator's own demo account, and a store screenshot of the
 * prompt is not what these captures are for.
 */
async function agreeToTermsIfAsked(page) {
  const asked = await page.evaluate(
    (title) => document.body.innerText.includes(title),
    TERMS_PROMPT_TITLE,
  );
  if (!asked) return;
  await page.getByRole("checkbox").first().click();
  await page.getByText(TERMS_PROMPT_CTA, { exact: true }).click();
}

async function captureRunningApp(
  browser,
  {
    screens = APP_SCREENS,
    viewport = PHONE,
    scale = SCALE,
    outDir = APP_DIR,
    noAsk = false,
    timezoneId,
  } = {},
) {
  const context = await browser.newContext({
    viewport,
    deviceScaleFactor: scale,
    colorScheme: "dark",
    isMobile: true,
    hasTouch: true,
    ...(timezoneId ? { timezoneId } : {}),
  });
  const page = await context.newPage();
  const done = [];

  process.stdout.write(`  signing in as ${EMAIL} ... `);
  await signIn(page);
  console.log("ok");

  for (const screen of screens) {
    const { slug, route, label } = screen;
    process.stdout.write(`  app ${slug} ... `);
    try {
      await page.goto(`${MOBILE_URL}${route}`, {
        waitUntil: "domcontentloaded",
        timeout: 120_000,
      });
      // Let the router settle on the requested route before acting on it.
      await waitFor(page, `${slug} first paint`, bodyText);
      await page.waitForTimeout(2500);

      if (screen.act) await screen.act(page);
      if (screen.ready) await waitFor(page, slug, screen.ready);

      // Never save a screenshot under a name the app did not actually render.
      const landed = new URL(page.url()).pathname;
      const expected =
        screen.expectRoute ?? new URL(route, MOBILE_URL).pathname;
      if (landed !== expected) {
        throw new Error(`landed on ${landed}, expected ${expected}`);
      }

      await page.addStyleTag({ content: FREEZE_CSS }).catch(() => {});
      await page.addStyleTag({ content: HIDE_DEV_OVERLAY_CSS }).catch(() => {});
      await page.waitForTimeout(300);

      // Checked on the settled screen, immediately before the shot, so what is
      // checked is what is saved.
      if (noAsk && (await page.evaluate(ASK_ON_SCREEN))) {
        throw new AskOnScreenError(
          `${slug}: an AI surface is on screen. Store sets show no Ask ` +
            `(#3297), so the API behind this capture must run with no AI ` +
            `provider configured. Refusing to write a store set.`,
        );
      }

      const file = path.join(outDir, `${slug}.png`);
      await page.screenshot({ path: file });
      done.push({ slug, label, file });
      console.log("ok");
    } catch (error) {
      if (error instanceof AskOnScreenError) {
        console.log("REFUSED");
        await context.close();
        throw error;
      }
      failures.push(`${slug}: ${error.message.split("\n")[0]}`);
      console.log(`FAILED: ${error.message.split("\n")[0]}`);
    }
  }

  await context.close();
  return done;
}

/**
 * The demo seed puts each event at a UTC hour (`demo-seed.sql` § Events), so
 * the store run renders in UTC to show the 7:00 PM chapter meeting at 7:00 PM.
 * Chat and study times are minutes before the seed ran, so a seed in the small
 * hours stamps the thread "3:00 AM". Seed and shoot after this UTC hour, on
 * the same UTC day. The run can only see its own clock, not the seed's.
 * `STORE_TZ` renders in another zone instead (for a seed made in the
 * evening, America/New_York); the events then read at that zone's hour.
 */
const STORE_TIMEZONE = process.env.STORE_TZ ?? "UTC";
const STORE_FROM_HOUR_UTC = 13;

async function captureStoreSet(browser) {
  const rawDir = path.join(OUT_ROOT, "store-raw");
  const dirs = [rawDir, ...["app-store", "google-play"].map((f) => path.join(OUT_ROOT, f))];
  const clear = () => Promise.all(dirs.map((d) => rm(d, { recursive: true, force: true })));
  await clear();

  // Refuse the copy, and a frame list that has drifted from STORE_SCREENS,
  // before spending a capture on them.
  const planned = composeProblems(STORE_SCREENS.map((s) => s.slug));
  if (planned.length) {
    failures.push(...planned);
    console.log("\nStore sets not written: the frames don't fit the screens, see below.");
    return;
  }
  await mkdir(rawDir, { recursive: true });

  const hour = new Date().getUTCHours();
  if (hour < STORE_FROM_HOUR_UTC) {
    console.log(
      `  warning: it is ${hour}:00 UTC. If the demo was seeded today, chat and study times read as ` +
        `the small hours; re-seed and shoot after ${STORE_FROM_HOUR_UTC}:00 UTC.`,
    );
  } else {
    console.log(
      `  note: chat and study times follow the seed's clock; seed after ${STORE_FROM_HOUR_UTC}:00 UTC today.`,
    );
  }

  const { viewport } = APP_STORE_PRESET;
  console.log(
    `Store screens, ${viewport.width}x${viewport.height} @${STORE_SCALE}x ` +
      "(signed in against the seeded demo chapter):",
  );
  const failuresBefore = failures.length;
  let shots;
  try {
    shots = await captureRunningApp(browser, {
      screens: STORE_SCREENS,
      viewport,
      scale: STORE_SCALE,
      outDir: rawDir,
      noAsk: true,
      timezoneId: STORE_TIMEZONE,
    });
  } catch (error) {
    // No partial store set survives a run that saw Ask: a folder of the shots
    // taken before it is exactly what someone would upload by mistake.
    await clear();
    throw error;
  }

  // captureRunningApp words and records its own screen failures.
  const screenFailures = failures.slice(failuresBefore);
  const read = (list) =>
    Promise.all(list.map(async ({ slug, file }) => ({ slug, bytes: await readFile(file) })));
  const problems = storeSetProblems(APP_STORE_PRESET, await read(shots), screenFailures);

  let sets = [];
  if (!problems.length) {
    try {
      sets = await composeStoreFrames(browser, {
        rawDir,
        outRoot: OUT_ROOT,
        capturedSlugs: shots.map((s) => s.slug),
      });
      for (const set of sets) {
        for (const problem of storeSetProblems(set.preset, await read(set.files))) {
          problems.push(`${set.preset.name}: ${problem}`);
        }
      }
    } catch (error) {
      // A half-framed set is as uploadable by mistake as a half-captured one.
      await clear();
      throw error;
    }
  }
  failures.push(...problems.slice(screenFailures.length));

  // The same rule as the Ask refusal, for every other problem: a screen that
  // never rendered, a file the store would reject, or a count it won't take
  // leaves nothing behind to upload.
  if (problems.length) {
    await clear();
    console.log("\nStore sets not written: store-raw/, app-store/ and google-play/ removed, see below.");
    return;
  }

  for (const { preset, dir, files } of sets) {
    const { width, height } = preset.pixels;
    console.log(`\n${files.length} ${preset.name} frames, ${width}x${height} -> ${dir}`);
    for (const { slug } of files) console.log(`  ${slug}.png`);
  }
}

async function main() {
  const browser = await chromium.launch({
    executablePath: process.env.CHROMIUM_PATH || undefined,
    args: ["--no-sandbox"],
  });
  if (STORE) {
    try {
      await captureStoreSet(browser);
    } finally {
      await browser.close();
    }
    if (failures.length) {
      console.log("\nFailed:");
      for (const f of failures) console.log(`  ${f}`);
      process.exitCode = 1;
    }
    return;
  }

  await rm(APP_DIR, { recursive: true, force: true });
  await mkdir(APP_DIR, { recursive: true });

  console.log("Running app (signed in against the seeded demo chapter):");
  const app = await captureRunningApp(browser);

  await browser.close();
  console.log(`\n${app.length} app screens -> ${APP_DIR}`);
  for (const { slug, label } of app) console.log(`  ${slug}.png  ${label}`);

  if (failures.length) {
    console.log("\nFailed:");
    for (const f of failures) console.log(`  ${f}`);
    process.exitCode = 1;
  }
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
