"use client";

import { useCallback, useMemo, useRef, useState } from "react";
import { formatDueOn } from "@repo/formatting";
import {
  can,
  memberLabel,
  TASK_AUDIENCE_COPY,
  DEFAULT_POINT_WORDS,
  NO_BASE_ROLE_ENTRY,
  type PointWords,
  taskWhoAdded,
  taskWhoChapter,
  taskWhoOf,
  type TaskWho,
  type TaskWhoChapter,
  type TaskWhoTarget,
} from "@repo/validation";
import { parseChapterRoles } from "./chapter-roles";
import type { WhoChoice } from "./event-who-choices";
import { openTaskWho } from "./open-task-lines";
import { taskDueLine } from "./task-card";
import { useMemberDisplayNames } from "./use-members";
import { useMeeting } from "./use-meetings";
import { useNow } from "./use-now";
import { useOpenTasks, type OpenTask } from "./use-open-tasks";
import { usePointWords } from "./use-point-words";
import {
  taskWhoSetKeep,
  taskWhoSetOf,
  useTaskWhoChoices,
  type TaskWhoKeepIds,
} from "./task-who-finder";
import { useRoles } from "./use-roles";
import { taskPageFacts, type TaskPageFact } from "./use-task-page";
import { useMyPermissions } from "./use-user";

/**
 * A task up for grabs opened on its own page in the new look (#7840):
 * Calendar's Tasks' Up for grabs row opens it, beside the list on web
 * (`/events?view=tasks&posting=<id>`) and pushed on the phone
 * (`/posting?posting=<id>`). Whoever may claim it reads it and claims it;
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
    /** A role's name, for the ones the chapter adds; null until it's read. */
    roleNameOf?: (roleId: string) => string | null;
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
  const who = openTaskWho(posting, parts.nameOf, parts.roleNameOf);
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
  const posting = read.data?.find((each) => each.id === postingId);
  const meeting = useMeeting(posting?.meeting_id ?? null);
  // Read only for a posting that adds a role to the chapter (#8816).
  const rolesRead = useRoles({
    enabled: (posting?.also_role_ids?.length ?? 0) > 0,
  }).data;
  const roles = useMemo(() => parseChapterRoles(rolesRead), [rolesRead]);
  const meetingName = meeting.data?.event_name ?? null;
  const canManage = can("tasks:manage", granted);
  return useMemo(
    () =>
      postingPageOf(read, postingId, {
        canManage,
        nameOf: (userId) => nameFor(userId) ?? memberLabel(null, userId),
        roleNameOf: (roleId) =>
          roles.find((role) => role.id === roleId)?.name ?? null,
        meeting: meetingName,
        now: new Date(nowMs),
        words,
      }),
    [read, postingId, canManage, nameFor, roles, meetingName, nowMs, words],
  );
}

function targetOfChoice(choice: WhoChoice): TaskWhoTarget {
  return taskWhoSetOf(choice) ?? { kind: "people", userIds: [choice.id] };
}

/**
 * The Who can claim finder's lines: the task finder's tiers, roles,
 * classes and people (`taskWhoChoicesOf`), with no chapter line, since
 * nothing picked is the whole chapter. The posting's own answer stays
 * listed, even a tier of one role or a role nobody holds now, and members
 * with no base role where it adds them.
 */
export function usePostingWhoChoices(posting: OpenTask) {
  const { choices, loading } = useTaskWhoChoices({
    chapter: false,
    keep: postingWhoKeep(taskWhoOf(posting)),
  });
  return { choices, loading };
}

/** What Who can claim keeps listed: its set and the roles it adds, or its people. */
export function postingWhoKeep(who: TaskWho | null): TaskWhoKeepIds {
  if (!who) return {};
  if (who.kind === "person") return { userIds: [who.userId] };
  const { target } = who;
  if (target.kind === "people") return { userIds: target.userIds };
  return { sets: taskWhoSetKeep(target) };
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
      set(postingWhoToggle(shown, choice, on, chapterOf(taskWhoOf(posting)))),
    done: () => {
      const picked = draftRef.current;
      set(undefined);
      if (picked !== undefined) onWho(picked);
    },
    dismiss: () => set(undefined),
  };
}

/** The chapter as the posting has it, with whomever it adds (#8816). */
function chapterOf(who: TaskWho | null): TaskWhoChapter {
  return who && who.kind !== "person" && who.target.kind === "chapter"
    ? who.target
    : taskWhoChapter();
}

function peopleOf(who: TaskWho | null): string[] {
  if (!who) return [];
  if (who.kind === "person") return [who.userId];
  return who.target.kind === "people" ? who.target.userIds : [];
}

/**
 * Whether the Who can claim finder ticks a line, on the posting's answer as
 * picked so far: its role or tier, one the chapter adds, or one of its
 * people.
 */
export function postingWhoPicked(
  who: TaskWho | null,
  choice: WhoChoice,
): boolean {
  if (choice.kind === "person") return peopleOf(who).includes(choice.id);
  if (!who || who.kind === "person") return false;
  if (who.target.kind === "chapter") {
    return taskWhoAdded(who.target).includes(choice.id);
  }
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
 * picked is the whole chapter, `everyone`, which keeps whom the posting adds
 * of those the chapter leaves out; while it is the chapter, unticking one of
 * them leaves them out, and ticking them again adds them back. One person
 * left is handed it once saved (`openTaskWhoEdit`).
 */
export function postingWhoToggle(
  who: TaskWho | null,
  choice: WhoChoice,
  on: boolean,
  everyone: TaskWhoChapter = taskWhoChapter(),
): TaskWho {
  const chapter: TaskWho = { kind: "someone", target: everyone };
  if (choice.kind === "person") {
    const was = peopleOf(who);
    const userIds = on
      ? [...was.filter((id) => id !== choice.id), choice.id]
      : was.filter((id) => id !== choice.id);
    return userIds.length > 0
      ? { kind: "someone", target: { kind: "people", userIds } }
      : chapter;
  }
  // No base role isn't a set of its own, so ticking it is the chapter's too.
  const held = who && who.kind !== "person" ? who.target : everyone;
  const from = held.kind === "chapter" ? held : everyone;
  if (
    taskWhoAdded(everyone).includes(choice.id) &&
    (from === held || choice.id === NO_BASE_ROLE_ENTRY)
  ) {
    const others = taskWhoAdded(from).filter((id) => id !== choice.id);
    return {
      kind: "someone",
      target: taskWhoChapter(on ? [...others, choice.id] : others),
    };
  }
  return on ? { kind: "someone", target: targetOfChoice(choice) } : chapter;
}
