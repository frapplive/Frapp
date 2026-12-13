"use client";

import {
  createContext,
  useCallback,
  useContext,
  useLayoutEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import { Sparkle } from "lucide-react";
import {
  askChannelPostOffer,
  createAskTurnsStore,
  NO_ASK_TURNS,
  useAsk,
  useAskTurnIn,
  useChannelAskPlaces,
  useMyPermissions,
  type AskChannelPlace,
  type AskExchange,
  type AskOptions,
  type AskPostStage,
  type AskTurnsStore,
} from "@repo/hooks";
import {
  ASK_COPY,
  ASK_MENTION_NAME,
  ASK_POST_COPY,
  can,
  type AskAccess,
} from "@repo/validation";
import { Button } from "../ui/button";
import { cn } from "../ui/cn";
import { FOCUS_CLASS } from "../ui/focus";
import { AskTurn } from "./ask-answer";
import { useMeetGate } from "./meet-dialog";

/**
 * `@Frapp` in a channel of the new chat, answered to the asker alone
 * (#4713; 3E9, #7370; R11Channel). Today's chat does the same in
 * `components/ask/ask-in-channel.tsx`, which this replaces for the new look.
 *
 * A member with Ask picks Frapp from the composer's `@` list, types a
 * question and sends. Nothing is posted: the question goes to Ask, and the
 * answer is drawn in the channel where it was asked, under the message that
 * was newest then, for this member and nobody else. Slack draws a slash
 * command's reply the same way ("Only visible to you"), and Discord an
 * ephemeral one ("Only you can see this · Dismiss message").
 *
 * **It is a turn of the one conversation, not a message.** The turn lives in
 * the Ask conversation `AskHost` holds, so the Ask page shows it too and a
 * follow-up there leans on it. Nothing about it is a row in the channel's
 * messages: it is gone on reload, like the rest of the conversation
 * (`spec/behavior/ai.md` § One conversation).
 *
 * **It reads as Frapp speaking privately** (R11Channel): a dashed frame of
 * the house gold, inset to the words' column, with the crest, "Frapp
 * Intelligence" and "Only you can see this" on its first line, the member's
 * own question quoted under that, then the answer. Post for everyone here
 * stages it in the composer's strip (`useAskPostStage`); Dismiss takes it
 * out of the channel, and it stays in Ask.
 *
 * **An answer being written redraws its own row and nothing else**
 * (`@repo/hooks` `ask-channel-turns`).
 */
interface AskInChannel {
  /** A question is being answered: a second one waits its turn. */
  busy: boolean;
  /** Ask from `channelId`'s composer; `after` is its newest message's key. */
  send: (channelId: string, question: string, after: string | null) => void;
  /** `harder` asks it again with more effort: Think harder. */
  retry: (id: string, harder?: boolean) => void;
  conversation: Pick<
    ReturnType<typeof useAsk>,
    "setProposal" | "resolveProposal" | "resolveCard" | "dismissFromChannel"
  >;
}

const AskInChannelContext = createContext<AskInChannel | null>(null);
const AskTurnsContext = createContext<AskTurnsStore | null>(null);
const AskAccessContext = createContext<AskAccess>("no");
const AskPostStageContext = createContext<AskPostStage | null>(null);

/**
 * Holds what a channel needs to ask and to draw its turns. Mounted by the
 * new `AskHost`, so the tree under it never changes shape; unless `access`
 * is `yes`, every reader gets `null` and no turn is drawn.
 */
export function AskInChannelBridge({
  access,
  children,
}: {
  access: AskAccess;
  children: ReactNode;
}) {
  const enabled = access === "yes";
  const {
    exchanges,
    working,
    ask,
    retry,
    setProposal,
    resolveProposal,
    resolveCard,
    dismissFromChannel,
  } = useAsk();
  const { ensureConsent, consentDialog } = useMeetGate();
  const permissions = useMyPermissions().data?.permissions;
  const mayAct = !!permissions && can("ai:act", permissions);
  const [turns] = useState(createAskTurnsStore);
  // Before paint, so a question's row is there in the frame its words leave
  // the composer.
  useLayoutEffect(() => {
    turns.set(enabled ? exchanges : NO_ASK_TURNS);
  }, [turns, enabled, exchanges]);

  // The asks the Ask page makes, less its saved line: a question from a
  // channel never says answers are saved, so none is kept from it.
  const options = useCallback(
    (): AskOptions => ({ actions: mayAct, gate: ensureConsent }),
    [mayAct, ensureConsent],
  );
  const send = useCallback(
    (channelId: string, question: string, after: string | null) => {
      void ask(question, { ...options(), channelId, afterMessage: after });
    },
    [ask, options],
  );
  const retryTurn = useCallback(
    (id: string, harder?: boolean) =>
      void retry(id, harder ? { ...options(), effort: "more" } : options()),
    [retry, options],
  );
  const value = useMemo<AskInChannel | null>(
    () =>
      enabled
        ? {
            busy: working,
            send,
            retry: retryTurn,
            conversation: {
              setProposal,
              resolveProposal,
              resolveCard,
              dismissFromChannel,
            },
          }
        : null,
    [
      enabled,
      working,
      send,
      retryTurn,
      setProposal,
      resolveProposal,
      resolveCard,
      dismissFromChannel,
    ],
  );
  return (
    <AskAccessContext value={access}>
      <AskTurnsContext value={turns}>
        <AskInChannelContext value={value}>
          {children}
          {enabled ? consentDialog : null}
        </AskInChannelContext>
      </AskTurnsContext>
    </AskAccessContext>
  );
}

/**
 * Whether this member has Ask, for a composer deciding what Send does with
 * a message that names `@Frapp`: asked on `yes`, posted on `no`, and held on
 * `unknown` (`readChannelAsk`). `no` outside a host.
 */
export function useChannelAskAccess(): AskAccess {
  return useContext(AskAccessContext);
}

/**
 * Asking from a channel's composer, or `null` for a member without Ask (who
 * gets no Frapp in the `@` list, and whose `@Frapp` is ordinary text).
 */
export function useChannelAsk(): Pick<AskInChannel, "busy" | "send"> | null {
  const channel = useContext(AskInChannelContext);
  return useMemo(
    () => (channel ? { busy: channel.busy, send: channel.send } : null),
    [channel],
  );
}

/** The store of turns, for a conversation's post stage to read. */
export function useChannelAskStore(): AskTurnsStore | null {
  return useContext(AskTurnsContext);
}

/** Takes a turn out of the channel; it stays in Ask. A no-op without Ask. */
export function useDismissChannelTurn(): (id: string) => void {
  const channel = useContext(AskInChannelContext);
  const dismiss = channel?.conversation.dismissFromChannel;
  return useCallback((id: string) => dismiss?.(id), [dismiss]);
}

/**
 * The turns asked in this channel and still shown there, oldest first:
 * which they are and where each was asked, for placing. The same list until
 * a turn is added, dismissed or asked again.
 */
export function useChannelAskTurns(
  channelId: string | null | undefined,
): readonly AskChannelPlace[] {
  return useChannelAskPlaces(useContext(AskTurnsContext), channelId);
}

/** Puts a conversation's "Post for everyone here" where its turns read it. */
export function ChannelAskPostProvider({
  stage,
  children,
}: {
  stage: AskPostStage | null;
  children: ReactNode;
}) {
  return <AskPostStageContext value={stage}>{children}</AskPostStageContext>;
}

/**
 * One turn, drawn among a channel's messages for the member who asked it
 * (R11Channel's `.prv`): inset to the words' column, so it reads as said
 * under the conversation that prompted it, not as one of its messages.
 */
export function ChannelAskTurn({ id }: { id: string }) {
  const channel = useContext(AskInChannelContext);
  const exchange = useAskTurnIn(useContext(AskTurnsContext), id);
  if (!channel || !exchange) return null;
  return (
    <article
      data-ask-channel-turn={exchange.id}
      aria-label={`${ASK_MENTION_NAME}. ${ASK_COPY.only_you}.`}
      className="fr:mt-1.5 fr:mb-0.5 fr:ml-10 fr:flex fr:flex-col fr:gap-2 fr:rounded-group fr:border fr:border-dashed fr:border-house-gold-line fr:bg-house-gold-private fr:px-3.5 fr:py-3"
    >
      <p className="fr:m-0 fr:flex fr:flex-wrap fr:items-center fr:gap-x-2">
        <Sparkle
          aria-hidden="true"
          className="fr:size-icon-small fr:text-house-gold"
        />
        <span className="fr:text-body fr:font-semibold fr:text-text">
          {ASK_MENTION_NAME}
        </span>
        <span className="fr:text-meta fr:text-text-muted">
          {ASK_COPY.only_you}
        </span>
      </p>
      {/* The member's own words: no message of theirs was posted, so the
          turn says what was asked. */}
      <p className="fr:m-0 fr:border-l-2 fr:border-line-strong fr:pl-2.5 fr:text-meta fr:break-words fr:whitespace-pre-wrap fr:text-text-muted">
        {exchange.question}
      </p>
      <AskTurn
        quoted
        exchange={exchange}
        cards={channel.conversation}
        busy={channel.busy && exchange.phase !== "working"}
        onRetry={() => channel.retry(exchange.id)}
        onThinkHarder={() => channel.retry(exchange.id, true)}
        onAnswerConsent={() => channel.retry(exchange.id)}
      />
      {exchange.phase !== "working" ? (
        <TurnActions
          exchange={exchange}
          onDismiss={() => channel.conversation.dismissFromChannel(exchange.id)}
        />
      ) : null}
    </article>
  );
}

/** A quiet text action under a turn; 44px to a finger. */
const TURN_LINK = cn(
  "fr:cursor-pointer fr:rounded-chip fr:border-0 fr:bg-transparent fr:p-0 fr:text-meta fr:text-text-muted fr:hover:text-text fr:pointer-coarse:min-h-touch",
  FOCUS_CLASS,
);

/**
 * What the asker can do with a finished turn: take it out of the channel,
 * and, for an answer, post it for everyone here. A card, a refusal and a
 * turn with nothing found have nothing to post; nor does an answer with no
 * receipt, since the receipt is what is posted.
 */
function TurnActions({
  exchange,
  onDismiss,
}: {
  exchange: AskExchange;
  onDismiss: () => void;
}) {
  const stage = useContext(AskPostStageContext);
  const offer = askChannelPostOffer(exchange);
  const mine = stage?.turnId === exchange.id;
  const checking = mine && stage.flow.stage === "checking";
  // Waiting in the composer's strip: the strip says so, and has its ×.
  const waiting = mine && !checking;
  const error = mine && !waiting ? stage.flow.error : null;
  return (
    <div className="fr:flex fr:flex-col fr:items-end fr:gap-1">
      <div className="fr:flex fr:min-h-control-small fr:flex-wrap fr:items-center fr:justify-end fr:gap-x-3 fr:gap-y-1">
        {offer.kind === "stays" ? (
          <span className="fr:mr-auto fr:text-meta fr:text-text-muted">
            {offer.reason}
          </span>
        ) : null}
        {offer.kind === "post" && stage ? (
          checking ? (
            // In the action's place, so nothing moves.
            <span role="status" className="fr:text-meta fr:text-text-muted">
              {ASK_POST_COPY.checking}
            </span>
          ) : waiting ? null : (
            <Button size="small" onClick={() => stage.stage(exchange.id)}>
              {ASK_POST_COPY.action}
            </Button>
          )
        ) : null}
        <button type="button" onClick={onDismiss} className={TURN_LINK}>
          {ASK_COPY.dismiss}
        </button>
      </div>
      {error ? (
        <p role="alert" className="fr:m-0 fr:text-meta fr:text-bad">
          {error}
        </p>
      ) : null}
    </div>
  );
}
