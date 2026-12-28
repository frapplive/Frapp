import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import {
  ALERT,
  APP_PAGES,
  LEFT_OUT_AFTER_DAYS,
  LISTED_SINCE,
  PAGES_LIMIT_MS,
  PROPERTY,
  addedDatesIn,
  exitCodeFor,
  faultGoogleSaw,
  isDue,
  isListed,
  markerFor,
  pagesIn,
  runSearchConsole,
  sitemapsIn,
} from "../search-console.mjs";
import { quiet } from "./helpers.mjs";
import { workflowJobs, workflowSteps } from "./helpers/workflow-yaml.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..");
const WORKFLOWS = join(ROOT, ".github", "workflows");
const WORKFLOW = join(WORKFLOWS, "search-console.yml");

const HOME = "https://www.frapp.live/";
const PRICING = "https://www.frapp.live/pricing";
const HELP = "https://www.frapp.live/help/start/join";
const SITEMAP = "https://www.frapp.live/sitemap.xml";
const HELP_SITEMAP = "https://www.frapp.live/help/sitemap.xml";
const SITEMAPS_PATH = "/webmasters/v3/sites/sc-domain%3Afrapp.live/sitemaps";

const LISTED = { verdict: "PASS", coverageState: "Submitted and indexed", robotsTxtState: "ALLOWED", pageFetchState: "SUCCESSFUL" };
const HIDDEN = { verdict: "NEUTRAL", coverageState: "Excluded by 'noindex' tag", indexingState: "BLOCKED_BY_META_TAG" };
const LEFT_OUT = { verdict: "NEUTRAL", coverageState: "Crawled - currently not indexed", lastCrawlTime: "2027-02-20T04:00:00Z" };

const xml = (...pages) => `<urlset>${pages.map((page) => `<url><loc>${page}</loc></url>`).join("\n")}</urlset>`;
const json = (status, body) => new Response(JSON.stringify(body), { status });

/** The live site, Search Console and GitHub's issues, all as they should be unless `over` says otherwise. */
function world({ site = {}, google = {}, sitemaps = [], refuse = () => null, issues = [] } = {}) {
  const live = {
    "https://www.frapp.live/robots.txt": `User-Agent: *\nAllow: /\n\nSitemap: ${SITEMAP}\nSitemap: ${HELP_SITEMAP}\n`,
    [SITEMAP]: xml(HOME, PRICING),
    [HELP_SITEMAP]: xml(HELP),
    [HOME]: "<head><title>Frapp</title></head>",
    [PRICING]: "<head></head>",
    [HELP]: "<head></head>",
    ...site,
  };
  const calls = [];
  const fetchImpl = async (url, init = {}) => {
    const method = init.method ?? "GET";
    const body = init.body ? JSON.parse(init.body) : null;
    calls.push({ method, url, body });
    const { host, pathname } = new URL(url);
    if (host === "searchconsole.googleapis.com") {
      const refusal = refuse({ method, pathname, body });
      if (refusal) return refusal;
      if (method === "PUT") return new Response(null, { status: 204 });
      if (pathname === SITEMAPS_PATH) return json(200, { sitemap: sitemaps });
      const page = body.inspectionUrl;
      const seen = google[page] ?? (APP_PAGES.includes(page) ? HIDDEN : LISTED);
      return json(200, { inspectionResult: { indexStatusResult: seen } });
    }
    if (host === "api.github.com") {
      if (method === "GET") return json(200, issues);
      return json(200, { number: issues[0]?.number ?? 1, assignees: [{ login: "pdcarlson" }] });
    }
    const moved = live[url] instanceof Response && live[url].headers.get("location");
    // As fetch does: a redirect is followed unless the caller said not to.
    const page = live[moved && init.redirect !== "manual" ? moved : url];
    return typeof page === "string" ? new Response(page) : (page ?? new Response("", { status: 404 }));
  };
  const run = async (options = {}) => {
    const summary = [];
    const result = await runSearchConsole({
      token: "t",
      repo: "frapplive/Frapp",
      env: {},
      fetchImpl,
      signIn: async () => "google-token",
      added: new Map(),
      clock: () => Date.parse("2027-03-01T08:45:00Z"),
      indexing: { landing: true, web: false },
      runUrl: "https://example.test/run/1",
      writeSummary: (markdown) => summary.push(markdown),
      logger: quiet,
      ...options,
    });
    return { ...result, summary: summary.join("\n") };
  };
  return { run, calls, github: () => calls.filter((call) => call.url.includes("api.github.com") && call.method !== "GET") };
}

const said = ({ problems }) => problems.map(({ where, what }) => `${where} ${what}`);

describe("a clean site", () => {
  it("hands Google both sitemaps, asks about every page and the app's, and raises nothing", async () => {
    const { run, calls, github } = world();
    const result = await run();
    assert.deepEqual(result.problems, []);
    assert.equal(result.listed, 3);
    assert.equal(exitCodeFor(result), 0);
    assert.deepEqual(
      calls.filter((call) => call.method === "PUT").map((call) => new URL(call.url).pathname),
      [SITEMAP, HELP_SITEMAP].map((sitemap) => `${SITEMAPS_PATH}/${encodeURIComponent(sitemap)}`),
    );
    const asked = calls.filter((call) => call.url.endsWith("index:inspect")).map((call) => call.body);
    assert.deepEqual(asked.map((body) => body.inspectionUrl), [...APP_PAGES, HOME, PRICING, HELP]);
    assert.ok(asked.every((body) => body.siteUrl === PROPERTY));
    assert.deepEqual(github(), []);
  });

  it("closes the alert a past run left open", async () => {
    const { run, github } = world({ issues: [{ number: 7, state: "open", title: ALERT.title, body: "" }] });
    const result = await run();
    assert.equal(result.action, "closed");
    assert.equal(exitCodeFor(result), 0);
    assert.equal(github().at(-1).body.state, "closed");
  });
});

describe("what the check opens itself", () => {
  const fault = async (site) => said(await world({ site }).run());

  it("finds a page the newest release broke, whatever Google remembers", async () => {
    const moved = new Response(null, { status: 308, headers: { location: HOME } });
    assert.deepEqual(await fault({ [PRICING]: moved }), [`${PRICING} opening it answers HTTP 308`]);
    assert.deepEqual(await fault({ [PRICING]: undefined }), [`${PRICING} opening it answers HTTP 404`]);
  });

  it("finds a page that hides itself, by its tag or its header", async () => {
    const hides = [`${PRICING} it tells search engines not to list it`];
    assert.deepEqual(await fault({ [PRICING]: '<meta name="robots" content="noindex, nofollow"/>' }), hides);
    assert.deepEqual(await fault({ [PRICING]: '<META content="noindex" name="googlebot">' }), hides);
    assert.deepEqual(await fault({ [PRICING]: new Response("", { headers: { "x-robots-tag": "noindex" } }) }), hides);
    assert.deepEqual(await fault({ [PRICING]: '<meta name="description" content="What noindex means">' }), []);
  });

  it("reports a robots.txt with no sitemap, a sitemap with no pages, and either one missing", async () => {
    const robots = "https://www.frapp.live/robots.txt";
    assert.deepEqual(await fault({ [robots]: "User-Agent: *\nAllow: /\n" }), [`${robots} names no sitemap`]);
    assert.deepEqual(await fault({ [robots]: undefined }), [`${robots} couldn't be read: it answers HTTP 404`]);
    assert.deepEqual(await fault({ [HELP_SITEMAP]: xml() }), [`${HELP_SITEMAP} lists no pages`]);
    assert.deepEqual(await fault({ [HELP_SITEMAP]: undefined }), [`${HELP_SITEMAP} couldn't be read: it answers HTTP 404`]);
  });
});

describe("what Google says", () => {
  it("names each way a page is kept out of the results", () => {
    const fault = (seen) => faultGoogleSaw(PRICING, { verdict: "NEUTRAL", ...seen });
    assert.match(fault({ robotsTxtState: "DISALLOWED" }), /robots\.txt turned Google away/);
    assert.match(fault({ indexingState: "BLOCKED_BY_META_TAG" }), /told Google not to list it/);
    assert.match(fault({ pageFetchState: "SOFT_404" }), /couldn't open it \(SOFT_404\)/);
    assert.match(fault({ googleCanonical: HOME }), /Google lists it as https:\/\/www\.frapp\.live\/$/);
    assert.match(fault({ verdict: "FAIL", coverageState: "Server error (5xx)" }), /Server error/);
  });

  it("finds no fault in a listed page, one it hasn't opened, or an address that differs by its last slash", () => {
    assert.equal(faultGoogleSaw(PRICING, { ...LISTED, googleCanonical: `${PRICING}/`, indexingState: "INDEXING_ALLOWED" }), "");
    assert.equal(
      faultGoogleSaw(PRICING, {
        verdict: "NEUTRAL",
        coverageState: "URL is unknown to Google",
        robotsTxtState: "ROBOTS_TXT_STATE_UNSPECIFIED",
        indexingState: "INDEXING_STATE_UNSPECIFIED",
        pageFetchState: "PAGE_FETCH_STATE_UNSPECIFIED",
      }),
      "",
    );
  });

  it("counts a blocked page listed as a bare address as listed", () => {
    assert.ok(isListed({ verdict: "NEUTRAL", coverageState: "Indexed, though blocked by robots.txt" }));
    assert.ok(!isListed(HIDDEN));
    assert.ok(!isListed(LEFT_OUT));
  });

  it("reports an app page in the results only while the app is hidden", async () => {
    const google = { [APP_PAGES[1]]: LISTED };
    assert.deepEqual(said(await world({ google }).run()), [`${APP_PAGES[1]} Google lists it, and the app is meant to stay hidden`]);
    assert.deepEqual(said(await world({ google }).run({ indexing: { landing: true, web: true } })), []);
  });

  it("reports the errors Google found in a sitemap, read before this run submits it again", async () => {
    const { run, calls } = world({ sitemaps: [{ path: HELP_SITEMAP, errors: "2" }, { path: SITEMAP, errors: "0" }] });
    assert.deepEqual(said(await run()), [`${HELP_SITEMAP} Google found 2 errors in it`]);
    const google = calls.filter((call) => call.url.includes("/sitemaps")).map((call) => call.method);
    assert.deepEqual(google, ["GET", "PUT", "PUT"]);
  });
});

describe("a page Google hasn't listed", () => {
  const due = (date) => Date.parse(`${date}T00:00:00Z`) + LEFT_OUT_AFTER_DAYS * 86_400_000;
  const added = new Map([["/pricing", "2027-01-20"]]);

  it("is waited for, then reported", async () => {
    const { run } = world({ google: { [PRICING]: LEFT_OUT } });
    const early = await run({ added, clock: () => due("2027-01-20") - 1 });
    assert.deepEqual(early.problems, []);
    assert.deepEqual(early.waiting.map((row) => row.where), [PRICING]);
    assert.match(early.summary, /Not listed yet[\s\S]*Crawled - currently not indexed \| 2027-02-20 \|/);
    assert.equal(exitCodeFor(early), 0);
    const late = await run({ added, clock: () => due("2027-01-20") });
    assert.deepEqual(said(late), [`${PRICING} Google left it out: Crawled - currently not indexed`]);
    assert.equal(late.action, "created");
    assert.equal(exitCodeFor(late), 1);
  });

  it("is never older than the day the site opened to Google", () => {
    for (const known of [new Map(), new Map([["/pricing", "2026-03-01"]])]) {
      assert.ok(!isDue({ page: PRICING, added: known, now: due(LISTED_SINCE) - 1 }));
      assert.ok(isDue({ page: PRICING, added: known, now: due(LISTED_SINCE) }));
    }
  });

  it("is dated by when its file was last added", () => {
    const log = [
      "@2027-01-20\n\napps/landing/app/pricing/page.tsx\nhelp/start/join.mdx\nhelp/images/join.png",
      "@2026-11-02\n\napps/landing/app/page.tsx\napps/landing/app/compare/discord/page.tsx\nhelp/index.mdx\nhelp/start/join.mdx",
    ].join("\n\n");
    assert.deepEqual([...addedDatesIn(log)], [
      ["/pricing", "2027-01-20"],
      ["/help/start/join", "2027-01-20"],
      ["/", "2026-11-02"],
      ["/compare/discord", "2026-11-02"],
      ["/help", "2026-11-02"],
    ]);
  });
});

describe("a check that lost its access", () => {
  const denied = () => json(403, { error: { message: "User does not have sufficient permission for site 'sc-domain:frapp.live'." } });

  it("says so once, not once per page", async () => {
    const result = await world({ refuse: denied }).run();
    assert.equal(result.problems.length, 1);
    assert.match(said(result)[0], /^Search Console couldn't be read: Search Console answered HTTP 403: .*sufficient permission/);
    assert.equal(exitCodeFor(result), 1);
  });

  it("says so when it can't sign in at all", async () => {
    const signIn = async () => {
      throw new Error("Google's token exchange answered HTTP 400:\nno such provider");
    };
    assert.deepEqual(said(await world().run({ signIn })), [
      "Search Console couldn't be read: Google's token exchange answered HTTP 400: no such provider",
    ]);
  });

  it("reports the sitemaps Google wouldn't take, and still asks about the pages", async () => {
    const result = await world({ refuse: ({ method }) => (method === "PUT" ? denied() : null) }).run();
    assert.deepEqual(result.problems.map(({ where, kind }) => `${where} ${kind}`), [
      `${SITEMAP} Google wouldn't take it`,
      `${HELP_SITEMAP} Google wouldn't take it`,
    ]);
    assert.equal(result.listed, 3);
  });

  it("reports what it had no time for, so a stall still raises the alert", async () => {
    let minutes = 0;
    const { run, github } = world();
    // Every look at the clock is five minutes on: time for two pages, then none.
    const result = await run({ clock: () => 5 * 60_000 * minutes++ });
    assert.deepEqual(said(result), [
      "This check ran out of time, with 1 of 3 pages not opened",
      "This check ran out of time, with 6 of 6 pages not asked about",
    ]);
    assert.equal(github()[0].body.title, ALERT.title);
  });

  it("reports a page Google's answer says nothing about", async () => {
    const result = await world({ google: { [HOME]: {} } }).run();
    assert.deepEqual(said(result), [`${HOME} couldn't be read: Google's answer says nothing about it`]);
  });
});

describe("the alert", () => {
  const google = { [PRICING]: { ...LEFT_OUT } };
  const open = (body) => [{ number: 7, state: "open", title: ALERT.title, body }];

  it("is filed with the list, and stays quiet while the list is the same", async () => {
    const first = world({ google });
    const { problems } = await first.run();
    const filed = first.github()[0].body;
    assert.equal(filed.title, ALERT.title);
    assert.match(filed.body, /\| https:\/\/www\.frapp\.live\/pricing \| Google left it out: Crawled - currently not indexed \| 2027-02-20 \|/);
    assert.ok(filed.body.includes(markerFor(problems)));

    // A week later: Google came back, and words the same answer another way.
    const later = { ...LEFT_OUT, coverageState: "Discovered - currently not indexed", lastCrawlTime: "2027-03-02T00:00:00Z" };
    const second = world({ google: { [PRICING]: later }, issues: open(filed.body) });
    const result = await second.run();
    assert.equal(result.action, "unchanged");
    assert.deepEqual(second.github(), []);
    assert.equal(exitCodeFor(result), 1);
  });

  it("is commented on, with its body brought up to date, when the list changes", async () => {
    const { run, github } = world({ google: { ...google, [HOME]: LEFT_OUT }, issues: open(markerFor([{ where: PRICING, kind: "left out" }])) });
    const { action, problems } = await run();
    assert.equal(action, "commented");
    const [patch, comment] = github();
    assert.ok(patch.body.body.includes(markerFor(problems)));
    assert.match(comment.body.body, /^The list changed\. Now:/);
  });
});

describe("reading the live files", () => {
  it("takes every sitemap line of a robots.txt, and every address of a sitemap", () => {
    assert.deepEqual(sitemapsIn("Allow: /\r\nsitemap:https://a.test/1.xml\r\nSitemap: https://a.test/2.xml\r\n"), [
      "https://a.test/1.xml",
      "https://a.test/2.xml",
    ]);
    assert.deepEqual(pagesIn("<loc>\n https://a.test/?a=1&amp;b=2 </loc><loc>https://a.test/b</loc>"), [
      "https://a.test/?a=1&b=2",
      "https://a.test/b",
    ]);
  });
});

describe("search-console.yml", () => {
  const code = readFileSync(WORKFLOW, "utf8");

  it("runs weekly, by hand, and after a Promote that worked", () => {
    assert.match(code, /cron: "45 8 \* \* 1"/);
    assert.match(code, /^ {2}workflow_dispatch:$/m);
    const [, upstream] = code.match(/workflow_run:\n\s+workflows: \["([^"]+)"\]/);
    assert.match(readFileSync(join(WORKFLOWS, "promote.yml"), "utf8"), new RegExp(`^name: ${upstream}$`, "m"));
    const [job] = workflowJobs(WORKFLOW);
    assert.equal(job.keys.get("if"), "github.event_name != 'workflow_run' || github.event.workflow_run.conclusion == 'success'");
  });

  it("leaves the script as long again as its pages take, to raise the alert", () => {
    const [job] = workflowJobs(WORKFLOW);
    assert.equal(Number(job.keys.get("timeout-minutes")) * 60_000, 2 * PAGES_LIMIT_MS);
  });

  it("signs in from the automation environment, and writes only the alert", () => {
    const [job] = workflowJobs(WORKFLOW);
    assert.match(code, /environment:\n\s+name: automation\n\s+deployment: false/);
    assert.deepEqual(Object.fromEntries(job.keys.get("permissions")), { contents: "read", "id-token": "write", issues: "write" });
  });

  it("checks out the whole history, which is what dates a page", () => {
    const checkout = workflowSteps(WORKFLOW).find((step) => step.body.includes("actions/checkout@"));
    assert.match(checkout.body, /fetch-depth: 0/);
  });
});

it("the paths a page's date is read from are where the pages live", () => {
  for (const file of ["apps/landing/app/page.tsx", "apps/landing/app/pricing/page.tsx", "help/index.mdx", "help/start/join.mdx"]) {
    assert.ok(existsSync(join(ROOT, file)), file);
    assert.equal(addedDatesIn(`@2027-01-01\n${file}`).size, 1, file);
  }
});
