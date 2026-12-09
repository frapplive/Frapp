import { DOCUMENTS_TYPE_PARAM } from "./document-links";
import {
  DOCUMENT_LINK_PARAM,
  EVENT_LINK_PARAM,
  MINUTES_EDITOR_PARAM,
} from "./frapp-link";
import {
  CHAT_LINK_CHANNEL_PARAM,
  CHAT_LINK_MESSAGE_PARAM,
} from "./message-link";

/**
 * Every web shell screen's address, and the phone screen it opens (#6034).
 *
 * The approved scheme (Paul, 2026-11-25; `spec/ui/web-dashboard/README.md`
 * § Addresses owns it): the **path** is the page whose sidebar row is lit,
 * and the **query** is anything that draws its own back arrow or X in place
 * of that page (a folder, a record, an editor, a Settings page, a named
 * view). Typing, filter chips, menus and dialogs are never in the address.
 *
 * The parameter names live here, not in `apps/web`: the web's own names
 * (`EVENT_PARAM`, `TASKS_TASK_PARAM` and the rest) are read from here, and
 * the phone maps a web link to its own screen from the same rows
 * (`apps/mobile/lib/links/web-address-link.ts`: a link tapped in a message,
 * and `app/+native-intent.tsx`, #6050), so a rename can't split the two apps.
 * The chat names stay `CHAT_LINK_*` (`./message-link`), which the phone
 * already mints in copied message links.
 */

/** The query parameters each page owns, by page. */
export const WEB_ADDRESS_PARAMS = {
  chat: {
    channel: CHAT_LINK_CHANNEL_PARAM,
    thread: "thread",
    message: CHAT_LINK_MESSAGE_PARAM,
  },
  messages: {
    channel: CHAT_LINK_CHANNEL_PARAM,
    thread: "thread",
    message: CHAT_LINK_MESSAGE_PARAM,
  },
  documents: {
    folder: "folder",
    document: DOCUMENT_LINK_PARAM,
    access: "access",
    type: DOCUMENTS_TYPE_PARAM,
    panel: "panel",
    /** Resources' Backwork view in the new look (3C12, #7304): `view=backwork`. */
    view: "view",
  },
  backwork: { panel: "panel" },
  events: {
    day: "day",
    event: EVENT_LINK_PARAM,
    edit: "edit",
    hours: "hours",
    excuse: "excuse",
    /** Take / Edit attendance over the event (3A7, #7006): `attend=1`. */
    attend: "attend",
    // A posted meeting's tab (`&tab=notes`) and a part of its minutes open
    // on its own page (`&part=transcript`), #7280 and #7287.
    tab: "tab",
    part: "part",
    // Minutes open in the one-page editor in Calendar's place
    // (`?minutes=<id>`), #7288.
    minutes: MINUTES_EDITOR_PARAM,
    // The new Calendar (3A5 #7004, 3A8 #7007): a task's page, and the
    // Tasks view. Today's app opens a task on Activity (`activity.task`).
    task: "task",
    view: "view",
    whose: "whose",
  },
  // Tasks folded into Activity with #5948 (`/tasks` only redirects here).
  activity: {
    view: "view",
    task: "task",
    group: "group",
    posting: "posting",
    item: "item",
    review: "review",
    extension: "extension",
  },
  members: { tab: "tab", member: "member", sort: "sort" },
  rush: { view: "view", prospect: "prospect" },
  // Photos (#6263): the album open in place of the grid, and its Add photos
  // view in the album's panel (`panel=add`, `DOCKED_PANELS.photos`).
  photos: { album: "album", panel: "panel" },
  profile: { open: "open" },
  preferences: { section: "section" },
  settings: {
    tab: "tab",
    page: "page",
    channel: "channel",
    tool: "tool",
    tier: "tier",
    role: "role",
    group: "group",
    groups: "groups",
    // Where a group's page was opened from (`from=automatic`), its back
    // arrow's parent.
    from: "from",
    class: "class",
    field: "field",
    zone: "zone",
    member: "member",
  },
} as const;

/**
 * `panel=`: the docked panel open in place of the page, a create panel or a
 * tool like Backwork's clean-up (#6157, Paul's option A on #6172). Opening
 * one pushes it, so Back closes it; New's `?new=1` is replaced by it once
 * acted on, and a reload reopens it empty.
 */
export const DOCKED_PANELS = {
  documents: { upload: "upload", import: "import" },
  backwork: { upload: "upload", cleanup: "cleanup" },
  photos: { add: "add" },
} as const;

/**
 * `/documents?folder=+` (a space): No folder. Folder names are trimmed when
 * saved (`normalizeFolderName` in the API), so no folder is named a space.
 */
export const DOCUMENTS_NO_FOLDER_PARAM_VALUE = " ";

/**
 * Marks a page acts on once and then takes off the address with a replace,
 * so a reload or Back doesn't act again (§ Addresses, "One-shot marks").
 * `message` is chat's search or bookmark jump, dropped once it lands.
 */
export const ONE_SHOT_ADDRESS_PARAMS = {
  new: "new",
  message: CHAT_LINK_MESSAGE_PARAM,
  excuse: "excuse",
  setting: "setting",
  // Chapter settings: an old link's module, rewritten to `setting` (the
  // `module-<key>` jump that lights its switch, #5634), and a channel's
  // Description focused ("Add a description"), #6049.
  module: "module",
  focus: "focus",
} as const;

/** A phone route a web address opens: its pathname and parameter names. */
export interface PhoneAddress {
  /** An expo-router pathname under `apps/mobile/app/(app)`. */
  pathname: string;
  /** Web parameter name → the phone screen's parameter name. */
  params?: Readonly<Record<string, string>>;
  /**
   * Web parameters this screen's address always carries and the phone
   * screen doesn't need: `tab=roles` beside Chapter settings' `role=`. The
   * phone drops them rather than leaving the link in the browser.
   */
  implied?: readonly string[];
  /**
   * Like `implied`, but only at the named value: `page=chat-admin` beside a
   * channel is Chat admin's channel, while `page=reports` is a page of that
   * channel the phone lacks, so that link stays in the browser (#6553).
   */
  impliedAt?: Readonly<Record<string, string>>;
}

/** One web address shape: a path, and the parameters that pick a phone screen. */
export interface WebAddressRow {
  /** The page's path, as the dashboard routes it (`/meetings/[id]` style). */
  path: string;
  /** The query parameters this page owns (from `WEB_ADDRESS_PARAMS`). */
  params: readonly string[];
  /**
   * The phone screens this page's addresses open, most specific first: the
   * first whose `when` parameters are all present wins, and the last has no
   * `when`. `phoneAddressFor` matches on those parameters alone; the phone's
   * reader (`apps/mobile/lib/links/web-address-link.ts`) also keeps a link in
   * the browser when the chosen screen would drop one of its parameters
   * (`/settings?tab=chat` isn't Chapter settings' first screen). `null` is a
   * web-only page (Backwork, Meeting minutes), which the phone doesn't
   * claim, so its link stays in the browser.
   */
  phone: readonly (PhoneAddress & { when?: readonly string[] })[] | null;
}

const P = WEB_ADDRESS_PARAMS;

/**
 * Every dashboard route that draws, and the address it owns. A route kept
 * only to send old links on (`/tasks` to Activity, `/billing` to Chapter
 * settings) has no row: it never draws. `apps/web`'s route walk
 * (`every-page-has-an-address.spec.ts`) fails for a page missing here.
 */
export const WEB_ADDRESSES: readonly WebAddressRow[] = [
  {
    path: "/chat",
    params: Object.values(P.chat),
    phone: [
      {
        when: [P.chat.channel, P.chat.thread],
        pathname: "/chat-thread",
        params: {
          [P.chat.channel]: "channelId",
          [P.chat.thread]: "threadRootId",
          [P.chat.message]: "focusMessageId",
        },
      },
      {
        when: [P.chat.channel, P.chat.message],
        pathname: "/chat-thread",
        params: {
          [P.chat.channel]: "channelId",
          [P.chat.message]: "focusMessageId",
        },
      },
      {
        when: [P.chat.channel],
        pathname: "/chat-thread",
        params: { [P.chat.channel]: "channelId" },
      },
      { pathname: "/" },
    ],
  },
  {
    path: "/messages",
    params: Object.values(P.messages),
    phone: [
      {
        when: [P.messages.channel],
        pathname: "/chat-thread",
        params: {
          [P.messages.channel]: "channelId",
          [P.messages.thread]: "threadRootId",
          [P.messages.message]: "focusMessageId",
        },
      },
      { pathname: "/messages" },
    ],
  },
  {
    path: "/documents",
    params: Object.values(P.documents),
    phone: [
      {
        pathname: "/documents",
        params: { [P.documents.type]: DOCUMENTS_TYPE_PARAM },
      },
    ],
  },
  {
    path: "/events",
    params: Object.values(P.events),
    phone: [
      {
        when: [P.events.event],
        pathname: "/event-details",
        params: { [P.events.event]: "id", [P.events.excuse]: "excuse" },
      },
      {
        when: [P.events.day],
        pathname: "/calendar-day",
        params: { [P.events.day]: "day" },
      },
      {
        when: [P.events.task],
        pathname: "/activity",
        params: { [P.events.task]: "task" },
      },
      // The Tasks view is today's phone's Activity (which hands a link on
      // to the new Calendar's Tasks with the switch on); whose tasks it
      // shows has no screen of its own there.
      {
        when: [P.events.view],
        pathname: "/activity",
        implied: [P.events.view, P.events.whose],
      },
      { pathname: "/events", implied: [P.events.whose] },
    ],
  },
  {
    path: "/activity",
    params: Object.values(P.activity),
    phone: [
      {
        when: [P.activity.task],
        pathname: "/activity",
        params: { [P.activity.task]: "task" },
      },
      {
        when: [P.activity.review],
        pathname: "/activity",
        params: { [P.activity.review]: "review" },
      },
      {
        when: [P.activity.extension],
        pathname: "/activity",
        params: { [P.activity.extension]: "extension" },
      },
      { pathname: "/activity" },
    ],
  },
  {
    path: "/members",
    params: Object.values(P.members),
    phone: [
      {
        when: [P.members.member],
        pathname: "/member",
        params: { [P.members.member]: "userId" },
      },
      { pathname: "/directory", params: { [P.members.sort]: "sort" } },
    ],
  },
  {
    path: "/rush",
    params: Object.values(P.rush),
    phone: [
      {
        when: [P.rush.prospect],
        pathname: "/rush-prospect",
        params: { [P.rush.prospect]: "candidateId" },
      },
      { pathname: "/rush" },
    ],
  },
  {
    path: "/photos",
    params: Object.values(P.photos),
    phone: [
      // `panel=add` is web's Add photos over the album, which the phone
      // opens from the album's own +: implied, so the link still lands.
      {
        when: [P.photos.album],
        pathname: "/photo-album",
        params: { [P.photos.album]: "id" },
        implied: [P.photos.panel],
      },
      { pathname: "/photos", implied: [P.photos.panel] },
    ],
  },
  {
    path: "/profile",
    params: Object.values(P.profile),
    phone: [{ pathname: "/you" }],
  },
  {
    path: "/preferences",
    params: Object.values(P.preferences),
    phone: [{ pathname: "/preferences" }],
  },
  {
    path: "/settings",
    // `focus=description` too: one channel's settings opened on its
    // Description, as web's "Add a description" does (#6553).
    params: [...Object.values(P.settings), ONE_SHOT_ADDRESS_PARAMS.focus],
    // Only the pages the phone has too (#6049): a role and a tier of Roles
    // and groups, one channel's settings (#6553), and Chapter settings itself.
    phone: [
      {
        when: [P.settings.channel],
        pathname: "/channel-settings",
        params: {
          [P.settings.channel]: "channelId",
          [ONE_SHOT_ADDRESS_PARAMS.focus]: "focus",
        },
        implied: [P.settings.tab],
        impliedAt: { [P.settings.page]: "chat-admin" },
      },
      {
        when: [P.settings.role],
        pathname: "/role",
        params: { [P.settings.role]: "roleId" },
        implied: [P.settings.tab],
      },
      {
        when: [P.settings.tier],
        pathname: "/role-tier",
        params: { [P.settings.tier]: "tierId" },
        implied: [P.settings.tab],
      },
      // The bare address. With any other parameter the phone keeps the link
      // in the browser (`web-address-link.ts`), so a page it lacks isn't
      // opened as Chapter settings' first screen.
      { pathname: "/chapter-settings" },
    ],
  },
  // Pages with no address of their own below the path yet. Frapp
  // Intelligence (`/ask`) gets one when its conversations get ids (#4704).
  { path: "/ask", params: [], phone: [{ pathname: "/ask" }] },
  { path: "/whats-new", params: [], phone: [{ pathname: "/whats-new" }] },
  { path: "/meetings/[id]", params: [], phone: null },
  { path: "/meetings/[id]/notes", params: [], phone: null },
  { path: "/meetings/[id]/transcript", params: [], phone: null },
  { path: "/backwork", params: Object.values(P.backwork), phone: null },
  { path: "/backwork/upload", params: [], phone: null },
  { path: "/affiliations", params: [], phone: null },
  { path: "/chapters", params: [], phone: null },
];

function pathMatches(pattern: string, pathname: string): boolean {
  const want = pattern.split("/");
  const got = pathname.replace(/\/+$/, "").split("/");
  if (want.length !== got.length) return false;
  return want.every(
    (segment, i) =>
      (segment.startsWith("[") && got[i] !== "") || segment === got[i],
  );
}

/** The row for a dashboard pathname, or `null` for a path no page owns. */
export function webAddressRow(pathname: string): WebAddressRow | null {
  return WEB_ADDRESSES.find((row) => pathMatches(row.path, pathname)) ?? null;
}

/**
 * The phone screen a web address opens, or `null` for a web-only page or an
 * address no page owns. `pathname` and `search` are a URL's own
 * (`/events`, `?event=…`).
 */
export function phoneAddressFor(
  pathname: string,
  search: string | URLSearchParams,
): { pathname: string; params: Record<string, string> } | null {
  const row = webAddressRow(pathname);
  if (!row?.phone) return null;
  const query =
    typeof search === "string" ? new URLSearchParams(search) : search;
  const target = row.phone.find((candidate) =>
    (candidate.when ?? []).every((name) => query.get(name)),
  );
  if (!target) return null;
  const params: Record<string, string> = {};
  for (const [web, phone] of Object.entries(target.params ?? {})) {
    const value = query.get(web);
    if (value) params[phone] = value;
  }
  return { pathname: target.pathname, params };
}
