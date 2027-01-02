import { useCallback, useRef, useState } from "react";
import {
  infiniteQueryOptions,
  keepPreviousData,
  useInfiniteQuery,
  useMutation,
  useQuery,
  useQueryClient,
  type InfiniteData,
  type QueryClient,
} from "@tanstack/react-query";
import { codeOf, throwUnlessOk, type components } from "@repo/api-sdk";
import type { REPORT_REASON_OPTIONS } from "@repo/chat-core/report-copy";
import {
  EMPTY_SUGGESTION_DRAFT,
  SUGGESTION_COMMENT_MAX,
  SUGGESTION_MATCH_MIN,
  SUGGESTION_NOT_FOUND_CODE,
  SUGGESTION_WORDS as WORDS,
  suggestionDraftChanged,
  suggestionDraftProblem,
  suggestionFromDraft,
  tidySuggestionTitle,
  type Suggestion,
  type SuggestionCard,
  type SuggestionComment,
  type SuggestionDraft,
  type SuggestionPerson,
  type SuggestionState,
  type SuggestionView,
} from "@repo/validation";
import { useHeld, type AskFirstWords } from "./ask-first";
import { canTryAgain, failureLine } from "./error-copy";
import {
  readKeptDraft,
  useKeptDraftKeys,
  useKeptFormDraft,
} from "./kept-drafts";
import {
  suggestionKeys as boardKeys,
  suggestionUpvoters,
  suggestionViews,
  withUpvote,
} from "./suggestions-board";
import { useCurrentChapter } from "./use-chapters";
import { applyConfirmedBlockChange } from "./use-chat-safety";
import { useDebouncedValue } from "./use-debounced-value";
import { actionFailure, useSaveFailure, type Tell } from "./use-failure-line";
import {
  useActiveChapterId,
  useFrappClient,
  type FrappClient,
} from "./use-frapp-client";
import { currentUserIdOf, useCurrentUser, useViewerUserId } from "./use-user";
import { KEPT_WHILE_OPEN } from "./warm-reads";

/** The suggestions board's reads and writes (#8869), web and phone. */
const matchKeys = (chapterId: string) =>
  [...boardKeys.chapter(chapterId), "matches"] as const;
const blocksKey = (chapterId: string) =>
  [...boardKeys.chapter(chapterId), "blocks"] as const;

type SuggestionPage = components["schemas"]["SuggestionPageDto"];
type Pages = InfiniteData<SuggestionPage>;

const TYPING_MS = 300;
const OPENING_BOARD = { view: null, query: "" };
const UPVOTE_KEY = ["suggestions", "upvote"];

/** Every copy of one suggestion this app holds, each through `change`. */
function changeCopies(
  queryClient: QueryClient,
  chapterId: string,
  id: string,
  change: <T extends SuggestionCard>(card: T) => T,
): void {
  const one = <T extends SuggestionCard>(card: T): T =>
    card.id === id ? change(card) : card;
  queryClient.setQueriesData<Pages>(
    { queryKey: boardKeys.lists(chapterId) },
    (held) =>
      held && {
        ...held,
        pages: held.pages.map((page) => ({
          ...page,
          items: page.items.map(one),
        })),
      },
  );
  queryClient.setQueriesData<SuggestionCard[]>(
    { queryKey: matchKeys(chapterId) },
    (held) => held?.map(one),
  );
  queryClient.setQueryData<Suggestion>(
    boardKeys.detail(chapterId, id),
    (held) => held && one(held),
  );
}

function useBoardCache() {
  const queryClient = useQueryClient();
  const chapterId = useActiveChapterId() ?? "";
  /** The server's answer, wherever that suggestion is shown. */
  const keep = useCallback(
    (saved: Suggestion) => {
      changeCopies(queryClient, chapterId, saved.id, (card) => ({
        ...card,
        ...saved,
      }));
      queryClient.setQueryData(boardKeys.detail(chapterId, saved.id), saved);
    },
    [queryClient, chapterId],
  );
  /** Which rows there are, or their order, changed. */
  const reorder = useCallback(
    () =>
      queryClient.invalidateQueries({ queryKey: boardKeys.lists(chapterId) }),
    [queryClient, chapterId],
  );
  /** Everything is read again: a block hides rows and comments anywhere. */
  const reread = useCallback(
    () =>
      queryClient.invalidateQueries({ queryKey: boardKeys.chapter(chapterId) }),
    [queryClient, chapterId],
  );
  return { queryClient, chapterId, keep, reorder, reread };
}

// Reads ------------------------------------------------------------------------

/**
 * The read useSuggestionBoard makes, for a screen that loads it ahead: with
 * nothing picked, the board as it opens, which is held while the app is open.
 */
export function suggestionBoardQuery(
  client: FrappClient,
  chapterId: string,
  picked: { view: SuggestionView | null; query: string } = OPENING_BOARD,
) {
  const { view, query } = picked;
  return infiniteQueryOptions({
    queryKey: boardKeys.list(chapterId, { view, query }),
    initialPageParam: 0,
    queryFn: async ({ pageParam, signal }) => {
      const { data, error } = await client.GET("/v1/suggestions", {
        params: {
          query: {
            ...(view ? { view } : {}),
            ...(query ? { q: query } : {}),
            ...(pageParam ? { offset: pageParam } : {}),
          },
        },
        signal,
      });
      if (error) throw error;
      return data;
    },
    getNextPageParam: (last) => last.next_offset,
    ...(view || query ? {} : { gcTime: KEPT_WHILE_OPEN }),
  });
}

/**
 * The board's list. `chosen` is the view someone picked, or null for the one
 * the board opens on, which the server says (`view`): Unanswered for Frapp's
 * team, Top for everyone else. A search looks through all of them.
 */
export function useSuggestionBoard(
  chosen: SuggestionView | null,
  typed: string,
) {
  const client = useFrappClient();
  const { queryClient, chapterId } = useBoardCache();
  const query = useDebouncedValue(typed.trim(), TYPING_MS);
  const opening = queryClient.getQueryData<Pages>(
    boardKeys.list(chapterId, { view: null, query: "" }),
  )?.pages[0]?.view;
  // Picking the view it opened on is the same list, not another read.
  const asked = query || chosen === opening ? null : chosen;
  const read = useInfiniteQuery({
    ...suggestionBoardQuery(client, chapterId, { view: asked, query }),
    placeholderData: keepPreviousData,
    enabled: !!chapterId,
  });
  const first = read.data?.pages[0];
  const seen = new Set<string>();
  // A page that moved on between two reads can repeat a row.
  const items = (read.data?.pages ?? [])
    .flatMap((page): SuggestionCard[] => page.items)
    .filter(({ id }) => !seen.has(id) && seen.add(id));
  const team = first?.team ?? false;
  const picked = chosen === "unanswered" && first && !team ? null : chosen;
  const view = picked ?? opening ?? first?.view ?? "top";
  return {
    read,
    items,
    team,
    view,
    /** Another view was picked, and the rows held are still the last one's. */
    turning: read.isPlaceholderData && !query && first?.view !== view,
    views: suggestionViews(team, first?.unanswered ?? null),
    /** The search the rows shown are for. */
    query,
    total: first?.total ?? 0,
  };
}

/**
 * One suggestion, open. While it is on its way `card` is what the list
 * already holds of it. A link to one that was merged reads as the one it was
 * merged into, whose id is `movedTo`.
 */
export function useSuggestion(id: string | null) {
  const client = useFrappClient();
  const { queryClient, chapterId } = useBoardCache();
  const read = useQuery({
    queryKey: boardKeys.detail(chapterId, id ?? ""),
    queryFn: async ({ signal }) => {
      const { data, error } = await client.GET("/v1/suggestions/{id}", {
        params: { path: { id: id! } },
        signal,
      });
      if (error) throw error;
      const suggestion: Suggestion = data;
      if (suggestion.id !== id) {
        queryClient.setQueryData(
          boardKeys.detail(chapterId, suggestion.id),
          suggestion,
        );
      }
      return suggestion;
    },
    enabled: !!chapterId && id !== null,
  });
  const listed = () =>
    queryClient
      .getQueriesData<Pages>({ queryKey: boardKeys.lists(chapterId) })
      .flatMap(([, held]) => held?.pages ?? [])
      .flatMap((page): SuggestionCard[] => page.items)
      .find((card) => card.id === id);
  const suggestion = read.data ?? null;
  return {
    read,
    suggestion,
    card: suggestion ?? (id ? (listed() ?? null) : null),
    gone: isSuggestionGone(read.error),
    movedTo: suggestion && suggestion.id !== id ? suggestion.id : null,
  };
}

/** Whether a failure says the suggestion isn't there for this viewer. */
function isSuggestionGone(error: unknown): boolean {
  return codeOf(error) === SUGGESTION_NOT_FOUND_CODE;
}

/** Up to three that already ask for what is typed, once enough is. */
export function useSuggestionMatches(title: string, enabled = true) {
  const client = useFrappClient();
  const { chapterId } = useBoardCache();
  const text = useDebouncedValue(tidySuggestionTitle(title), TYPING_MS);
  const wanted = enabled && text.length >= SUGGESTION_MATCH_MIN;
  const read = useQuery({
    queryKey: [...matchKeys(chapterId), text],
    queryFn: async ({ signal }) => {
      const { data, error } = await client.GET("/v1/suggestions/matches", {
        params: { query: { text } },
        signal,
      });
      if (error) throw error;
      return data as SuggestionCard[];
    },
    placeholderData: keepPreviousData,
    enabled: wanted && !!chapterId,
  });
  return wanted ? (read.data ?? []) : [];
}

// Upvotes ----------------------------------------------------------------------

/** On or off at once; put back, and said, when the server refuses. */
export function useSuggestionUpvote(tell: Tell) {
  const client = useFrappClient();
  const { queryClient, chapterId, keep } = useBoardCache();
  const user = useCurrentUser().data as
    { display_name?: string | null; avatar_url?: string | null } | undefined;
  const userId = currentUserIdOf(user);
  const me: SuggestionPerson | null = userId
    ? {
        user_id: userId,
        name: user?.display_name ?? "",
        avatar_url: user?.avatar_url ?? null,
        chapter_name: null,
      }
    : null;
  const show = (id: string, on: boolean) =>
    changeCopies(queryClient, chapterId, id, (card) =>
      withUpvote(card, on, me),
    );
  // Only the last press on a row answers for it: an earlier one's answer would
  // put it back for a moment. Presses on other rows have no say.
  const last = (id: string) =>
    queryClient.isMutating({
      mutationKey: UPVOTE_KEY,
      predicate: ({ state }) =>
        (state.variables as { id: string } | undefined)?.id === id,
    }) === 1;
  const upvote = useMutation({
    mutationKey: UPVOTE_KEY,
    // In the order they were pressed.
    scope: { id: "suggestion-upvote" },
    mutationFn: async ({ id, on }: { id: string; on: boolean }) => {
      const params = { params: { path: { id } } };
      const { data, error } = on
        ? await client.PUT("/v1/suggestions/{id}/upvote", params)
        : await client.DELETE("/v1/suggestions/{id}/upvote", params);
      if (error) throw error;
      return data as Suggestion;
    },
    onMutate: ({ id, on }) => show(id, on),
    onSuccess: (saved, { id }) => {
      if (last(id)) keep(saved);
    },
    onError: (error, { id, on }) => {
      if (last(id)) show(id, !on);
      tell(
        failureLine(error, WORDS.upvoteFailed),
        "failed",
        canTryAgain(error) ? () => upvote.mutate({ id, on }) : undefined,
      );
    },
  });
  return (card: Pick<SuggestionCard, "id" | "upvoted">) =>
    upvote.mutate({ id: card.id, on: !card.upvoted });
}

// Writing one ------------------------------------------------------------------

/** New suggestion, and Edit on your own. Leaving keeps what was typed. */
export function useSuggestionForm({
  editing,
  onSaved,
}: {
  /** The one being edited, or null for a new one. */
  editing: Pick<Suggestion, "id" | "title" | "details"> | null;
  onSaved: (id: string) => void;
}) {
  const client = useFrappClient();
  const { keep, reorder } = useBoardCache();
  const keys = useKeptDraftKeys();
  const form = editing ? `suggestion-edit:${editing.id}` : "suggestion";
  const [start] = useState<SuggestionDraft>(() =>
    editing
      ? { title: editing.title, details: editing.details ?? "" }
      : EMPTY_SUGGESTION_DRAFT,
  );
  const [opening] = useState(() =>
    readKeptDraft<SuggestionDraft>(keys.draft(form)),
  );
  const [draft, setDraft] = useState(opening ?? start);
  const { failure, movePage, clear, say } = useSaveFailure(
    "suggestions: failed",
    keys.draft(form),
  );
  const kept = useKeptFormDraft(form, true, draft, {
    restoredAtMount: opening !== undefined,
  });
  const matches = useSuggestionMatches(draft.title, !editing);
  const changed = suggestionDraftChanged(draft, start);
  const unmet = suggestionDraftProblem(draft);
  const save = useMutation({
    mutationKey: ["suggestions", editing ? "edit" : "post"],
    // A post whose answer was lost would go up twice.
    retry: false,
    mutationFn: async () => {
      const body = suggestionFromDraft(draft);
      const { data, error } = editing
        ? await client.PATCH("/v1/suggestions/{id}", {
            params: { path: { id: editing.id } },
            body,
          })
        : await client.POST("/v1/suggestions", { body });
      if (error) throw error;
      return data as Suggestion;
    },
  });
  const submit = () => {
    if (unmet || save.isPending) return;
    if (editing && !changed) {
      kept.drop();
      return onSaved(editing.id);
    }
    clear();
    kept.hold();
    // A promise, not `mutate`'s callbacks, which are dropped if the form has
    // gone by the time it answers.
    save.mutateAsync().then(
      (saved) => {
        kept.drop();
        keep(saved);
        void reorder();
        movePage(() => onSaved(saved.id));
      },
      (error: unknown) => {
        kept.release();
        say(
          actionFailure(
            error,
            failureLine(error, editing ? WORDS.saveFailed : WORDS.postFailed, {
              serverWritesForMembers: true,
            }),
          ),
          submit,
        );
      },
    );
  };
  return {
    draft,
    set: (change: Partial<SuggestionDraft>) => {
      clear();
      setDraft((held) => ({ ...held, ...change }));
    },
    matches,
    changed,
    unmet,
    failure,
    pending: save.isPending,
    submit,
    restored: kept.restored,
    /** Back to what it opened as. */
    discard: () => {
      kept.discard();
      setDraft(start);
    },
  };
}

/** The box under a suggestion: a comment, or Frapp's answer for its team. */
export function useSuggestionComment({
  id,
  asFrapp,
  tell,
}: {
  id: string;
  asFrapp: boolean;
  tell: Tell;
}) {
  const client = useFrappClient();
  const { keep, reorder } = useBoardCache();
  const keys = useKeptDraftKeys();
  const form = `suggestion-comment:${id}`;
  const [opening] = useState(() => readKeptDraft<string>(keys.draft(form)));
  const [text, setHeld] = useState(opening ?? "");
  const typed = useRef(text);
  const setText = (next: string) => {
    typed.current = next;
    setHeld(next);
  };
  const kept = useKeptFormDraft(form, true, text, {
    restoredAtMount: opening !== undefined,
  });
  const body = text.trim();
  const reason = !body
    ? WORDS.commentNeeded
    : body.length > SUGGESTION_COMMENT_MAX
      ? WORDS.commentLong
      : null;
  const post = useMutation({
    mutationKey: ["suggestions", asFrapp ? "answer" : "comment"],
    retry: false,
    mutationFn: async (words: string) => {
      const input = { params: { path: { id } }, body: { body: words } };
      const { data, error } = asFrapp
        ? await client.POST("/v1/suggestions/{id}/team/answers", input)
        : await client.POST("/v1/suggestions/{id}/comments", input);
      if (error) throw error;
      return data as Suggestion;
    },
  });
  const send = () => {
    if (reason || post.isPending) return;
    const sent = text;
    kept.hold();
    post.mutateAsync(body).then(
      (saved) => {
        // What was typed while it was on its way stays, as the next one.
        const left = typed.current.startsWith(sent)
          ? typed.current.slice(sent.length).trimStart()
          : typed.current;
        kept.drop();
        setText(left);
        if (!left) kept.rebase();
        keep(saved);
        // An answer takes it off Unanswered.
        if (asFrapp) void reorder();
      },
      (error: unknown) => {
        kept.release();
        tell(failureLine(error, WORDS.commentFailed), "failed");
      },
    );
  };
  return { text, setText, reason, pending: post.isPending, send };
}

// The rest ---------------------------------------------------------------------

export type SuggestionReportReason =
  (typeof REPORT_REASON_OPTIONS)[number]["reason"];

/** A suggestion, or one comment on it. */
export type SuggestionTarget = { id: string; commentId: string | null };

function useSuggestionWrites() {
  const client = useFrappClient();
  const { queryClient, chapterId, keep, reorder, reread } = useBoardCache();
  const forget = (id: string) => {
    queryClient.setQueriesData<Pages>(
      { queryKey: boardKeys.lists(chapterId) },
      (held) =>
        held && {
          ...held,
          pages: held.pages.map((page) => ({
            ...page,
            items: page.items.filter((card) => card.id !== id),
          })),
        },
    );
    void reorder();
  };
  return {
    delete: async (id: string) => {
      throwUnlessOk(
        await client.DELETE("/v1/suggestions/{id}", {
          params: { path: { id } },
        }),
      );
      forget(id);
    },
    remove: async (id: string) => {
      throwUnlessOk(
        await client.DELETE("/v1/suggestions/{id}/team", {
          params: { path: { id } },
        }),
      );
      forget(id);
    },
    deleteComment: async (id: string, commentId: string) => {
      const { data, error } = await client.DELETE(
        "/v1/suggestions/{id}/comments/{commentId}",
        { params: { path: { id, commentId } } },
      );
      if (error) throw error;
      keep(data);
      void reorder();
    },
    merge: async (id: string, intoId: string) => {
      const { data, error } = await client.POST(
        "/v1/suggestions/{id}/team/merge",
        { params: { path: { id } }, body: { into_id: intoId } },
      );
      if (error) throw error;
      keep(data);
      forget(id);
      return data.id;
    },
    setState: async (id: string, state: SuggestionState) => {
      const { data, error } = await client.PATCH(
        "/v1/suggestions/{id}/team/state",
        { params: { path: { id } }, body: { state } },
      );
      if (error) throw error;
      keep(data);
      void reorder();
    },
    block: async (
      { id, commentId }: SuggestionTarget,
      author: SuggestionPerson | null,
    ) => {
      throwUnlessOk(
        await client.POST("/v1/suggestions/{id}/block", {
          params: { path: { id } },
          body: commentId ? { comment_id: commentId } : {},
        }),
      );
      if (author) {
        // Someone in your own chapter is blocked in chat too.
        await applyConfirmedBlockChange(
          queryClient,
          chapterId,
          author.user_id,
          true,
        );
      }
      await reread();
    },
    report: async (
      { id, commentId }: SuggestionTarget,
      reason: SuggestionReportReason,
      details: string,
    ) => {
      throwUnlessOk(
        await client.POST("/v1/suggestions/{id}/reports", {
          params: { path: { id } },
          body: {
            reason,
            ...(details.trim() ? { details: details.trim() } : {}),
            ...(commentId ? { comment_id: commentId } : {}),
          },
        }),
      );
    },
  };
}

/** What a menu asks before doing. */
export type SuggestionAsk =
  | { of: "delete"; id: string }
  | { of: "remove"; id: string }
  | { of: "built"; id: string }
  | { of: "deleteComment"; id: string; commentId: string }
  | { of: "removeComment"; id: string; commentId: string }
  | { of: "merge"; id: string; into: Pick<SuggestionCard, "id" | "title"> }
  | {
      of: "block";
      target: SuggestionTarget;
      author: SuggestionPerson | null;
    };

/** The words and the write of what is being asked, for an app's `AskFirst`. */
export function useSuggestionAsk(
  ask: SuggestionAsk | null,
  {
    onGone,
    onMerged,
  }: {
    /** The suggestion `ask` was about isn't there any more. */
    onGone: () => void;
    onMerged: (into: string) => void;
  },
): AskFirstWords {
  const writes = useSuggestionWrites();
  const shown = useHeld(ask);
  const run = async () => {
    if (!ask) return;
    if (ask.of === "delete" || ask.of === "remove") {
      await writes[ask.of](ask.id);
      onGone();
    } else if (ask.of === "built") {
      await writes.setState(ask.id, "built");
    } else if (ask.of === "merge") {
      onMerged(await writes.merge(ask.id, ask.into.id));
    } else if (ask.of === "block") {
      await writes.block(ask.target, ask.author);
      if (ask.target.commentId === null) onGone();
    } else await writes.deleteComment(ask.id, ask.commentId);
  };
  switch (shown?.of) {
    case "remove":
      return {
        title: WORDS.removeTitle,
        line: WORDS.removeBody,
        commit: WORDS.menuRemove,
        danger: true,
        done: WORDS.removed,
        failed: WORDS.removeFailed,
        run,
      };
    case "deleteComment":
      return {
        title: WORDS.deleteCommentTitle,
        commit: WORDS.menuDelete,
        danger: true,
        done: WORDS.commentDeleted,
        failed: WORDS.deleteFailed,
        run,
      };
    case "removeComment":
      return {
        title: WORDS.removeCommentTitle,
        line: WORDS.removeBody,
        commit: WORDS.menuRemove,
        danger: true,
        done: WORDS.commentRemoved,
        failed: WORDS.removeFailed,
        run,
      };
    case "built":
      return {
        title: WORDS.builtTitle,
        line: WORDS.builtBody,
        commit: WORDS.menuBuilt,
        done: WORDS.builtDone,
        failed: WORDS.stateFailed,
        run,
      };
    case "merge":
      return {
        title: WORDS.mergeConfirmTitle,
        line: WORDS.mergeConfirmBody(shown.into.title),
        commit: WORDS.merge,
        done: WORDS.merged,
        failed: WORDS.mergeFailed,
        run,
      };
    case "block":
      return {
        title: WORDS.blockTitle,
        line: WORDS.blockBody,
        commit: WORDS.block,
        danger: true,
        done: WORDS.blocked,
        failed: WORDS.blockFailed,
        run,
      };
    default:
      return {
        title: WORDS.deleteTitle,
        line: WORDS.deleteBody,
        commit: WORDS.menuDelete,
        danger: true,
        done: WORDS.deleted,
        failed: WORDS.deleteFailed,
        run,
      };
  }
}

/** The ask a menu row opens, for a suggestion or a comment on it. */
export function suggestionAskFor(
  action: "delete" | "remove" | "block",
  suggestion: Pick<SuggestionCard, "id" | "author">,
  comment?: Pick<SuggestionComment, "id" | "author">,
): SuggestionAsk {
  if (action === "block") {
    return {
      of: "block",
      target: { id: suggestion.id, commentId: comment?.id ?? null },
      author: (comment ?? suggestion).author,
    };
  }
  return comment
    ? {
        of: action === "delete" ? "deleteComment" : "removeComment",
        id: suggestion.id,
        commentId: comment.id,
      }
    : { of: action, id: suggestion.id };
}

/** Building, Open, Closed: Frapp's team, at once. Built is asked first. */
export function useSetSuggestionState(tell: Tell) {
  const writes = useSuggestionWrites();
  const set = useMutation({
    mutationKey: ["suggestions", "state"],
    mutationFn: ({ id, state }: { id: string; state: SuggestionState }) =>
      writes.setState(id, state),
    onError: (error, asked) =>
      tell(
        failureLine(error, WORDS.stateFailed),
        "failed",
        canTryAgain(error) ? () => set.mutate(asked) : undefined,
      ),
  });
  return set.mutate;
}

/** A report to Frapp's team, never to the chapter's officers. */
export function useReportSuggestion() {
  const writes = useSuggestionWrites();
  return useMutation({
    mutationKey: ["suggestions", "report"],
    retry: false,
    mutationFn: ({
      target,
      reason,
      details,
    }: {
      target: SuggestionTarget;
      reason: SuggestionReportReason;
      details: string;
    }) => writes.report(target, reason, details),
  });
}

/** The people at other chapters you blocked here, whose names stay unsaid. */
export function useSuggestionBlocks({ enabled = true } = {}) {
  const client = useFrappClient();
  const { chapterId } = useBoardCache();
  return useQuery({
    queryKey: blocksKey(chapterId),
    queryFn: async ({ signal }) => {
      const { data, error } = await client.GET("/v1/suggestions/blocks", {
        signal,
      });
      if (error) throw error;
      return data;
    },
    enabled: enabled && !!chapterId,
  });
}

export function useUnblockSuggestionPerson() {
  const client = useFrappClient();
  const { reread } = useBoardCache();
  return useMutation({
    mutationKey: ["suggestions", "unblock"],
    mutationFn: async (blockId: string) => {
      throwUnlessOk(
        await client.DELETE("/v1/suggestions/blocks/{blockId}", {
          params: { path: { blockId } },
        }),
      );
    },
    onSuccess: reread,
  });
}

/** The chapter's name, for "and 9 more in Northfield". */
export function useSuggestionChapterName(): string {
  const chapter = useCurrentChapter().data as { name?: string } | undefined;
  return chapter?.name ?? "your chapter";
}

/** `suggestionUpvoters`, for whoever is signed in and the chapter they are in. */
export function useSuggestionUpvoters(card: SuggestionCard): string | null {
  const chapter = useSuggestionChapterName();
  return suggestionUpvoters(card, chapter, useViewerUserId());
}
