import { readFileSync } from "node:fs";
import { join } from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import type { Metadata } from "next";
import {
  RELEASE_NOTES,
  formatReleaseNoteDate,
  releaseNoteArea,
  releaseNoteGroups,
} from "@repo/validation";
import { NAV_GLYPHS } from "@repo/theme/nav-glyphs";
import { describe, expect, it } from "vitest";
import { ReleaseNoteChangeCard } from "../components/changelog/release-note-change-card";
import { COMPARE_PAGES } from "../components/compare/pages";
import { landingAuthUrls } from "../lib/auth-urls";
import {
  COUNCIL_PRICE_LINE,
  FEATURES,
  HOME_DESCRIPTION,
  PRICE_LINE,
  ROUTES,
  SITE_URL,
} from "../lib/site";
import AboutPage, { metadata as aboutMetadata } from "./about/page";
import AppsPage, { metadata as appsMetadata } from "./apps/page";
import AskPage, { metadata as askMetadata } from "./ask/page";
import ChangelogPage, { metadata as changelogMetadata } from "./changelog/page";
import ChaptersPage, { metadata as chaptersMetadata } from "./chapters/page";
import ChatPage, { metadata as chatMetadata } from "./chat/page";
import CompareDiscordPage, {
  metadata as discordMetadata,
} from "./compare/discord/page";
import CompareGroupMePage, {
  metadata as groupmeMetadata,
} from "./compare/groupme/page";
import CouncilsPage, { metadata as councilsMetadata } from "./councils/page";
import DocumentsPage, { metadata as documentsMetadata } from "./documents/page";
import EventsPage, { metadata as eventsMetadata } from "./events/page";
import FerpaPage, { metadata as ferpaMetadata } from "./ferpa/page";
import MinutesPage, { metadata as minutesMetadata } from "./minutes/page";
import NotFound, { metadata as notFoundMetadata } from "./not-found";
import Home, { metadata as homeMetadata } from "./page";
import PricingPage, { metadata as pricingMetadata } from "./pricing/page";
import PrivacyPage, { metadata as privacyMetadata } from "./privacy/page";
import sitemap from "./sitemap";
import SupportPage, { metadata as supportMetadata } from "./support/page";
import TasksPage, { metadata as tasksMetadata } from "./tasks/page";
import TermsPage, { metadata as termsMetadata } from "./terms/page";

/**
 * Every page of the site (#6138), rendered to markup and read as a visitor
 * gets it, so a page that stops drawing a section or a rule fails here.
 */
const render = (page: () => React.ReactNode) =>
  renderToStaticMarkup(createElement(page));

/** The HTML entities React escapes, back to the characters a visitor reads. */
const text = (html: string) =>
  html
    .replace(/<[^>]+>/g, " ")
    .replace(/&#x27;|&#39;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/&amp;/g, "&")
    .replace(/\s+/g, " ");

/** Every string a route's `<head>` carries: title, description, OG, Twitter. */
function headStrings(value: unknown): string[] {
  if (typeof value === "string") return [value];
  if (Array.isArray(value)) return value.flatMap(headStrings);
  if (value && typeof value === "object")
    return Object.values(value).flatMap(headStrings);
  return [];
}

const main = (html: string) =>
  html.slice(html.indexOf("<main"), html.indexOf("</main>"));

const PAGES: [string, string, Metadata | null][] = [
  ["/", render(Home), null],
  ["/chat", render(ChatPage), chatMetadata],
  ["/events", render(EventsPage), eventsMetadata],
  ["/tasks", render(TasksPage), tasksMetadata],
  ["/minutes", render(MinutesPage), minutesMetadata],
  ["/documents", render(DocumentsPage), documentsMetadata],
  ["/ask", render(AskPage), askMetadata],
  ["/pricing", render(PricingPage), pricingMetadata],
  ["/councils", render(CouncilsPage), councilsMetadata],
  ["/chapters", render(ChaptersPage), chaptersMetadata],
  ["/apps", render(AppsPage), appsMetadata],
  ["/about", render(AboutPage), aboutMetadata],
  ["/compare/groupme", render(CompareGroupMePage), groupmeMetadata],
  ["/compare/discord", render(CompareDiscordPage), discordMetadata],
  ["/changelog", render(ChangelogPage), changelogMetadata],
  ["/terms", render(TermsPage), termsMetadata],
  ["/privacy", render(PrivacyPage), privacyMetadata],
  ["/ferpa", render(FerpaPage), ferpaMetadata],
  ["/support", render(SupportPage), supportMetadata],
  ["(not found)", render(NotFound), notFoundMetadata],
];

/**
 * The pages whose scenes draw the app: everything but the legal, support and
 * error pages, and What's new, which quotes the release notes.
 */
const NOT_SCENES = new Set([
  "/terms",
  "/privacy",
  "/ferpa",
  "/support",
  "(not found)",
  "/changelog",
]);
const SCENE_PAGES = PAGES.filter(([route]) => !NOT_SCENES.has(route));

/** The pages with no price and no form for the chapter's name. */
const NO_PRICE = new Set<string>([
  ROUTES.about,
  ROUTES.compareGroupMe,
  ROUTES.compareDiscord,
  "/terms",
  "/privacy",
  "/ferpa",
  "/support",
  "(not found)",
]);

/** The pages that end on a sign and two buttons, with no form for the chapter's name. */
const SIGN_ONLY = new Set<string>([
  ROUTES.chat,
  ROUTES.events,
  ROUTES.tasks,
  ROUTES.meetings,
  ROUTES.documents,
  ROUTES.ask,
  ROUTES.councils,
]);

/** What a page is for starting: a council on Councils, a chapter anywhere else. */
const startOf = (route: string) => {
  const { startUrl, startCouncilUrl } = landingAuthUrls();
  return route === "/councils" ? startCouncilUrl : startUrl;
};

const page = (route: string) => PAGES.find(([r]) => r === route)![1];

describe("every page", () => {
  it.each(PAGES)(
    "%s draws the site's chrome: skip link, nav, one main, footer",
    (_route, html) => {
      expect(html).toContain('href="#content"');
      expect(html.match(/<main id="content"/g)).toHaveLength(1);
      expect(html).toContain('aria-label="Site"');
      expect(html).toContain("<footer");
      for (const f of FEATURES) expect(html).toContain(`href="${f.href}"`);
    },
  );

  it.each(PAGES)("%s has one h1", (_route, html) => {
    expect(html.match(/<h1[\s>]/g)).toHaveLength(1);
  });

  it.each(PAGES)(
    "%s opens sign-up to anyone: its main button starts a chapter, or a council on Councils (#8871)",
    (route, html) => {
      expect(html).toContain(`href="${startOf(route)}"`);
      // The privacy policy still says what happens to an email already on it.
      if (route !== "/privacy") expect(text(html)).not.toMatch(/wait ?list/i);
    },
  );

  it.each(PAGES)(
    "%s sends every way to start to the one place in the web app",
    (route, html) => {
      const startUrl = startOf(route);
      const starts = [
        ...html.matchAll(/<a[^>]*href="([^"]*)"[^>]*>(.*?)<\/a>/g),
      ]
        .filter(([, , label]) =>
          /^(set (it )?up|start)\b/i.test(text(label!).trim()),
        )
        .map(([, href]) => href);
      expect(starts.length).toBeGreaterThan(0);
      expect(new Set(starts)).toEqual(new Set([startUrl]));
      const forms = [...html.matchAll(/<form[^>]*action="([^"]*)"/g)];
      expect(forms.map(([, action]) => action)).toEqual(
        NO_PRICE.has(route) || SIGN_ONLY.has(route) ? [] : [startUrl],
      );
    },
  );

  it.each(PAGES)(
    "%s keeps the copy rules: no em dash, no old name, no Greek letters",
    (_route, html) => {
      // Raw markup too, so attribute text (aria-label, alt, title) is covered.
      expect(html).not.toContain("—");
      expect(text(html)).not.toMatch(/signet/i);
      expect(text(html)).not.toMatch(/[Ͱ-Ͽ]/);
    },
  );

  it.each(PAGES.filter(([, , m]) => m))(
    "%s carries no em dash in its <head>",
    (_route, _html, metadata) => {
      const strings = headStrings(metadata);
      expect(strings.length).toBeGreaterThan(0);
      for (const value of strings) expect(value).not.toContain("—");
    },
  );

  it("states the price as one sentence, with what comes after free in it", () => {
    for (const [route, html] of PAGES) {
      if (!NO_PRICE.has(route))
        expect(text(html), route).toContain(
          route === "/councils" ? COUNCIL_PRICE_LINE : PRICE_LINE,
        );
      expect(text(html), route).not.toMatch(/first semester free/i);
    }
  });

  // The year covers the summer, and a chapter paying by the month can take June
  // and July off (Paul, 2026-12-23), so a summer is never simply free.
  it.each(PAGES)("%s never says summers are free", (_route, html) => {
    expect(text(html)).not.toMatch(/summers? (is|are) free|free summers?/i);
  });

  // `spec/ui/landing/README.md` § What the frames may draw: only what the app
  // does. There is no RSVP (events have required attendance and check-in),
  // and dues are off for the beta, so nothing offers to pay them (a question
  // about dues answered from the budget is fine).
  it.each(SCENE_PAGES)(
    "%s draws nothing the app does not do",
    (_route, html) => {
      expect(text(html)).not.toMatch(/\bRSVP/i);
      // An RSVP state drawn as a chip ("Going"), not only the word.
      expect(text(html)).not.toMatch(/\bGoing\b/);
      expect(text(html)).not.toMatch(/\bpay (your )?dues\b/i);
    },
  );

  it("names the referral offer on the Chapters page only (Paul, 2026-12-02)", () => {
    const offer = /another chapter in|two free months|bring in another/i;
    for (const [route, html] of PAGES) {
      if (route === "/chapters") {
        expect(text(html)).toContain("Bring in another chapter");
        expect(html).toContain(`href="${landingAuthUrls().chapterPlanUrl}"`);
      } else if (route !== "/changelog")
        expect(text(main(html)), route).not.toMatch(offer);
    }
  });
});

describe("/pricing", () => {
  const body = main(page("/pricing"));

  it("has the price for each month, June and July or off, and the year's for all twelve", () => {
    const months = [...body.matchAll(/<li[^>]*>(.*?)<\/li>/g)].map(([, li]) =>
      text(li!).trim(),
    );
    expect(months.filter((m) => /^\$39 +\w{3}$/.test(m))).toHaveLength(10);
    expect(months.filter((m) => /^\$39 +or off +(Jun|Jul)$/.test(m))).toEqual(
      expect.arrayContaining([
        expect.stringContaining("Jun"),
        expect.stringContaining("Jul"),
      ]),
    );
    expect(text(body)).toContain("$390 for all twelve months");
  });

  it("says what a chapter keeps when it doesn't pay: chat, and the rest to read", () => {
    expect(text(body)).toContain(
      "You keep chat, and everything else is read only.",
    );
  });
});

describe("the pages for one feature", () => {
  const shown = (route: string) => text(page(route));

  it.each(FEATURES.map((feature) => feature.href))(
    "%s gives the price once, after everything it shows",
    (route) => {
      const html = page(route);
      expect(text(html).split(PRICE_LINE)).toHaveLength(2);
      expect(html.indexOf(PRICE_LINE.slice(0, 20))).toBeGreaterThan(
        html.lastIndexOf("<h2"),
      );
    },
  );

  it("says who gets the reminder, and what happens to a recording", () => {
    expect(shown(ROUTES.events)).toContain(
      "Get a reminder before required events",
    );
    expect(shown(ROUTES.meetings)).toContain(
      "The audio is deleted after you post.",
    );
  });

  it("says what Frapp Intelligence can't read", () => {
    expect(shown(ROUTES.ask)).toContain("It only reads what you can open");
    expect(shown(ROUTES.ask)).toContain("It never reads your DMs.");
  });
});

describe("what a page leaves off", () => {
  // Because the app doesn't do it, or it isn't true of every chapter. The
  // spec's § Section inventory has each page's list.
  it.each([
    [
      ROUTES.chat,
      /import|voice messages?|anonymous|read receipts?|seen by|end-to-end/i,
    ],
    [ROUTES.events, /check(s|ed)? (yourself |themselves )?in\b|two-way|\bsync/i],
    [
      ROUTES.meetings,
      /who said what|play (it )?back|export|\bPDF\b|desktop app|Android/i,
    ],
    [
      ROUTES.tasks,
      /committee|automatic|every(one|body) (can )?sees?\b|approves? (itself|by itself)/i,
    ],
    [
      ROUTES.documents,
      /search inside|full[- ]text|version history|\bdrive\b|preview|\bscan/i,
    ],
    [
      ROUTES.ask,
      /any source|every source|inside threads|\bscan|(any|every)(one|body) can have it/i,
    ],
    [ROUTES.chapters, /features first|\b\d+ (members|people)\b/i],
    [ROUTES.about, /every message/i],
    [
      ROUTES.compareGroupMe,
      /Android|text messages?|texting|\bSMS\b|without the app|import/i,
    ],
    [ROUTES.compareDiscord, /Android|import/i],
  ] as const)("%s claims none of it", (route, claims) => {
    const [, html, metadata] = PAGES.find(([r]) => r === route)!;
    expect([text(html), ...headStrings(metadata)].join(" ")).not.toMatch(
      claims,
    );
  });
});

describe("/councils", () => {
  const html = page("/councils");
  const shown = text(html);

  // Paul, 2026-12-24: "Put the pricing model somewhere besides the top."
  it("gives the price once, after everything it shows", () => {
    expect(shown.match(/\$/g)).toHaveLength(2);
    expect(shown.indexOf(COUNCIL_PRICE_LINE)).toBeGreaterThan(
      shown.indexOf("You pick what the school sees"),
    );
  });

  it("never says Frapp handles bids, and names no kind of council work Frapp doesn't do", () => {
    expect(shown).not.toMatch(/\bbids?\b/i);
    expect(shown).not.toMatch(/\b(single sign-on|SSO|matching)\b/i);
  });

  it("starts with numbers shared with the school, and nobody's name", () => {
    const window = html.slice(
      html.indexOf('aria-label="What the school sees"'),
    );
    expect(text(window)).toContain("214 signed up");
    expect(text(window)).not.toContain("Owen Nguyen");
  });
});

describe("/apps", () => {
  it("names every platform, Android as on the way, and has no download button until the stores open", () => {
    const html = page("/apps");
    for (const p of ["iPhone", "Mac", "Windows", "Web"])
      expect(text(main(html))).toContain(p);
    expect(text(main(html))).toContain("Android On the way");
    expect(html).not.toMatch(/apps\.apple\.com|play\.google\.com|\.dmg|\.exe/);
    expect(text(main(html))).not.toMatch(/download/i);
  });
});

describe("compare pages", () => {
  it.each(Object.entries(COMPARE_PAGES))(
    "%s draws ticks only, one row each, no desktop row",
    (_key, p) => {
      const html = page(
        _key === "groupme" ? ROUTES.compareGroupMe : ROUTES.compareDiscord,
      );
      const body = html.slice(html.indexOf("<tbody"), html.indexOf("</tbody>"));
      expect(body.match(/<tr/g)).toHaveLength(p.rows.length);
      // GroupMe has Mac and Windows apps; no row may say otherwise.
      expect(text(body)).not.toMatch(/desktop|mac|windows/i);
      for (const row of p.rows) expect(text(body)).toContain(row.label);
    },
  );

  it.each(Object.entries(COMPARE_PAGES))(
    "%s exposes Yes/No via .sr-only without roleless aria-label or role=img on ticks",
    (_key, p) => {
      const html = page(
        _key === "groupme" ? ROUTES.compareGroupMe : ROUTES.compareDiscord,
      );
      const body = html.slice(html.indexOf("<tbody"), html.indexOf("</tbody>"));
      expect(body).not.toContain("aria-label=");
      expect(body).not.toContain('role="img"');

      const expectedYes = p.rows.reduce(
        (n, r) => n + (r.other ? 1 : 0) + (r.frapp ? 1 : 0),
        0,
      );
      const expectedNo = p.rows.length * 2 - expectedYes;
      expect(
        body.match(/<span class="sr-only">Yes<\/span>/g) ?? [],
      ).toHaveLength(expectedYes);
      expect(
        body.match(/<span class="sr-only">No<\/span>/g) ?? [],
      ).toHaveLength(expectedNo);
      expect(
        body.match(/<span class="[^"]*dash[^"]*" aria-hidden="true">/g) ?? [],
      ).toHaveLength(expectedNo);
      expect(
        body.match(/<span class="[^"]*tick[^"]*" aria-hidden="true">/g) ?? [],
      ).toHaveLength(expectedYes);
    },
  );
});

describe("/changelog", () => {
  const changelog = page("/changelog");

  it("shows every entry and every line of the app's What's new", () => {
    const shown = text(changelog);
    expect(RELEASE_NOTES.length).toBeGreaterThan(0);
    for (const note of RELEASE_NOTES) {
      expect(shown).toContain(formatReleaseNoteDate(note.date));
      expect(changelog).toContain(`dateTime="${note.date}"`);
      expect(shown).toContain(note.title);
      for (const group of releaseNoteGroups(note)) {
        if (group.label) expect(shown).toContain(group.label);
        for (const change of group.lines) expect(shown).toContain(change);
      }
    }
  });

  it("draws each line as a card led by its area, as the apps' What's new does (#6278)", () => {
    const lines = RELEASE_NOTES.flatMap((note) =>
      releaseNoteGroups(note).flatMap((group) => group.lines),
    );
    const cards = main(changelog).match(/<li class="note-card">/g) ?? [];
    expect(cards).toHaveLength(lines.length);
    for (const line of lines) {
      const html = renderToStaticMarkup(
        createElement(ReleaseNoteChangeCard, { line }),
      );
      const { area, label } = releaseNoteArea(line);
      expect(html).toContain(`d="${NAV_GLYPHS[area].back}"`);
      expect(html).toContain(`d="${NAV_GLYPHS[area].front}"`);
      expect(text(html)).toContain(`${label} ${line}`);
    }
  });
});

describe("/about", () => {
  it("asks for feedback and points at Support from its own body (#3869)", () => {
    const body = main(page("/about"));
    expect(body).toContain(
      'href="mailto:team@frapp.live?subject=Feedback%20on%20Frapp"',
    );
    expect(body).toMatch(/href="\/support"[^>]*>Get support</);
  });
});

describe("the sitemap", () => {
  it("lists every page a visitor can land on", () => {
    const urls = sitemap().map((e) => e.url);
    for (const [route] of PAGES) {
      if (route === "(not found)") continue;
      expect(urls).toContain(
        route === "/" ? `${SITE_URL}/` : `${SITE_URL}${route}`,
      );
    }
  });

  it("gives every page it lists a canonical equal to its sitemap URL", () => {
    const canonicals = new Map(
      PAGES.map(([route, , metadata]) => [
        route,
        (route === "/" ? homeMetadata : metadata)?.alternates?.canonical,
      ]),
    );
    // The root layout's `metadataBase` is `new URL(SITE_URL)` (it loads fonts,
    // so the spec cannot import it; robots.spec.ts reads its source).
    const base = new URL(SITE_URL);
    for (const { url } of sitemap()) {
      const route = new URL(url).pathname;
      const canonical = canonicals.get(route);
      expect(canonical, route).toBeTypeOf("string");
      expect(new URL(canonical as string, base).href).toBe(url);
    }
  });
});

describe("the home page's search data (#7939)", () => {
  it("puts the home description in the <head>, Open Graph and Twitter", () => {
    // The layout loads fonts, so the spec reads its source.
    const layout = readFileSync(join(__dirname, "layout.tsx"), "utf8");
    expect(layout.match(/^\s*description: HOME_DESCRIPTION,$/gm)).toHaveLength(
      3,
    );
    expect(HOME_DESCRIPTION).toMatch(/fraternities and sororities/);
  });

  it("carries one JSON-LD graph on the served host", () => {
    const json = /<script type="application\/ld\+json">([^<]*)<\/script>/.exec(
      page("/"),
    )?.[1];
    const graph = JSON.parse(json!)["@graph"] as Record<string, unknown>[];
    expect(graph.map((n) => n["@type"])).toEqual([
      "SoftwareApplication",
      "Organization",
      "WebSite",
    ]);
    for (const node of graph) expect(node.url).toBe(`${SITE_URL}/`);
    expect(graph[0]?.description).toBe(HOME_DESCRIPTION);
  });
});

describe("search wording (#7939)", () => {
  // Every listed page's description says who Frapp is for, in the words
  // people search with; the legal and support pages and What's new are about
  // the service, not the pitch.
  const PITCH = PAGES.filter(
    ([route]) =>
      ![
        "/terms",
        "/privacy",
        "/ferpa",
        "/support",
        "/changelog",
        "(not found)",
      ].includes(route),
  );
  it.each(PITCH)(
    "%s names fraternities or sororities in its description",
    (route, _html, metadata) => {
      const description =
        route === "/" ? HOME_DESCRIPTION : String(metadata?.description);
      expect(description).toMatch(/fraternit|sororit/i);
    },
  );
});
