import {
  BACKWORK_VIEW,
  DOCKED_PANELS,
  ONE_SHOT_ADDRESS_PARAMS,
  MINUTES_START_COPY,
  MINUTES_TYPE_PARAM_VALUE,
  RECORD_MENTION_KIND_NAMES,
  REQUESTS_ALL,
  SUGGESTION_WORDS,
  TASK_AUDIENCE_COPY,
  WEB_ADDRESS_PARAMS,
  minutesWebHref,
} from "@repo/validation";
import { CALENDAR_WORDS } from "@repo/hooks/calendar-view";
import type {
  ConversationAt,
  NamedPress,
  OpensAt,
} from "@repo/ui/web/page-move";
import type { ProfileDoor } from "@repo/hooks/profile-records";
import { MINUTES_LIST_WORDS } from "@repo/hooks/resources-minutes";
import { RESOURCES_WORDS } from "@repo/hooks/resources-view";
import { isSettingsPath } from "@repo/hooks/settings-pages";
import { addressWith } from "@/lib/address/address";
import {
  CALENDAR_POSTING_PARAM,
  CALENDAR_TASKS_PATH,
  CALENDAR_TASKS_VIEW,
  NEW_TASK_INTENT,
} from "../tasks/task-paths";
import { BACKWORK_UPLOAD_PATH } from "../resources/backwork/backwork-paths";
import { MINUTES_PATH, NEW_MINUTES_INTENT } from "../resources/resource-paths";
import {
  CHAT_PATH,
  MEETING_PAGE_TITLES,
  PAGE_PATHS,
  PLACE_PATHS,
  shellPageFor,
} from "./pages";

/**
 * What each address opens, and where it opens
 * (`spec/ui/web-dashboard/README.md` § What opens where).
 *
 * A **place** is a page of the sidebar's: it takes the whole page, and only a
 * place changes which row is lit. Everything else is a **record**: it opens
 * over whatever page it was pressed on, at the side to check or tick, in the
 * middle to read or write.
 */
export type RecordKind =
  | "event"
  | "edit-event"
  | "new-event"
  | "council-visit"
  | "task"
  | "edit-task"
  | "new-task"
  | "posting"
  | "edit-posting"
  | "minutes"
  | "edit-minutes"
  | "transcript"
  | "file"
  | "backwork-file"
  | "folder"
  | "permissions"
  | "upload"
  | "import-folder"
  | "drive-settings"
  | "drive-access"
  | "new-minutes"
  | "album"
  | "conversation"
  | "form-responses"
  | "profile"
  | "member-points"
  | "prospect"
  | "bid-vote"
  | "signup-form"
  | "signup-code"
  | "candidate"
  | "recruiting-chapter"
  | "council-form"
  | "council-chapter"
  | "council-event"
  | "edit-council-event"
  | "new-council-event"
  | "suggestions"
  | "suggestion"
  | "edit-suggestion"
  | "new-suggestion"
  | "service-review"
  | "channel-reports"
  | "whats-new"
  | "settings";

/**
 * A level of its own place too. Opened there, or by a link from outside, it
 * is one of the place's pages; over another page it is a record.
 */
export type LevelKind = "folder" | "album" | "conversation";

const LEVELS: readonly RecordKind[] = [
  "folder",
  "album",
  "conversation",
] satisfies LevelKind[];

export const isLevel = (kind: RecordKind): kind is LevelKind =>
  LEVELS.includes(kind);

/** A form that makes something, rather than one that changes a record. */
export const makesOne = (kind: RecordKind): boolean => kind.startsWith("new-");

/** Where a record opens, unless its press puts it elsewhere ({@link pressedTo}). */
type RecordAt =
  /** Beside the page, which stays in the middle. */
  | "side"
  /** In the middle, and the page moves to the side. */
  | "middle"
  /** In the middle by itself. */
  | "alone"
  /** In a window over the page. */
  | "window";

export type OpenRecord = {
  kind: RecordKind;
  /**
   * The record's own id. A form that makes one has the id of what it is
   * filled in from, or "".
   */
  id: string;
  /**
   * The pane it is drawn in, the same for as long as the record is the same:
   * a part of an event is still the event. A form that makes one is the same
   * while all that fills it in is ({@link filledIn}).
   */
  key: string;
  /** `null`: as a place, unless the press says where ({@link pressedTo}). */
  at: RecordAt | null;
  /** The place it is opened over from a link, and its arrow's name then. */
  home: string;
};

const {
  events,
  documents,
  photos,
  rush,
  chat,
  messages,
  members,
  profile,
  councilRecruitment,
  councilChapters,
  councilEvents,
  suggestions,
  channelReports,
} = WEB_ADDRESS_PARAMS;
const NEW = ONE_SHOT_ADDRESS_PARAMS.new;

/** What a record adds to its place's address, which its home leaves out. */
const EVENT_RECORD_PARAMS = [
  events.event,
  events.edit,
  events.excuse,
  events.attend,
  events.tab,
  events.part,
  events.minutes,
  events.meeting,
  events.task,
  CALENDAR_POSTING_PARAM,
  events.duplicate,
  events.suggestion,
  events.item,
  events.ask,
  events.who,
  events.council,
  NEW,
] as const;

const without = (address: string, names: readonly string[]) =>
  addressWith(address, Object.fromEntries(names.map((name) => [name, null])));

type Row = Omit<OpenRecord, "home" | "key"> & { key?: string; home?: string };

/**
 * The pane of a form that makes something, by all of its address that fills it
 * in. On another day, or from another meeting's line, it is another form: it
 * opens afresh, and what was typed in the first stays in that one's draft.
 */
const filledIn = (
  kind: RecordKind,
  query: URLSearchParams,
  names: readonly string[],
): Pick<Row, "kind" | "key"> => ({
  kind,
  key: [kind, ...names.map((name) => query.get(name) ?? "")].join(":"),
});

/** What a place's address opens over it, `null` when that is the place. */
type Rows = (query: URLSearchParams, address: string) => Row | null;

/** What fills in New event and New task. */
const FILLS_IN = [
  events.day,
  events.minutes,
  events.suggestion,
  events.item,
  events.duplicate,
  events.ask,
] as const;

/** What Calendar's address opens over its list, most specific first. */
const inCalendar: Rows = (query, address) => {
  const id = (name: string) => query.get(name);
  const editing = query.has(events.edit);
  // A form that changes a record closes to it.
  const changed = without(address, [events.edit, events.who, events.ask]);
  // A task to take, and a new one, are the Tasks page's.
  const tasks = query.has(events.view) ? undefined : CALENDAR_TASKS_PATH;
  const intent = id(NEW);
  const minutes = id(events.minutes);
  if (intent !== null) {
    // One made from a line of minutes is filled in beside them.
    const made = minutes
      ? ({ at: "side", home: minutesWebHref(minutes) } as const)
      : null;
    const from = [events.suggestion, events.item, events.duplicate, events.ask]
      .map(id)
      .find(Boolean);
    const filled = (kind: RecordKind) => filledIn(kind, query, FILLS_IN);
    return intent === NEW_TASK_INTENT
      ? {
          ...filled("new-task"),
          id: from ?? "",
          at: "side",
          home: tasks,
          ...made,
        }
      : { ...filled("new-event"), id: from ?? "", at: "middle", ...made };
  }
  if (minutes) {
    return {
      kind: "edit-minutes",
      id: minutes,
      at: "middle",
      home: MINUTES_PATH,
    };
  }
  const event = id(events.event);
  if (event) {
    return editing
      ? { kind: "edit-event", id: event, at: "middle", home: changed }
      : { kind: "event", id: event, at: "side" };
  }
  const visit = id(events.council);
  if (visit) return { kind: "council-visit", id: visit, at: "side" };
  const task = id(events.task);
  if (task) {
    return editing
      ? { kind: "edit-task", id: task, at: "side", home: changed }
      : { kind: "task", id: task, at: "side" };
  }
  const posting = id(CALENDAR_POSTING_PARAM);
  if (!posting) return null;
  return editing
    ? { kind: "edit-posting", id: posting, at: "side", home: changed }
    : { kind: "posting", id: posting, at: "side", home: tasks };
};

/** Resources' forms, by the panel its address names. */
const RESOURCE_FORMS: ReadonlyMap<string, RecordKind> = new Map([
  [DOCKED_PANELS.documents.upload, "upload"],
  [DOCKED_PANELS.documents.import, "import-folder"],
  [DOCKED_PANELS.documents.drive, "drive-settings"],
]);

/** Resources: a file, its forms, and every folder, meeting list and class. */
const inResources: Rows = (query, address) => {
  const closed = (...names: string[]) => without(address, [NEW, ...names]);
  const id = (name: string) => query.get(name);
  const intent = id(NEW);
  if (intent === NEW_MINUTES_INTENT) {
    return { kind: "new-minutes", id: "", at: "side", home: MINUTES_PATH };
  }
  // New on Resources is Upload.
  if (intent !== null) {
    return { kind: "upload", id: "", at: "side", home: closed() };
  }
  const access = id(documents.access);
  if (access) {
    return {
      kind: "permissions",
      id: access,
      at: "side",
      home: closed(documents.access),
    };
  }
  if (id(documents.panel) === DOCKED_PANELS.documents.driveAccess) {
    return {
      kind: "drive-access",
      id: "",
      at: "middle",
      // Drive's settings, which it is opened from.
      home: addressWith(address, {
        [documents.panel]: DOCKED_PANELS.documents.drive,
      }),
    };
  }
  const form = RESOURCE_FORMS.get(id(documents.panel) ?? "");
  if (form) {
    return { kind: form, id: "", at: "side", home: closed(documents.panel) };
  }
  const file = id(documents.document);
  if (file) {
    return {
      kind: id(documents.view) === BACKWORK_VIEW ? "backwork-file" : "file",
      id: file,
      at: "middle",
      home: closed(documents.document),
    };
  }
  return [documents.folder, documents.type, documents.view].some((name) =>
    query.has(name),
  )
    ? levelOf(PLACE_PATHS.resources, "folder")
    : null;
};

/** A level a place draws itself, in one pane however deep it goes. */
const levelOf = (path: string, kind: LevelKind): Row => ({
  kind,
  id: "",
  key: path,
  at: "middle",
  home: path,
});

const inPhotos: Rows = (query) =>
  query.has(photos.album) ? levelOf(PLACE_PATHS.photos, "album") : null;

/**
 * A conversation is a place, unless the press says to open it beside one. So
 * is what one may still become: a new message, and a request between chapters.
 */
const conversationOn =
  (path: string): Rows =>
  (query, address) => {
    const id = query.get(chat.channel);
    const form = id && query.get(chat.responses);
    if (form) {
      return {
        kind: "form-responses",
        id: form,
        at: "middle",
        home: without(address, [chat.responses]),
      };
    }
    const conversation = (of: string, key?: string): Row => ({
      kind: "conversation",
      id: of,
      key,
      at: null,
      home: path,
    });
    if (query.has(NEW)) return conversation("", "conversation:new");
    const request = query.get(messages.request);
    // Every request waiting is a list.
    if (request && request !== REQUESTS_ALL) {
      return conversation(request, `conversation:request:${request}`);
    }
    return id ? conversation(id) : null;
  };

/**
 * The first of these the address names, closing to the address without it, or
 * without the `levels` inside it.
 */
const firstOf =
  (
    ...rows: readonly [
      param: string,
      kind: RecordKind,
      at: RecordAt,
      ...levels: string[],
    ][]
  ): Rows =>
  (query, address) => {
    const row = rows.find(([param]) => query.has(param));
    if (!row) return null;
    const [param, kind, at] = row;
    return {
      kind,
      id: query.get(param)!,
      at,
      home: without(
        address,
        rows.flatMap(([each, , , ...levels]) => [each, ...levels]),
      ),
    };
  };

/** A council's Calendar: an event, with one chapter's people a part of it. */
const inCouncilCalendar: Rows = (query, address) => {
  const closed = (...names: string[]) => without(address, names);
  if (query.has(NEW)) {
    return {
      ...filledIn("new-council-event", query, [councilEvents.day]),
      id: "",
      at: "middle",
      home: closed(NEW, councilEvents.day),
    };
  }
  const id = query.get(councilEvents.event);
  if (!id) return null;
  return query.has(councilEvents.edit)
    ? {
        kind: "edit-council-event",
        id,
        at: "middle",
        home: closed(councilEvents.edit),
      }
    : {
        kind: "council-event",
        id,
        at: "side",
        home: closed(councilEvents.event, councilEvents.chapter),
      };
};

/**
 * The suggestions board, which has no row in the sidebar and so opens over
 * the page it was opened from, and what opens over the board.
 */
const inSuggestions: Rows = (query, address) => {
  const closed = (...names: string[]) => without(address, names);
  if (query.get(suggestions.panel) === DOCKED_PANELS.suggestions.new) {
    return {
      kind: "new-suggestion",
      id: "",
      at: "side",
      home: closed(suggestions.panel),
    };
  }
  const id = query.get(suggestions.suggestion);
  if (!id) return { kind: "suggestions", id: "", at: "alone", home: CHAT_PATH };
  return query.has(suggestions.edit)
    ? {
        kind: "edit-suggestion",
        id,
        at: "side",
        home: closed(suggestions.edit),
      }
    : {
        kind: "suggestion",
        id,
        at: "side",
        home: closed(suggestions.suggestion),
      };
};

/**
 * The Directory: someone's points, for an officer who reads them. The member
 * alone is their card, which opens over any page ({@link boxAt}).
 */
const inDirectory: Rows = (query, address) => {
  const id = query.get(members.member);
  return id && query.has(members.points)
    ? {
        kind: "member-points",
        id,
        at: "side",
        home: without(address, [members.member, members.points]),
      }
    : null;
};

/** Each place that something opens over. */
const AT_PLACES: Readonly<Record<string, Rows>> = {
  [CHAT_PATH]: conversationOn(CHAT_PATH),
  [PLACE_PATHS.messages]: conversationOn(PLACE_PATHS.messages),
  [PLACE_PATHS.calendar]: inCalendar,
  [PLACE_PATHS.resources]: inResources,
  [PLACE_PATHS.photos]: inPhotos,
  // A vote is the whole chapter's to look at, by itself.
  [PLACE_PATHS.recruitment]: firstOf(
    [rush.vote, "bid-vote", "alone"],
    [rush.form, "signup-form", "middle", rush.question],
    [rush.code, "signup-code", "side"],
    [rush.prospect, "prospect", "side"],
  ),
  [PAGE_PATHS.councilRecruitment]: firstOf(
    [councilRecruitment.form, "council-form", "alone"],
    [councilRecruitment.candidate, "candidate", "side"],
    [councilRecruitment.chapter, "recruiting-chapter", "side"],
  ),
  [PAGE_PATHS.chapters]: firstOf([
    councilChapters.chapter,
    "council-chapter",
    "side",
  ]),
  [PAGE_PATHS.councilCalendar]: inCouncilCalendar,
  [PAGE_PATHS.suggestions]: inSuggestions,
  [PLACE_PATHS.directory]: inDirectory,
  // Your Profile, over the Directory from a link.
  [PAGE_PATHS.profile]: () => ({
    kind: "profile",
    id: "",
    at: "side",
    home: PLACE_PATHS.directory,
  }),
  [PAGE_PATHS.serviceReview]: () => ({
    kind: "service-review",
    id: "",
    at: "side",
    home: CHAT_PATH,
  }),
  // A channel's reports, over its conversation from a link.
  [PAGE_PATHS.channelReports]: (query) => {
    const id = query.get(channelReports.channel) ?? "";
    return {
      kind: "channel-reports",
      id,
      at: "side",
      home: addressWith(CHAT_PATH, { [chat.channel]: id || null }),
    };
  },
  [PAGE_PATHS.whatsNew]: () => ({
    kind: "whats-new",
    id: "",
    at: "alone",
    home: CHAT_PATH,
  }),
};

/** `/meetings/<id>`: minutes to read, and `/transcript` theirs. */
const MEETING_PATH = /^\/meetings\/([^/]+)(?:\/(notes|transcript))?$/;

export type MeetingAddress = {
  meetingId: string;
  part: keyof typeof MEETING_PAGE_TITLES;
};

/** The minutes an address names, `null` for any other. */
export function meetingAt(pathname: string): MeetingAddress | null {
  const [, id, part = "minutes"] = MEETING_PATH.exec(pathname) ?? [];
  return id
    ? {
        meetingId: decodeURIComponent(id),
        part: part as MeetingAddress["part"],
      }
    : null;
}

function rowAt(
  pathname: string,
  query: URLSearchParams,
  address: string,
): Row | null {
  if (isSettingsPath(pathname)) {
    return {
      kind: "settings",
      id: "",
      key: PAGE_PATHS.settings,
      at: "window",
      home: CHAT_PATH,
    };
  }
  const meeting = meetingAt(pathname);
  if (meeting) {
    return {
      kind: meeting.part === "transcript" ? "transcript" : "minutes",
      id: meeting.meetingId,
      at: "middle",
      home: MINUTES_PATH,
    };
  }
  return Object.hasOwn(AT_PLACES, pathname)
    ? AT_PLACES[pathname]!(query, address)
    : null;
}

/** The path and the query of an address of ours. */
export function partsOf(address: string): {
  pathname: string;
  query: URLSearchParams;
} {
  const url = new URL(address, "http://frapp.invalid");
  return { pathname: url.pathname, query: url.searchParams };
}

/** Whether an address is Calendar's Tasks. */
export function isTasks(address: string): boolean {
  const { pathname, query } = partsOf(address);
  return (
    pathname === PLACE_PATHS.calendar &&
    query.get(events.view) === CALENDAR_TASKS_VIEW
  );
}

/**
 * Whether a place's address is a page under the place's own: Tasks, under
 * Calendar, and adding to Backwork, under Resources. Opened from anywhere
 * else it goes back there, and only from a link up to the page above it.
 */
export const isUnderPlace = (address: string): boolean =>
  isTasks(address) || partsOf(address).pathname === BACKWORK_UPLOAD_PATH;

export const isChat = (address: string): boolean =>
  partsOf(address).pathname === CHAT_PATH;

/** What is at a path of its own, or a level of its place, is named by that. */
type NamedByPath =
  | LevelKind
  | "minutes"
  | "transcript"
  | "profile"
  | "suggestions"
  | "service-review"
  | "channel-reports"
  | "whats-new"
  | "settings";

/**
 * What every other record is called until it says its own name, as its page
 * does. It is at the address of its place, whose name isn't its own.
 *
 * Most are written out: a page's own words are in the page's code, which would
 * all come with the shell for them. `opens-as.spec.ts` holds each to its
 * page's word.
 */
const RECORD_NAMES: Record<Exclude<RecordKind, NamedByPath>, string> &
  Partial<Record<NamedByPath, never>> = {
  event: RECORD_MENTION_KIND_NAMES.event,
  "edit-event": "Edit event",
  "new-event": "New event",
  "council-visit": "Council event",
  task: RECORD_MENTION_KIND_NAMES.task,
  "edit-task": "Edit task",
  "new-task": "New task",
  posting: TASK_AUDIENCE_COPY.upForGrabs,
  "edit-posting": "Edit task",
  "edit-minutes": MEETING_PAGE_TITLES.minutes,
  "new-minutes": MINUTES_START_COPY.heading,
  file: RECORD_MENTION_KIND_NAMES.document,
  "backwork-file": RESOURCES_WORDS.backwork,
  permissions: "Permissions",
  upload: "Upload",
  "import-folder": "Import a folder",
  "drive-settings": "Google Drive",
  "drive-access": "Review access in Drive",
  "form-responses": "Responses",
  "member-points": "Points",
  prospect: "Prospect",
  "bid-vote": "Bid vote",
  "signup-form": "Sign-up form",
  "signup-code": "Code",
  candidate: "Candidate",
  "recruiting-chapter": "Chapter",
  "council-form": "Sign-up form",
  "council-chapter": "Chapter",
  "council-event": RECORD_MENTION_KIND_NAMES.event,
  "edit-council-event": "Edit event",
  "new-council-event": "New event",
  suggestion: SUGGESTION_WORDS.one,
  "edit-suggestion": SUGGESTION_WORDS.edit,
  "new-suggestion": SUGGESTION_WORDS.add,
};

/**
 * What the page at an address is called, `undefined` where nothing says: in
 * the tab, and on an arrow to a page that isn't on screen yet.
 */
export function pageNameAt(address: string): string | undefined {
  const { pathname, query } = partsOf(address);
  const record = recordAt(address);
  const named = record && RECORD_NAMES[record.kind];
  if (named) return named;
  if (isTasks(address)) return CALENDAR_WORDS.tasks;
  if (pathname === PLACE_PATHS.resources) {
    if (query.get(documents.type) === MINUTES_TYPE_PARAM_VALUE) {
      return MINUTES_LIST_WORDS.meetings;
    }
    if (query.get(documents.view) === BACKWORK_VIEW) {
      return RESOURCES_WORDS.backwork;
    }
  }
  const meeting = meetingAt(pathname);
  return meeting
    ? MEETING_PAGE_TITLES[meeting.part]
    : shellPageFor(pathname)?.title;
}

/** The record an address opens, `null` for a place. */
export function recordAt(address: string): OpenRecord | null {
  const { pathname, query } = partsOf(address);
  const row = rowAt(pathname, query, address);
  return (
    row && {
      ...row,
      key: row.key ?? `${row.kind}:${row.id}`,
      home: row.home ?? without(address, EVENT_RECORD_PARAMS),
    }
  );
}

/**
 * Records that open in their opener's own pane, with an arrow back to it: the
 * next one of the same sort, and a form for the one it changes.
 */
const IN_THE_SAME_PANE: Readonly<
  Partial<Record<RecordKind, readonly RecordKind[]>>
> = {
  event: ["event", "council-visit"],
  "council-visit": ["event", "council-visit"],
  task: ["task", "edit-task"],
  posting: ["edit-posting"],
  minutes: ["edit-minutes"],
  // A study session in your hours, and what a line of points was for.
  profile: ["event", "task"],
  "member-points": ["event", "task"],
  // A chapter's candidate, a candidate's chapter, an event a chapter came to.
  candidate: ["recruiting-chapter"],
  "recruiting-chapter": ["candidate"],
  "council-chapter": ["council-event"],
  "council-event": ["council-event"],
  // One like what is being written.
  "new-suggestion": ["suggestion"],
  suggestion: ["edit-suggestion"],
};

export const opensInPlaceOf = (from: RecordKind, to: RecordKind): boolean =>
  IN_THE_SAME_PANE[from]?.includes(to) ?? false;

/**
 * The presses that put a record somewhere other than its kind opens, and where
 * each does.
 */
const BY_PRESS = {
  // A task or an event the minutes name, which they are read with. It stands
  // beside an event's own minutes too, and never takes the pane they are in.
  "in-minutes": "side",
  // From the meeting beside a conversation, which is a look at it already.
  "open-in-calendar": "middle",
  // An event opened to check becomes one to write in.
  "take-notes": "middle",
} as const satisfies Readonly<
  Record<NamedPress | "take-notes", ConversationAt>
>;

export type PressName = keyof typeof BY_PRESS;

const isNamed = (press: string): press is PressName =>
  Object.hasOwn(BY_PRESS, press);

/** Where the press `name` puts what it is pressed for. */
export const placeBy = (name: PressName) => BY_PRESS[name];

/**
 * Where the press itself puts `record`; `undefined` where its kind decides.
 * Only a conversation can go either way, so a press that says where is heard
 * for nothing else.
 */
export function pressedTo(
  press: OpensAt | undefined,
  record: OpenRecord | null,
): ConversationAt | undefined {
  if (press === undefined) return undefined;
  if (isNamed(press)) return placeBy(press);
  return record?.kind === "conversation" ? press : undefined;
}

/**
 * What opens over whatever page a member is on and leaves its address alone:
 * someone's card, hung from what was pressed, and the two short forms.
 */
export type AddressedBox =
  | { kind: "person"; userId: string }
  | { kind: "invite" }
  | { kind: "log-hours" };

/**
 * The box an address opens, and the page a link from outside opens it over;
 * `null` for an address that opens a page.
 */
export function boxAt(
  address: string,
): { box: AddressedBox; home: string } | null {
  const { pathname, query } = partsOf(address);
  if (pathname === PLACE_PATHS.directory) {
    const userId = query.get(members.member);
    if (userId) {
      return query.has(members.points)
        ? null
        : {
            box: { kind: "person", userId },
            home: without(address, [members.member]),
          };
    }
    return query.has(NEW)
      ? { box: { kind: "invite" }, home: without(address, [NEW]) }
      : null;
  }
  return pathname === PAGE_PATHS.profile &&
    query.has(NEW) &&
    query.get(profile.open) === LOG_HOURS_DOOR
    ? { box: { kind: "log-hours" }, home: without(address, [NEW]) }
    : null;
}

/** The part of your Profile that hours are logged on. */
const LOG_HOURS_DOOR: ProfileDoor = "service";
