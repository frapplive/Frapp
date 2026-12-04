import { afterEach, describe, expect, it, vi } from "vitest";

import { askedBy, closedBy } from "./github.js";
import { ago } from "./http/pages.js";
import { sweepSessions } from "./sessions.js";
import { OWNER, start, type Running } from "./testing/harness.js";

let running: Running | undefined;
afterEach(async () => {
  await running?.stop();
  running = undefined;
});

const NOON = new Date("2026-12-04T17:00:00Z");

async function signedIn(now: () => Date = () => NOON) {
  running = await start({ now });
  const browser = running.browser();
  await browser.signIn(OWNER);
  return { running, browser };
}

/** The text of a page with its tags taken out, so a test reads what a person would. */
const textOf = (html: string) =>
  html
    .replace(/<[^>]+>/g, " ")
    .replace(/&#39;/g, "'")
    .replace(/&amp;/g, "&")
    .replace(/\s+/g, " ");

describe("the Work page", () => {
  it("lists the tracker by state, with who asked, who is on it and the pull request that closes it", async () => {
    const { running, browser } = await signedIn();
    running.providers.repository.issues = [
      { number: 10, title: "The console", labels: [] },
      { number: 11, title: "Sign-in page", labels: ["in-review", "P2"], parent: 10, body: "Asked by: Paul, 2026-12-04\n\nMore.", assignees: ["octo-builder"], updatedAt: "2026-12-04T16:35:00Z" },
      { number: 12, title: "Health page", labels: ["in-progress"], author: "octo-author", updatedAt: "2026-12-03T15:00:00Z" },
      { number: 13, title: "Push is failing", labels: ["triage", "incident"] },
      { number: 14, title: "Urgent backlog item", labels: ["P1"] },
      { number: 15, title: "High backlog item", labels: ["P2"] },
      { number: 16, title: "Someday", labels: ["P4"] },
      { number: 17, title: "A routine's own state", labels: ["in-progress", "routine-state"] },
      { number: 18, title: "A pull request the issues list also returns", labels: ["in-review"], pullRequest: true },
    ];
    running.providers.repository.pulls = [{ number: 40, body: "Sign-in.\n\nFixes #11" }];

    const response = await browser.get("/work");
    expect(response.status).toBe(200);
    const html = await response.text();
    const text = textOf(html);
    expect(text).toContain("In review 1");
    expect(text).toMatch(/#11 Sign-in page High The console O octo-builder #40 P Paul 25m ago/);
    expect(text).toContain("In progress 1");
    expect(text).toMatch(/#12 Health page None No one yet None O octo-author Yesterday/);
    // The backlog counts every issue with no state, and lists the urgent and high ones, most urgent first.
    expect(text).toContain("Backlog 4");
    expect(text.indexOf("Urgent backlog item")).toBeLessThan(text.indexOf("High backlog item"));
    expect(text).not.toContain("Someday");
    expect(text).toContain("Triage 1");
    expect(text).toContain("Push is failing Incident");
    expect(text).not.toContain("A routine's own state");
    expect(text).not.toContain("A pull request the issues list also returns");
    expect(text).toContain("Last synced December 4, 2026 at 12:00 PM Eastern");
    // Each row opens the issue on GitHub.
    expect(html).toContain('href="https://github.com/frapplive/Frapp/issues/11"');
    // Nothing on a page carries its own style, which the content security policy would drop.
    expect(html).not.toMatch(/\sstyle=/);
  });

  it("keeps GitHub's answer for fifteen minutes, so reloading does not spend the hourly allowance", async () => {
    let clock = NOON;
    const { running, browser } = await signedIn(() => clock);
    await browser.get("/work");
    const first = running.providers.repositoryRequests.length;
    expect(first).toBeGreaterThan(0);
    expect(first).toBeLessThanOrEqual(8);
    await browser.get("/work");
    await browser.get("/work");
    expect(running.providers.repositoryRequests.length).toBe(first);
    clock = new Date(NOON.getTime() + 16 * 60_000);
    await browser.get("/work");
    await vi.waitFor(() => expect(running.providers.repositoryRequests.length).toBe(first * 2));
  });

  it("shows what it has at once when that is under an hour old, and reads the newer answer behind it", async () => {
    let clock = NOON;
    const { running, browser } = await signedIn(() => clock);
    running.providers.repository.issues = [{ number: 11, title: "Sign-in page", labels: ["in-review"] }];
    await browser.get("/work");
    const first = running.providers.repositoryRequests.length;

    running.providers.repository.issues = [{ number: 12, title: "Health page", labels: ["in-review"] }];
    clock = new Date(NOON.getTime() + 16 * 60_000);
    expect(textOf(await (await browser.get("/work")).text())).toContain("Sign-in page");
    await vi.waitFor(() => expect(running.providers.repositoryRequests.length).toBeGreaterThan(first));
    await vi.waitFor(async () => expect(textOf(await (await browser.get("/work")).text())).toContain("Health page"));
  });

  it("waits for a new answer when the one it has is over an hour old", async () => {
    let clock = NOON;
    const { running, browser } = await signedIn(() => clock);
    running.providers.repository.issues = [{ number: 11, title: "Sign-in page", labels: ["in-review"] }];
    await browser.get("/work");
    running.providers.repository.issues = [{ number: 12, title: "Health page", labels: ["in-review"] }];
    clock = new Date(NOON.getTime() + 61 * 60_000);
    const text = textOf(await (await browser.get("/work")).text());
    expect(text).toContain("Health page");
    expect(text).not.toContain("Sign-in page");
  });

  it("shows the last answer, and says so, when GitHub refuses", async () => {
    let clock = NOON;
    const { running, browser } = await signedIn(() => clock);
    running.providers.repository.issues = [{ number: 11, title: "Sign-in page", labels: ["in-review"] }];
    await browser.get("/work");
    running.providers.repository.failWith = 403;
    clock = new Date(NOON.getTime() + 16 * 60_000);
    await browser.get("/work");
    await vi.waitFor(async () => {
      const text = textOf(await (await browser.get("/work")).text());
      expect(text).toContain("Sign-in page");
      expect(text).toContain("Last synced December 4, 2026 at 12:00 PM Eastern. GitHub could not be read just now: GitHub's hourly limit for this machine is used up.");
    });
  });

  it("says nothing is loaded when GitHub has never answered", async () => {
    const { running, browser } = await signedIn();
    running.providers.repository.failWith = 503;
    const response = await browser.get("/work");
    expect(response.status).toBe(200);
    const text = textOf(await response.text());
    expect(text).toContain("No work is loaded.");
    expect(text).toContain("Last synced: never. GitHub could not be read just now: GitHub answered HTTP 503.");
  });

  it("escapes what an issue's title and people's names carry", async () => {
    const { running, browser } = await signedIn();
    running.providers.repository.issues = [
      { number: 11, title: '<script>alert("x")</script>', labels: ["in-review"], body: "Asked by: <b>someone</b>" },
    ];
    const html = await (await browser.get("/work")).text();
    expect(html).not.toContain("<script>");
    expect(html).toContain("&lt;script&gt;");
    expect(html).not.toContain("<b>someone</b>");
  });
});

describe("the Health page", () => {
  it("shows the console's own state, open incidents, what is deployed and whether main is green", async () => {
    const { running, browser } = await signedIn();
    running.providers.repository.issues = [{ number: 13, title: "Push is failing", labels: ["triage", "incident"], updatedAt: "2026-12-04T16:12:00Z" }];
    running.providers.repository.deployments = {
      staging: [{ sha: "a".repeat(40), created_at: "2026-12-04T16:38:00Z" }],
      production: [{ sha: "b".repeat(40), created_at: "2026-11-20T15:00:00Z" }],
    };
    running.providers.repository.aheadBy = 12;
    running.providers.repository.runs = [{ head_sha: "c".repeat(40), status: "completed", conclusion: "failure", updated_at: "2026-12-04T16:50:00Z" }];

    const html = await (await browser.get("/health")).text();
    const text = textOf(html);
    expect(text).toContain("Incidents 1");
    expect(text).toContain("Push is failing Changed 48m ago · #13");
    expect(text).toContain("Release test-release");
    expect(text).toContain("Database Reachable");
    expect(text).toContain("Database connection Encrypted, server verified");
    expect(text).toContain("Running since December 4, 2026 at 12:00 PM Eastern");
    expect(text).toContain("Signed-in sessions 1");
    expect(text).toContain("Staging aaaaaaa · 22m ago");
    expect(text).toContain("Production bbbbbbb · November 20");
    expect(text).toContain("12 commits waiting On main, not in production");
    expect(text).toContain("Checks on main ccccccc · 10m ago");
    expect(html).toContain('aria-label="Failing"');
    expect(html).not.toMatch(/\sstyle=/);
  });

  it("says how long ago in the middle of a sentence without a capital", async () => {
    const { running, browser } = await signedIn();
    running.providers.repository.issues = [{ number: 13, title: "Push is failing", labels: ["incident"], updatedAt: "2026-12-03T15:00:00Z" }];
    expect(textOf(await (await browser.get("/health")).text())).toContain("Push is failing Changed yesterday · #13");
  });

  it("clears ended sessions and leaves the signed-in ones", async () => {
    const { running } = await signedIn();
    expect(await sweepSessions(running.db, NOON)).toBe(0);
    expect(await sweepSessions(running.db, new Date(NOON.getTime() + 13 * 3_600_000))).toBe(1);
  });

  it("still shows the console's own state when GitHub cannot be read", async () => {
    const { running, browser } = await signedIn();
    running.providers.repository.failWith = 503;
    const text = textOf(await (await browser.get("/health")).text());
    expect(text).toContain("Database Reachable");
    expect(text).toContain("Not loaded.");
    expect(text).toContain("Last synced: never. GitHub could not be read just now");
  });

  it("says so when no incident is open and production has everything on main", async () => {
    const { running, browser } = await signedIn();
    running.providers.repository.deployments = { production: [{ sha: "b".repeat(40), created_at: "2026-12-04T15:00:00Z" }] };
    const text = textOf(await (await browser.get("/health")).text());
    expect(text).toContain("No open incidents.");
    expect(text).not.toContain("waiting");
    expect(text).toContain("Staging No deploy found");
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

  it("marks the section a person is on", async () => {
    const { browser } = await signedIn();
    const html = await (await browser.get("/health")).text();
    expect(html).toContain('<a class="rw on" href="/health" aria-current="page">');
    expect(html).toContain('<a class="rw" href="/work">');
  });
});

describe("reading an issue", () => {
  it("finds who asked, and falls back to the author", () => {
    expect(askedBy("Asked by: Paul, 2026-12-04", "octo")).toBe("Paul");
    expect(askedBy("**Asked by:** Shawn (in chat)", "octo")).toBe("Shawn");
    expect(askedBy("Intro\n\nAsked by: pre-push review of PR #1\n", "octo")).toBe("pre-push review of PR #1");
    expect(askedBy("No such line", "octo")).toBe("octo");
    expect(askedBy(null, "octo")).toBe("octo");
    expect(askedBy(`Asked by: ${"x".repeat(80)}`, "octo")).toBe("octo");
  });

  it("finds the issues a pull request closes", () => {
    expect(closedBy("Fixes #12 and closes #3.\nResolved #9. Mentions #40.")).toEqual([12, 3, 9]);
    expect(closedBy(null)).toEqual([]);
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
