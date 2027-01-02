import { PRODUCTION_APP_ORIGIN } from "./invite-token";
import {
  CHAT_LINK_CHANNEL_PARAM,
  CHAT_LINK_MESSAGE_PARAM,
  CHAT_LINK_PATH,
} from "./message-link";
import { linkHost } from "./message-urls";
import { appLinkParams, isOnOneOfOrigins } from "./native-app";
import {
  LINK_NOT_WORKING_CAPTION,
  normalizeProofLink,
  proofLinkOpens,
  TASK_PROOF_LINK_MAX,
} from "./task-proof";

/**
 * A Frapp link (Paul 2026-11-22, `spec/behavior/frapp-links.md`): one thing
 * a task or an event points at, drawn one way on both apps. It is a web
 * address, or one of the chapter's own records: a Chapter Files document,
 * a meeting's minutes, an event, or a chat message.
 *
 * - A record link stores the record's id. Its name is read live, for the
 *   member looking (`POST /v1/frapp-links/resolve`), so a rename shows
 *   everywhere, a deleted record reads "Removed", and a member who can't open
 *   it never sees its name. A task's record link stores no title at all. An
 *   event's always carries one, as the event contract has since #4934, but
 *   only the kind's own word ("Document", "Minutes"), never a record's name:
 *   phone builds from before Frapp links draw it to every member.
 * - A web link stores its address and a title (its domain when none was
 *   typed). Frapp never fetches it.
 *
 * Events' attachments (#4934) were the first of these and are now this same
 * list (`EventAttachment` is `FrappLink`).
 */

/** Links on one task or one event (the tables' checks hold the same number). */
export const FRAPP_LINKS_MAX = 10;
/** A web link's title, as a member reads it in the list. */
export const FRAPP_LINK_TITLE_MAX = 120;
/** Links one resolve reads at once: a task's, plus room for an Ask card's. */
export const FRAPP_LINKS_RESOLVE_MAX = 40;

export const FRAPP_LINK_KINDS = [
  "link",
  "document",
  "minutes",
  "event",
  "message",
] as const;
export type FrappLinkKind = (typeof FRAPP_LINK_KINDS)[number];

/** The record kinds: every kind but a web link. */
export const FRAPP_RECORD_LINK_KINDS = [
  "document",
  "minutes",
  "event",
  "message",
] as const;
export type FrappRecordLinkKind = (typeof FRAPP_RECORD_LINK_KINDS)[number];

/** A titled web address. */
export interface FrappWebLink {
  id: string;
  kind: "link";
  url: string;
  title: string;
}

/**
 * A Chapter Files document. `title` is set only on an event's, and is the
 * kind's word ("Document"), for older phone builds. The live name always
 * comes from resolve.
 */
export interface FrappDocumentLink {
  id: string;
  kind: "document";
  document_id: string;
  title?: string;
}

/** A meeting's minutes (`meetings.id`). `title`: see {@link FrappDocumentLink}. */
export interface FrappMinutesLink {
  id: string;
  kind: "minutes";
  meeting_id: string;
  title?: string;
}

/** An event on the calendar. `title`: see {@link FrappDocumentLink}. */
export interface FrappEventLink {
  id: string;
  kind: "event";
  event_id: string;
  title?: string;
}

/** A chat message, in its channel. `title`: see {@link FrappDocumentLink}. */
export interface FrappMessageLink {
  id: string;
  kind: "message";
  channel_id: string;
  message_id: string;
  title?: string;
}

/** One Frapp link. `id` is the client's, unique within its list. */
export type FrappLink =
  | FrappWebLink
  | FrappDocumentLink
  | FrappMinutesLink
  | FrappEventLink
  | FrappMessageLink;

export type FrappRecordLink = Exclude<FrappLink, FrappWebLink>;

/** What a record link names, without the list's own `id`. */
export type FrappLinkTarget =
  | Omit<FrappDocumentLink, "id" | "title">
  | Omit<FrappMinutesLink, "id" | "title">
  | Omit<FrappEventLink, "id" | "title">
  | Omit<FrappMessageLink, "id" | "title">;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function text(entry: Record<string, unknown>, key: string): string | null {
  const value = entry[key];
  return typeof value === "string" && value.trim() ? value : null;
}

/**
 * A web link's address as Frapp keeps it: trimmed, http or https only, or
 * `null` when it isn't one (`normalizeProofLink`). It is the read's rule too,
 * which keeps a `javascript:` or `data:` address from ever being drawn. A
 * newly attached address must also pass {@link frappWebLinkOpens} (#5883).
 */
export function normalizeFrappLinkUrl(value: string): string | null {
  return normalizeProofLink(value);
}

/**
 * Whether a web link names a public site a member's phone can open: a task
 * proof link's `proofLinkOpens` (#5882, #5883, #5909). `https://test`,
 * `localhost`, an IP address or a reserved name (`.local`, `.test`,
 * `.example`) is refused when it is attached; one
 * stored before the rule is kept, and its row is drawn as text, not a link
 * that opens "server can't be found".
 */
export function frappWebLinkOpens(url: string): boolean {
  return proofLinkOpens(url);
}

/**
 * Why a web address is refused although it is one (#5883): the API's 400 and
 * both apps' words for an address failing {@link frappWebLinkOpens}.
 */
export const FRAPP_LINK_NOT_PUBLIC_MESSAGE =
  "That address won't open on members' phones. Use a public web link, like https://docs.google.com/…";

/**
 * A web link's title as the API takes it: whitespace collapsed and cut to
 * `FRAPP_LINK_TITLE_MAX`.
 */
export function frappLinkTitle(title: string): string {
  return title.replace(/\s+/g, " ").trim().slice(0, FRAPP_LINK_TITLE_MAX);
}

/**
 * A web link's title when its adder left it empty: its domain
 * ("docs.google.com"), the way a pasted link reads in chat.
 */
export function frappWebLinkTitle(title: string, url: string): string {
  return frappLinkTitle(title) || frappLinkTitle(linkHost(url));
}

/**
 * Why a pasted address can't be attached, or `null` when it can: the form's
 * words for `normalizeFrappLinkUrl`'s refusals and `frappWebLinkOpens`'s.
 */
export function frappLinkUrlProblem(value: string): string | null {
  const trimmed = value.trim();
  if (!trimmed) return "Paste a web address.";
  if (trimmed.length > TASK_PROOF_LINK_MAX) {
    return `That link is too long to attach (over ${TASK_PROOF_LINK_MAX} characters).`;
  }
  const url = normalizeFrappLinkUrl(trimmed);
  if (!url) return "Paste a web address starting with http:// or https://.";
  return frappWebLinkOpens(url) ? null : FRAPP_LINK_NOT_PUBLIC_MESSAGE;
}

function withTitle<T extends FrappLink>(
  link: T,
  entry: Record<string, unknown>,
): T {
  const title = text(entry, "title");
  return title ? { ...link, title } : link;
}

/**
 * One stored entry as both apps and the API read it, or `null` when it isn't
 * one. The lists have no response schema, so an entry that isn't a link, or
 * a kind this build doesn't know, is skipped rather than drawn broken. A web
 * link's address is checked again here, not only on save: a row written some
 * other way must never put a `javascript:` or `data:` address under a tap.
 */
export function readFrappLink(entry: unknown): FrappLink | null {
  if (!isRecord(entry)) return null;
  const id = text(entry, "id");
  if (!id) return null;
  switch (entry.kind) {
    case "link": {
      const url = normalizeFrappLinkUrl(text(entry, "url") ?? "");
      if (!url) return null;
      const title = text(entry, "title") ?? linkHost(url);
      return { id, kind: "link", url, title };
    }
    case "document": {
      const documentId = text(entry, "document_id");
      return documentId
        ? withTitle({ id, kind: "document", document_id: documentId }, entry)
        : null;
    }
    case "minutes": {
      const meetingId = text(entry, "meeting_id");
      return meetingId
        ? withTitle({ id, kind: "minutes", meeting_id: meetingId }, entry)
        : null;
    }
    case "event": {
      const eventId = text(entry, "event_id");
      return eventId
        ? withTitle({ id, kind: "event", event_id: eventId }, entry)
        : null;
    }
    case "message": {
      const channelId = text(entry, "channel_id");
      const messageId = text(entry, "message_id");
      return channelId && messageId
        ? withTitle(
            {
              id,
              kind: "message",
              channel_id: channelId,
              message_id: messageId,
            },
            entry,
          )
        : null;
    }
    default:
      return null;
  }
}

/** A stored list, read as {@link readFrappLink} reads each entry. */
export function readFrappLinks(value: unknown): FrappLink[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((entry) => {
    const link = readFrappLink(entry);
    return link ? [link] : [];
  });
}

/**
 * What a link points at, as one string: the same record (or address) gives
 * the same key whatever its list id, so a list holds each once and a resolve
 * answer matches back to its rows. `document:<id>`, `minutes:<id>`,
 * `event:<id>`, `message:<id>`, `link:<url>`.
 */
export function frappLinkKey(
  link: FrappLinkTarget | Pick<FrappWebLink, "kind" | "url">,
): string {
  switch (link.kind) {
    case "link":
      return `link:${link.url}`;
    case "document":
      return `document:${link.document_id}`;
    case "minutes":
      return `minutes:${link.meeting_id}`;
    case "event":
      return `event:${link.event_id}`;
    case "message":
      return `message:${link.message_id}`;
  }
}

/** Whether `links` already holds what `next` points at. */
export function frappLinksHold(
  links: readonly FrappLink[],
  next: FrappLinkTarget | Pick<FrappWebLink, "kind" | "url">,
): boolean {
  const key = frappLinkKey(next);
  return links.some((link) => frappLinkKey(link) === key);
}

/** The record part of a link: what a resolve asks about. */
export function frappLinkTarget(link: FrappRecordLink): FrappLinkTarget {
  switch (link.kind) {
    case "document":
      return { kind: "document", document_id: link.document_id };
    case "minutes":
      return { kind: "minutes", meeting_id: link.meeting_id };
    case "event":
      return { kind: "event", event_id: link.event_id };
    case "message":
      return {
        kind: "message",
        channel_id: link.channel_id,
        message_id: link.message_id,
      };
  }
}

export function isFrappRecordLink(link: FrappLink): link is FrappRecordLink {
  return link.kind !== "link";
}

/** A link with a title on every kind, the shape an event's list is written in. */
export type FrappTitledLink = FrappLink & { title: string };

/**
 * The list as an event write sends it: every entry carries a title, since
 * the event contract has required one since #4934. A record's is its kind's
 * word, never its name (the API sets the same), so no write copies a name a
 * reader might not see.
 */
export function withEventLinkTitles(
  links: readonly FrappLink[],
): FrappTitledLink[] {
  return links.map((link): FrappTitledLink =>
    link.kind === "link"
      ? link
      : { ...link, title: FRAPP_LINK_COPY.kindNames[link.kind] },
  );
}

/**
 * Whether two lists hold the same links in the same order: each entry's id,
 * what it points at, and a web link's title. Key order and an event record's
 * stored title don't count, so a list read back from the database compares
 * equal to the one that wrote it.
 */
export function sameFrappLinks(
  a: readonly FrappLink[],
  b: readonly FrappLink[],
): boolean {
  return (
    a.length === b.length &&
    a.every((link, index) => {
      const other = b[index]!;
      return (
        link.id === other.id &&
        frappLinkKey(link) === frappLinkKey(other) &&
        (link.kind !== "link" ||
          (other.kind === "link" && link.title === other.title))
      );
    })
  );
}

/** The list with `target` added at the end under a new id, unless it is full or holds it already. */
export function withFrappLink(
  links: readonly FrappLink[],
  target: FrappLinkTarget | Omit<FrappWebLink, "id"> | Omit<FrappLink, "id">,
  newId: () => string,
): FrappLink[] {
  if (
    links.length >= FRAPP_LINKS_MAX ||
    frappLinksHold(links, target as FrappLinkTarget)
  ) {
    return [...links];
  }
  return [...links, { ...target, id: newId() } as FrappLink];
}

// ---------------------------------------------------------------------------
// Where a link opens, and a pasted Frapp address read back into one
// ---------------------------------------------------------------------------

/** `/documents?document=<id>` opens that file in the web viewer. */
export const DOCUMENT_LINK_PATH = "/documents";
export const DOCUMENT_LINK_PARAM = "document";
/**
 * A file's page on the web: `/documents?document=<id>` opens it in the
 * viewer. A Frapp link to a document and Resources' Copy link read it.
 */
export function documentWebHref(documentId: string): string {
  return `${DOCUMENT_LINK_PATH}?${DOCUMENT_LINK_PARAM}=${encodeURIComponent(documentId)}`;
}

/** `/documents?view=backwork` is Backwork, inside Resources. */
export const DOCUMENTS_VIEW_PARAM = "view";
export const BACKWORK_VIEW = "backwork";
/**
 * A Backwork file on the web: `/documents?view=backwork&document=<id>`. The
 * view comes first, and says the id is no document's.
 */
export function backworkFileWebHref(resourceId: string): string {
  return `${DOCUMENT_LINK_PATH}?${DOCUMENTS_VIEW_PARAM}=${BACKWORK_VIEW}&${DOCUMENT_LINK_PARAM}=${encodeURIComponent(resourceId)}`;
}

/** `/events?event=<id>` opens that event's sheet on the web. */
export const EVENT_LINK_PATH = "/events";
export const EVENT_LINK_PARAM = "event";

/**
 * An event's page on the web: `/events?event=<id>` opens its sheet on the
 * Events page. The one builder: a Frapp link to an event, the legacy
 * dashboard's `eventDeepLink` and the new look's chat event card read it.
 */
export function eventWebHref(eventId: string): string {
  return `${EVENT_LINK_PATH}?${EVENT_LINK_PARAM}=${encodeURIComponent(eventId)}`;
}
/** A council's event opens beside a chapter's Calendar (#8909). */
export const COUNCIL_VISIT_PARAM = "council";
/** `/events?council=<id>`: a council's event, as its chapters see it. */
export function councilVisitWebHref(eventId: string): string {
  return `${EVENT_LINK_PATH}?${COUNCIL_VISIT_PARAM}=${encodeURIComponent(eventId)}`;
}
/** On the council's own Calendar, `/council-events`. */
export const COUNCIL_EVENT_PARAM = "council-event";
/** `/council-events?council-event=<id>`: the event, as the council runs it. */
export function councilEventWebHref(eventId: string): string {
  return `/council-events?${COUNCIL_EVENT_PARAM}=${encodeURIComponent(eventId)}`;
}
/** Minutes open in the new look's one-page editor in Calendar's place (#7288). */
export const MINUTES_EDITOR_PARAM = "minutes";
/** `/events?minutes=<id>`: those minutes in the one-page editor. */
export function minutesEditorWebHref(meetingId: string): string {
  return `${EVENT_LINK_PATH}?${MINUTES_EDITOR_PARAM}=${encodeURIComponent(meetingId)}`;
}
/**
 * `/events?meeting=<id>`, an old address of posted minutes with no event: the
 * web sends it on to `/meetings/<id>` (`flip-map.js`), and the phone opens it.
 */
export const MEETING_MINUTES_PARAM = "meeting";
/** `/meetings/<id>` is that meeting's minutes on the web. */
export const MINUTES_LINK_PATH_PREFIX = "/meetings/";

/** A meeting's minutes on the web: `/meetings/<id>`. */
export function minutesWebHref(meetingId: string): string {
  return `${MINUTES_LINK_PATH_PREFIX}${encodeURIComponent(meetingId)}`;
}
/** `/meetings/<id>/transcript`: what was said in it, beside its minutes. */
export function minutesTranscriptWebHref(meetingId: string): string {
  return `${minutesWebHref(meetingId)}/transcript`;
}

/**
 * Resources standing in a place on the web: `/documents?folder=<key>`, a
 * folder's id or `gap:<id>` (the new look's Resources, 3C2 #7294), or the
 * top with no key. Resources' address and its Copy link read it.
 */
export function documentsFolderWebHref(key: string | null): string {
  return key
    ? `${DOCUMENT_LINK_PATH}?folder=${encodeURIComponent(key)}`
    : DOCUMENT_LINK_PATH;
}

/**
 * Where a link opens on the web dashboard: the address itself for a web
 * link, and the dashboard's own relative path for a record.
 */
export function frappLinkWebHref(link: FrappLink): string {
  switch (link.kind) {
    case "link":
      return link.url;
    case "document":
      return documentWebHref(link.document_id);
    case "minutes":
      return minutesWebHref(link.meeting_id);
    case "event":
      return eventWebHref(link.event_id);
    case "message":
      return (
        `${CHAT_LINK_PATH}?${CHAT_LINK_CHANNEL_PARAM}=${encodeURIComponent(link.channel_id)}` +
        `&${CHAT_LINK_MESSAGE_PARAM}=${encodeURIComponent(link.message_id)}`
      );
  }
}

/**
 * The record a pasted Frapp address names, or `null` for any other address
 * (Paul 2026-11-22: "a pasted app.frapp.live link resolves to the record").
 * Reads the dashboard's own shapes on `origins` (production's, plus the
 * caller's own): `/documents?document=`, `/meetings/<id>`,
 * `/events?event=` and `/chat?channel=&message=`. A channel link with no
 * message stays a web link.
 */
export function parseFrappAppLink(
  href: string,
  origins: readonly string[] = [PRODUCTION_APP_ORIGIN],
): FrappLinkTarget | null {
  const all = [...new Set([PRODUCTION_APP_ORIGIN, ...origins])];
  const param = (path: string, name: string): string | null =>
    appLinkParams(href, all, path)?.get(name)?.trim() || null;

  const documentId = param(DOCUMENT_LINK_PATH, DOCUMENT_LINK_PARAM);
  // A Backwork file is no document, so its address stays a web link.
  const inBackwork =
    param(DOCUMENT_LINK_PATH, DOCUMENTS_VIEW_PARAM) === BACKWORK_VIEW;
  if (documentId && !inBackwork)
    return { kind: "document", document_id: documentId };

  const eventId = param(EVENT_LINK_PATH, EVENT_LINK_PARAM);
  if (eventId) return { kind: "event", event_id: eventId };

  const channelId = param(CHAT_LINK_PATH, CHAT_LINK_CHANNEL_PARAM);
  const messageId = param(CHAT_LINK_PATH, CHAT_LINK_MESSAGE_PARAM);
  if (channelId && messageId) {
    return { kind: "message", channel_id: channelId, message_id: messageId };
  }

  let url: URL;
  try {
    url = new URL(href.trim());
  } catch {
    return null;
  }
  if (!isOnOneOfOrigins(url, all)) return null;
  const minutes = /^\/meetings\/([^/]+)\/?$/.exec(url.pathname);
  if (minutes?.[1]) {
    let meetingId: string;
    try {
      meetingId = decodeURIComponent(minutes[1]).trim();
    } catch {
      // A malformed escape ("%E0%A4%A") names no meeting.
      return null;
    }
    if (meetingId) return { kind: "minutes", meeting_id: meetingId };
  }
  return null;
}

// ---------------------------------------------------------------------------
// What a resolve answers, and how a row reads
// ---------------------------------------------------------------------------

/**
 * Where a record stands for the member looking: `ok` (named), `removed`
 * (deleted, or never this chapter's), or `hidden` (there, but not theirs to
 * open; its name is never sent).
 */
export const FRAPP_LINK_STATES = ["ok", "removed", "hidden"] as const;
export type FrappLinkState = (typeof FRAPP_LINK_STATES)[number];

/**
 * One record as `POST /v1/frapp-links/resolve` answers it, for the member
 * asking. `title` and the facts below it are null unless `state` is `ok`.
 */
export interface FrappLinkResolved {
  /** {@link frappLinkKey} of the target asked about. */
  key: string;
  state: FrappLinkState;
  /** The document's, event's or meeting's name; the channel's for a message. */
  title: string | null;
  /** The meeting's or event's start, or when the message was sent (ISO). */
  date: string | null;
  /** Who sent the message. Null on every other kind. */
  author: string | null;
  /**
   * A document's folder, for its card in a conversation (#8187). Only on a
   * document the caller may open; absent on every other kind.
   */
  folder?: string | null;
  /**
   * The type a document's file is grouped by (`documentFileType`), for its
   * row's kind word (#7974). Only on a document the caller may open.
   */
  content_type?: string | null;
}

/** The words both apps show on a link row. */
export const FRAPP_LINK_COPY = {
  field: "Attached",
  /** An event page's section of them (#7924). */
  attachments: "Attachments",
  attach: "Attach",
  removed: "Removed",
  hidden: "You don't have access",
  chapterFiles: "Chapter Files",
  /** When a file the picker offers was added: "added September 4". */
  added: (day: string) => `added ${day}`,
  full: `Holds ${FRAPP_LINKS_MAX} attachments.`,
  loadFailed: "Couldn't load. Try again in a moment.",
  /** The picker's one field: it searches files, minutes and events, and takes a pasted address. */
  pickerPlaceholder: "Search or paste a link",
  noMatches: "Nothing here matches.",
  /** The kind's own word, for a record whose name can't be read. */
  kindNames: {
    document: "Document",
    minutes: "Minutes",
    event: "Event",
    message: "Message",
  } satisfies Record<FrappRecordLinkKind, string>,
  /** The lock's hover on a record the reader can't open: "Private document". */
  locked: (kind: FrappRecordLinkKind) =>
    `Private ${FRAPP_LINK_COPY_KIND_WORDS[kind]}`,
} as const;

/** The kinds in a sentence's case, for the lock's hover. */
const FRAPP_LINK_COPY_KIND_WORDS: Record<FrappRecordLinkKind, string> = {
  document: "document",
  minutes: "minutes",
  event: "event",
  message: "message",
};

/** "November 16" (or "November 16, 2025" in another year) for a row, in the reader's zone. */
function rowDate(iso: string, now: Date): string {
  const at = new Date(iso);
  if (Number.isNaN(at.getTime())) return "";
  const sameYear = at.getFullYear() === now.getFullYear();
  return at.toLocaleDateString("en-US", {
    month: "long",
    day: "numeric",
    ...(sameYear ? {} : { year: "numeric" }),
  });
}

/** How one link row reads: its name, the quiet line beside it, and whether it opens. */
export interface FrappLinkRow {
  name: string;
  detail: string | null;
  /**
   * False for a removed or hidden record, or a web link no phone can open
   * (#5883): the row is drawn, never opened.
   */
  opens: boolean;
  /** True while the record's name is still being read. */
  pending: boolean;
}

/**
 * One row's words, the same on both apps: a web link's title and domain;
 * a record's live name and what it is (a file's kind, the meeting's or
 * event's date, "#channel · who"). Before the resolve answers, a record shows
 * its kind's word, as pending: never a stored title, which may be a name a
 * reader can't open. A record the reader can't open keeps its kind's word
 * for a name, and says why under it.
 */
export function frappLinkRow(
  link: FrappLink,
  resolved: FrappLinkResolved | undefined,
  now: Date = new Date(),
  /** A document's kind in a word ("PDF"), which `@repo/hooks` names. */
  fileKind?: string | null,
): FrappLinkRow {
  if (link.kind === "link") {
    // A web link stored before #5883's rule is kept, and drawn as text that
    // says so, so it never opens "server can't be found".
    const opens = frappWebLinkOpens(link.url);
    return {
      name: link.title,
      detail: opens
        ? linkHost(link.url)
        : `${linkHost(link.url)} · ${LINK_NOT_WORKING_CAPTION}`,
      opens,
      pending: false,
    };
  }
  const kindName = FRAPP_LINK_COPY.kindNames[link.kind];
  if (!resolved) {
    return {
      name: kindName,
      detail: null,
      opens: true,
      pending: true,
    };
  }
  if (resolved.state === "removed") {
    return {
      name: FRAPP_LINK_COPY.removed,
      detail: kindName,
      opens: false,
      pending: false,
    };
  }
  if (resolved.state === "hidden") {
    return {
      name: kindName,
      detail: FRAPP_LINK_COPY.hidden,
      opens: false,
      pending: false,
    };
  }
  const name = resolved.title ?? kindName;
  const date = resolved.date ? rowDate(resolved.date, now) : "";
  switch (link.kind) {
    case "document":
      return {
        name,
        detail: fileKind ?? kindName,
        opens: true,
        pending: false,
      };
    case "minutes":
      return {
        name,
        detail: date ? `Minutes · ${date}` : "Minutes",
        opens: true,
        pending: false,
      };
    case "event":
      return {
        name,
        detail: date ? `Event · ${date}` : "Event",
        opens: true,
        pending: false,
      };
    case "message":
      return {
        name: `#${name}`,
        detail:
          [resolved.author, date].filter((part) => part).join(" · ") || null,
        opens: true,
        pending: false,
      };
  }
}

/**
 * The quiet line under a record the picker offers: a file's folder and when
 * it was added ("Finance · added September 4"), minutes and their day, an
 * event's day.
 */
export function frappLinkCandidateDetail(
  record: {
    kind: "document" | "minutes" | "event" | "message";
    date: string | null;
    folder?: string | null;
    author?: string | null;
  },
  now: Date = new Date(),
): string {
  const day = record.date ? rowDate(record.date, now) : "";
  const word = FRAPP_LINK_COPY.kindNames[record.kind];
  switch (record.kind) {
    case "document": {
      const folder = record.folder?.trim();
      const added = day ? FRAPP_LINK_COPY.added(day) : null;
      if (!folder) return added ? capitalized(added) : word;
      return added ? `${folder} · ${added}` : folder;
    }
    case "minutes":
      return day ? `${word} · ${day}` : word;
    case "event":
      return day || word;
    case "message":
      return [record.author, day].filter((part) => part).join(" · ") || word;
  }
}

function capitalized(words: string): string {
  return words.charAt(0).toUpperCase() + words.slice(1);
}
