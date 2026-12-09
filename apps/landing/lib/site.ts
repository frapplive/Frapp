import type { NavGlyphName } from "@repo/theme/nav-glyphs";

/**
 * The site's version stamp (#6138). Every page view, call to action and
 * waitlist sign-up carries it, so versions of the site can be compared once
 * enough people have seen each. Change it whenever the site's pitch changes
 * enough to be worth comparing; the waitlist API takes 1 to 40 of
 * `[A-Za-z0-9._-]` (`WAITLIST_SITE_VERSION_PATTERN`).
 */
export const SITE_VERSION = "2026-12-a";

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
