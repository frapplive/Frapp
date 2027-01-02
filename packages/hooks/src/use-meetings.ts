"use client";

import {
  useMutation,
  useQuery,
  useQueryClient,
  queryOptions,
  type QueryClient,
} from "@tanstack/react-query";
import { codeOf, throwUnlessOk, type components } from "@repo/api-sdk";
import {
  can,
  isModuleEnabled,
  MEETING_LIST_LIMIT,
  MEETING_NOTES_MAX_LENGTH,
} from "@repo/validation";
import {
  useActiveChapterId,
  useFrappClient,
  type FrappClient,
} from "./use-frapp-client";
import { mergeNotes } from "./merge-notes";
import { aiSuggestionKeys } from "./use-ai-suggestions";
import { eventsQueryKey } from "./use-events";
import { useCurrentChapter } from "./use-chapters";
import { useChatOnly, useMeetingsOn } from "./chapter-gates";
import { ACTION_ITEM_TASKS, taskKeys } from "./use-tasks";
import { usePermissionList } from "./use-user";
import { KEPT_WHILE_OPEN } from "./warm-reads";

/** One row of the Minutes list (`GET /v1/meetings`), with what the list shows on it (#5290). */
export type MeetingSummary = components["schemas"]["MeetingListItemDto"];
/** One meeting's minutes, as `GET /v1/meetings/:id` and every write return them. */
export type MeetingMinutes = components["schemas"]["MeetingDto"];
export type StartMeetingBody = components["schemas"]["StartMeetingDto"];
export type UpdateMeetingBody = components["schemas"]["UpdateMeetingDto"];
/** One action item that became a task, as the minutes' checkbox reads it. */
export type MeetingActionItemTask =
  components["schemas"]["MeetingActionItemTaskDto"];
export type MeetingTemplateSections =
  components["schemas"]["MeetingTemplateDto"]["sections"];

const meetingsKey = (chapterId: string | null | undefined) =>
  ["meetings", chapterId] as const;

/**
 * The Minutes list reads (`useMeetings`, whole or for one event), which carry
 * whether each minutes had a recording (#5290): a recording that starts, is
 * confirmed or is removed changes that tag.
 */
const isMeetingsList = (query: { queryKey: readonly unknown[] }) =>
  query.queryKey.length === 2 || query.queryKey[2] === "event";
const meetingKey = (chapterId: string | null | undefined, id: string) =>
  ["meetings", chapterId, "one", id] as const;
const templateKey = (chapterId: string | null | undefined) =>
  ["meetings", chapterId, "template"] as const;

/** The read useMeetings makes, for a screen that loads it ahead (#7607). */
export function meetingsQuery(
  client: FrappClient,
  chapterId: string | null,
  eventId?: string,
) {
  return queryOptions({
    queryKey: eventId
      ? ([...meetingsKey(chapterId), "event", eventId] as const)
      : meetingsKey(chapterId),
    queryFn: async ({ signal }) => {
      const { data, error } = await client.GET("/v1/meetings", {
        signal,
        params: { query: eventId ? { event_id: eventId } : {} },
      });
      if (error) throw error;
      return data;
    },
    // One event's minutes are no page's list, and "none" held from an hour
    // ago would say posted minutes are gone.
    ...(eventId ? {} : { gcTime: KEPT_WHILE_OPEN }),
  });
}

/**
 * The minutes the viewer may read, newest meeting first
 * (`spec/behavior/meetings.md` § Who can read minutes): posted minutes whose
 * event invites them, and drafts they started. With `eventId`, only that
 * event's minutes, which the event sheet uses to offer "Open minutes".
 */
export function useMeetings(options?: {
  enabled?: boolean;
  eventId?: string;
  /**
   * With `eventId`, start from the whole list when this app holds it (#7607),
   * so the event's page knows at once whether it has minutes. Only for a
   * page that shows them, never one that decides on them (the recorder); a
   * start from it that turns out late is refused by the API (409).
   */
  fromList?: boolean;
}) {
  const client = useFrappClient();
  const chapterId = useActiveChapterId();
  const queryClient = useQueryClient();
  const eventId = options?.eventId;
  return useQuery({
    ...meetingsQuery(client, chapterId, eventId),
    enabled: (options?.enabled ?? true) && !!chapterId,
    placeholderData:
      options?.fromList && eventId
        ? () =>
            heldEventMinutes(
              queryClient.getQueryData<MeetingSummary[]>(
                meetingsKey(chapterId),
              ),
              eventId,
            )
        : undefined,
  });
}

/**
 * An event's minutes out of the whole list, or `undefined` when the list
 * can't say: it isn't held, or it is as long as the API makes it. A guess
 * for the first paint only: the API leaves out rows this member can't read
 * after it counts them, so a list cut short can come back shorter than its
 * limit. The event's own read replaces the guess, and starting minutes that
 * exist is refused.
 */
export function heldEventMinutes(
  list: readonly MeetingSummary[] | undefined,
  eventId: string,
): MeetingSummary[] | undefined {
  const rows = list?.filter((row) => row.event_id === eventId);
  if (!list || !rows) return undefined;
  return rows.length > 0 || list.length < MEETING_LIST_LIMIT ? rows : undefined;
}

/** The key of the chapter's live recordings read. */
export const liveMeetingRecordingsKey = (
  chapterId: string | null | undefined,
) => [...meetingsKey(chapterId), "live-recordings"] as const;

/**
 * The meetings a phone is recording right now whose events this member can
 * see (`GET /v1/meetings/live-recordings`): who is recording, since when,
 * and which event, for a line such as "Winston Hewitt is recording" (Paul,
 * 2026-11-20). Read again every minute, as the recording phone beats.
 */
export function useLiveMeetingRecordings(options?: { enabled?: boolean }) {
  const client = useFrappClient();
  const chapterId = useActiveChapterId();
  return useQuery({
    queryKey: liveMeetingRecordingsKey(chapterId),
    queryFn: async ({ signal }) => {
      const { data, error } = await client.GET("/v1/meetings/live-recordings", {
        signal,
      });
      if (error) throw error;
      return data;
    },
    refetchInterval: 60_000,
    enabled: (options?.enabled ?? true) && !!chapterId,
  });
}

/**
 * Whether a phone is recording this event's meeting right now: the red
 * Recording mark on its page, on both apps (#8045). One rule for both, read
 * only where Meetings is on and while the page asks (it asks while the
 * meeting is on). The mark follows the recording phone's beat, so it can
 * trail a start or a stop by up to a minute on another member's screen.
 */
export function useEventRecordingNow(
  eventId: string | null,
  options?: { enabled?: boolean },
): boolean {
  const on = useMeetingsOn();
  const asked = on && !!eventId && (options?.enabled ?? true);
  const live = useLiveMeetingRecordings({ enabled: asked });
  return asked && (live.data ?? []).some((row) => row.event_id === eventId);
}

/** One meeting's minutes. A 404 means they are not there for this viewer. */
const asReadOnly = (meeting: MeetingMinutes): MeetingMinutes => ({
  ...meeting,
  can_edit: false,
  can_delete: false,
});

export function useMeeting(id: string | null | undefined) {
  const client = useFrappClient();
  const chapterId = useActiveChapterId();
  const chatOnly = useChatOnly();
  return useQuery({
    queryKey: meetingKey(chapterId, id ?? ""),
    // A chat only chapter reads its minutes and changes none (#8877).
    select: chatOnly ? asReadOnly : undefined,
    queryFn: async ({ signal }) => {
      const { data, error } = await client.GET("/v1/meetings/{id}", {
        signal,
        params: { path: { id: id! } },
      });
      if (error) throw error;
      return data;
    },
    enabled: !!chapterId && !!id,
  });
}

/**
 * Which action items of posted minutes became tasks, and whether each is
 * done: the minutes' checkboxes. It follows the tasks as they are checked
 * off elsewhere, so it is read again every minute while the minutes are open
 * and whenever the window comes back to them.
 */
export function useMeetingActionItemTasks(
  id: string | null | undefined,
  options?: { enabled?: boolean },
) {
  const client = useFrappClient();
  const chapterId = useActiveChapterId();
  return useQuery({
    queryKey: [...meetingKey(chapterId, id ?? ""), ACTION_ITEM_TASKS] as const,
    queryFn: async ({ signal }) => {
      const { data, error } = await client.GET(
        "/v1/meetings/{id}/action-item-tasks",
        { signal, params: { path: { id: id! } } },
      );
      if (error) throw error;
      return data;
    },
    enabled: (options?.enabled ?? true) && !!chapterId && !!id,
    refetchInterval: 60_000,
    refetchOnWindowFocus: true,
  });
}

/** The body `POST /v1/meetings/:id/action-items/:index/task` takes. */
export type MakeActionItemTaskBody =
  components["schemas"]["MakeActionItemTaskDto"];

/**
 * Whether the viewer may make tasks from the minutes: a Coming up date's
 * task (#5672) and an action item's (#6178). These are the task routes' own
 * checks, the tasks module and `tasks:manage` under the controllers'
 * `members:view`, so no menu offers a form whose save is refused.
 */
export function useCanManageTasks(): boolean {
  const permissions = usePermissionList();
  const modules = useCurrentChapter().data?.enabled_modules;
  const chatOnly = useChatOnly();
  return (
    !chatOnly &&
    isModuleEnabled(modules, "tasks") &&
    can("tasks:manage", permissions) &&
    can("members:view", permissions)
  );
}

/**
 * Whether the mark the item's route answered with is a task for these
 * people (#6178). The route answers an item that is already a task with that
 * task's mark, unchanged and as a success, so a mark for other people means
 * nothing was made: someone else made it first.
 */
export function actionItemTaskIsFor(
  mark: MeetingActionItemTask,
  assigneeIds: readonly string[],
): boolean {
  const had = new Set(mark.task?.who.assignee_ids ?? []);
  return (
    had.size === new Set(assigneeIds).size &&
    assigneeIds.every((id) => had.has(id))
  );
}

/**
 * Makes an action item of posted minutes a task (#6178, over #6176's
 * route): for an item with no suggestion waiting, or one whose suggestion
 * the server accepts in its place. An item already a task is answered with
 * its own mark as a success ({@link actionItemTaskIsFor} tells the two
 * apart); a 409 says the item became a task some other way at that moment
 * (accepted up for grabs, or being accepted) or the minutes changed. The
 * answered mark is written to the minutes' marks at once, so the row turns
 * into Open task before the read comes back.
 */
export function useMakeActionItemTask() {
  const client = useFrappClient();
  const queryClient = useQueryClient();
  const chapterId = useActiveChapterId();
  const marksKey = (meetingId: string) =>
    [...meetingKey(chapterId, meetingId), ACTION_ITEM_TASKS] as const;
  const refresh = (meetingId: string) => {
    void queryClient.invalidateQueries({ queryKey: marksKey(meetingId) });
    // A waiting suggestion the server accepted instead leaves the card.
    void queryClient.invalidateQueries({
      queryKey: aiSuggestionKeys.all(chapterId),
    });
  };
  return useMutation({
    mutationKey: ["meetings", "make-action-item-task"],
    // Two at once would answer 409; never sent twice by itself.
    retry: false,
    mutationFn: async ({
      meetingId,
      index,
      body,
    }: {
      meetingId: string;
      index: number;
      body: MakeActionItemTaskBody;
    }): Promise<MeetingActionItemTask> => {
      const result = await client.POST(
        "/v1/meetings/{id}/action-items/{index}/task",
        { params: { path: { id: meetingId, index } }, body },
      );
      // The status decides: an empty-bodied refusal has no `error`.
      throwUnlessOk(result);
      return result.data as MeetingActionItemTask;
    },
    onSuccess: (mark, { meetingId }) => {
      queryClient.setQueryData<MeetingActionItemTask[]>(
        marksKey(meetingId),
        (marks) =>
          marks
            ? [...marks.filter((each) => each.index !== mark.index), mark]
            : [mark],
      );
      refresh(meetingId);
      void queryClient.invalidateQueries({ queryKey: taskKeys.all });
    },
    onError: (_error, { meetingId }) => refresh(meetingId),
  });
}

/** The read useMeetingTemplate makes, for a screen that loads it ahead (#7605). */
export function meetingTemplateQuery(
  client: FrappClient,
  chapterId: string | null,
) {
  return queryOptions({
    queryKey: templateKey(chapterId),
    queryFn: async ({ signal }) => {
      const { data, error } = await client.GET("/v1/meetings/template", {
        signal,
      });
      if (error) throw error;
      return data;
    },
    staleTime: 5 * 60_000,
  });
}

/** The sections the chapter's minutes show, in order. */
export function useMeetingTemplate(options?: { enabled?: boolean }) {
  const client = useFrappClient();
  const chapterId = useActiveChapterId();
  return useQuery({
    ...meetingTemplateQuery(client, chapterId),
    enabled: (options?.enabled ?? true) && !!chapterId,
  });
}

/** Choose the template's sections. Needs `chapter-config:manage`. */
export function useSetMeetingTemplate() {
  const client = useFrappClient();
  const queryClient = useQueryClient();
  const chapterId = useActiveChapterId();
  return useMutation({
    mutationKey: ["meetings", "template"],
    mutationFn: async (sections: MeetingTemplateSections) => {
      const { data, error } = await client.PUT("/v1/meetings/template", {
        body: { sections },
      });
      if (error) throw error;
      return data;
    },
    onSuccess: (data) => {
      queryClient.setQueryData(templateKey(chapterId), data);
      return queryClient.invalidateQueries({
        queryKey: meetingsKey(chapterId),
      });
    },
  });
}

/**
 * Start minutes for a meeting's event, or for a meeting with none. A 409
 * `meeting.already_started` carries the id of the minutes that exist.
 */
export function useStartMeeting() {
  const client = useFrappClient();
  const queryClient = useQueryClient();
  const chapterId = useActiveChapterId();
  return useMutation({
    mutationKey: ["meetings", "start"],
    // A lost answer to a start leaves the retry a 409 for minutes that exist.
    retry: false,
    mutationFn: async (body: StartMeetingBody) => {
      const { data, error } = await client.POST("/v1/meetings", { body });
      if (error) throw error;
      return data;
    },
    onSuccess: (data) => {
      queryClient.setQueryData(meetingKey(chapterId, data.id), data);
      return Promise.all([
        queryClient.invalidateQueries({ queryKey: meetingsKey(chapterId) }),
        // A meeting with no event got one.
        queryClient.invalidateQueries({ queryKey: eventsQueryKey(chapterId) }),
      ]);
    },
  });
}

/**
 * A save refused because someone else saved first: theirs are read, so every
 * page that shows the minutes shows them, and the editor can say so however it
 * is come back to.
 */
function readBeaten(
  queryClient: QueryClient,
  chapterId: string | null,
  error: unknown,
): void {
  if (codeOf(error) !== "meeting.stale") return;
  void queryClient.invalidateQueries({ queryKey: meetingsKey(chapterId) });
}

/** Save minutes. A 409 `meeting.stale` means someone else saved since. */
export function useUpdateMeeting() {
  const client = useFrappClient();
  const queryClient = useQueryClient();
  const chapterId = useActiveChapterId();
  return useMutation({
    mutationKey: ["meetings", "update"],
    // A save is compare-and-set: a retry after a lost answer is refused as stale.
    retry: false,
    mutationFn: async ({
      id,
      body,
    }: {
      id: string;
      body: UpdateMeetingBody;
    }) => {
      const { data, error } = await client.PATCH("/v1/meetings/{id}", {
        params: { path: { id } },
        body,
      });
      if (error) throw error;
      return data;
    },
    onError: (error) => readBeaten(queryClient, chapterId, error),
    onSuccess: (data) => {
      queryClient.setQueryData(meetingKey(chapterId, data.id), data);
      // The checkboxes are keyed by where each action item sits, so an edit
      // that moves or drops one reads them again.
      void queryClient.invalidateQueries({
        queryKey: [...meetingKey(chapterId, data.id), ACTION_ITEM_TASKS],
      });
      // Suggested tasks follow the action items of posted minutes (#4313).
      if (data.status === "posted") {
        void queryClient.invalidateQueries({
          queryKey: aiSuggestionKeys.all(chapterId),
        });
      }
      return queryClient.invalidateQueries({
        queryKey: meetingsKey(chapterId),
        // The open minutes were just set from the answer.
        predicate: (query) => query.queryKey[2] !== "one",
      });
    },
  });
}

/** Post minutes to the members their event invites. */
export function usePostMeeting() {
  const client = useFrappClient();
  const queryClient = useQueryClient();
  const chapterId = useActiveChapterId();
  return useMutation({
    mutationKey: ["meetings", "post"],
    // Posting is compare-and-set, and a retry would be refused as stale.
    retry: false,
    mutationFn: async ({
      id,
      expectedUpdatedAt,
      createTasks,
      sendMessages,
    }: {
      id: string;
      expectedUpdatedAt: string;
      /**
       * Make each action item that names someone a task as the minutes post
       * (`spec/behavior/meetings.md` § Tasks made at posting). Only the new
       * look's draft asks; left out, posting is what it was for the apps
       * from before it.
       */
      createTasks?: boolean;
      /**
       * Send each action item that only tells someone as a message as the
       * minutes post, before any task is made (`spec/behavior/meetings.md`
       * § Messages sent at posting). Only the new look's draft, which shows
       * the officer every one under To tell, asks; left out, posting sends
       * none.
       */
      sendMessages?: boolean;
    }) => {
      const { data, error } = await client.POST("/v1/meetings/{id}/post", {
        params: { path: { id } },
        body: {
          expected_updated_at: expectedUpdatedAt,
          ...(createTasks ? { create_tasks: true } : {}),
          ...(sendMessages ? { send_messages: true } : {}),
        },
      });
      if (error) throw error;
      return data;
    },
    onError: (error) => readBeaten(queryClient, chapterId, error),
    onSuccess: (data) => {
      queryClient.setQueryData(meetingKey(chapterId, data.id), data);
      // Posting is what turns the action items into suggested tasks (#4313),
      // or, when it asks, into tasks (#6449) and messages (#7531).
      void queryClient.invalidateQueries({
        queryKey: aiSuggestionKeys.all(chapterId),
      });
      void queryClient.invalidateQueries({ queryKey: taskKeys.all });
      void queryClient.invalidateQueries({
        predicate: (query) => query.queryKey.at(-1) === ACTION_ITEM_TASKS,
      });
      // And what files the minutes in Documents (#5949).
      void queryClient.invalidateQueries({
        queryKey: ["documents", chapterId],
      });
      return queryClient.invalidateQueries({
        queryKey: meetingsKey(chapterId),
        predicate: (query) => query.queryKey[2] !== "one",
      });
    },
  });
}

/** Delete minutes. */
export function useDeleteMeeting() {
  const client = useFrappClient();
  const queryClient = useQueryClient();
  const chapterId = useActiveChapterId();
  return useMutation({
    mutationKey: ["meetings", "delete"],
    // A retry after a lost answer finds nothing to delete.
    retry: false,
    mutationFn: async (id: string) => {
      const { error } = await client.DELETE("/v1/meetings/{id}", {
        params: { path: { id } },
      });
      if (error) throw error;
      return id;
    },
    onSuccess: (id) => {
      const list = {
        queryKey: meetingsKey(chapterId),
        predicate: isMeetingsList,
      };
      queryClient.setQueriesData<MeetingSummary[]>(list, (rows) =>
        rows?.filter((row) => row.id !== id),
      );
      // The page may still be drawing them. Asked again, their own reads
      // would only answer that they are gone.
      const others = ({ queryKey }: { queryKey: readonly unknown[] }) =>
        !queryKey.includes(id) && !queryKey.includes(`meeting:${id}`);
      queryClient.removeQueries({
        queryKey: meetingKey(chapterId, id),
        type: "inactive",
      });
      void queryClient.invalidateQueries({
        queryKey: meetingKey(chapterId, id),
        refetchType: "none",
      });
      // Its suggested tasks went with it (#4313).
      void queryClient.invalidateQueries({
        queryKey: aiSuggestionKeys.all(chapterId),
        predicate: others,
      });
      // And its row in Documents (#5949).
      void queryClient.invalidateQueries({
        queryKey: ["documents", chapterId],
      });
      // Not waited for: the delete is done, and says so at once.
      void queryClient.invalidateQueries({
        queryKey: meetingsKey(chapterId),
        predicate: others,
      });
    },
  });
}

/** Undo deleting minutes, just after (`POST /v1/meetings/:id/restore`). */
export function useRestoreMeeting() {
  const client = useFrappClient();
  const queryClient = useQueryClient();
  const chapterId = useActiveChapterId();
  return useMutation({
    mutationKey: ["meetings", "restore"],
    mutationFn: async (id: string) => {
      const { error } = await client.POST("/v1/meetings/{id}/restore", {
        params: { path: { id } },
      });
      if (error) throw error;
      return id;
    },
    // Everything that went with them is back too.
    onSuccess: () => {
      for (const queryKey of [
        meetingsKey(chapterId),
        aiSuggestionKeys.all(chapterId),
        ["documents", chapterId],
      ]) {
        void queryClient.invalidateQueries({ queryKey });
      }
    },
  });
}

// ── Drafting from notes (#4312) ──────────────────────────────────────────────

/** Where a meeting's draft from notes stands. */
export type MeetingDraftState = components["schemas"]["MeetingDraftDto"];
/**
 * An ask for a draft. The caller's notes are saved first
 * (`useSaveMeetingNotes`), never sent with it: the text on this screen could
 * replace what that save had just put together (#8747).
 */
export type RequestMeetingDraftBody = Omit<
  components["schemas"]["RequestMeetingDraftDto"],
  "notes"
>;

const meetingDraftKey = (chapterId: string | null | undefined, id: string) =>
  ["meetings", chapterId, "draft", id] as const;

/** How often the page asks while a draft is being written. */
const DRAFTING_POLL_MS = 1500;

/**
 * Where the draft from notes stands for one meeting's minutes, for someone
 * who may edit them. `null` means this server has no AI drafting (the route
 * answers 404 `ai.not_available`, or the meetings module is off), and the
 * caller shows the hand-written flow alone. While a draft is being written
 * the query asks again every second and a half, and stops when it ends.
 *
 * A draft that has gone into the minutes since the last answer brings the
 * minutes with it: they are read again before this answers, so a page goes
 * from Drafting minutes to the draft, never through the empty minutes it
 * read before.
 */
export function useMeetingDraft(
  id: string | null | undefined,
  options?: { enabled?: boolean },
) {
  const client = useFrappClient();
  const chapterId = useActiveChapterId();
  const queryClient = useQueryClient();
  return useQuery({
    queryKey: meetingDraftKey(chapterId, id ?? ""),
    queryFn: async ({ signal }): Promise<MeetingDraftState | null> => {
      const { data, error, response } = await client.GET(
        "/v1/meetings/{id}/draft",
        { signal, params: { path: { id: id! } } },
      );
      // Not here for this viewer, whatever the reason: no AI on this server,
      // minutes they can't edit, a module that is off.
      if (response.status === 404 || response.status === 403) return null;
      if (error) throw error;
      const before = queryClient.getQueryData<MeetingDraftState | null>(
        meetingDraftKey(chapterId, id!),
      );
      if (
        data.status === "applied" &&
        before &&
        (before.status !== "applied" ||
          before.requested_at !== data.requested_at)
      ) {
        await queryClient.invalidateQueries({
          queryKey: meetingKey(chapterId, id!),
          exact: true,
        });
      }
      return data;
    },
    enabled: (options?.enabled ?? true) && !!chapterId && !!id,
    refetchInterval: (query) =>
      query.state.data?.status === "drafting" ? DRAFTING_POLL_MS : false,
  });
}

/**
 * Ask for minutes drafted from notes. Refusals carry a code: `ai.chapter_off`,
 * `ai.consent.required`, `meeting.stale`, `meeting.draft_posted`,
 * `meeting.standards_refused`.
 */
export function useRequestMeetingDraft() {
  const client = useFrappClient();
  const queryClient = useQueryClient();
  const chapterId = useActiveChapterId();
  return useMutation({
    mutationKey: ["meetings", "draft", "request"],
    // A retry after a lost answer would start a second draft.
    retry: false,
    mutationFn: async ({
      id,
      body,
    }: {
      id: string;
      body: RequestMeetingDraftBody;
    }) => {
      const { data, error } = await client.POST("/v1/meetings/{id}/draft", {
        params: { path: { id } },
        body,
      });
      if (error) throw error;
      return data;
    },
    onSuccess: (data, { id }) => {
      queryClient.setQueryData(meetingDraftKey(chapterId, id), data);
    },
  });
}

// ── Several note-takers (#4935) ──────────────────────────────────────────────

/** The caller's own notes on one meeting, and who else takes notes. */
export type MeetingNotesState = components["schemas"]["MeetingNotesDto"];
/** Unposted minutes the caller may take notes on and doesn't edit. */
export type MeetingNoteTaking = components["schemas"]["MeetingNoteTakingDto"];

const meetingNotesKey = (chapterId: string | null | undefined, id: string) =>
  ["meetings", chapterId, "notes", id] as const;
const noteTakingKey = (chapterId: string | null | undefined) =>
  ["meetings", chapterId, "note-taking"] as const;

/**
 * The caller's notes on one meeting (`meetings.md` § Several note-takers).
 * `null` when they can't take notes here, or this server drafts nothing.
 */
export function useMeetingNotes(
  id: string | null | undefined,
  options?: { enabled?: boolean },
) {
  const client = useFrappClient();
  const chapterId = useActiveChapterId();
  return useQuery({
    queryKey: meetingNotesKey(chapterId, id ?? ""),
    queryFn: async ({ signal }): Promise<MeetingNotesState | null> => {
      const { data, error, response } = await client.GET(
        "/v1/meetings/{id}/notes",
        { params: { path: { id: id! } }, signal },
      );
      if (response.status === 404 || response.status === 403) return null;
      // Posted since: there is nothing left to take notes on.
      if (response.status === 409) return null;
      if (error) throw error;
      return data;
    },
    enabled: (options?.enabled ?? true) && !!chapterId && !!id,
  });
}

const notesSaveKey = ["meetings", "notes", "save"] as const;
/** Saves met by another device's each time before one gives up. */
const NOTES_SAVE_TRIES = 3;

/** A save of the caller's whole notes text. */
export interface MeetingNotesSave {
  id: string;
  notes: string;
  /**
   * The notes this text was written over, newest first: the ones it began
   * from, and any of the caller's own that may have landed since. Notes that
   * are none of these hold words this text doesn't, and are kept.
   */
  builtOn: readonly string[];
}

/**
 * Reads notes to build on, with no save of them from this device under way or
 * landing meanwhile (#8475): a save that did is not in what was read, so it
 * is read again. A save begun after this answers waits its turn behind the
 * caller's own (`useSaveMeetingNotes`' scope).
 */
export async function readBetweenNoteSaves<T>(
  queryClient: QueryClient,
  read: () => Promise<T>,
): Promise<T> {
  const saves = queryClient.getMutationCache();
  const saving = () =>
    queryClient.isMutating({ mutationKey: notesSaveKey }) > 0;
  for (;;) {
    if (saving()) {
      await new Promise<void>((resolve) => {
        const stop = saves.subscribe(() => {
          if (saving()) return;
          stop();
          resolve();
        });
      });
    }
    let saved = false;
    const stop = saves.subscribe(() => {
      saved ||= saving();
    });
    try {
      const answer = await read();
      if (!saved) return answer;
    } finally {
      stop();
    }
  }
}

/**
 * Save the caller's own notes; empty clears them. Each save sends the whole
 * text, so they go one at a time, in order: two at once could land the older
 * one last.
 *
 * The notes can move on after a text was written: a save that waited its turn
 * behind another, or one from the member's other device, which the server
 * refuses to write over (`meeting.stale`) and which is then read. Either way
 * both texts are put together (`mergeNotes`) and that is saved (#8747). The
 * answer's `mine.notes` is what the server holds, which may be more than was
 * sent.
 */
export function useSaveMeetingNotes() {
  const client = useFrappClient();
  const queryClient = useQueryClient();
  const chapterId = useActiveChapterId();
  return useMutation({
    mutationKey: notesSaveKey,
    scope: { id: notesSaveKey.join("-") },
    mutationFn: async ({ id, notes, builtOn }: MeetingNotesSave) => {
      const key = meetingNotesKey(chapterId, id);
      const path = { id };
      const read = async () => {
        const { data, error } = await client.GET("/v1/meetings/{id}/notes", {
          params: { path },
        });
        if (error) throw error;
        return data;
      };
      // Never sent with no version to be checked against: that is a phone
      // build from before #8747, and writes over whatever is there.
      let stands =
        queryClient.getQueryData<MeetingNotesState | null>(key) ??
        (await read());
      let text = notes;
      let known = builtOn;
      for (let tries = 1; ; tries += 1) {
        const theirs = stands.mine.notes;
        if (theirs && theirs !== text.trimEnd() && !known.includes(theirs)) {
          text = mergeNotes(text, theirs, [text.trimEnd(), ...known]);
          known = [theirs, ...known];
          // Too long together to be saved, as the server is about to say:
          // whoever holds `notes` reads theirs.
          if (text.length > MEETING_NOTES_MAX_LENGTH) {
            queryClient.setQueryData(key, stands);
          }
        }
        const { data, error } = await client.PUT("/v1/meetings/{id}/notes", {
          params: { path },
          body: { notes: text, expected_updated_at: stands.mine.updated_at },
        });
        if (!error) return data;
        if (codeOf(error) !== "meeting.stale" || tries === NOTES_SAVE_TRIES) {
          throw error;
        }
        stands = await read();
        // A save whose answer was lost landed after all.
        if (stands.mine.notes === text.trimEnd()) return stands;
      }
    },
    onSuccess: async (data, { id }) => {
      // A read that began before this save would answer with the older text.
      await queryClient.cancelQueries({
        queryKey: meetingNotesKey(chapterId, id),
      });
      queryClient.setQueryData(meetingNotesKey(chapterId, id), data);
      // The draft read's `notes` are the caller's own notes, the same store:
      // keep it in step, so the officer's notes box reopens on what was saved
      // rather than on the notes from before (#5288).
      queryClient.setQueryData<MeetingDraftState>(
        meetingDraftKey(chapterId, id),
        (draft) => (draft ? { ...draft, notes: data.mine.notes } : draft),
      );
      void queryClient.invalidateQueries({
        queryKey: noteTakingKey(chapterId),
      });
    },
  });
}

/** Add a member of the meeting's audience as a note-taker; they are told. */
export function useAddMeetingNoteTaker() {
  const client = useFrappClient();
  const queryClient = useQueryClient();
  const chapterId = useActiveChapterId();
  return useMutation({
    mutationKey: ["meetings", "notes", "add"],
    mutationFn: async ({ id, userId }: { id: string; userId: string }) => {
      const { data, error } = await client.POST(
        "/v1/meetings/{id}/note-takers",
        { params: { path: { id } }, body: { user_id: userId } },
      );
      if (error) throw error;
      return data;
    },
    onSuccess: (data, { id }) => {
      queryClient.setQueryData(meetingNotesKey(chapterId, id), data);
    },
  });
}

/**
 * Unposted minutes the caller may take notes on and doesn't edit, for the
 * Meetings page and the event sheet. Empty when this server drafts nothing.
 */
export function useMeetingNoteTaking(options?: {
  enabled?: boolean;
  eventId?: string;
}) {
  const client = useFrappClient();
  const chapterId = useActiveChapterId();
  const eventId = options?.eventId;
  return useQuery({
    queryKey: eventId
      ? ([...noteTakingKey(chapterId), "event", eventId] as const)
      : noteTakingKey(chapterId),
    queryFn: async ({ signal }): Promise<MeetingNoteTaking[]> => {
      const { data, error, response } = await client.GET("/v1/meeting-notes", {
        params: { query: eventId ? { event_id: eventId } : {} },
        signal,
      });
      if (response.status === 404 || response.status === 403) return [];
      if (error) throw error;
      return data ?? [];
    },
    enabled: (options?.enabled ?? true) && !!chapterId,
  });
}

/** A meeting to link minutes to, or one to add to the calendar for them. */
export type LinkMeetingEventBody = components["schemas"]["LinkMeetingEventDto"];

/** What a changed link leaves stale: the minutes as they are now, and both lists. */
function useMeetingLinkLanded() {
  const queryClient = useQueryClient();
  const chapterId = useActiveChapterId();
  return (data: MeetingMinutes) => {
    queryClient.setQueryData(meetingKey(chapterId, data.id), data);
    return Promise.all([
      queryClient.invalidateQueries({ queryKey: meetingsKey(chapterId) }),
      queryClient.invalidateQueries({ queryKey: eventsQueryKey(chapterId) }),
    ]);
  };
}

/**
 * Link minutes with no meeting to an event, or make one after the fact
 * (#4935). Refused with `meeting.already_started` when that event has
 * minutes.
 */
export function useLinkMeetingEvent() {
  const client = useFrappClient();
  const landed = useMeetingLinkLanded();
  return useMutation({
    mutationKey: ["meetings", "link-event"],
    // A retry after a lost answer is refused: the minutes have their event.
    retry: false,
    mutationFn: async ({
      id,
      body,
    }: {
      id: string;
      body: LinkMeetingEventBody;
    }) => {
      const { data, error } = await client.POST("/v1/meetings/{id}/event", {
        params: { path: { id } },
        body,
      });
      if (error) throw error;
      return data;
    },
    onSuccess: landed,
  });
}

/**
 * Undo for a link just made (#8302): the minutes go back to no meeting, and
 * an event the link added comes off the calendar.
 */
export function useUnlinkMeetingEvent() {
  const client = useFrappClient();
  const landed = useMeetingLinkLanded();
  return useMutation({
    mutationKey: ["meetings", "unlink-event"],
    retry: false,
    mutationFn: async (id: string) => {
      const { data, error } = await client.DELETE("/v1/meetings/{id}/event", {
        params: { path: { id } },
      });
      if (error) throw error;
      return data;
    },
    onSuccess: landed,
  });
}

// ── Uploading a recording (#712) ─────────────────────────────────────────────

/** Where a meeting's uploaded recording stands. */
export type MeetingRecordingState =
  components["schemas"]["MeetingRecordingDto"];
export type StartMeetingRecordingBody =
  components["schemas"]["StartMeetingRecordingDto"];

const meetingRecordingKey = (
  chapterId: string | null | undefined,
  id: string,
) => ["meetings", chapterId, "recording", id] as const;

/** How often the page asks while a recording is being transcribed. */
const TRANSCRIBING_POLL_MS = 4000;
/** How often, and how many times, a transcribed recording's draft is looked for. */
const DRAFT_LOOK_MS = 1000;
const DRAFT_LOOKS = 5;

/**
 * Where one meeting's recording stands, for someone who may edit its
 * minutes. `null` means there is no recording upload here for this viewer
 * (no AI on this server, minutes they can't edit, a module that is off), and
 * the caller shows the notes box alone. While a recording is being
 * transcribed the query asks again every four seconds, and stops when it
 * ends, so the state survives a reload or a closed tab.
 *
 * The server asks for the draft itself once the transcript is in, so the
 * draft is read again before this answers that it is: a page stays on
 * Drafting minutes from one to the other.
 */
export function useMeetingRecording(
  id: string | null | undefined,
  options?: { enabled?: boolean },
) {
  const client = useFrappClient();
  const chapterId = useActiveChapterId();
  const queryClient = useQueryClient();
  return useQuery({
    queryKey: meetingRecordingKey(chapterId, id ?? ""),
    queryFn: async ({ signal }): Promise<MeetingRecordingState | null> => {
      const { data, error, response } = await client.GET(
        "/v1/meetings/{id}/recording",
        { signal, params: { path: { id: id! } } },
      );
      if (response.status === 404 || response.status === 403) return null;
      if (error) throw error;
      const before = queryClient.getQueryData<MeetingRecordingState | null>(
        meetingRecordingKey(chapterId, id!),
      );
      if (before?.status === "transcribing" && data.status === "ready") {
        const queryKey = meetingDraftKey(chapterId, id!);
        const asked = () =>
          queryClient.getQueryData<MeetingDraftState | null>(queryKey)
            ?.requested_at;
        const last = asked();
        // Given up on after a few: the server may have refused to draft (a No
        // to Frapp Intelligence since the recording), and nothing will show.
        for (
          let looks = 0;
          looks < DRAFT_LOOKS && asked() === last && !signal.aborted;
          looks += 1
        ) {
          await new Promise((resolve) => setTimeout(resolve, DRAFT_LOOK_MS));
          await queryClient.invalidateQueries({ queryKey, exact: true });
        }
      }
      return data;
    },
    enabled: (options?.enabled ?? true) && !!chapterId && !!id,
    refetchInterval: (query) =>
      query.state.data?.status === "transcribing"
        ? TRANSCRIBING_POLL_MS
        : false,
  });
}

/** What recording would do for the caller, before any minutes exist (#5287). */
export type MeetingRecorderAvailability =
  components["schemas"]["MeetingRecorderAvailabilityDto"];

/**
 * Whether a recording made now could be written out, why this member can't
 * send one yet, and the server's limits, before any minutes exist (#5287):
 * the phone's + reads it to decide whether New minutes offers Record the meeting. `null` when
 * the server has AI off (404) or the member may not record (403), which both
 * mean "can't be written out".
 */
export function useMeetingRecorderAvailability(options?: {
  enabled?: boolean;
}) {
  const client = useFrappClient();
  const chapterId = useActiveChapterId();
  return useQuery({
    queryKey: ["meetings", chapterId, "recorder"] as const,
    queryFn: async ({
      signal,
    }): Promise<MeetingRecorderAvailability | null> => {
      const { data, error, response } = await client.GET(
        "/v1/meeting-recorder",
        { signal },
      );
      if (response.status === 404 || response.status === 403) return null;
      if (error) throw error;
      return data;
    },
    staleTime: 5 * 60_000,
    enabled: (options?.enabled ?? true) && !!chapterId,
  });
}

/**
 * Start an upload: the server checks the file and answers with where to send
 * it (`upload`). Refusals carry a code: `meeting.recording_notice_required`,
 * `meeting.recording_format`, `meeting.recording_too_large`,
 * `meeting.recording_too_short`, `meeting.recording_too_long`,
 * `meeting.recording_unavailable`, `meeting.recording_limit`,
 * `meeting.standards_refused`, `meeting.draft_posted`, `ai.chapter_off`, `ai.consent.required`.
 */
export function useStartMeetingRecording() {
  const client = useFrappClient();
  const queryClient = useQueryClient();
  const chapterId = useActiveChapterId();
  return useMutation({
    mutationKey: ["meetings", "recording", "start"],
    // A retry after a lost answer would replace the upload it just started.
    retry: false,
    mutationFn: async ({
      id,
      body,
    }: {
      id: string;
      body: StartMeetingRecordingBody;
    }) => {
      const { data, error } = await client.POST("/v1/meetings/{id}/recording", {
        params: { path: { id } },
        body,
      });
      if (error) throw error;
      return data;
    },
    onSuccess: (data, { id }) => {
      // The signature is for the uploader alone, not for the cache.
      queryClient.setQueryData(meetingRecordingKey(chapterId, id), {
        ...data,
        upload: null,
      });
      void queryClient.invalidateQueries({
        queryKey: meetingsKey(chapterId),
        predicate: isMeetingsList,
      });
    },
    // Refused, what the page knew of the recording or the limit is old (#8890).
    onError: (_error, { id }) => {
      void queryClient.invalidateQueries({
        queryKey: meetingRecordingKey(chapterId, id),
      });
    },
  });
}

/** The file is in storage: transcribe it. Safe to send twice. */
export function useConfirmMeetingRecording() {
  const client = useFrappClient();
  const queryClient = useQueryClient();
  const chapterId = useActiveChapterId();
  return useMutation({
    mutationKey: ["meetings", "recording", "uploaded"],
    mutationFn: async ({ id, uploadId }: { id: string; uploadId: string }) => {
      const { data, error } = await client.POST(
        "/v1/meetings/{id}/recording/uploaded",
        { params: { path: { id } }, body: { upload_id: uploadId } },
      );
      if (error) throw error;
      return data;
    },
    onSuccess: (data, { id }) => {
      queryClient.setQueryData(meetingRecordingKey(chapterId, id), data);
    },
    // Refused, it is no longer `uploading`, which the page would go on saying.
    onError: (_error, { id }) => {
      void queryClient.invalidateQueries({
        queryKey: meetingRecordingKey(chapterId, id),
      });
    },
  });
}

/** Remove the recording and its transcript, and stop a transcription. */
export function useRemoveMeetingRecording() {
  const client = useFrappClient();
  const queryClient = useQueryClient();
  const chapterId = useActiveChapterId();
  return useMutation({
    mutationKey: ["meetings", "recording", "remove"],
    // With `uploadId`, only that upload is removed: what a page giving up on
    // its own upload sends, so it cannot take down one that replaced it.
    mutationFn: async ({ id, uploadId }: { id: string; uploadId?: string }) => {
      const { error } = await client.DELETE("/v1/meetings/{id}/recording", {
        params: {
          path: { id },
          ...(uploadId ? { query: { upload_id: uploadId } } : {}),
        },
      });
      if (error) throw error;
      return id;
    },
    onSuccess: (id) =>
      Promise.all([
        queryClient.invalidateQueries({
          queryKey: meetingRecordingKey(chapterId, id),
        }),
        queryClient.invalidateQueries({
          queryKey: meetingsKey(chapterId),
          predicate: isMeetingsList,
        }),
      ]),
  });
}
