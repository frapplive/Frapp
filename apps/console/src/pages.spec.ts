import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";

import { afterEach, describe, expect, it, vi } from "vitest";

import { ago, messagePage, notAvailablePage, signInPage, TAB_ICON } from "./http/pages.js";
import { releaseWords } from "./http/work-pages.js";
import { STYLES } from "./http/styles.js";
import { MARK_DRAWN_FROM } from "./mark-raster.js";
import { sweepSessions } from "./sessions.js";
import { OWNER, start, type Running } from "./testing/harness.js";
import { overviewText } from "./testing/lines.js";
import type { DeploysData, HealthData, SpeedData } from "../web/routes.js";
import { storeSummary } from "./speed.js";
import { storeItems } from "./github-copy.js";
import { issue } from "./testing/fake-github.js";

let running: Running | undefined;
afterEach(async () => {
  await running?.stop();
  running = undefined;
});

const NOON = new Date("2026-12-04T17:00:00Z");

/** Health › Overview's read (#7183) as one text: its incidents, its lines and when GitHub was read. */
async function overview(browser: ReturnType<Running["browser"]>): Promise<{ data: HealthData; text: string }> {
  const data = (await (await browser.get("/health.json")).json()) as HealthData;
  const incidents = (data.incidents ?? []).map((incident) => `${incident.title} ${incident.detail}`).join("\n");
  return { data, text: [incidents, overviewText(data), data.synced].join("\n") };
}

async function signedIn(now: () => Date = () => NOON) {
  running = await start({ now });
  const browser = running.browser();
  await browser.signIn(OWNER);
  return { running, browser };
}

describe("what the Health page reads from GitHub", () => {
  const incident = (title: string) => [{ number: 13, title, labels: ["incident"] }];

  it("is kept for fifteen minutes, so reloading does not spend the hourly allowance", async () => {
    let clock = NOON;
    const { running, browser } = await signedIn(() => clock);
    await browser.get("/health.json");
    const first = running.providers.repositoryRequests.length;
    expect(first).toBeGreaterThan(0);
    expect(first).toBeLessThanOrEqual(5);
    // The Deploys tab reads the same kept answer.
    await browser.get("/health/deploys.json");
    await browser.get("/health/deploys.json");
    expect(running.providers.repositoryRequests.length).toBe(first);
    clock = new Date(NOON.getTime() + 16 * 60_000);
    await browser.get("/health/deploys.json");
    await vi.waitFor(() => expect(running.providers.repositoryRequests.length).toBe(first * 2));
  });

  it("is shown at once when it is under an hour old, and the newer answer is read behind it", async () => {
    let clock = NOON;
    const { running, browser } = await signedIn(() => clock);
    running.providers.repository.issues = incident("Push is failing");
    await browser.get("/health.json");
    const first = running.providers.repositoryRequests.length;

    running.providers.repository.issues = incident("Sign-in is failing");
    clock = new Date(NOON.getTime() + 16 * 60_000);
    // Health's reads are kept up to 30 seconds whatever is announced, so the next look is past that.
    expect((await overview(browser)).text).toContain("Push is failing");
    await vi.waitFor(() => expect(running.providers.repositoryRequests.length).toBeGreaterThan(first));
    clock = new Date(NOON.getTime() + 17 * 60_000);
    await vi.waitFor(async () => expect((await overview(browser)).text).toContain("Sign-in is failing"));
  });

  it("is waited for when the answer it has is over an hour old", async () => {
    let clock = NOON;
    const { running, browser } = await signedIn(() => clock);
    running.providers.repository.issues = incident("Push is failing");
    await browser.get("/health.json");
    running.providers.repository.issues = incident("Sign-in is failing");
    clock = new Date(NOON.getTime() + 61 * 60_000);
    const { text } = await overview(browser);
    expect(text).toContain("Sign-in is failing");
    expect(text).not.toContain("Push is failing");
  });

  it("stays on the page, with a line saying so, when GitHub refuses", async () => {
    let clock = NOON;
    const { running, browser } = await signedIn(() => clock);
    running.providers.repository.issues = incident("Push is failing");
    await browser.get("/health.json");
    running.providers.repository.failWith = 403;
    clock = new Date(NOON.getTime() + 16 * 60_000);
    await browser.get("/health.json");
    clock = new Date(NOON.getTime() + 17 * 60_000);
    await vi.waitFor(async () => {
      const { text } = await overview(browser);
      expect(text).toContain("Push is failing");
      expect(text).toContain("Last synced December 4, 2026 at 12:00 PM Eastern. GitHub could not be read just now: GitHub's hourly limit for this machine is used up.");
    });
  });

  it("is escaped: an incident's title is text", async () => {
    const { running, browser } = await signedIn();
    running.providers.repository.issues = incident('<script>alert("x")</script>');
    // The title is data in JSON, never markup: React writes it as text.
    const response = await browser.get("/health.json");
    expect(response.headers.get("content-type")).toContain("application/json");
    expect(((await response.json()) as HealthData).incidents?.[0]?.title).toBe('<script>alert("x")</script>');
  });
});

describe("the Health page", () => {
  it("shows the console's own state, open incidents, what is deployed and whether main is green", async () => {
    const { running, browser } = await signedIn();
    running.providers.repository.issues = [{ number: 13, title: "Push is failing", labels: ["triage", "incident"], updatedAt: "2026-12-04T16:12:00Z" }];
    running.providers.repository.deployments = {
      staging: [{ sha: "a".repeat(40), created_at: "2026-12-04T16:38:00Z", status: { state: "in_progress", log_url: "https://github.com/frapplive/Frapp/actions/runs/1/job/2" } }],
      production: [
        { sha: "d".repeat(40), created_at: "2026-12-04T16:00:00Z", status: { state: "failure", target_url: "https://vercel.com/frapp/web/x" } },
        { sha: "b".repeat(40), created_at: "2026-11-20T15:00:00Z", status: { state: "inactive" } },
      ],
    };
    running.providers.repository.aheadBy = 12;
    running.providers.repository.runs = [{ head_sha: "c".repeat(40), status: "completed", conclusion: "failure", updated_at: "2026-12-04T16:50:00Z" }];

    const { data, text } = await overview(browser);
    expect(data.incidents).toHaveLength(1);
    expect(text).toContain("Push is failing Changed 48m ago · #13");
    expect(text).toContain("Running|Release|test-release");
    expect(text).toContain("Reachable|Database|Reachable");
    expect(text).toContain("Verified|Database connection|Encrypted, server verified");
    expect(text).toContain("Running|Running since|December 4, 2026 at 12:00 PM Eastern");
    expect(text).toContain("Count|Signed-in sessions|1");
    expect(text).toContain("[bad] Failing|Checks on main|ccccccc · 10m ago");
    const deploys = (await (await browser.get("/health/deploys.json")).json()) as DeploysData;
    expect(deploys.envs.map((env) => [env.name, env.deploys.map((deploy) => [`${deploy.sha} · ${deploy.when}`, deploy.word, deploy.symbol, deploy.label, deploy.href])])).toEqual([
      ["Staging", [["aaaaaaa · 22m ago", "Deploying", "run", "Run", "https://github.com/frapplive/Frapp/actions/runs/1/job/2"]]],
      [
        "Production",
        [
          ["ddddddd · 1h ago", "Failed", "bad", "Run", "https://vercel.com/frapp/web/x"],
          ["bbbbbbb · November 20", "Deployed", "ok", "Commit", `https://github.com/frapplive/Frapp/commit/${"b".repeat(40)}`],
        ],
      ],
    ]);
    expect(deploys.waiting).toBe("12 commits waiting on main, not in production");
    // Counted from what production runs: the deploy that went out, not the newer one that failed.
    expect(running.providers.repositoryRequests.filter((path) => path.includes("/compare/"))).toEqual([expect.stringContaining(`/compare/${"b".repeat(40)}...main`)]);
  });

  it("says how long ago in the middle of a sentence without a capital", async () => {
    const { running, browser } = await signedIn();
    running.providers.repository.issues = [{ number: 13, title: "Push is failing", labels: ["incident"], updatedAt: "2026-12-03T15:00:00Z" }];
    expect((await overview(browser)).text).toContain("Push is failing Changed yesterday · #13");
  });

  it("clears ended sessions and leaves the signed-in ones", async () => {
    const { running } = await signedIn();
    expect(await sweepSessions(running.db, NOON)).toBe(0);
    expect(await sweepSessions(running.db, new Date(NOON.getTime() + 13 * 3_600_000))).toBe(1);
  });

  it("still shows the console's own state when GitHub cannot be read", async () => {
    const { running, browser } = await signedIn();
    running.providers.repository.failWith = 503;
    const { data, text } = await overview(browser);
    expect(text).toContain("Reachable|Database|Reachable");
    // Not read: no incidents to list, and no checks, rather than a list that says none.
    expect(data.incidents).toBeNull();
    expect(data.checks).toBeNull();
    expect(text).toContain("Last synced: never. GitHub could not be read just now");
    const deploys = (await (await browser.get("/health/deploys.json")).json()) as DeploysData;
    expect([deploys.envs, deploys.unread]).toEqual([[], "The deploys are not loaded yet: GitHub has not been read."]);
  });

  it("says so when no incident is open and production has everything on main", async () => {
    const { running, browser } = await signedIn();
    running.providers.repository.deployments = { production: [{ sha: "b".repeat(40), created_at: "2026-12-04T15:00:00Z" }] };
    // No open incident is an empty list, which the page does not draw.
    expect((await overview(browser)).data.incidents).toEqual([]);
    const deploys = (await (await browser.get("/health/deploys.json")).json()) as DeploysData;
    expect(deploys.waiting).toBeNull();
    expect(deploys.envs.map((env) => [env.name, env.none])).toEqual([
      ["Staging", "No deploy found"],
      ["Production", null],
    ]);
  });
});

describe("Health › Speed's read", () => {
  it("reads the app's source in the environment the address names", async () => {
    const { running, browser } = await signedIn();
    await storeSummary(running.db, "api", "staging", "24h", [{ route: "GET /staging-only", calls: 3, p50Ms: 90, p95Ms: 200, failed: 0 }], NOON);
    await storeSummary(running.db, "api", "production", "24h", [{ route: "GET /production-only", calls: 3, p50Ms: 1_200, p95Ms: 2_000, failed: 0 }], NOON);
    const read = async (query: string) => (await (await browser.get(`/health/speed.json?${query}`)).json()) as SpeedData;
    const production = await read("source=api&env=production");
    expect(production.routes.bars.map((bar) => [bar.label, bar.bad])).toEqual([["GET /production-only", true]]);
    expect(production.envs?.find((env) => env.on)?.label).toBe("Production");
    expect((await read("source=api&env=staging")).routes.bars.map((bar) => bar.label)).toEqual(["GET /staging-only"]);
    // The console's own pages, whatever environment is asked for.
    expect((await read("source=console&env=production")).envs).toBeNull();
  });
});

describe("the pages' frame", () => {
  it("serves the font the stylesheet names, and allows a font from the console alone", async () => {
    const { running } = await signedIn();
    const font = await fetch(`${running.origin}/assets/figtree.woff2`);
    expect(font.status).toBe(200);
    expect(font.headers.get("content-type")).toBe("font/woff2");
    expect(font.headers.get("content-security-policy")).toContain("font-src 'self'");
    const css = await (await fetch(`${running.origin}/assets/console.css`)).text();
    expect(css).toContain("/assets/figtree.woff2");
  });

  it("gives a browser tab the console's mark, signed in or not", async () => {
    const { running } = await signedIn();
    const door = await (await fetch(`${running.origin}/`)).text();
    expect(door).toContain('<link rel="icon" href="/assets/mark.svg" type="image/svg+xml">');
    const icon = await fetch(`${running.origin}/assets/mark.svg`);
    expect(icon.status).toBe(200);
    expect(icon.headers.get("content-type")).toBe("image/svg+xml");
    expect(await icon.text()).toMatch(/^<svg xmlns="http:\/\/www\.w3\.org\/2000\/svg"/);
  });

  it("serves the mark as a PNG and as a real .ico too, for what cannot draw an SVG", async () => {
    const { running } = await signedIn();
    const door = await (await fetch(`${running.origin}/`)).text();
    expect(door).toContain('<link rel="icon" href="/assets/mark.png" type="image/png" sizes="192x192"><link rel="apple-touch-icon" href="/assets/mark-touch.png">');

    const png = await fetch(`${running.origin}/assets/mark.png`);
    expect([png.status, png.headers.get("content-type")]).toEqual([200, "image/png"]);
    const dots = Buffer.from(await png.arrayBuffer());
    expect(dots.subarray(0, 8).toString("latin1")).toBe("\u0089PNG\r\n\u001a\n");
    // The size the page and the MCP server say it is: the width and height in the PNG's own header.
    expect([dots.readUInt32BE(16), dots.readUInt32BE(20)]).toEqual([192, 192]);
    expect((await fetch(`${running.origin}/assets/mark.png`, { headers: { "If-None-Match": png.headers.get("etag") ?? "" } })).status).toBe(304);

    // Asked for by address alone, with no page read and no session.
    const ico = await fetch(`${running.origin}/favicon.ico`);
    expect([ico.status, ico.headers.get("content-type")]).toEqual([200, "image/x-icon"]);
    const file = Buffer.from(await ico.arrayBuffer());
    // An icon file holding one picture, 48 dots square, which starts where the entry says and is a PNG.
    expect([file.readUInt16LE(0), file.readUInt16LE(2), file.readUInt16LE(4), file.readUInt8(6), file.readUInt8(7)]).toEqual([0, 1, 1, 48, 48]);
    const at = file.readUInt32LE(18);
    expect(file.readUInt32LE(14)).toBe(file.length - at);
    expect(file.subarray(at + 1, at + 4).toString("latin1")).toBe("PNG");
    expect([file.readUInt32BE(at + 16), file.readUInt32BE(at + 20)]).toEqual([48, 48]);

    // A phone's home screen gets its own: 180 dots, and of a kind that has nothing see-through (a PNG's colour type 2 is plain colour).
    const touch = Buffer.from(await (await fetch(`${running.origin}/assets/mark-touch.png`)).arrayBuffer());
    expect([touch.readUInt32BE(16), touch.readUInt32BE(20), touch.readUInt8(25)]).toEqual([180, 180, 2]);
  });

  it("can be installed as an app of its own: a manifest anyone may read, the icons it names, and the tags a phone reads (#7021)", async () => {
    running = await start();
    // Read before anyone signs in, as a phone's Add to Home Screen does.
    const door = await (await fetch(`${running.origin}/`)).text();
    for (const tag of [
      '<link rel="manifest" href="/manifest.webmanifest">',
      '<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">',
      '<meta name="theme-color" content="#0b0a0d">',
      '<meta name="mobile-web-app-capable" content="yes">',
      '<meta name="apple-mobile-web-app-capable" content="yes">',
      '<meta name="apple-mobile-web-app-title" content="Console">',
      '<meta name="apple-mobile-web-app-status-bar-style" content="black-translucent">',
    ]) {
      expect(door).toContain(tag);
    }

    const response = await fetch(`${running.origin}/manifest.webmanifest`);
    expect([response.status, response.headers.get("content-type")]).toEqual([200, "application/manifest+json"]);
    // A manifest is refused under `default-src 'none'` unless the policy names it.
    expect(response.headers.get("content-security-policy")).toContain("manifest-src 'self'");
    const manifest = (await response.json()) as Record<string, string> & { icons: { src: string; sizes: string; purpose: string }[] };
    // `id` is what a browser knows the installed app by: changing it installs the console a second time.
    expect([manifest.id, manifest.name, manifest.short_name, manifest.display, manifest.start_url, manifest.scope]).toEqual(["/", "Frapp Console", "Console", "standalone", "/", "/"]);
    // The splash and the status bar are the body's own dark colour, never a white flash.
    expect([manifest.background_color, manifest.theme_color]).toEqual(["#0b0a0d", "#0b0a0d"]);
    expect(manifest.icons.map((icon) => icon.purpose)).toContain("maskable");

    // Every icon it names is served, a PNG of the size it says, and the maskable one has nothing see-through (colour type 2).
    for (const icon of manifest.icons) {
      const dots = Buffer.from(await (await fetch(`${running.origin}${icon.src}`)).arrayBuffer());
      expect(dots.subarray(1, 4).toString("latin1"), icon.src).toBe("PNG");
      expect(`${dots.readUInt32BE(16)}x${dots.readUInt32BE(20)}`, icon.src).toBe(icon.sizes);
      if (icon.purpose === "maskable") expect(dots.readUInt8(25), icon.src).toBe(2);
    }
  });

  it("keeps the mark's pictures drawn from the mark as it is now", () => {
    // The pictures are made from `TAB_ICON` by a script. When the mark changes, they are drawn again.
    expect(MARK_DRAWN_FROM, "TAB_ICON has changed: run `node apps/console/scripts/draw-mark.mjs` and commit what it writes").toBe(createHash("sha256").update(TAB_ICON).digest("hex"));
  });

  it("marks the section a person is on", async () => {
    const { running, browser } = await signedIn();
    // An issue's page, a server page until #7400, marks the Roadmap.
    await storeItems(running.db, [issue(6)], NOON);
    const html = await (await browser.get("/issues/6")).text();
    expect(html).toContain('<a class="rw on" href="/roadmap" aria-current="page">');
    expect(html).toContain('<a class="rw" href="/health">');
  });
});

describe("the screens someone sees without the console around them", () => {
  const MARK = '<span class="mk" aria-hidden="true">';

  it("are the mark, the screen's name and one thing to do", () => {
    const pages = [
      { page: signInPage(), name: "Frapp Console", action: "Continue with GitHub" },
      { page: notAvailablePage(), name: "Not available", action: "Use another account" },
      { page: messagePage("Not found", "There is no such page."), name: "Not found", action: "Back to the console" },
    ];
    for (const { page, name, action } of pages) {
      const main = page.slice(page.indexOf('<main class="door">'));
      expect(main.startsWith(`<main class="door">${MARK}`)).toBe(true);
      expect(main).toContain(`</span><h1>${name}</h1>`);
      expect(main.match(/<a /g)).toHaveLength(1);
      expect(main).toContain(`${action}</a>`);
      expect(page).not.toContain("<script");
    }
  });

  it("put a sign-in notice under the button, and show none when there is nothing to say", () => {
    const page = signInPage("Sign-in did not complete.");
    expect(page.indexOf("Sign-in did not complete.")).toBeGreaterThan(page.indexOf("Continue with GitHub</a>"));
    expect(signInPage()).not.toContain('role="status"');
  });

  it("say a message screen's one line between its name and its way back, as text", () => {
    const page = messagePage("Not allowed", "That <request> is not allowed.");
    expect(page).toContain('<h1>Not allowed</h1><p class="mu">That &lt;request&gt; is not allowed.</p><a class="btn gh" href="/">Back to the console</a>');
  });
});

describe("a full-height screen on a phone", () => {
  // A phone browser's `100vh` is the screen with its bars hidden, so a page
  // sized by it is taller than what shows and scrolls (the sign-in page did).
  // `100dvh` is the part that shows; `100vh` stays first for older browsers.
  it("sizes by the part of the screen that shows, wherever it sizes by the screen", () => {
    const declarations = STYLES.match(/(?:min|max)-height:[^;}]*100vh[^;}]*/g) ?? [];
    expect(declarations.length).toBeGreaterThan(0);
    for (const declaration of declarations) {
      expect(STYLES).toContain(`${declaration};${declaration.replace("100vh", "100dvh")}`);
    }
    expect(/(?:^|\n)\.door\{([^}]*)\}/.exec(STYLES)?.[1]).toContain("min-height:100dvh");
  });
});

describe("how long ago", () => {
  it("is said the way a person would, in the owner's time zone", () => {
    const at = (iso: string) => ago(new Date(iso), NOON);
    expect(at("2026-12-04T16:59:40Z")).toBe("Just now");
    expect(at("2026-12-04T16:35:00Z")).toBe("25m ago");
    expect(at("2026-12-04T14:00:00Z")).toBe("3h ago");
    // 11 PM Eastern the evening before is still "yesterday", though under a day ago.
    expect(at("2026-12-04T03:00:00Z")).toBe("Yesterday");
    expect(at("2026-12-03T15:00:00Z")).toBe("Yesterday");
    expect(at("2026-11-30T15:00:00Z")).toBe("Monday");
    expect(at("2026-11-18T15:00:00Z")).toBe("November 18");
    expect(at("2025-11-18T15:00:00Z")).toBe("November 18, 2025");
  });
});

describe("a row with actions on a phone (#6945)", () => {
  // The console has no browser tests, so this checks the rule is there, not that nothing overlaps: that was checked by hand at 390 and 320 wide (#6945).
  const phone = STYLES.slice(STYLES.indexOf("@media (max-width:820px){"));
  const rule = (selector: string) => new RegExp(`\\n\\s*${selector.replace(/[.>~:()]/g, "\\$&")}\\{([^}]*)\\}`).exec(phone)?.[1] ?? "";

  it("keeps the actions beside the words on a wide screen", () => {
    expect(/(?:^|\n)\.ra\{([^}]*)\}/.exec(STYLES)?.[1]).toContain("flex:none");
  });

  it("wraps on a phone: the words keep the first line, the actions take the next one from the words' left edge", () => {
    expect(rule(".ac")).toContain("flex-wrap:wrap");
    expect(rule(".ac .bx")).toContain("flex:1 1 calc(100% - 40px)");
    expect(rule(".ac>.ra")).toContain("flex:1 1 100%");
    expect(rule(".ac>.ra")).toContain("flex-wrap:wrap");
    expect(rule(".ac>.ra")).toContain("margin-left:28px");
  });
});

describe("when a stalled claim releases itself", () => {
  const at = (hours: number, minutes = 0) => ({ releaseAt: new Date(NOON.getTime() + hours * 3_600_000 + minutes * 60_000) });

  it("names the time left, in hours and then in days, and promises no time once it is due", () => {
    expect(releaseWords(at(23, 30), NOON)).toBe("Releases itself in 23 hours");
    expect(releaseWords(at(1, 5), NOON)).toBe("Releases itself in 1 hour");
    expect(releaseWords(at(0, 59), NOON)).toBe("Releases itself within the hour");
    // Past its time: the pass may not take it this hour (ten at most, and only with GitHub connected), so nothing is promised.
    expect(releaseWords(at(0), NOON)).toBe("Due for release");
    expect(releaseWords(at(-3), NOON)).toBe("Due for release");
    expect(releaseWords(at(130), NOON)).toBe("Releases itself in 5 days");
  });
});

describe("the boxes that send on Ctrl+Enter or Cmd+Enter (#6948)", () => {
  it("are marked for the script: an issue comment (a message to an agent and a card's answer are React's, web/pages/agents.tsx; a lesson's form too, web/pages/playbook.tsx)", () => {
    for (const file of ["work-pages.ts"]) {
      const source = readFileSync(new URL(`./http/${file}`, import.meta.url), "utf8");
      expect(source, file).toMatch(/<textarea[^>]*data-send-keys/);
    }
    // The issue's description is long-form: no send key.
    expect(readFileSync(new URL("./http/work-pages.ts", import.meta.url), "utf8")).toMatch(/<textarea class="ta" name="text" rows="7"(?![^>]*data-send-keys)/);
  });
});
