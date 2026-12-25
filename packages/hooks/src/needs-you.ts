"use client";

import { useMemo } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { components } from "@repo/api-sdk";
import {
  formatClockShort,
  formatDay,
  parseInstant,
  parseInstantOrBareLocalNoon,
} from "@repo/formatting";
import {
  CHANNELS_HOME_WORDS,
  COUNCIL_INVITE_WORDS,
  COUNCIL_OFFICERS_WORDS,
  COUNCIL_REQUEST_WORDS,
  NEEDS_YOU_QUERY_ROOT,
  isDirectChannel,
  type CouncilAsker,
  type NeedsYouAskKind,
  type NeedsYouBillingKind,
} from "@repo/validation";
import {
  dueTasks,
  TASK_VIEW_WORDS,
  tickOf,
  useOwnOpenTaskRows,
  type DueTask,
} from "./calendar-task-view";
import { createChapterQueryKeys } from "./chapter-query-keys";
import {
  visitsToFill,
  visitToFillLine,
  type CouncilVisit,
} from "./council-visits";
import { readsState, type ReadsState } from "./first-try";
import { RUSH_BID_VOTE_WORDS, bidVoteClosesWords } from "./rush-bid-vote-words";
import { dayInLine, formatEventTime } from "./up-next";
import {
  useCouncilVisits,
  useManagesCouncilVisits,
} from "./use-council-visits";
import { useActiveChapterId, useFrappClient } from "./use-frapp-client";
import type { TaskRowModel } from "./task-page";
import { useHeldTicks } from "./task-ticks";
import type { Notice } from "./use-failure-line";
import { useOwnOpenTasks } from "./use-tasks";
import { useNowDate } from "./use-now";
import { useViewerUserId } from "./use-user";

/**
 * Needs you, the section over the channel list on both apps (#8301;
 * `spec/behavior/activity.md` § Needs you): the member's own tasks that are
 * due, the cards in chat they haven't answered, the council invites they can
 * answer for the chapter (in a council, the chapters asking to join), the
 * roles its council looks for that nobody has matched (#8921), a council's
 * event with a role left to fill, the running vote on bids while names in it
 * wait on them (#7674), what the chapter's plan needs from an officer
 * (#8877), and their reminders. Worked out here once; each app draws them as
 * notes (`@repo/ui`'s `Note`).
 */

export type NeedsYouRead = components["schemas"]["NeedsYouDto"];
type Ask = components["schemas"]["NeedsYouAskDto"];
type CouncilInvite = components["schemas"]["NeedsYouCouncilInviteDto"];
type CouncilJobs = components["schemas"]["NeedsYouCouncilJobsDto"];
type CouncilRequest = components["schemas"]["NeedsYouCouncilRequestDto"];
type Reminder = components["schemas"]["ActivityReminderDto"];
type BidVote = components["schemas"]["NeedsYouBidVoteDto"];
type Billing = components["schemas"]["NeedsYouBillingDto"];

/** Its root is shared with chat-core, whose card writes re-read it. */
export const needsYouKeys = createChapterQueryKeys(NEEDS_YOU_QUERY_ROOT);

/** How often a list left open asks again; a focus and a write ask sooner. */
const NEEDS_YOU_POLL_MS = 2 * 60_000;

/** How long Hide lasts: as long as the server lets a row stay away. */
const HIDE_DAYS = 90;

/** How many rows show before "Show 3 more". */
export const NEEDS_YOU_ROWS = 3;

interface RowWords {
  /** Unique in the section, and stable while the row stands for one thing. */
  key: string;
  title: string;
  /** Under it: "Poll in social · closes tomorrow". */
  detail: string;
}

interface MessagePlace {
  channelId: string;
  messageId: string;
  /** Set when the message is a thread's reply: it opens in that thread. */
  threadRootId: string | null;
}

export type NeedsYouTaskRow = RowWords & {
  kind: "task";
  taskId: string;
  /** Past its day or time: its line is in the warning colour. */
  late: boolean;
  /** What a tick marks done, when the task asks for nothing more. */
  tick: TaskRowModel | null;
};
export type NeedsYouAskRow = RowWords &
  MessagePlace & { kind: NeedsYouAskKind };
export type NeedsYouReminderRow = RowWords &
  MessagePlace & {
    kind: "reminder";
    /** False once the member can't read the channel: it only clears. */
    opens: boolean;
  };
/** A link between a chapter and a council, waiting on this side's answer (#8916). */
interface WaitingLink {
  linkId: string;
  /** When it was asked, as sent. */
  askedAt: string;
  /** Null once their account is gone. */
  askedBy: CouncilAsker | null;
}
/** A council's invite, for an officer who can answer for the chapter. */
export type WaitingInvite = WaitingLink & {
  kind: "council";
  councilName: string;
  recruits: boolean;
};
/** A chapter asking to join, for an officer who can answer for the council. */
export type WaitingRequest = WaitingLink & {
  kind: "council-request";
  chapterName: string;
};
/** Both open a question here instead of a page. */
export type NeedsYouCouncilRow = RowWords & (WaitingInvite | WaitingRequest);
/** A council's event with a role nobody in the chapter fills (#8909). */
export type NeedsYouCouncilEventRow = RowWords & {
  kind: "council-event";
  eventId: string;
};
/** Jobs the council looks for that no role is matched to yet (#8921). */
export type NeedsYouCouncilJobsRow = RowWords & { kind: "council-jobs" };
/** The running vote on bids. It leaves once answered or closed: no Hide. */
export type NeedsYouBidVoteRow = RowWords & {
  kind: "bid-vote";
  voteId: string;
};
/**
 * The chapter's plan, for the officers who look after it. It leaves once one
 * of them acts: no Hide.
 */
export type NeedsYouBillingRow = RowWords & { kind: "billing" };
export type NeedsYouRow =
  | NeedsYouTaskRow
  | NeedsYouAskRow
  | NeedsYouCouncilRow
  | NeedsYouCouncilEventRow
  | NeedsYouCouncilJobsRow
  | NeedsYouBidVoteRow
  | NeedsYouBillingRow
  | NeedsYouReminderRow;

export interface NeedsYouList {
  /** What waits on the member now, soonest first. The heading counts these. */
  rows: NeedsYouRow[];
  /** Reminders still to come, soonest first. */
  reminders: NeedsYouReminderRow[];
}

function placeOf(channel: {
  channel_name: string | null;
  channel_type: string | null;
}): string {
  return channel.channel_type !== null &&
    isDirectChannel({ type: channel.channel_type })
    ? CHANNELS_HOME_WORDS.directMessage
    : (channel.channel_name ?? "");
}

type Dated<Row> = { row: Row; at: number };

function taskRow({ row, overdue }: DueTask, now: Date): Dated<NeedsYouRow> {
  const due = parseInstantOrBareLocalNoon(row.dueAt ?? row.dueDay ?? "");
  const day = due ? dayInLine(due, now) : "";
  const timed = row.dueAt !== null && due !== null;
  // The clock only on the day it matters: "Due today at 5 PM".
  const clock = timed && day === "today" ? ` at ${formatClockShort(due)}` : "";
  return {
    at: due?.getTime() ?? 0,
    row: {
      kind: "task",
      key: `task:${row.id}`,
      taskId: row.id,
      title: row.title,
      detail: `Due ${day}${clock}`,
      late: overdue,
      tick: tickOf(row),
    },
  };
}

function askRow(ask: Ask, now: Date): Dated<NeedsYouRow> {
  const closes = parseInstant(ask.closes_at);
  const what = CHANNELS_HOME_WORDS.askIn(ask.kind, placeOf(ask));
  return {
    at: closes?.getTime() ?? Number.POSITIVE_INFINITY,
    row: {
      kind: ask.kind,
      key: `${ask.kind}:${ask.message_id}`,
      channelId: ask.channel_id,
      messageId: ask.message_id,
      threadRootId: ask.thread_root_id,
      title: ask.title,
      detail: closes
        ? `${what} · ${CHANNELS_HOME_WORDS.closes(dayInLine(closes, now))}`
        : what,
    },
  };
}

/**
 * No deadline, so it stands by the day it came: among what is already due,
 * not under every poll that closes next week.
 */
function councilRow(invite: CouncilInvite): Dated<NeedsYouRow> {
  return {
    at: parseInstant(invite.created_at)?.getTime() ?? 0,
    row: {
      kind: "council",
      key: `council:${invite.link_id}`,
      linkId: invite.link_id,
      askedAt: invite.created_at,
      askedBy: invite.asked_by,
      councilName: invite.council_name,
      recruits: invite.recruits,
      title: invite.council_name,
      detail: COUNCIL_INVITE_WORDS.row,
    },
  };
}

/** No deadline and no day it came, so it stands under what has one. */
function councilJobsRow({
  council_name,
  left,
}: CouncilJobs): Dated<NeedsYouRow> {
  return {
    at: Number.POSITIVE_INFINITY,
    row: {
      kind: "council-jobs",
      key: "council-jobs",
      title: COUNCIL_OFFICERS_WORDS.match(left),
      detail: council_name,
    },
  };
}

/** The same on the council's side: a chapter asking to join. */
function requestRow(request: CouncilRequest): Dated<NeedsYouRow> {
  return {
    at: parseInstant(request.created_at)?.getTime() ?? 0,
    row: {
      kind: "council-request",
      key: `council-request:${request.link_id}`,
      linkId: request.link_id,
      askedAt: request.created_at,
      askedBy: request.asked_by,
      chapterName: request.chapter_name,
      title: request.chapter_name,
      detail: COUNCIL_REQUEST_WORDS.row,
    },
  };
}

/** It leaves once somebody is chosen, or the event is over. */
function councilEventRow(visit: CouncilVisit, now: Date): Dated<NeedsYouRow> {
  return {
    at: Date.parse(visit.starts_at),
    row: {
      kind: "council-event",
      key: `council-event:${visit.id}`,
      eventId: visit.id,
      title: visit.name,
      detail: visitToFillLine(visit, now),
    },
  };
}

/**
 * "Bid vote · 3 left", with when it closes. In the room one name is open at a
 * time and the chapter is waiting on it, so there is nothing to count and it
 * comes first.
 */
function bidVoteRow(vote: BidVote, now: Date): Dated<NeedsYouRow> {
  const closes = parseInstant(vote.closes_at);
  const { title, left, votingNow } = RUSH_BID_VOTE_WORDS;
  return {
    at: closes?.getTime() ?? Number.NEGATIVE_INFINITY,
    row: {
      kind: "bid-vote",
      key: `bid-vote:${vote.vote_id}`,
      voteId: vote.vote_id,
      title: closes ? `${title} · ${left(vote.left)}` : title,
      detail: closes ? bidVoteClosesWords(closes, now) : votingNow,
    },
  };
}

const BILLING_TITLE: Record<NeedsYouBillingKind, string> = {
  free_ending: "Free period ends",
  free_ended: "No card yet",
  card_failed: "Card declined",
  plan_ending: "Frapp ends",
};

/** The line under each, which names no price: it says the date. */
const BILLING_DETAIL: Record<NeedsYouBillingKind, (day: string) => string> = {
  free_ending: (day) => `${day} · no card added`,
  free_ended: (day) => `Frapp ends ${day}`,
  card_failed: (day) => `Frapp ends ${day}`,
  plan_ending: (day) => day,
};

function billingRow({ kind, on }: Billing, now: Date): Dated<NeedsYouRow> {
  const at = parseInstantOrBareLocalNoon(on);
  const day = formatDay(on, now) ?? on;
  return {
    at: at?.getTime() ?? 0,
    row: {
      kind: "billing",
      key: `billing:${kind}`,
      title: BILLING_TITLE[kind],
      detail: BILLING_DETAIL[kind](day),
    },
  };
}

function reminderRow(
  reminder: Reminder,
  now: Date,
  due: boolean,
): Dated<NeedsYouReminderRow> {
  const at = parseInstant(reminder.remind_at);
  const who = reminder.author_name;
  const place = placeOf(reminder);
  const source =
    who && place && reminder.message_available
      ? CHANNELS_HOME_WORDS.whoIn(who, place)
      : null;
  const facts = due
    ? source
    : at
      ? formatEventTime(reminder.remind_at, now)
      : "";
  return {
    at: at?.getTime() ?? 0,
    row: {
      kind: "reminder",
      key: `reminder:${reminder.message_id}`,
      channelId: reminder.channel_id,
      messageId: reminder.message_id,
      threadRootId: reminder.thread_root_id,
      title: reminder.preview,
      detail: [CHANNELS_HOME_WORDS.reminder, facts].filter(Boolean).join(" · "),
      opens: reminder.message_available,
    },
  };
}

const soonest = (a: Dated<unknown>, b: Dated<unknown>) =>
  a.at === b.at ? 0 : a.at - b.at;

/**
 * The section's rows: tasks, unanswered cards, council invites, the chapter's
 * plan and due reminders in one list, soonest deadline first and those with none last; reminders still to come
 * apart. Between reads the clock moves it: a card or a vote that closed
 * leaves, and a reminder that comes due joins the rows.
 */
export function needsYouList({
  tasks,
  read,
  toFill = [],
  now,
}: {
  tasks: readonly DueTask[];
  read: NeedsYouRead | undefined;
  /** The council's events with a role left for this officer to fill. */
  toFill?: readonly CouncilVisit[];
  now: Date;
}): NeedsYouList {
  const at = now.getTime();
  const rows: Dated<NeedsYouRow>[] = tasks.map((task) => taskRow(task, now));
  for (const ask of read?.asks ?? []) {
    const row = askRow(ask, now);
    if (row.at > at) rows.push(row);
  }
  // A copy this device kept from before either was served has no list.
  rows.push(...(read?.council_invites ?? []).map(councilRow));
  rows.push(...(read?.council_requests ?? []).map(requestRow));
  rows.push(
    ...visitsToFill(toFill, now).map((visit) => councilEventRow(visit, now)),
  );
  if (read?.bid_vote) {
    const row = bidVoteRow(read.bid_vote, now);
    if (read.bid_vote.closes_at === null || row.at > at) rows.push(row);
  }
  if (read?.council_jobs) rows.push(councilJobsRow(read.council_jobs));
  if (read?.billing) rows.push(billingRow(read.billing, now));
  const waiting: Dated<NeedsYouReminderRow>[] = [];
  for (const reminder of read?.reminders ?? []) {
    const due = Date.parse(reminder.remind_at) <= at;
    (due ? rows : waiting).push(reminderRow(reminder, now, due));
  }
  return {
    rows: rows.sort(soonest).map((entry) => entry.row),
    reminders: waiting.sort(soonest).map((entry) => entry.row),
  };
}

/** The rows drawn, and how many "Show 3 more" would add. */
export function shownNeedsYou<Row>(
  rows: readonly Row[],
  all: boolean,
): { rows: readonly Row[]; more: number } {
  return {
    rows: all ? rows : rows.slice(0, NEEDS_YOU_ROWS),
    more: Math.max(0, rows.length - NEEDS_YOU_ROWS),
  };
}

/** A row as it is drawn: one just ticked stays a moment, done. */
export type DrawnNeedsYou = { row: NeedsYouRow; done: boolean };

/**
 * The rows with their tasks' ticks: a tick saves at once and says so with
 * Undo, and its row stays where it was, ticked, before it leaves
 * (`useHeldTicks`). `notify` is the app's `toast`.
 */
export function useNeedsYouTicks(
  rows: readonly NeedsYouRow[],
  notify: (notice: Notice) => void,
) {
  const {
    held,
    tick: hold,
    untickRow,
  } = useHeldTicks<{ row: NeedsYouTaskRow; index: number }>(notify);
  const drawn = useMemo(() => {
    const out: DrawnNeedsYou[] = rows
      .filter(({ key }) => !held[key])
      .map((row) => ({ row, done: false }));
    for (const { at } of Object.values(held).sort(
      (a, b) => a.at.index - b.at.index,
    ))
      out.splice(at.index, 0, { row: at.row, done: true });
    return out;
  }, [rows, held]);
  return {
    rows: drawn,
    /** Its box: ticks it, or takes the tick back while it stays. */
    tick: ({ row, done }: DrawnNeedsYou) => {
      if (row.kind !== "task" || !row.tick) return;
      if (!done) {
        const index = drawn.findIndex((each) => each.row === row);
        void hold(row.tick, row.key, { row, index });
      } else if (held[row.key]?.undo) untickRow(row.key, row.tick);
    },
  };
}

/** A note's box: whether it is ticked, what it is called, what it does. */
export type NeedsYouBox = {
  done: boolean;
  label: string;
  track: string;
  onPress: () => void;
};

/**
 * What a row's box does, for one that has a box: it ticks a task that asks
 * for nothing more, unless changes are `held`, and is done with a reminder,
 * or takes back one still to come (`due: false`).
 */
export function needsYouBox(
  drawn: DrawnNeedsYou,
  {
    due,
    held,
    tick,
    clear,
  }: {
    due: boolean;
    held: boolean;
    tick: (drawn: DrawnNeedsYou) => void;
    clear: (messageId: string) => void;
  },
): NeedsYouBox | null {
  const { row, done } = drawn;
  if (row.kind === "task" && row.tick && !held)
    return {
      done,
      label: done
        ? TASK_VIEW_WORDS.untick(row.title)
        : TASK_VIEW_WORDS.tick(row.title),
      track: "Tick",
      onPress: () => tick(drawn),
    };
  if (row.kind === "reminder")
    return {
      done: false,
      label: due
        ? CHANNELS_HOME_WORDS.doneWith(row.title)
        : CHANNELS_HOME_WORDS.clearReminderOf(row.title),
      track: due ? "Reminder done" : "Clear reminder",
      onPress: () => clear(row.messageId),
    };
  return null;
}

/** `GET /v1/activity/needs-you`. One copy for every place that draws it. */
export function useNeedsYouRead(options: { enabled?: boolean } = {}) {
  const client = useFrappClient();
  const chapterId = useActiveChapterId();
  return useQuery({
    queryKey: needsYouKeys.chapter(chapterId!),
    queryFn: async ({ signal }) => {
      const { data, error } = await client.GET("/v1/activity/needs-you", {
        signal,
      });
      if (error) throw error;
      return data;
    },
    staleTime: 60_000,
    refetchInterval: NEEDS_YOU_POLL_MS,
    enabled: !!chapterId && (options.enabled ?? true),
  });
}

/**
 * Needs you, moving with the clock; `null` while there is nothing to draw:
 * nothing waits and no reminder is set, or either read is still out, so the
 * section arrives whole rather than a row at a time. A read that failed
 * leaves the other's rows. `tasks` and `events` are whether the space has
 * them: a council has neither.
 */
export function useNeedsYou({
  tasks: hasTasks = true,
  events: hasEvents = true,
}: { tasks?: boolean; events?: boolean } = {}): NeedsYouList | null {
  const query = useNeedsYouRead();
  const own = useOwnOpenTaskRows({ enabled: hasTasks });
  const manages = useManagesCouncilVisits({ enabled: hasEvents });
  const { data: visits } = useCouncilVisits({ enabled: hasEvents && manages });
  const viewerId = useViewerUserId();
  const now = useNowDate();
  const known =
    (query.data !== undefined || query.isError) &&
    (!hasTasks || own.rows !== null || own.isError);
  return useMemo(() => {
    if (!known) return null;
    const list = needsYouList({
      tasks: hasTasks ? dueTasks(own.rows ?? [], viewerId, now) : [],
      read: query.data,
      toFill: hasEvents && manages ? visits : [],
      now,
    });
    return list.rows.length + list.reminders.length > 0 ? list : null;
  }, [
    known,
    hasTasks,
    hasEvents,
    own.rows,
    viewerId,
    query.data,
    manages,
    visits,
    now,
  ]);
}

/** Where `useNeedsYou` stands with its reads, for the place it holds. */
export function useNeedsYouState({
  tasks: hasTasks = true,
}: { tasks?: boolean } = {}): ReadsState {
  const read = useNeedsYouRead();
  const own = useOwnOpenTasks({ enabled: hasTasks });
  return readsState(hasTasks ? [read, own] : [read]);
}

/** Reads again what `useNeedsYou` is missing, once a read has failed. */
export function useNeedsYouRetry({
  tasks: hasTasks = true,
}: { tasks?: boolean } = {}) {
  const read = useNeedsYouRead();
  const own = useOwnOpenTasks({ enabled: hasTasks });
  const missing = (hasTasks ? [read, own] : [read]).filter(
    ({ data }) => data === undefined,
  );
  return {
    error: missing.find(({ error }) => error)?.error ?? undefined,
    retrying: missing.some(({ isFetching }) => isFetching),
    retry: () => missing.forEach(({ refetch }) => void refetch()),
  };
}

/**
 * A write to something Needs you lists. `change` is what it does to the copy
 * the app holds, drawn at once. Rows can be written faster than the server
 * answers, so while another write is out neither a failure nor the re-read
 * touches the copy: it would put back what that one took. The last to land
 * reads the server's list.
 */
export function useNeedsYouWrite<TVariables>(
  name: string,
  write: (variables: TVariables) => Promise<void>,
  change: (read: NeedsYouRead, variables: TVariables) => NeedsYouRead,
) {
  const queryClient = useQueryClient();
  const chapterId = useActiveChapterId();
  const alone = () =>
    queryClient.isMutating({ mutationKey: ["needs-you-write"] }) <= 1;
  return useMutation({
    mutationKey: ["needs-you-write", name],
    mutationFn: write,
    onMutate: async (variables: TVariables) => {
      if (!chapterId) return null;
      const queryKey = needsYouKeys.chapter(chapterId);
      await queryClient.cancelQueries({ queryKey });
      const previous = queryClient.getQueryData<NeedsYouRead>(queryKey);
      if (!previous) return null;
      queryClient.setQueryData<NeedsYouRead>(
        queryKey,
        change(previous, variables),
      );
      return { queryKey, previous };
    },
    onError: (_error, _variables, context) => {
      if (context && alone()) {
        queryClient.setQueryData(context.queryKey, context.previous);
      }
    },
    onSettled: () => {
      if (!chapterId || !alone()) return;
      void queryClient.invalidateQueries({
        queryKey: needsYouKeys.chapter(chapterId),
      });
    },
  });
}

/**
 * Hides a card from Needs you, or with `hidden: false` brings it back (the
 * toast's Undo): the member's own snooze on Activity, at its longest. The
 * card itself stays in its channel.
 */
export function useHideFromNeedsYou() {
  const client = useFrappClient();
  return useNeedsYouWrite<{
    row: Pick<NeedsYouAskRow, "kind" | "messageId">;
    hidden: boolean;
  }>(
    "hide",
    async ({ row, hidden }) => {
      const item = {
        // The server hides both sign-ups under one kind.
        kind: row.kind === "headcount" ? ("signup" as const) : row.kind,
        item_id: row.messageId,
      };
      const { error } = hidden
        ? await client.PUT("/v1/activity/snoozes", {
            body: { ...item, until: hideUntil(new Date()).toISOString() },
          })
        : await client.DELETE("/v1/activity/snoozes", {
            params: { query: item },
          });
      if (error) throw error;
    },
    (read, { row, hidden }) =>
      hidden
        ? {
            ...read,
            asks: read.asks.filter((ask) => ask.message_id !== row.messageId),
          }
        : read,
  );
}

/** An hour inside the limit, so a clock that runs fast isn't refused. */
export function hideUntil(now: Date): Date {
  return new Date(now.getTime() + (HIDE_DAYS * 24 - 1) * 60 * 60_000);
}
