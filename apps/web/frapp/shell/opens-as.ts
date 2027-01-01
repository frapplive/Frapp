import { ONE_SHOT_ADDRESS_PARAMS, WEB_ADDRESS_PARAMS } from "@repo/validation";
import { isSettingsPath } from "@repo/hooks/settings-pages";
import { addressWith } from "@/lib/address/address";
import {
  CALENDAR_POSTING_PARAM,
  CALENDAR_TASKS_PATH,
  NEW_TASK_INTENT,
} from "../tasks/task-paths";
import { MINUTES_PATH } from "../resources/resource-paths";
import { CHAT_PATH, PAGE_PATHS, PLACE_PATHS } from "./pages";

/**
 * What each address opens, and where it opens (`spec/ui/web-dashboard/README.md`
 * § What opens where).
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
  | "whats-new"
  | "settings";

/** Where a record opens when the press doesn't say. */
export type RecordAt =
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
  /** The record's own id, or "" for a form that makes one. */
  id: string;
  /**
   * The pane it is drawn in, the same for as long as the record is the same:
   * a part of an event is still the event.
   */
  key: string;
  /** `null`: as a place, unless the press says where (a conversation). */
  at: RecordAt | null;
  /**
   * A level of its own place too: a folder, an album, a conversation. Opened
   * there, or by a link from outside, its place draws it as one of its pages.
   */
  level?: boolean;
  /** The place it is opened over from a link, and its arrow's name then. */
  home: string;
};

const { events } = WEB_ADDRESS_PARAMS;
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
  events.who,
  events.council,
  NEW,
] as const;

const without = (address: string, names: readonly string[]) =>
  addressWith(address, Object.fromEntries(names.map((name) => [name, null])));

type Row = Omit<OpenRecord, "home" | "key"> & { key?: string; home?: string };

/** What Calendar's address opens over its list, most specific first. */
function inCalendar(query: URLSearchParams, address: string): Row | null {
  const id = (name: string) => query.get(name);
  const editing = query.has(events.edit);
  // A form that changes a record closes to it.
  const changed = without(address, [events.edit, events.who]);
  // A task to take, and a new one, are the Tasks page's.
  const tasks = query.has(events.view) ? undefined : CALENDAR_TASKS_PATH;
  const intent = id(NEW);
  if (intent !== null) {
    return intent === NEW_TASK_INTENT
      ? { kind: "new-task", id: "", at: "side", home: tasks }
      : { kind: "new-event", id: "", at: "middle" };
  }
  const minutes = id(events.minutes);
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
}

/** `/meetings/<id>`: minutes to read, and `/transcript` theirs. */
const MEETING_PATH = /^\/meetings\/([^/]+)(?:\/(notes|transcript))?$/;

export type MeetingAddress = {
  meetingId: string;
  part: "minutes" | "notes" | "transcript";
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
  switch (pathname) {
    case PLACE_PATHS.calendar:
      return inCalendar(query, address);
    case PAGE_PATHS.whatsNew:
      return {
        kind: "whats-new",
        id: "",
        at: "alone",
        home: CHAT_PATH,
      };
    default:
      return null;
  }
}

/** The path and the query of an address of ours. */
export function partsOf(address: string): {
  pathname: string;
  query: URLSearchParams;
} {
  const url = new URL(address, "http://frapp.invalid");
  return { pathname: url.pathname, query: url.searchParams };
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
};

export const opensInPlaceOf = (from: RecordKind, to: RecordKind): boolean =>
  IN_THE_SAME_PANE[from]?.includes(to) ?? false;
