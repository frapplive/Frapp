import { z } from "zod";
import { COMPOSER_CARD_WORDS, MESSAGE_MENU_WORDS } from "./chat-view-words";
import { parseDriveFileLink } from "./drive-file-link";
import { PRODUCTION_APP_ORIGIN } from "./invite-token";
import { bareUrls, linkHost } from "./message-urls";
import { googleDocsType, type GoogleDocsType } from "./sign-up-links";

/**
 * Web addresses in a Frapp Intelligence answer (#8555, Paul 2026-12-21;
 * `spec/behavior/ai.md` § Links in an answer).
 *
 * An address a model wrote is never a link by itself: text planted in a
 * source could have it write any address it likes, with any words over it
 * (`frapp-internal/security/ai-injection.mdx`, #5429). So the server lists the
 * ones that stand, `AskAnswer.links`: each is word for word in a source the
 * answer cites, which the asker can open and read for themselves. A client
 * makes a link of a listed address and nothing else; any other address stays
 * the plain text it was.
 */

/** The most links one answer lists, and so the most rows its card has. */
export const ASK_LINKS_MAX = 3;

export const AskLinkSchema = z.object({
  /** Exactly as the answer's `text` and the source write it. */
  url: z.string(),
  /** The page's own title, when the message that posted it has a preview. */
  title: z.string().nullable(),
  /** Index into `sources`: where it was posted or written. */
  source: z.number().int().min(0),
  /**
   * The message in that source has a preview picture of this address, read
   * the way the message's own card reads it.
   */
  has_image: z.boolean(),
});
export type AskLink = z.infer<typeof AskLinkSchema>;

/**
 * The one open task of the asker's that the answer cites, for "Attach to
 * task" on its links. Null when it cites none or more than one, or when the
 * asker can't edit tasks. A hint: a client reads the task before it offers
 * anything, and the edit is checked as any edit is.
 */
export const AskLinkTaskSchema = z.object({
  id: z.string(),
  title: z.string(),
});
export type AskLinkTask = z.infer<typeof AskLinkTaskSchema>;

/**
 * An address in a source, unless the source was cut in the middle of it.
 * Text over a read's limit is cut and ends "..." or "…", so one that runs
 * into either, with whatever it gave back in between, is missing its end.
 */
function wholeAddresses(text: string): Set<string> {
  return new Set(
    bareUrls(text)
      .filter(({ end }) => {
        const rest = /[^\s<]*/y;
        rest.lastIndex = end;
        return !/\.{3}|…/.test(rest.exec(text)?.[0] ?? "");
      })
      .map(({ href }) => href),
  );
}

/**
 * The addresses in an answer that also stand, character for character, in a
 * source it cites: in the answer's order, each once, at most
 * {@link ASK_LINKS_MAX}, with every source that has it.
 */
export function askLinkAddresses(
  text: string,
  sources: readonly string[],
): { url: string; sources: number[] }[] {
  const inSources = sources.map(wholeAddresses);
  const found = new Map<string, number[]>();
  for (const { href } of bareUrls(text)) {
    if (found.has(href)) continue;
    const at = inSources.flatMap((held, index) =>
      held.has(href) ? [index] : [],
    );
    if (at.length > 0) found.set(href, at);
    if (found.size === ASK_LINKS_MAX) break;
  }
  return [...found].map(([url, at]) => ({ url, sources: at }));
}

/** Google's own products on `docs.google.com`. */
const GOOGLE_SITES: Record<GoogleDocsType, string> = {
  forms: "Google Forms",
  spreadsheets: "Google Sheets",
  document: "Google Docs",
  presentation: "Google Slides",
};

/**
 * A site this build knows by its address, as people call it: Google's file
 * and form hosts, and Frapp's own. Read from the address alone, since any
 * page can name itself "Google Drive".
 */
function knownSite(url: string): string | null {
  const host = linkHost(url);
  if (host === linkHost(PRODUCTION_APP_ORIGIN)) return "Frapp";
  if (host === "drive.google.com") return "Google Drive";
  if (host === "forms.gle") return "Google Forms";
  if (host !== "docs.google.com") return null;
  const type = googleDocsType(new URL(url).pathname);
  return type ? GOOGLE_SITES[type] : "Google Drive";
}

/**
 * Whether a link is one Google Drive file Documents could take a copy of. A
 * Google Form or Drawing is a Drive file too, but there is nothing to copy
 * (`google-drive-link.service.ts` refuses both), so neither is offered.
 */
export function isDriveFileLink(url: string): boolean {
  if (parseDriveFileLink(url)?.kind !== "file") return false;
  return !/\/(?:forms|drawings)\//i.test(new URL(url).pathname);
}

/** A Drive file whose page gave no name, usually because it is private. */
const ASK_LINK_DRIVE_FILE = "Google Drive file";

/** What a link reads as, in the sentence and on the card. */
export function askLinkName(link: Pick<AskLink, "url" | "title">): string {
  const title = link.title?.trim();
  if (title) return title;
  if (isDriveFileLink(link.url)) return ASK_LINK_DRIVE_FILE;
  return knownSite(link.url) ?? linkHost(link.url);
}

/**
 * Where a link goes, under its name: the address's own host, never the name
 * the page gives itself, which any page can make "Google Drive". A site this
 * build knows (`knownSite`) reads by its name once the page's title says the
 * rest. Null when the name already is the host.
 */
export function askLinkSite(
  link: Pick<AskLink, "url" | "title">,
): string | null {
  const host = linkHost(link.url);
  const site = link.title?.trim() ? knownSite(link.url) : null;
  if (site) return site;
  return askLinkName(link) === host ? null : host;
}

/** Which mark stands for a link: Google Drive's, a form, Frapp or a page. */
export type AskLinkMark = "drive" | "form" | "frapp" | "page";

export function askLinkMark(url: string): AskLinkMark {
  const site = knownSite(url);
  if (site === "Google Forms") return "form";
  if (site === "Frapp") return "frapp";
  return site ? "drive" : "page";
}

/** The words on a link's card and in its menu, the same on both apps. */
export const ASK_LINK_WORDS = {
  /** What the card is, for a screen reader. */
  links: "Links",
  addToDocuments: "Add to Documents",
  inDocuments: "In Documents",
  /** The web card's button; the menu names the task (`attachTo`). */
  attachToTask: "Attach to task",
  attachTo: (task: string) => `Attach to ${task}`,
  attachedTo: (task: string) => `Attached to ${task}`,
  onYourTask: "On your task",
  sendInChat: COMPOSER_CARD_WORDS.sendInChat,
  goToMessage: "Go to message",
  copyLink: MESSAGE_MENU_WORDS.copyLink,
  linkCopied: MESSAGE_MENU_WORDS.linkCopied,
} as const;

/** The folder picker Add to Documents opens (Paul, 2026-12-21). */
export const LINK_FILING_WORDS = {
  suggested: "Suggested",
  allFolders: "All folders",
  add: "Add",
  /** Why Add is grey. */
  chooseFolder: "Choose a folder",
  chooseRoles: "Choose a role",
  addedTo: (folder: string) => `Added to ${folder}`,
  /** Under a folder read by the channel's own readers. */
  sameAsChannel: (channel: string) => `Same people as #${channel}`,
  sameAsFolder: "Same as folder",
  onlyChannel: (channel: string) => `Only #${channel}`,
  onlyChannelLine: (channel: string) => `Only people who can see #${channel}`,
  whereLinkWas: "Where the link was posted",
  chosenRoles: "Chosen roles",
  /** Who will see the file, said before Add. */
  samePeople: (channel: string) =>
    `The same people who saw the link in #${channel}.`,
  wider: (who: string, channel: string) =>
    `${who} will see it. The link was only in #${channel}.`,
  widerUnnamed: (channel: string) =>
    `People outside #${channel} will see it. The link was only in #${channel}.`,
  /** The same for a link written in a document. */
  widerThanDocument: (who: string) =>
    `${who} will see it. Fewer people can see the document it came from.`,
  widerThanDocumentUnnamed:
    "More people will see it than can see the document it came from.",
  narrower: (channel: string) =>
    `Not everyone in #${channel} will see it here.`,
  channelOnly: (channel: string) =>
    `Only people who can see #${channel} will see it.`,
  rolesOnly: "Only the roles you choose will see it.",
  audience: (who: string) => `${who} will see it.`,
} as const;
