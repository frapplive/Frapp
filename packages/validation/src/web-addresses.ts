import { DOCUMENTS_TYPE_PARAM } from "./document-links";
import {
  BACKWORK_VIEW,
  COUNCIL_EVENT_PARAM,
  COUNCIL_VISIT_PARAM,
  DOCUMENTS_VIEW_PARAM,
  DOCUMENT_LINK_PARAM,
  EVENT_LINK_PARAM,
  EVENT_LINK_PATH,
  MEETING_MINUTES_PARAM,
  MINUTES_EDITOR_PARAM,
} from "./frapp-link";
import {
  CHAT_LINK_CHANNEL_PARAM,
  CHAT_LINK_MESSAGE_PARAM,
} from "./message-link";
import { isOnOneOfOrigins } from "./native-app";

/**
 * Every web shell screen's address, and the phone screen it opens (#6034).
 *
 * The approved scheme (Paul, 2026-11-25; `spec/ui/web-dashboard/README.md`
 * § Addresses owns it): the **path** is the thing's own place, and the
 * **query** is anything that draws its own way out (a folder, a record, an
 * editor, a Settings page, a named view). Typing, filter chips, menus and
 * dialogs are never in the address.
 *
 * The parameter names live here, not in `apps/web`: the web reads its own
 * from here, and the phone maps a web link to its own screen from the same rows
 * (`apps/mobile/lib/links/web-address-link.ts`: a link tapped in a message,
 * and `app/+native-intent.tsx`, #6050), so a rename can't split the two apps.
 * The chat names stay `CHAT_LINK_*` (`./message-link`), which the phone
 * already mints in copied message links.
 */

/** `/messages?new=1&others=all`: every other chapter, and not one of them. */
export const OTHER_CHAPTERS_ALL = "all";
/** `/messages?request=all`: every request waiting, and none of them open. */
export const REQUESTS_ALL = "all";

/** The query parameters each page owns, by page. */
export const WEB_ADDRESS_PARAMS = {
  chat: {
    channel: CHAT_LINK_CHANNEL_PARAM,
    thread: "thread",
    message: CHAT_LINK_MESSAGE_PARAM,
    /** Everyone's answers to a form, by the id of the message it is in. */
    responses: "responses",
    /**
     * A pane of the conversation's own, opened beside it: a search, its
     * details ({@link CHAT_DETAILS_PANE}), a form.
     */
    pane: "pane",
    /** What that pane is open on: a list in the details, or the card a form is from. */
    item: "item",
  },
  messages: {
    channel: CHAT_LINK_CHANNEL_PARAM,
    thread: "thread",
    message: CHAT_LINK_MESSAGE_PARAM,
    responses: "responses",
    pane: "pane",
    item: "item",
    /**
     * Over New message, the other chapters someone can write to
     * ({@link OTHER_CHAPTERS_ALL}) or one of them, by its id.
     */
    others: "others",
    /**
     * The requests someone was sent ({@link REQUESTS_ALL}), or one they were
     * sent or sent themselves, by its id.
     */
    request: "request",
  },
  documents: {
    folder: "folder",
    document: DOCUMENT_LINK_PARAM,
    access: "access",
    type: DOCUMENTS_TYPE_PARAM,
    panel: "panel",
    /**
     * Resources' Backwork pages (#7304): `view=backwork`, and one of its
     * files with `document=`.
     */
    view: DOCUMENTS_VIEW_PARAM,
    /** One class in Backwork: `view=backwork&class=MATH 2010`. */
    class: "class",
  },
  backwork: { panel: "panel" },
  /**
   * Backwork's upload, opened from a class (`department=CHEM&number=1100`),
   * and the file open on it (`file=<id>`).
   */
  backworkUpload: { department: "department", number: "number", file: "file" },
  events: {
    day: "day",
    event: EVENT_LINK_PARAM,
    edit: "edit",
    hours: "hours",
    excuse: "excuse",
    /** Take / Edit attendance over the event (3A7, #7006): `attend=1`. */
    attend: "attend",
    // The tab of an event with no minutes (`&tab=people`), #7280, and a part
    // of a meeting on its own page (`&part=transcript`), #7287.
    tab: "tab",
    part: "part",
    // Minutes open in the one-page editor (`?minutes=<id>`), #7288.
    minutes: MINUTES_EDITOR_PARAM,
    // An old address of posted minutes with no event (`?meeting=<id>`),
    // which the web sends on to `/meetings/<id>`.
    meeting: MEETING_MINUTES_PARAM,
    // A task's page (#7007), and the Tasks page (`view=tasks`, #9143).
    task: "task",
    view: "view",
    whose: "whose",
    // A task up for grabs, beside the Tasks page's Everyone's (#7713).
    posting: "posting",
    // An event's Duplicate (#7897): New event filled in from it,
    // `?new=1&duplicate=<id>`.
    duplicate: "duplicate",
    // This time last year's Add to calendar or Create task (#7811): New
    // event or New task filled in from the suggestion,
    // `?new=1&suggestion=<id>` or `?new=task&suggestion=<id>`. With
    // `minutes=<id>` it is one that meeting's minutes suggest.
    suggestion: "suggestion",
    // New task filled in from a line of a meeting's minutes, by its place in
    // them: `?new=task&minutes=<id>&item=<index>`.
    item: "item",
    // What Frapp Intelligence drafted, in the form it is changed in: a new
    // event, `?new=1&ask=<suggestion>`, or a change or agenda items for one,
    // `?event=<id>&edit=1&ask=<suggestion>`.
    ask: "ask",
    // A task's Reassign (#8003): its Edit with the people picker open,
    // `?task=<id>&edit=1&who=1`.
    who: "who",
    // An event of the chapter's council, beside Calendar's list (#8909):
    // `?council=<id>`.
    council: COUNCIL_VISIT_PARAM,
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
  // `points=1` beside a member is their points history, for an officer who
  // reads it, and `office` is the one opened in the list sorted by office.
  members: {
    tab: "tab",
    member: "member",
    sort: "sort",
    points: "points",
    office: "office",
  },
  // `vote` is a vote on bids, a page by itself (#7674). `code` is one of the
  // sign-up form's codes, and `form=1` the form itself, with `question` one of
  // its questions, or `new`.
  rush: {
    view: "view",
    prospect: "prospect",
    vote: "vote",
    code: "code",
    form: "form",
    question: "question",
  },
  // A council's Recruitment (#8788): a candidate or a chapter at its side,
  // and `view=chapters`, the same people by chapter.
  // `season` is the season it is read in, once one is picked by name, and
  // `form=1` is the council's own sign-up form (#8802), a page by itself.
  councilRecruitment: {
    candidate: "candidate",
    chapter: "chapter",
    season: "season",
    form: "form",
    view: "view",
  },
  // A council's Chapters (#8307): one of them beside the list (#9148), and
  // `view=officers`, who to write to in each (#8921).
  councilChapters: { chapter: "chapter", view: "view" },
  // A council's Calendar (#8909): an event at its side, one chapter's people
  // at that event, the event's Edit (`edit=1`), and the day a new one is for
  // (`?new=1&day=`).
  councilEvents: {
    event: COUNCIL_EVENT_PARAM,
    chapter: "chapter",
    edit: "edit",
    day: "day",
  },
  // Photos (#6263): an album, its Add photos (`panel=add`,
  // `DOCKED_PANELS.photos`), and the photo open over it.
  photos: { album: "album", panel: "panel", photo: "photo" },
  // The suggestions board (#8869): its list, the suggestion beside it, that
  // one's Edit (`edit=1`), and New suggestion (`panel=new`).
  suggestions: {
    view: "view",
    suggestion: "suggestion",
    edit: "edit",
    panel: "panel",
  },
  // `entry` is one of your service entries, over your hours. `field` is the
  // form of one of your chapter's own fields, by its id, or of your nickname.
  profile: { open: "open", entry: "entry", field: "field" },
  // A part of posted minutes, in their own pane (`&part=transcript`).
  meetings: { part: "part" },
  // The reports waiting on one channel, beside its conversation.
  channelReports: { channel: CHAT_LINK_CHANNEL_PARAM },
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
    member: "member",
  },
  // A page of the Settings window: a tab of it, or what it opens inside
  // itself (`view=`), and which one (`item=`).
  settingsPage: { tab: "tab", view: "view", item: "item" },
} as const;

/** `/events?view=tasks&whose=<whose>`: Calendar's Tasks page, on those tasks. */
export function tasksWebHref(whose: "mine" | "given" | "chapter"): string {
  const params = WEB_ADDRESS_PARAMS.events;
  return `${EVENT_LINK_PATH}?${params.view}=tasks&${params.whose}=${whose}`;
}

/** The Directory. */
export const MEMBERS_LINK_PATH = "/members";

/** `/members?member=<userId>`: someone's card, over the Directory from a link. */
export function memberWebHref(userId: string): string {
  return `${MEMBERS_LINK_PATH}?${WEB_ADDRESS_PARAMS.members.member}=${encodeURIComponent(userId)}`;
}

/**
 * `panel=`: a create panel or a tool like Backwork's clean-up (#6157, Paul's
 * option A on #6172). Opening one pushes it, so Back closes it, and a reload
 * reopens it empty.
 */
export const DOCKED_PANELS = {
  documents: {
    upload: "upload",
    import: "import",
    // Google Drive's settings over Resources (#7505), and the list an officer
    // reads before access in Drive follows Frapp (#6598).
    drive: "drive",
    driveAccess: "drive-access",
  },
  backwork: { upload: "upload", cleanup: "cleanup" },
  photos: { add: "add" },
  suggestions: { new: "new" },
} as const;

/**
 * `/documents?folder=+` (a space): No folder. Folder names are trimmed when
 * saved (`normalizeFolderName` in the API), so no folder is named a space.
 */
export const DOCUMENTS_NO_FOLDER_PARAM_VALUE = " ";

/**
 * Marks a page acts on once and then takes off the address with a replace,
 * so a reload or Back doesn't act again (§ Addresses, "One-shot marks").
 * `message` is chat's search jump, dropped once it lands. `new` is such a mark
 * on the phone; on web it stays for as long as its form is open, and a reload
 * opens the form again.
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
  // The Directory on the list who asked to join a council is over, whole and
  // at its top (`asks=actives`), however it was left (#9332).
  asks: "asks",
} as const;

/**
 * `pane=details` on `/chat`: a channel's details, beside it. An old link to one
 * channel's settings (`/settings?channel=`) lands there (#6450).
 */
export const CHAT_DETAILS_PANE = "details";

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

/**
 * A new-look phone screen a web address opens (#7609): the route
 * (or, where the new tree has no screen for the record yet, today's phone
 * screen, named in the row's `frappMissing`), and its parameter names.
 *
 * Read by `frappAddressFor`. Unlike `PhoneAddress`, it never drops a
 * parameter it doesn't name: an address carrying anything else (an event's
 * `edit`, `hours` or `day`, which only the dashboard draws) stays a web page.
 */
export interface FrappAddress {
  /** The parameters that pick this screen: every one present and non-empty. */
  when: readonly string[];
  /** Those of `when` that pick it only at the named value: `view=backwork`. */
  whenAt?: Readonly<Record<string, string>>;
  /** The expo-router pathname: `/resource-file`. */
  pathname: string;
  /** Web parameter name → the screen's parameter name. */
  params: Readonly<Record<string, string>>;
  /** Web parameters the address may carry that the screen doesn't need. */
  implied?: readonly string[];
}

/** One web address shape: a path, and the parameters that pick a phone screen. */
export interface WebAddressRow {
  /** The page's path, as the dashboard routes it (`/meetings/[id]` style). */
  path: string;
  /** The query parameters this page owns (from `WEB_ADDRESS_PARAMS`). */
  params: readonly string[];
  /**
   * The parameters that name one record (a document, a member, an event):
   * each has a `frapp` screen or a reason in `frappMissing`, which
   * `web-addresses.spec.ts` holds the table to.
   */
  ids?: readonly string[];
  /**
   * The new-look phone screens this page's addresses open (#7609), most
   * specific first: a link tapped in the new chat pushes one, so Back returns
   * to the conversation. Absent: the page's links stay web pages there.
   */
  frapp?: readonly FrappAddress[];
  /** An id parameter with no new-look screen yet, and why. */
  frappMissing?: Readonly<Record<string, string>>;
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

/** Chapter settings' parameters that name one record. */
const SETTINGS_IDS = [
  P.settings.channel,
  P.settings.role,
  P.settings.tier,
  P.settings.group,
  P.settings.member,
  P.settings.class,
  P.settings.field,
];

/**
 * The Settings window's other pages, which only the web has at an address. A
 * page with a name of its own comes before the one that takes any.
 */
const SETTINGS_WINDOW_PAGES: readonly WebAddressRow[] = [
  "/settings/appearance",
  "/settings/chapter",
  "/settings/[page]",
  "/settings/chapter/[page]",
].map((path) => ({
  path,
  params: Object.values(P.settingsPage),
  ids: [P.settingsPage.item],
  frappMissing: {
    [P.settingsPage.item]:
      "The phone opens a Settings page by its own key and item (`/settings-page?page=&item=`), not by this address.",
  },
  phone: null,
}));

/** One suggestion (#8869), whichever list it was opened from. */
const SUGGESTION_SCREENS: readonly FrappAddress[] = [
  {
    when: [P.suggestions.suggestion],
    pathname: "/suggestion",
    params: { [P.suggestions.suggestion]: "id" },
    implied: [P.suggestions.view],
  },
];

/**
 * One candidate and one chapter of a council's Recruitment (#8788), which only
 * the new look has. A candidate opened from a chapter's list carries both, and
 * the candidate is on top.
 */
const COUNCIL_RECRUITMENT_SCREENS: readonly FrappAddress[] = [
  {
    when: [P.councilRecruitment.candidate],
    pathname: "/council-candidate",
    params: {
      [P.councilRecruitment.candidate]: "candidate",
      [P.councilRecruitment.season]: "season",
    },
    implied: [P.councilRecruitment.chapter, P.councilRecruitment.view],
  },
  {
    when: [P.councilRecruitment.chapter],
    pathname: "/council-recruitment-chapter",
    params: {
      [P.councilRecruitment.chapter]: "chapter",
      [P.councilRecruitment.season]: "season",
    },
    implied: [P.councilRecruitment.view],
  },
  {
    when: [P.councilRecruitment.form],
    pathname: "/council-form",
    params: {},
    implied: [P.councilRecruitment.form, P.councilRecruitment.view],
  },
  {
    when: [P.councilRecruitment.view],
    pathname: "/council-recruitment",
    params: { [P.councilRecruitment.view]: "view" },
  },
];

/**
 * One of a council's chapters (#9148), beside its list or pushed over it, and
 * the list of their officers.
 */
const COUNCIL_CHAPTER_SCREENS: readonly FrappAddress[] = [
  {
    when: [P.councilChapters.chapter],
    pathname: "/council-chapter",
    params: { [P.councilChapters.chapter]: "chapter" },
    implied: [P.councilChapters.view],
  },
  {
    when: [P.councilChapters.view],
    pathname: "/council-chapters",
    params: { [P.councilChapters.view]: "view" },
  },
];

/** A council's event as one of its chapters sees it (#8909). */
const COUNCIL_VISIT_SCREEN: FrappAddress = {
  when: [P.events.council],
  pathname: "/chapter-council-event",
  params: { [P.events.council]: "event" },
  implied: [P.events.view, P.events.whose, P.events.day],
};

/**
 * A council's event, one chapter at it and its Edit (#8909), which only the
 * new look has.
 */
const COUNCIL_EVENT_SCREENS: readonly FrappAddress[] = [
  {
    when: [P.councilEvents.event, P.councilEvents.edit],
    pathname: "/council-event-new",
    params: { [P.councilEvents.event]: "event" },
    implied: [P.councilEvents.edit],
  },
  {
    when: [P.councilEvents.event, P.councilEvents.chapter],
    pathname: "/council-event-chapter",
    params: {
      [P.councilEvents.event]: "event",
      [P.councilEvents.chapter]: "chapter",
    },
  },
  {
    when: [P.councilEvents.event],
    pathname: "/council-event",
    params: { [P.councilEvents.event]: "event" },
  },
];

/** Requests, or one of them, which the phone draws on one screen. */
const REQUEST_SCREEN: FrappAddress = {
  when: [P.messages.request],
  pathname: "/message-request",
  params: { [P.messages.request]: "request" },
};

/**
 * A conversation's new-look screens (#6851, #6979), for `/chat` and
 * `/messages` alike: a thread pushed on its own, or the conversation, going
 * to the message the link names (#6993). A thread link's message isn't
 * carried: the thread opens at its start. Nor is a pane open beside the
 * conversation on the web.
 */
function conversationScreens(names: {
  channel: string;
  thread: string;
  message: string;
  pane: string;
  item: string;
}): FrappAddress[] {
  return [
    {
      when: [names.channel, names.thread],
      pathname: "/thread",
      params: { [names.channel]: "channel", [names.thread]: "thread" },
      implied: [names.message, names.pane, names.item],
    },
    {
      when: [names.channel],
      pathname: "/channel",
      params: { [names.channel]: "channel", [names.message]: "message" },
      implied: [names.pane, names.item],
    },
  ];
}

const RESPONSES_ON_THE_PHONE =
  "A form's responses open from its card on the phone, in the conversation.";
const ITEM_ON_THE_PHONE =
  "A card's form opens from the card on the phone: a link here opens the conversation.";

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
    ids: [
      P.chat.channel,
      P.chat.thread,
      P.chat.message,
      P.chat.responses,
      P.chat.item,
    ],
    frapp: conversationScreens(P.chat),
    frappMissing: {
      [P.chat.responses]: RESPONSES_ON_THE_PHONE,
      [P.chat.item]: ITEM_ON_THE_PHONE,
    },
    phone: [
      {
        when: [P.chat.channel, P.chat.thread],
        pathname: "/chat-thread",
        params: {
          [P.chat.channel]: "channelId",
          [P.chat.thread]: "threadRootId",
          [P.chat.message]: "focusMessageId",
        },
        implied: [P.chat.pane, P.chat.item],
      },
      {
        when: [P.chat.channel, P.chat.message],
        pathname: "/chat-thread",
        params: {
          [P.chat.channel]: "channelId",
          [P.chat.message]: "focusMessageId",
        },
        implied: [P.chat.pane, P.chat.item],
      },
      {
        when: [P.chat.channel],
        pathname: "/chat-thread",
        params: { [P.chat.channel]: "channelId" },
        implied: [P.chat.pane, P.chat.item],
      },
      { pathname: "/" },
    ],
  },
  {
    path: "/messages",
    params: Object.values(P.messages),
    ids: [
      P.messages.channel,
      P.messages.thread,
      P.messages.message,
      P.messages.responses,
      P.messages.item,
      P.messages.others,
      P.messages.request,
    ],
    frapp: [REQUEST_SCREEN, ...conversationScreens(P.messages)],
    frappMissing: {
      [P.messages.responses]: RESPONSES_ON_THE_PHONE,
      [P.messages.item]: ITEM_ON_THE_PHONE,
      [P.messages.others]:
        "It stands over New message, which no link opens on the phone: a link here opens Messages.",
    },
    phone: [
      REQUEST_SCREEN,
      {
        when: [P.messages.channel],
        pathname: "/chat-thread",
        params: {
          [P.messages.channel]: "channelId",
          [P.messages.thread]: "threadRootId",
          [P.messages.message]: "focusMessageId",
        },
        implied: [P.messages.pane, P.messages.item],
      },
      { pathname: "/messages" },
    ],
  },
  {
    path: "/documents",
    params: Object.values(P.documents),
    ids: [P.documents.document, P.documents.access, P.documents.folder],
    frapp: [
      // A Backwork file, which the phone shares from its class and has no
      // screen for: the link opens Backwork.
      {
        when: [P.documents.view, P.documents.document],
        whenAt: { [P.documents.view]: BACKWORK_VIEW },
        pathname: "/resources",
        params: { [P.documents.view]: "view" },
        implied: [P.documents.document],
      },
      // A file opened (3C8, #7300). Web's address may keep the folder it
      // was opened from, which the file screen doesn't need.
      {
        when: [P.documents.document],
        pathname: "/resource-file",
        params: { [P.documents.document]: "id" },
        implied: [P.documents.folder],
      },
      // A file's Permissions (3C9, #7301), over its folder.
      {
        when: [P.documents.access],
        pathname: "/resource-access",
        params: { [P.documents.access]: "id" },
        implied: [P.documents.folder],
      },
      // A place in Resources (3C3, #7295): the same key on both apps
      // (`placeFromAddress`), a folder's id, `gap:<id>` or No folder.
      {
        when: [P.documents.folder],
        pathname: "/resources",
        params: { [P.documents.folder]: "folder" },
      },
      // Backwork (#7304), and one class in it.
      {
        when: [P.documents.view, P.documents.class],
        pathname: "/resources",
        params: { [P.documents.view]: "view", [P.documents.class]: "class" },
      },
      {
        when: [P.documents.view],
        pathname: "/resources",
        params: { [P.documents.view]: "view" },
      },
    ],
    // Today's phone screen takes only `type`: a document or folder link
    // stays a web page on today's tree (#7609).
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
    ids: [
      P.events.event,
      P.events.minutes,
      P.events.task,
      P.events.posting,
      P.events.duplicate,
      P.events.meeting,
      P.events.suggestion,
      P.events.ask,
      P.events.council,
    ],
    // A suggestion is opened from Calendar's Tasks or its meeting's minutes,
    // where the phone hands the form what it holds; a link names only the
    // web's (#7811).
    frappMissing: {
      [P.events.suggestion]:
        "A suggestion's form opens from the list or the minutes that suggest it (#7811)",
      [P.events.ask]:
        "A card's Edit opens the form in the card itself on the phone.",
    },
    frapp: [
      COUNCIL_VISIT_SCREEN,
      // A part of posted minutes with no event, and the minutes themselves,
      // on their own screen (#7809).
      {
        when: [P.events.meeting, P.events.part],
        pathname: "/minutes-part",
        params: { [P.events.meeting]: "meeting", [P.events.part]: "part" },
      },
      {
        when: [P.events.meeting],
        pathname: "/meeting",
        params: { [P.events.meeting]: "id" },
        implied: [P.events.tab],
      },
      // An event's Duplicate (#7897): New event filled in from it.
      {
        when: [P.events.duplicate],
        pathname: "/event-new",
        params: { [P.events.duplicate]: "duplicate" },
      },
      // An event (#7005), with Ask to be excused once (`excuse=1`). Its
      // editor, a day and the hours stay on the dashboard page.
      {
        when: [P.events.event],
        pathname: "/event",
        params: { [P.events.event]: "id", [P.events.excuse]: "excuse" },
        // The Calendar view the event was opened over.
        implied: [P.events.view, P.events.whose],
      },
      // Minutes in the one-page editor (#7288).
      {
        when: [P.events.minutes],
        pathname: "/minutes",
        params: { [P.events.minutes]: "id" },
      },
      // A task on the new Calendar (#7007).
      {
        when: [P.events.task],
        pathname: "/task",
        params: { [P.events.task]: "id" },
      },
      // A posting up for grabs, held on Tasks (#7713).
      {
        when: [P.events.posting],
        pathname: "/tasks",
        params: { [P.events.posting]: "posting" },
        implied: [P.events.view, P.events.whose],
      },
    ],
    phone: [
      COUNCIL_VISIT_SCREEN,
      {
        when: [P.events.event],
        pathname: "/event-details",
        params: { [P.events.event]: "id", [P.events.excuse]: "excuse" },
      },
      {
        when: [P.events.task],
        pathname: "/activity",
        params: { [P.events.task]: "task" },
      },
      // A posting: the old Activity, which the phone's flip map sends on to
      // Tasks with it held (`activityArrival`, #7713).
      {
        when: [P.events.posting],
        pathname: "/activity",
        params: { [P.events.posting]: "posting" },
        implied: [P.events.view, P.events.whose],
      },
      // A day, after every record a link may name beside it.
      {
        when: [P.events.day],
        pathname: "/calendar-day",
        params: { [P.events.day]: "day" },
      },
      // The Tasks page is today's phone's Activity (which hands a link on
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
    ids: [
      P.activity.task,
      P.activity.review,
      P.activity.extension,
      P.activity.group,
      P.activity.posting,
      P.activity.item,
    ],
    frappMissing: Object.fromEntries(
      [P.activity.group, P.activity.item].map((param) => [
        param,
        "The new-look phone has no screen that opens a task group or an Activity item by id: the link stays a web page there.",
      ]),
    ),
    // A posting held on Tasks (#7713), first as on web; then a
    // task's own screen (#7007), whichever of Activity's ways named it.
    frapp: [
      {
        when: [P.activity.posting],
        pathname: "/tasks",
        params: { [P.activity.posting]: "posting" },
      },
      ...[P.activity.task, P.activity.review, P.activity.extension].map(
        (param) => ({
          when: [param],
          pathname: "/task",
          params: { [param]: "id" },
        }),
      ),
    ],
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
    params: [...Object.values(P.members), ONE_SHOT_ADDRESS_PARAMS.asks],
    ids: [P.members.member],
    // A member's own page. Web's tab beside it is the Directory's list.
    frapp: [
      {
        when: [P.members.member],
        pathname: "/member",
        params: { [P.members.member]: "member" },
        implied: [P.members.tab, P.members.points],
      },
      {
        when: [ONE_SHOT_ADDRESS_PARAMS.asks],
        pathname: "/directory",
        params: { [ONE_SHOT_ADDRESS_PARAMS.asks]: "list" },
        implied: [P.members.tab],
      },
      // One of its lists (Alumni, New members, Invited): the same names on
      // both apps (`directoryListAsked`).
      {
        when: [P.members.tab],
        pathname: "/directory",
        params: { [P.members.tab]: "list" },
      },
    ],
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
    ids: [P.rush.prospect, P.rush.vote, P.rush.code],
    frappMissing: {
      [P.rush.code]:
        "The phone shows a sign-up code from Sign-ups itself, so a link to one stays a web page there.",
    },
    // One prospect (3G8, #7501), and one vote on bids (#7674).
    frapp: [
      {
        when: [P.rush.prospect],
        pathname: "/prospect",
        params: { [P.rush.prospect]: "prospect" },
      },
      {
        when: [P.rush.vote],
        pathname: "/bid-vote",
        params: { [P.rush.vote]: "vote" },
      },
    ],
    phone: [
      {
        when: [P.rush.prospect],
        pathname: "/rush-prospect",
        params: { [P.rush.prospect]: "candidateId" },
      },
      {
        when: [P.rush.vote],
        pathname: "/bid-vote",
        params: { [P.rush.vote]: "vote" },
      },
      { pathname: "/rush" },
    ],
  },
  {
    path: "/photos",
    params: Object.values(P.photos),
    ids: [P.photos.album, P.photos.photo],
    frapp: [
      // An album (3H, #7694); its Add photos is opened from the album.
      {
        when: [P.photos.album],
        pathname: "/photo-album",
        params: { [P.photos.album]: "id" },
        implied: [P.photos.panel, P.photos.photo],
      },
    ],
    frappMissing: {
      [P.photos.photo]:
        "A photo opens over its album there, and a link to one opens the album.",
    },
    phone: [
      // `panel=add` is web's Add photos over the album, which the phone
      // opens from the album's own +: implied, so the link still lands.
      {
        when: [P.photos.album],
        pathname: "/photo-album",
        params: { [P.photos.album]: "id" },
        implied: [P.photos.panel, P.photos.photo],
      },
      { pathname: "/photos", implied: [P.photos.panel] },
    ],
  },
  {
    path: "/profile",
    params: Object.values(P.profile),
    ids: [P.profile.entry, P.profile.field],
    // Your Profile tab, on the tab `?open=` names (3D7, #7439).
    frapp: [
      {
        when: [],
        pathname: "/profile",
        params: { [P.profile.open]: P.profile.open },
        implied: [P.profile.entry, P.profile.field],
      },
    ],
    frappMissing: {
      [P.profile.entry]:
        "An entry opens over your hours there, and a link to one opens the hours.",
      [P.profile.field]:
        "A field is changed in a dialog over your Profile there, and a link to one opens your Profile.",
    },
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
    ids: SETTINGS_IDS,
    // One channel's settings are its details in the new look (#6450), its
    // own pages (`page=see|post|pins|reports`) and Description focus rows
    // there, as web's flip sends them (`apps/web/frapp/flip-map.js`).
    frapp: [
      {
        when: [P.settings.channel],
        pathname: "/channel-details",
        params: { [P.settings.channel]: CHAT_LINK_CHANNEL_PARAM },
        implied: [
          P.settings.tab,
          P.settings.page,
          ONE_SHOT_ADDRESS_PARAMS.focus,
        ],
      },
    ],
    frappMissing: Object.fromEntries(
      SETTINGS_IDS.filter((param) => param !== P.settings.channel).map(
        (param) => [
          param,
          "New-look Settings opens a page by its own key and item (`/settings-page?page=&item=`), not by this address; a settings link stays a web page there.",
        ],
      ),
    ),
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
  ...SETTINGS_WINDOW_PAGES,
  // Pages with no address of their own below the path. Frapp Intelligence's
  // threads have none on purpose (`spec/ui/web-dashboard/README.md`
  // § Addresses): on the web they are beside the page, and `/ask` is an old
  // link.
  { path: "/ask", params: [], phone: [{ pathname: "/ask" }] },
  { path: "/whats-new", params: [], phone: [{ pathname: "/whats-new" }] },
  {
    path: "/suggestions",
    params: Object.values(P.suggestions),
    ids: [P.suggestions.suggestion],
    frapp: SUGGESTION_SCREENS,
    // Its form is opened from the list, so a link to it lands there.
    phone: [
      ...SUGGESTION_SCREENS,
      { pathname: "/suggestions", implied: [P.suggestions.panel] },
    ],
  },
  { path: "/setup", params: [], phone: [{ pathname: "/setup" }] },
  { path: "/meetings/[id]", params: Object.values(P.meetings), phone: null },
  { path: "/meetings/[id]/notes", params: [], phone: null },
  { path: "/meetings/[id]/transcript", params: [], phone: null },
  { path: "/backwork", params: Object.values(P.backwork), phone: null },
  {
    path: "/backwork/upload",
    params: Object.values(P.backworkUpload),
    ids: [P.backworkUpload.file],
    frappMissing: {
      [P.backworkUpload.file]:
        "An upload is open only on the device its files are on.",
    },
    phone: null,
  },
  { path: "/affiliations", params: [], phone: null },
  // Pages of Settings on the phone, which no link opens there.
  { path: "/service-review", params: [], phone: null },
  {
    path: "/channel-reports",
    params: Object.values(P.channelReports),
    ids: [P.channelReports.channel],
    frappMissing: {
      [P.channelReports.channel]:
        "A channel's reports open from Settings there, which no link opens.",
    },
    phone: null,
  },
  {
    path: "/chapters",
    params: Object.values(P.councilChapters),
    ids: [P.councilChapters.chapter],
    frapp: COUNCIL_CHAPTER_SCREENS,
    phone: [...COUNCIL_CHAPTER_SCREENS, { pathname: "/council-chapters" }],
  },
  {
    path: "/council-events",
    params: Object.values(P.councilEvents),
    ids: [P.councilEvents.event, P.councilEvents.chapter],
    frapp: COUNCIL_EVENT_SCREENS,
    phone: [...COUNCIL_EVENT_SCREENS, { pathname: "/calendar" }],
  },
  {
    path: "/recruitment",
    params: Object.values(P.councilRecruitment),
    ids: [P.councilRecruitment.candidate, P.councilRecruitment.chapter],
    frapp: COUNCIL_RECRUITMENT_SCREENS,
    phone: [
      ...COUNCIL_RECRUITMENT_SCREENS,
      { pathname: "/council-recruitment" },
    ],
  },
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

/**
 * The new-look phone screen a web address opens (#7609), or `null` when the
 * page has none for it: the first `frapp` row whose `when` parameters are all
 * present, and only when the address carries nothing else the page owns
 * that the screen doesn't name or imply. A parameter the page doesn't own is
 * ignored. Values are trimmed, and an empty one counts as absent.
 */
export function frappAddressFor(
  pathname: string,
  search: string | URLSearchParams,
): { pathname: string; params: Record<string, string> } | null {
  const row = webAddressRow(pathname);
  if (!row?.frapp) return null;
  const raw = typeof search === "string" ? new URLSearchParams(search) : search;
  const query = new Map<string, string>();
  for (const [name, value] of raw) {
    // A parameter the page doesn't own (a tracker's `utm_source` added to a
    // copied link) means nothing to it, here or on the dashboard.
    if (!row.params.includes(name)) continue;
    // No folder is a space (`DOCUMENTS_NO_FOLDER_PARAM_VALUE`), kept whole.
    if (
      name === WEB_ADDRESS_PARAMS.documents.folder &&
      value === DOCUMENTS_NO_FOLDER_PARAM_VALUE
    ) {
      query.set(name, value);
    } else if (value.trim()) query.set(name, value.trim());
  }
  const target = row.frapp.find(
    (candidate) =>
      candidate.when.every((name) => query.has(name)) &&
      Object.entries(candidate.whenAt ?? {}).every(
        ([name, value]) => query.get(name) === value,
      ),
  );
  if (!target) return null;
  const known = new Set([
    ...Object.keys(target.params),
    ...(target.implied ?? []),
  ]);
  for (const name of query.keys()) if (!known.has(name)) return null;
  const params: Record<string, string> = {};
  for (const [web, screen] of Object.entries(target.params)) {
    const value = query.get(web);
    if (value) params[screen] = value;
  }
  return { pathname: target.pathname, params };
}

/**
 * The new-look phone route a link opens, as one path (`/resource-file?id=…`),
 * or `null`: the link is on one of `origins` (the build's own dashboard) and
 * `frappAddressFor` names a screen for it.
 */
export function frappPathForLink(
  href: string,
  origins: readonly string[],
): string | null {
  let url: URL;
  try {
    url = new URL(href.trim());
  } catch {
    return null;
  }
  if (!isOnOneOfOrigins(url, origins)) return null;
  const screen = frappAddressFor(url.pathname, url.searchParams);
  if (!screen) return null;
  // Encoded as the shell's own path helpers encode (`resourcesPath`).
  const query = Object.entries(screen.params)
    .map(([name, value]) => `${name}=${encodeURIComponent(value)}`)
    .join("&");
  return query ? `${screen.pathname}?${query}` : screen.pathname;
}
