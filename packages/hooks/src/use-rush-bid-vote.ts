"use client";

import { useEffect, useEffectEvent, useMemo, useRef, useState } from "react";
import {
  useMutation,
  useQuery,
  useQueryClient,
  type QueryClient,
} from "@tanstack/react-query";
import { statusOf } from "@repo/api-sdk";
import {
  BID_VOTE_COUNT_EVENT,
  CHANGE_EVENT,
  bidVoteCountTopic,
  bidVoteTopic,
  type BidVoteCountSignal,
} from "@repo/chat-core/change-topics";
import { parseInstant } from "@repo/formatting";
import {
  OFFLINE_COPY,
  toastLine,
  type RushBidVoteAnswer,
} from "@repo/validation";
import { canTryAgain, failureLine } from "./error-copy";
import { needsYouKeys, type NeedsYouRead } from "./needs-you";
import {
  bidVoteLeft,
  bidVoteNamesTabs,
  bidVoteOpenMoment,
  pickBidVoteName,
  rushBidVoteView,
  type RushBidVote,
  type RushBidVoteAction,
  type RushBidVoteName,
  type RushBidVoteNamesTab,
  type RushBidVoteNameView,
  type RushBidVotePick,
  type RushBidVoteQuestion,
  type RushBidVoteStep,
  type RushBidVoteView,
} from "./rush-bid-vote";
import { RUSH_BID_VOTE_WORDS as WORDS } from "./rush-bid-vote-words";
import type { BidVoteResults, BidVoteStart } from "./rush-bid-vote-start";
import type { Tell } from "./use-failure-line";
import { useActiveChapterId, useFrappClient } from "./use-frapp-client";
import { useNowDate } from "./use-now";
import { useQueryOnline } from "./use-query-online";
import { rushPipelineKeys } from "./use-rush-pipeline";
import { useViewerUserId } from "./use-user";

/**
 * The vote on bids' reads, writes and live signals (#7674,
 * `spec/behavior/rush.md` § Voting on bids). What a screen draws of them is
 * `rush-bid-vote.ts`'s; `useRushBidVotePage` is the two put together.
 *
 * The database says when to read again (`change`, to the whole chapter) and how
 * many have voted (`count`, to the vote's own people). With fifty people voting
 * at once a read for every ballot would be fifty reads times fifty people, so a
 * count is written into what is held and never fetched.
 */
export const rushBidVoteKeys = {
  /** Every read here, for one chapter. */
  all: (chapterId: string | null) => ["rush", chapterId, "bid-vote"] as const,
  running: (chapterId: string | null) =>
    ["rush", chapterId, "bid-vote", "running"] as const,
  votes: (chapterId: string | null) =>
    ["rush", chapterId, "bid-vote", "vote"] as const,
  vote: (chapterId: string | null, voteId: string) =>
    ["rush", chapterId, "bid-vote", "vote", voteId] as const,
  names: (chapterId: string | null, nameId: string) =>
    ["rush", chapterId, "bid-vote", "names", nameId] as const,
};

type Running = { vote: RushBidVote | null };
type Ballot = { nameId: string; round: number; answer: RushBidVoteAnswer };

const BALLOT_KEY = ["rush", "bid-vote-ballot"] as const;
const RUN_KEY = ["rush", "bid-vote-run"] as const;

/** How often a vote on screen is read again, for a signal that never came. */
const SAFETY_NET_MS = 15_000;

// ── What is held ────────────────────────────────────────────────────────────

/** Changes the vote wherever it is held: as the running one, and by its id. */
function changeHeldVotes(
  queryClient: QueryClient,
  chapterId: string | null,
  change: (vote: RushBidVote) => RushBidVote,
): void {
  queryClient.setQueryData<Running>(
    rushBidVoteKeys.running(chapterId),
    (held) => (held?.vote ? { vote: change(held.vote) } : held),
  );
  queryClient.setQueriesData<RushBidVote>(
    { queryKey: rushBidVoteKeys.votes(chapterId) },
    (held) => (held ? change(held) : held),
  );
}

/** The vote with one name changed, or itself when that changes nothing. */
function withName(
  vote: RushBidVote,
  nameId: string,
  change: (name: RushBidVoteName) => RushBidVoteName,
): RushBidVote {
  let changed = false;
  const names = vote.names.map((name) => {
    if (name.id !== nameId) return name;
    const next = change(name);
    if (next !== name) changed = true;
    return next;
  });
  return changed ? { ...vote, names } : vote;
}

/** The larger count of one round: signals and answers can land out of order. */
const withVoted =
  (round: number, voted: number) =>
  (name: RushBidVoteName): RushBidVoteName =>
    name.round === round && name.status === "open" && voted > name.voted
      ? { ...name, voted }
      : name;

function heldVotes(
  queryClient: QueryClient,
  chapterId: string | null,
): RushBidVote[] {
  const running = queryClient.getQueryData<Running>(
    rushBidVoteKeys.running(chapterId),
  )?.vote;
  const byId = queryClient
    .getQueriesData<RushBidVote>({
      queryKey: rushBidVoteKeys.votes(chapterId),
    })
    .flatMap(([, vote]) => (vote ? [vote] : []));
  return running ? [running, ...byId] : byId;
}

/** The names whose answer is on its way to the server. */
function namesSending(queryClient: QueryClient): string[] {
  return queryClient
    .getMutationCache()
    .findAll({ mutationKey: BALLOT_KEY, status: "pending" })
    .map((mutation) => (mutation.state.variables as Ballot).nameId);
}

/**
 * Reads a vote, keeping what landed while the read was out: a count that has
 * gone up since it was asked for, and an answer pressed or still being sent.
 */
async function readKeepingLater<T extends RushBidVote | null>(
  queryClient: QueryClient,
  held: () => RushBidVote | null | undefined,
  read: () => Promise<T>,
): Promise<T> {
  const asked = held();
  const sending = new Set(namesSending(queryClient));
  const fresh = await read();
  const later = held();
  if (!fresh || later?.id !== fresh.id) return fresh;
  for (const nameId of namesSending(queryClient)) sending.add(nameId);
  return later.names.reduce<RushBidVote>((vote, now) => {
    const then = asked?.names.find(
      (name) => name.id === now.id && name.round === now.round,
    );
    return withName(vote, now.id, (name) => {
      if (name.round !== now.round || name.status !== "open") return name;
      return {
        ...name,
        voted:
          then && now.voted > then.voted
            ? Math.max(name.voted, now.voted)
            : name.voted,
        viewer_answer:
          sending.has(name.id) ||
          (then && now.viewer_answer !== then.viewer_answer)
            ? now.viewer_answer
            : name.viewer_answer,
      };
    });
  }, fresh) as T;
}

/**
 * Needs you's row counts what is still waiting on the viewer, and leaves with
 * the last of it. `was` is the row to bring back when an answer didn't save.
 */
function countNeedsYou(
  queryClient: QueryClient,
  chapterId: string | null,
  was: NeedsYouRead["bid_vote"] = null,
): void {
  if (!chapterId) return;
  queryClient.setQueryData<NeedsYouRead>(
    needsYouKeys.chapter(chapterId),
    (read) => {
      const row = read?.bid_vote ?? was;
      const vote = heldVotes(queryClient, chapterId).find(
        (held) => held.id === row?.vote_id,
      );
      if (!read || !row || !vote) return read;
      const left = bidVoteLeft(vote, new Date());
      return { ...read, bid_vote: left > 0 ? { ...row, left } : null };
    },
  );
}

/** Reads again whatever a vote that moved shows on. */
function readAgain(queryClient: QueryClient, chapterId: string): void {
  for (const queryKey of [
    rushBidVoteKeys.all(chapterId),
    // A result is a line in its prospect's history.
    rushPipelineKeys.pipeline(chapterId),
    needsYouKeys.chapter(chapterId),
  ]) {
    void queryClient.invalidateQueries({ queryKey });
  }
}

// ── Reads ───────────────────────────────────────────────────────────────────

/** Read afresh by every screen that opens and every return to the app. */
const ALWAYS_FRESH = {
  staleTime: 0,
  refetchOnMount: "always",
  refetchOnWindowFocus: "always",
} as const;

/**
 * The chapter's running vote, for the board's link and the row at the top of
 * Recruitment: `{ vote: null }` with none running, or none this viewer has a
 * part in. Kept fresh by `useRushBidVoteLive`.
 */
export function useRunningRushBidVote({
  enabled = true,
}: { enabled?: boolean } = {}) {
  const client = useFrappClient();
  const chapterId = useActiveChapterId();
  const queryClient = useQueryClient();
  const queryKey = rushBidVoteKeys.running(chapterId);
  return useQuery({
    queryKey,
    queryFn: async ({ signal }): Promise<Running> => ({
      vote: await readKeepingLater(
        queryClient,
        () => queryClient.getQueryData<Running>(queryKey)?.vote,
        async () => {
          const { data, error } = await client.GET(
            "/v1/rush/bid-votes/running",
            { signal },
          );
          if (error) throw error;
          return data.vote;
        },
      ),
    }),
    ...ALWAYS_FRESH,
    enabled: enabled && !!chapterId,
  });
}

/** Until the closing time when it is near, so the result is read as it lands. */
function nextReadIn(vote: RushBidVote | undefined): number | false {
  if (vote?.status !== "open") return false;
  const closes = parseInstant(vote.closes_at)?.getTime();
  const ahead = closes === undefined ? 0 : closes - Date.now() + 500;
  return ahead > 0 ? Math.min(SAFETY_NET_MS, ahead) : SAFETY_NET_MS;
}

/**
 * One vote. While it is open and `onScreen`, it is also read every 15 seconds,
 * in case a signal never came; a window nobody is looking at stops.
 */
export function useRushBidVote(
  voteId: string | null,
  { onScreen = true }: { onScreen?: boolean } = {},
) {
  const client = useFrappClient();
  const chapterId = useActiveChapterId();
  const queryClient = useQueryClient();
  const queryKey = rushBidVoteKeys.vote(chapterId, voteId ?? "");
  const running = rushBidVoteKeys.running(chapterId);
  return useQuery({
    queryKey,
    queryFn: ({ signal }) =>
      readKeepingLater(
        queryClient,
        () => queryClient.getQueryData<RushBidVote>(queryKey),
        async () => {
          const { data, error } = await client.GET("/v1/rush/bid-votes/{id}", {
            params: { path: { id: voteId! } },
            signal,
          });
          if (error) throw error;
          return data;
        },
      ),
    initialData: () => {
      const vote = queryClient.getQueryData<Running>(running)?.vote;
      return vote?.id === voteId ? vote : undefined;
    },
    initialDataUpdatedAt: () =>
      queryClient.getQueryState(running)?.dataUpdatedAt,
    ...ALWAYS_FRESH,
    refetchInterval: (query) =>
      onScreen ? nextReadIn(query.state.data) : false,
    enabled: !!chapterId && !!voteId,
  });
}

/**
 * Who gave each answer on a settled name, for the Yes, No and Abstained panel.
 * `nameId` is `null` until the panel is open. Not kept once it closes.
 */
export function useRushBidVoteNames(nameId: string | null): {
  tabs: RushBidVoteNamesTab[] | null;
  /** The vote they were given in, where the viewer may open it. */
  voteId: string | null;
  failed: boolean;
  tryAgain: () => void;
} {
  const client = useFrappClient();
  const chapterId = useActiveChapterId();
  const query = useQuery({
    queryKey: rushBidVoteKeys.names(chapterId, nameId ?? ""),
    queryFn: async ({ signal }) => {
      const { data, error } = await client.GET(
        "/v1/rush/bid-votes/names/{nameId}/voters",
        { params: { path: { nameId: nameId! } }, signal },
      );
      if (error) throw error;
      return data;
    },
    ...ALWAYS_FRESH,
    gcTime: 0,
    enabled: !!chapterId && !!nameId,
  });
  const { data } = query;
  return {
    tabs: useMemo(() => (data ? bidVoteNamesTabs(data) : null), [data]),
    voteId: data?.vote_id ?? null,
    failed: query.isError && !data,
    tryAgain: () => void query.refetch(),
  };
}

// ── The viewer's answer ─────────────────────────────────────────────────────

/** A failure said once, with Try again when that can fix it. */
function sayFailed(
  tell: Tell,
  error: unknown,
  what: string,
  again?: () => void,
): void {
  tell(
    // The API writes these refusals for members ("Voting on this name has
    // closed."), and none repeats what was sent.
    failureLine(error, what, { serverWritesForMembers: true }),
    "failed",
    canTryAgain(error) ? again : undefined,
  );
}

/**
 * Answers a name, or changes the answer. It is drawn as it is pressed and put
 * back, with the reason said, if it isn't saved. With no connection it isn't
 * taken at all: a vote has no outbox, and a name may close first. One changed
 * while it was on its way fails unsaid: the later answer says how it went, and
 * trying the earlier one again would replace it.
 *
 * Nothing here records, logs or says the answer.
 */
export function useAnswerRushBidVote({ tell }: { tell: Tell }) {
  const client = useFrappClient();
  const chapterId = useActiveChapterId();
  const queryClient = useQueryClient();
  const online = useQueryOnline();
  const latest = useRef(new Map<string, Ballot>());

  const draw = (
    { nameId, round }: Ballot,
    change: (name: RushBidVoteName) => RushBidVoteName,
    needsYouWas?: NeedsYouRead["bid_vote"],
  ) => {
    changeHeldVotes(queryClient, chapterId, (vote) =>
      withName(vote, nameId, (name) =>
        name.round === round ? change(name) : name,
      ),
    );
    countNeedsYou(queryClient, chapterId, needsYouWas);
  };

  const mutation = useMutation({
    mutationKey: BALLOT_KEY,
    // One at a time, so the last answer pressed is the last one saved.
    scope: { id: "rush-bid-vote-ballot" },
    // The answer goes with the screen, not after a while.
    gcTime: 0,
    mutationFn: async ({ nameId, answer }: Ballot) => {
      const { data, error } = await client.PUT(
        "/v1/rush/bid-votes/names/{nameId}/ballot",
        { params: { path: { nameId } }, body: { answer } },
      );
      if (error) throw error;
      return data;
    },
    onMutate: (ballot) => {
      const before = heldVotes(queryClient, chapterId)
        .flatMap((vote) => vote.names)
        .find((name) => name.id === ballot.nameId)?.viewer_answer;
      const needsYou =
        chapterId === null
          ? null
          : queryClient.getQueryData<NeedsYouRead>(
              needsYouKeys.chapter(chapterId),
            )?.bid_vote;
      draw(ballot, (name) => ({ ...name, viewer_answer: ballot.answer }));
      return { before: before ?? null, needsYou: needsYou ?? null };
    },
    onSuccess: ({ voted }, ballot) =>
      draw(ballot, withVoted(ballot.round, voted)),
    onError: (_error, ballot, context) => {
      // A later answer to the same name stays as it was pressed.
      draw(
        ballot,
        (name) =>
          name.viewer_answer === ballot.answer && context
            ? { ...name, viewer_answer: context.before }
            : name,
        context?.needsYou,
      );
      // The name may have closed, or been opened again.
      if (chapterId) readAgain(queryClient, chapterId);
    },
  });

  const answer = (
    { nameId, round }: Pick<RushBidVoteNameView, "nameId" | "round">,
    choice: RushBidVoteAnswer,
  ): void => {
    if (!online) {
      tell(toastLine(WORDS.failed.answer, OFFLINE_COPY), "failed");
      return;
    }
    const ballot: Ballot = { nameId, round, answer: choice };
    latest.current.set(nameId, ballot);
    mutation.mutateAsync(ballot).catch((error: unknown) => {
      if (latest.current.get(nameId) !== ballot) return;
      sayFailed(tell, error, WORDS.failed.answer, () =>
        answer({ nameId, round }, choice),
      );
    });
  };
  return answer;
}

// ── Running a vote ──────────────────────────────────────────────────────────

type RunInput =
  | RushBidVoteStep
  | { do: "start"; send: NonNullable<BidVoteStart["send"]> }
  | { do: "results"; send: NonNullable<BidVoteResults<unknown>["send"]> };

const FAILED: Record<RunInput["do"], string> = {
  start: WORDS.failed.start,
  results: WORDS.failed.results,
  open: WORDS.failed.open,
  close: WORDS.failed.close,
  closeDay: WORDS.failed.close,
  skip: WORDS.failed.skip,
  extend: WORDS.failed.extend,
  end: WORDS.failed.end,
};

/**
 * What a runner does to a vote. Nothing is drawn before the server answers,
 * and nothing is sent twice: each answer is the whole vote, which replaces
 * the one held. A refusal is said in the server's words and the vote is read
 * again, because somebody else may have moved it on.
 *
 * Each call resolves to the vote as it now stands, or `null` when it failed
 * or another step was still out.
 */
export function useRushBidVoteRunner({ tell }: { tell: Tell }) {
  const client = useFrappClient();
  const chapterId = useActiveChapterId();
  const queryClient = useQueryClient();
  const out = useRef(false);

  const mutation = useMutation({
    mutationKey: RUN_KEY,
    retry: false,
    mutationFn: async (input: RunInput): Promise<RushBidVote> => {
      const { data, error } = await send(client, input);
      if (error) throw error;
      return data as RushBidVote;
    },
    onSuccess: async (vote) => {
      const running = rushBidVoteKeys.running(chapterId);
      // A read already out would put back the vote as it was.
      await queryClient.cancelQueries({
        queryKey: rushBidVoteKeys.all(chapterId),
      });
      queryClient.setQueryData(rushBidVoteKeys.vote(chapterId, vote.id), vote);
      queryClient.setQueryData<Running>(running, (held) =>
        vote.status === "open"
          ? { vote }
          : held?.vote && held.vote.id !== vote.id
            ? held
            : { vote: null },
      );
      countNeedsYou(queryClient, chapterId);
      void queryClient.invalidateQueries({
        queryKey: rushPipelineKeys.pipeline(chapterId),
      });
    },
    onError: () => {
      if (chapterId) readAgain(queryClient, chapterId);
    },
  });

  const run = async (input: RunInput): Promise<RushBidVote | null> => {
    if (out.current) return null;
    out.current = true;
    try {
      return await mutation.mutateAsync(input);
    } catch (error) {
      sayFailed(tell, error, FAILED[input.do]);
      return null;
    } finally {
      out.current = false;
    }
  };

  return {
    /** A `RushBidVoteAction`'s `step`. */
    run: (step: RushBidVoteStep) => run(step),
    /** `bidVoteStart(...).send`. Open the vote it resolves to. */
    start: (what: NonNullable<BidVoteStart["send"]>) =>
      run({ do: "start", send: what }),
    /** `bidVoteResults(...).send`. */
    enterResults: (what: NonNullable<BidVoteResults<unknown>["send"]>) =>
      run({ do: "results", send: what }),
    busy: mutation.isPending,
  };
}

function send(client: ReturnType<typeof useFrappClient>, input: RunInput) {
  switch (input.do) {
    case "start":
      return client.POST("/v1/rush/bid-votes", { body: input.send });
    case "results":
      return client.POST("/v1/rush/bid-votes/results", {
        body: { results: input.send },
      });
    case "open":
    case "close":
    case "skip": {
      const params = { path: { nameId: input.nameId } };
      return input.do === "open"
        ? client.POST("/v1/rush/bid-votes/names/{nameId}/open", { params })
        : input.do === "close"
          ? client.POST("/v1/rush/bid-votes/names/{nameId}/close", { params })
          : client.POST("/v1/rush/bid-votes/names/{nameId}/skip", { params });
    }
    case "closeDay":
    case "extend":
    case "end": {
      const params = { path: { id: input.voteId } };
      return input.do === "closeDay"
        ? client.POST("/v1/rush/bid-votes/{id}/close", { params })
        : input.do === "extend"
          ? client.POST("/v1/rush/bid-votes/{id}/extend", { params })
          : client.POST("/v1/rush/bid-votes/{id}/end", { params });
    }
  }
}

// ── The page ────────────────────────────────────────────────────────────────

/** An action being asked about, with its question. */
export type RushBidVoteAsked = RushBidVoteAction & {
  confirm: RushBidVoteQuestion;
};

export type RushBidVotePage = {
  /**
   * `missing` is a vote that is gone, not this viewer's to see, or an address
   * that names none; `failed` is a read that never answered.
   */
  state: "loading" | "missing" | "failed" | "ready";
  view: RushBidVoteView | null;
  /** The same answer again changes nothing, and still goes on to the next. */
  answer: (name: RushBidVoteNameView, choice: RushBidVoteAnswer) => void;
  /** Takes a runner's action: asks its question first, or does it at once. */
  ask: (action: RushBidVoteAction) => void;
  /**
   * The action whose question is up, as the vote stands now. The question goes
   * with its action, or once there is nothing to ask, and stays gone.
   */
  asked: RushBidVoteAsked | null;
  /** Closes the question and does nothing. */
  cancel: () => void;
  /** Does what was asked about. */
  confirm: () => void;
  /** Puts somebody on the stage. */
  look: (nameId: string) => void;
  tryAgain: () => void;
};

/** How long an answer is seen on the card before the next person is up. */
export const BID_VOTE_ANSWER_SEEN_MS = 600;

/** An address that names no vote: gone or not theirs, or not an id at all. */
const NO_VOTE: readonly (number | undefined)[] = [400, 404];

/** One step on one name or vote: the same action on the next name isn't it. */
const stepKey = (step: RushBidVoteStep) => Object.values(step).join(":");

/** A vote's page, whole: what to draw, and what each control does. */
export function useRushBidVotePage({
  voteId,
  tell,
  untell,
  attach,
  bigScreen,
  onScreen = true,
}: {
  voteId: string | null;
  tell: Tell;
  /**
   * Takes down what `tell` said, if it is still up. What failed is over once
   * the member does something else here, or another name takes the stage:
   * "Voting on this name has closed" isn't true of the next one.
   */
  untell: () => void;
  /** The app's one adapter, as `useRushBidVoteLive` takes it. */
  attach: RushBidVoteAttach;
  /** `RushBidVoteViewOptions.bigScreen`: web at its desktop width. */
  bigScreen?: boolean;
  /** The phone: false while another screen is over this one. */
  onScreen?: boolean;
}): RushBidVotePage {
  const query = useRushBidVote(voteId, { onScreen });
  const now = useNowDate();
  const viewerId = useViewerUserId();
  const offline = !useQueryOnline();
  const answer = useAnswerRushBidVote({ tell });
  const { run, busy } = useRushBidVoteRunner({ tell });
  const [pick, setPick] = useState<RushBidVotePick | null>(null);
  const missing = query.isError && NO_VOTE.includes(statusOf(query.error));
  const vote = missing ? undefined : query.data;
  // Only once the API has let the viewer in: a refused join takes seconds.
  useRushBidVoteCount({
    attach,
    voteId: onScreen && vote?.status === "open" ? vote.id : null,
  });

  // Kept while rendering, so the name open last is never lost between frames.
  const [opened, setOpened] = useState<string | null>(null);
  const moment = vote ? bidVoteOpenMoment(vote) : null;
  if (moment !== null && moment !== opened) setOpened(moment);

  const view = useMemo(
    () =>
      vote
        ? rushBidVoteView(vote, {
            now,
            viewerId,
            pick,
            opened,
            offline,
            busy,
            bigScreen,
          })
        : null,
    [vote, now, viewerId, pick, opened, offline, busy, bigScreen],
  );

  // Only in the room does somebody else move the vote on: through a vote open
  // for a while, the next person is up because of this answer, and what failed
  // is still about it.
  const roomKey = view?.mode === "room" ? view.stage?.key : undefined;
  const onNextName = useEffectEvent(untell);
  useEffect(() => {
    if (roomKey) onNextName();
  }, [roomKey]);

  // Somebody just answered stays up for a moment, then the next is.
  const seen = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(seen.current), []);
  const lookAt = (nameId: string) => {
    clearTimeout(seen.current);
    if (vote) setPick(pickBidVoteName(vote, nameId));
  };

  const [asking, setAsking] = useState<string | null>(null);
  const asked =
    [view?.headerAction, ...(view?.actions ?? [])].find(
      (action): action is RushBidVoteAsked =>
        !!action?.confirm && stepKey(action.step) === asking,
    ) ?? null;
  if (asking !== null && !asked) setAsking(null);

  return {
    state: view
      ? "ready"
      : missing || !voteId
        ? "missing"
        : query.isError || query.fetchStatus === "paused"
          ? "failed"
          : "loading",
    view,
    answer: (name, choice) => {
      untell();
      const same = name.pills?.some(
        (pill) => pill.picked && pill.answer === choice,
      );
      if (!same) answer(name, choice);
      if (!same && offline) return;
      if (!view || view.mode === "room" || view.layout === "list") return;
      const next = view.upNext;
      lookAt(name.nameId);
      // Chosen, not only next in line: an answer that fails to save puts its
      // person back in front, and never under a press meant for this one.
      seen.current = setTimeout(
        () => setPick(next && vote ? pickBidVoteName(vote, next.nameId) : null),
        BID_VOTE_ANSWER_SEEN_MS,
      );
    },
    ask: (action) => {
      if (action.disabled) return;
      untell();
      if (action.confirm) setAsking(stepKey(action.step));
      else void run(action.step);
    },
    asked,
    cancel: () => setAsking(null),
    confirm: () => {
      if (!asked || asked.disabled) return;
      setAsking(null);
      void run(asked.step);
    },
    look: lookAt,
    tryAgain: () => void query.refetch(),
  };
}

// ── Live ────────────────────────────────────────────────────────────────────

/** The part of a Realtime channel this uses; a `RealtimeChannel` satisfies it. */
export type RushBidVoteChannel = {
  on(
    type: "broadcast",
    filter: { event: string },
    callback: (message: { payload?: unknown }) => void,
  ): unknown;
};

/**
 * Attaches `topic` and returns its release: the shared `attachTopicChannel`
 * (`realtime-resilience` rule 1) bound to the app's client, as
 * `PresenceAttach` is. Each app has one, for both topics. Declare it outside
 * the component: a new one each render would join again each render.
 */
export type RushBidVoteAttach = (
  topic: string,
  configure: (channel: RushBidVoteChannel) => void,
  options: {
    private: true;
    onSubscribed: () => void;
    onDisconnected: () => void;
  },
) => () => void;

/**
 * Hears one event on a private topic, or nothing while `topic` is `null`. A
 * signal sent while nobody was listening is never sent again, so a join that
 * follows a drop, or a time away from the same topic, is told to `catchUp`.
 */
function useSignal({
  attach,
  topic,
  event,
  hear,
  catchUp,
}: {
  attach: RushBidVoteAttach;
  topic: string | null;
  event: string;
  hear: (payload: unknown) => void;
  catchUp: () => void;
}): void {
  const missed = useRef<string | null>(null);
  const onHeard = useEffectEvent(hear);
  const onCaughtUp = useEffectEvent(catchUp);
  useEffect(() => {
    if (!topic) return undefined;
    let released = false;
    const release = attach(
      topic,
      (channel) => {
        channel.on("broadcast", { event }, ({ payload }) => {
          if (!released) onHeard(payload);
        });
      },
      {
        private: true,
        onSubscribed: () => {
          if (released) return;
          if (missed.current === topic) onCaughtUp();
          missed.current = null;
        },
        onDisconnected: () => {
          if (!released) missed.current = topic;
        },
      },
    );
    return () => {
      released = true;
      missed.current = topic;
      release();
    };
  }, [attach, event, topic]);
}

/**
 * When the chapter's vote on bids moves, live: read again. Mounted once in each
 * app, above its pages: a second one on the topic would let the first one's
 * channel go.
 */
export function useRushBidVoteLive({
  attach,
  enabled = true,
}: {
  attach: RushBidVoteAttach;
  /** False for a council, and while the chapter's Recruitment is off. */
  enabled?: boolean;
}): void {
  const chapterId = useActiveChapterId();
  const queryClient = useQueryClient();
  const again = () => {
    if (chapterId) readAgain(queryClient, chapterId);
  };
  useSignal({
    attach,
    topic: enabled && chapterId ? bidVoteTopic(chapterId) : null,
    event: CHANGE_EVENT,
    hear: again,
    catchUp: again,
  });
}

function countOf(payload: unknown): BidVoteCountSignal | null {
  const signal = payload as Partial<BidVoteCountSignal> | null | undefined;
  return typeof signal?.name_id === "string" &&
    typeof signal.round === "number" &&
    typeof signal.voted === "number"
    ? { name_id: signal.name_id, round: signal.round, voted: signal.voted }
    : null;
}

/**
 * How many have voted, live, while the vote's page is up. Only its voters and
 * whoever may run votes can join, so `voteId` is `null` until the vote is read.
 */
function useRushBidVoteCount({
  attach,
  voteId,
}: {
  attach: RushBidVoteAttach;
  voteId: string | null;
}): void {
  const chapterId = useActiveChapterId();
  const queryClient = useQueryClient();
  useSignal({
    attach,
    topic: voteId ? bidVoteCountTopic(voteId) : null,
    event: BID_VOTE_COUNT_EVENT,
    hear: (payload) => {
      const count = countOf(payload);
      if (!count) return;
      changeHeldVotes(queryClient, chapterId, (vote) =>
        withName(vote, count.name_id, withVoted(count.round, count.voted)),
      );
    },
    catchUp: () => {
      if (!voteId) return;
      void queryClient.invalidateQueries(
        { queryKey: rushBidVoteKeys.vote(chapterId, voteId) },
        // A drop takes both topics down, so a read may be on its way already.
        { cancelRefetch: false },
      );
    },
  });
}
