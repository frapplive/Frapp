import type { NavGlyphName } from "@repo/theme/nav-glyphs";

/**
 * The site's version stamp (#6138). Every page view, call to action and
 * waitlist sign-up carries it, so versions of the site can be compared once
 * enough people have seen each. Change it whenever the site's pitch changes
 * enough to be worth comparing; the waitlist API takes 1 to 40 of
 * `[A-Za-z0-9._-]` (`WAITLIST_SITE_VERSION_PATTERN`).
 */
export const SITE_VERSION = "2026-12-a";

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
export const HOME_TITLE = "Frapp: the chapter app for fraternities and sororities";
export const HOME_DESCRIPTION =
  "Frapp is the chapter app for fraternities and sororities: channels and direct messages, and what gets said there turns into events, attendance, tasks, minutes and answers.";

/** The site's headline: Home's hero and the footer under the brand. */
export const TAGLINE = "The group chat that remembers.";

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
  { name: "Minutes", href: "/minutes", glyph: "meetings" },
  { name: "Documents", href: "/documents", glyph: "documents" },
  { name: "Ask", href: "/ask", glyph: null },
];

export const PLATFORMS = ["iPhone", "Android", "Mac", "Windows", "Web"] as const;

export const ROUTES = {
  home: "/",
  joined: "/joined",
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
