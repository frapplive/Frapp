"use client";

import { useCallback, useMemo, useRef, useState } from "react";
import { formatDueOn } from "@repo/formatting";
import {
  can,
  memberLabel,
  TASK_AUDIENCE_COPY,
  DEFAULT_POINT_WORDS,
  type PointWords,
  taskWhoOf,
  type TaskWho,
  type TaskWhoTarget,
} from "@repo/validation";
import { useWhoChoices, type WhoChoice } from "./event-who-choices";
import { openTaskWho } from "./open-task-lines";
import { taskDueLine } from "./task-card";
import { useMemberDisplayNames } from "./use-members";
import { useMeeting } from "./use-meetings";
import { useNow } from "./use-now";
import { useGroups } from "./use-groups";
import { useOpenTasks, type OpenTask } from "./use-open-tasks";
import { usePointWords } from "./use-point-words";
import { taskPageFacts, type TaskPageFact } from "./use-task-page";
import { useMyPermissions } from "./use-user";

/**
 * A task up for grabs opened on its own page in the new look (#7840):
 * Calendar's Tasks' Up for grabs row opens it, beside the list on web
 * (`/events?view=tasks&posting=<id>`) and pushed on the phone
 * (`/x/posting?posting=<id>`). Whoever may claim it reads it and claims it;
 * whoever may manage tasks (`tasks:manage`) also hands it to someone,
 * changes who may claim it, edits it and takes it down, today's manager
 * panel's jobs (`apps/web/components/tasks/up-for-grabs.tsx`). What it says
 * is here, so web's pane and the phone's screen draw the same page.
 */

/** The page's words, on web and the phone alike. */
export const POSTING_PAGE_WORDS = {
  eyebrow: TASK_AUDIENCE_COPY.upForGrabs,
  back: "Calendar",
  loading: "Loading the task",
  cantLoad: "Couldn't load what's up for grabs",
  /**
   * Not in the reader's Up for grabs: claimed, taken down, or narrowed to
   * people the reader isn't among (a member is served only what they may
   * claim now).
   */
  gone: "This task isn't up for grabs for you now. It was claimed, taken down, or opened to others.",
  backToTasks: "Back to Tasks",
  /** "12 members can claim it". */
  canClaim: (count: number) =>
    count === 1 ? "1 member can claim it" : `${count} members can claim it`,
  from: (meeting: string) => `From ${meeting}`,
  whoCanClaim: TASK_AUDIENCE_COPY.whoCanClaim,
  /** A chapter group's line in the finder. */
  group: "Group",
  assign: "Assign",
  /** The phone's Assign row while nothing is picked. */
  assignPick: "Pick a member",
  /** The Assign finder's name: "Assign Stock the pantry". */
  assignLabel: (title: string) => `Assign ${title}`,
  /** After a hand-off: "Stock the pantry is Sam's now". */
  assigned: (title: string, name: string) => `${title} is ${name}'s now`,
  whoChanged: `${TASK_AUDIENCE_COPY.whoCanClaim} changed`,
  steps: "Steps",
  edit: "Edit",
  editTitle: "Edit task",
  claim: TASK_AUDIENCE_COPY.claim,
  takeDown: "Take it down",
  takeDownTitle: (title: string) => `Take down "${title}"?`,
  takeDownBody: `It leaves ${TASK_AUDIENCE_COPY.upForGrabs}, and nobody can claim it.`,
  takenDown: (title: string) => `${title} was taken down`,
  saved: "Saved",
  /** Saving an edit lost to a claim (a 409): it's somebody's task now. */
  claimedFirst: `${TASK_AUDIENCE_COPY.alreadyClaimed}. It's a task now.`,
} as const;

type Read = {
  data: readonly OpenTask[] | undefined;
  isError: boolean;
  error: unknown;
  isFetching: boolean;
  refetch: () => unknown;
};

export type PostingPage =
  | { status: "loading" }
  | {
      status: "error";
      error: unknown;
      retrying: boolean;
      retry: () => void;
    }
  /** Claimed, taken down, or never open to this member. */
  | { status: "gone" }
  | {
      status: "ready";
      posting: OpenTask;
      /** "Due Fri, Dec 18". */
      due: string;
      dueUrgent: boolean;
      /** "Someone in Philanthropy · 12 members can claim it · From Chapter". */
      meta: string;
      /** Who may claim it, in full, for the Who can claim row. */
      who: string;
      /** Proof needed and points, as a task's head draws them. */
      facts: TaskPageFact[];
      /** Hands it over, changes who, edits and takes it down. */
      canManage: boolean;
      canClaim: boolean;
    };

/** The page from the postings read (pure, for the specs). */
export function postingPageOf(
  read: Read,
  postingId: string,
  parts: {
    canManage: boolean;
    nameOf: (userId: string) => string;
    meeting: string | null;
    now: Date;
    words?: PointWords;
  },
): PostingPage {
  const posting = read.data?.find((each) => each.id === postingId);
  if (!posting) {
    if (read.data === undefined) {
      return read.isError
        ? {
            status: "error",
            error: read.error,
            retrying: read.isFetching,
            retry: () => void read.refetch(),
          }
        : { status: "loading" };
    }
    return { status: "gone" };
  }
  if (posting.status !== "open") return { status: "gone" };
  const dueAt = posting.due_at ?? posting.due_date;
  const who = openTaskWho(posting, parts.nameOf);
  return {
    status: "ready",
    posting,
    due: formatDueOn(dueAt, parts.now) ?? dueAt,
    dueUrgent: taskDueLine(dueAt, "TODO", parts.now)?.overdue ?? false,
    meta: [
      who,
      POSTING_PAGE_WORDS.canClaim(posting.eligible_count),
      parts.meeting ? POSTING_PAGE_WORDS.from(parts.meeting) : null,
    ]
      .filter(Boolean)
      .join(" · "),
    who,
    facts: taskPageFacts(
      {
        series: null,
        due: posting.due_date,
        proofKind: posting.proof_kind,
        points: posting.point_reward,
        fixedDeadline: false,
      },
      parts.words ?? DEFAULT_POINT_WORDS,
    ),
    canManage: parts.canManage,
    canClaim: posting.viewer_can_claim,
  };
}

/** A posting's page, read off the Up for grabs list it sits in. */
export function usePostingPage(postingId: string): PostingPage {
  const read = useOpenTasks();
  const granted = useMyPermissions().data?.permissions;
  const { nameFor } = useMemberDisplayNames();
  const nowMs = useNow();
  const words = usePointWords();
  const meetingId =
    read.data?.find((each) => each.id === postingId)?.meeting_id ?? null;
  const meeting = useMeeting(meetingId);
  const meetingName = meeting.data?.event_name ?? null;
  const canManage = can("tasks:manage", granted);
  return useMemo(
    () =>
      postingPageOf(read, postingId, {
        canManage,
        nameOf: (userId) => nameFor(userId) ?? memberLabel(null, userId),
        meeting: meetingName,
        now: new Date(nowMs),
        words,
      }),
    [read, postingId, canManage, nameFor, meetingName, nowMs, words],
  );
}

/** A chapter group's line in the Who can claim finder: `group:<id>`. */
const GROUP_PREFIX = "group:";

function targetOfChoice(choice: WhoChoice): TaskWhoTarget {
  if (choice.kind === "person") {
    return { kind: "people", userIds: [choice.id] };
  }
  if (choice.id.startsWith("tier:")) {
    return { kind: "tier", id: choice.id.slice("tier:".length) };
  }
  if (choice.id.startsWith(GROUP_PREFIX)) {
    return { kind: "group", id: choice.id.slice(GROUP_PREFIX.length) };
  }
  return { kind: "role", id: choice.id };
}

/**
 * The chapter's groups (a pledge class, class year or major) as finder
 * lines, after its tiers and roles and before its people (pure, for the
 * specs): a posting may be open to one, as today's picker allows.
 */
export function postingWhoChoicesOf(
  choices: readonly WhoChoice[],
  groups: readonly { id: string; name: string }[] | undefined,
): WhoChoice[] {
  const sets = choices.filter((choice) => choice.kind === "role");
  const people = choices.filter((choice) => choice.kind === "person");
  const groupLines: WhoChoice[] = (groups ?? []).map((group) => ({
    kind: "role",
    id: `${GROUP_PREFIX}${group.id}`,
    name: group.name,
    detail: POSTING_PAGE_WORDS.group,
  }));
  return [...sets, ...groupLines, ...people];
}

/** The Who can claim finder's lines: tiers, roles, groups, then people. */
export function usePostingWhoChoices() {
  const who = useWhoChoices();
  const groups = useGroups();
  const data = groups.data as
    readonly { id: string; name: string }[] | undefined;
  const choices = useMemo(
    () => postingWhoChoicesOf(who.choices, data),
    [who.choices, data],
  );
  return { choices, loading: who.loading || groups.isLoading };
}

/**
 * Who can claim's pick while its finder is open, on web and the phone
 * alike: it starts from the posting as it reads now each time it opens,
 * Done sends the whole pick (`onWho`) and any other close drops it, as the
 * finder's own contract has it.
 */
export function usePostingWhoDraft(
  posting: OpenTask,
  onWho: (who: TaskWho | null) => void,
) {
  // Undefined while nothing was picked since it opened.
  const [draft, setDraft] = useState<TaskWho | null | undefined>(undefined);
  // Read on Done, which can be in the same event as a pick.
  const draftRef = useRef<TaskWho | null | undefined>(undefined);
  const set = useCallback((next: TaskWho | null | undefined) => {
    draftRef.current = next;
    setDraft(next);
  }, []);
  const shown = draft === undefined ? taskWhoOf(posting) : draft;
  return {
    picked: (choice: WhoChoice) => postingWhoPicked(shown, choice),
    toggle: (choice: WhoChoice, on: boolean) =>
      set(postingWhoToggle(shown, choice, on)),
    done: () => {
      const picked = draftRef.current;
      set(undefined);
      if (picked !== undefined) onWho(picked);
    },
    dismiss: () => set(undefined),
  };
}

function peopleOf(who: TaskWho | null): string[] {
  if (!who) return [];
  if (who.kind === "person") return [who.userId];
  return who.target.kind === "people" ? who.target.userIds : [];
}

/**
 * Whether the Who can claim finder ticks a line, on the posting's answer as
 * picked so far: its role or tier, or one of its people.
 */
export function postingWhoPicked(
  who: TaskWho | null,
  choice: WhoChoice,
): boolean {
  if (choice.kind === "person") return peopleOf(who).includes(choice.id);
  if (!who || who.kind === "person") return false;
  const target = targetOfChoice(choice);
  return (
    who.target.kind === target.kind &&
    "id" in who.target &&
    "id" in target &&
    who.target.id === target.id
  );
}

/**
 * The posting's answer after a tick in the Who can claim finder: a role or
 * tier is the one set who may claim it, people are a list of their own, so
 * picking one kind replaces the other, as today's picker does. Nothing
 * picked is the whole chapter. One person left is handed it once saved
 * (`openTaskWhoEdit`).
 */
export function postingWhoToggle(
  who: TaskWho | null,
  choice: WhoChoice,
  on: boolean,
): TaskWho {
  const chapter: TaskWho = { kind: "someone", target: { kind: "chapter" } };
  if (choice.kind === "person") {
    const was = peopleOf(who);
    const userIds = on
      ? [...was.filter((id) => id !== choice.id), choice.id]
      : was.filter((id) => id !== choice.id);
    return userIds.length > 0
      ? { kind: "someone", target: { kind: "people", userIds } }
      : chapter;
  }
  return on ? { kind: "someone", target: targetOfChoice(choice) } : chapter;
}
