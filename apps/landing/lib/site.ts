import type { NavGlyphName } from "@repo/theme/nav-glyphs";
import {
  BILLING_PLANS,
  FOUNDING_CHAPTER_COUNT,
  planPrice,
} from "@repo/validation";

/**
 * The site's version stamp (#6138). Every page view and call to action
 * carries it, so versions of the site can be compared once enough people have
 * seen each. Change it whenever the site's pitch changes enough to be worth
 * comparing.
 */
export const SITE_VERSION = "2026-12-b";

/**
 * The host the site is served at. The apex (frapp.live) redirects here, so
 * every absolute URL the site hands a crawler (sitemap, robots.txt,
 * canonicals through `metadataBase`, structured data) names this one host.
 */
export const SITE_URL = "https://www.frapp.live";

/**
 * What the home `<head>` says Frapp is, in the words people search with
 * (#7939). The visible headline and the share card keep the taglines.
 */
export const HOME_TITLE =
  "Frapp: the chapter app for fraternities and sororities";
export const HOME_DESCRIPTION =
  "Frapp is the chapter app for fraternities and sororities: channels and direct messages, and what gets said there turns into events, attendance, tasks, minutes and answers.";

/*
 * The price (Paul, 2026-12-22, and the year's on 2026-12-23), in the app's own
 * amounts: every page that states it reads it from here. "Free" and what comes
 * after it always go in one sentence, so nobody reads the first half alone.
 */
export const MONTHLY_CENTS = BILLING_PLANS.pro.prices.month.cents;
export const PRICE = planPrice("pro", "month");
export const MONTHLY_PRICE = `${PRICE} a month`;
/** A year costs what ten months do, and covers all twelve. */
export const YEARLY_PRICE = planPrice("pro", "year");
export const FREE_UNTIL = "August 31, 2027";
export const PRICE_LINE = `The first ${FOUNDING_CHAPTER_COUNT} chapters are free until ${FREE_UNTIL}, then it's ${MONTHLY_PRICE}`;
/** The same sentence as a heading, with its date kept on one line. */
export const PRICE_HEADING = PRICE_LINE.replace(
  FREE_UNTIL,
  FREE_UNTIL.replaceAll(" ", "\u00a0"),
);
export const PRICE_DETAIL = `The ${PRICE} covers everybody in your chapter, with Frapp Intelligence included, and ${YEARLY_PRICE} pays for the whole year. You don't need a card to start, so you can set it up tonight by yourself and invite your exec board when you like how it looks.`;

/** What a council that runs recruitment pays. */
export const COUNCIL_PRICE_LINE = `${BILLING_PLANS.council.name} is ${planPrice("council", "month")} a month or ${planPrice("council", "year")} a year, and the first 30 days are free. Chapter plans are separate.`;

/** What Frapp is, under the brand in the footer. */
export const FOOTER_LINE =
  "A chat app for your chapter with the calendar, meetings, tasks and files in it.";

/**
 * The brand tagline (`spec/ui/brand-identity.md` §1), which the home
 * `<head>` and the share card carry. Changing it is the owner's call.
 */
export const BRAND_TAGLINE = "Ask your chapter anything.";

export type FeatureLink = {
  name: string;
  href: string;
  /** The app's own nav glyph; `null` draws the crest (Ask is Frapp itself). */
  glyph: NavGlyphName | null;
};

export const FEATURES: readonly FeatureLink[] = [
  { name: "Chat", href: "/chat", glyph: "chat" },
  { name: "Events", href: "/events", glyph: "events" },
  { name: "Tasks", href: "/tasks", glyph: "tasks" },
  { name: "Meetings", href: "/minutes", glyph: "meetings" },
  { name: "Documents", href: "/documents", glyph: "documents" },
  { name: "Ask", href: "/ask", glyph: null },
];

/** What Frapp runs on today. Android is in Google's closed test, so it is only "on the way". */
export const PLATFORMS = ["iPhone", "Mac", "Windows", "Web"] as const;

export const ROUTES = {
  home: "/",
  pricing: "/pricing",
  councils: "/councils",
  chat: "/chat",
  events: "/events",
  tasks: "/tasks",
  meetings: "/minutes",
  documents: "/documents",
  ask: "/ask",
  chapters: "/chapters",
  apps: "/apps",
  about: "/about",
  compare: "/compare/groupme",
  compareGroupMe: "/compare/groupme",
  compareDiscord: "/compare/discord",
  changelog: "/changelog",
  support: "/support",
  privacy: "/privacy",
  terms: "/terms",
  ferpa: "/ferpa",
} as const;
