"use client";

import {
  createContext,
  memo,
  useCallback,
  useContext,
  useMemo,
  type ReactNode,
} from "react";
import {
  askTurnPostState,
  useAskTurnIn,
  useChannelAskCore,
  useChannelAskPlaces,
  type AskChannelPlace,
  type AskExchange,
  type AskPostStage,
  type AskTurnsStore,
  type ChannelAskCore,
} from "@repo/hooks";
import { ASK_COPY, ASK_POST_COPY, type AskAccess } from "@repo/validation";
import { Crest } from "@repo/ui/web/crest";
import { Button } from "../ui/button";
import { IconButton } from "../ui/icon-button";
import { S } from "../ui/symbol";
import { AskTurn } from "./ask-answer";
import { useMeetGate } from "./meet-dialog";
import { FrappIntelligenceMark } from "./wordmark";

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
 * **It is a turn of a thread, not a message** (#8548). The first question in
 * a channel starts a thread, kept with the member's others, and a follow-up
 * there builds on the last answer in it (`spec/behavior/ai.md` § Threads).
 * Nothing about it is a row in the channel's messages: it leaves the channel
 * on reload, and the thread is in the chat list.
 *
 * **It reads as Frapp speaking privately**: a dark card in Frapp's gold light,
 * inset to the words' column, with Frapp's crest and name and "Only you can see
 * this" at its top, then the turn as the Ask pane draws it. Post for everyone
 * here stages it in the composer's strip (`useAskPostStage`); its X takes it
 * out of the channel once it is answered, and it stays in its thread.
 *
 * **An answer being written redraws its own row and nothing else**
 * (`@repo/hooks` `ask-channel-turns`).
 */
const AskInChannelContext = createContext<ChannelAskCore | null>(null);
const AskTurnsContext = createContext<AskTurnsStore | null>(null);
const AskAccessContext = createContext<AskAccess>("no");

/**
 * Holds what a channel needs to ask and to draw its turns
 * (`useChannelAskCore`). Mounted by the new `AskHost`, so the tree under it
 * never changes shape; unless `access` is `yes`, every reader gets `null`
 * and no turn is drawn.
 */
export function AskInChannelBridge({
  access,
  children,
}: {
  access: AskAccess;
  children: ReactNode;
}) {
  const enabled = access === "yes";
  const { ensureConsent, consentDialog } = useMeetGate();
  const { store, core } = useChannelAskCore({ enabled, gate: ensureConsent });
  return (
    <AskAccessContext value={access}>
      <AskTurnsContext value={store}>
        <AskInChannelContext value={core}>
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
 * Asking from this channel's composer, or `null` for a member without Ask
 * (who gets no Frapp in the `@` list, and whose `@Frapp` is ordinary text).
 * Only a question still being answered in this channel's thread is `busy`.
 */
export function useChannelAsk(channelId: string): {
  busy: boolean;
  send: (ask: Omit<Parameters<ChannelAskCore["send"]>[0], "channelId">) => void;
} | null {
  const channel = useContext(AskInChannelContext);
  const busy = channel?.busyChannels.has(channelId) ?? false;
  const send = channel?.send;
  return useMemo(
    () => (send ? { busy, send: (ask) => send({ channelId, ...ask }) } : null),
    [send, busy, channelId],
  );
}

/** The store of turns, for a conversation's post stage to read. */
export function useChannelAskStore(): AskTurnsStore | null {
  return useContext(AskTurnsContext);
}

/** Takes a turn out of the channel; it stays in its thread. A no-op without Ask. */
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

/**
 * One turn, drawn among a channel's messages for the member who asked it:
 * inset to the words' column, so it reads as said under the conversation that
 * prompted it, not as one of its messages.
 */
export const ChannelAskTurn = memo(function ChannelAskTurn({
  id,
  post = null,
}: {
  id: string;
  /** The conversation's "Post for everyone here" (`useAskPostStage`). */
  post?: AskPostStage | null;
}) {
  const channel = useContext(AskInChannelContext);
  const exchange = useAskTurnIn(useContext(AskTurnsContext), id);
  if (!channel || !exchange) return null;
  const working =
    !!exchange.origin && channel.busyChannels.has(exchange.origin.channelId);
  return (
    <article
      data-ask-channel-turn={exchange.id}
      aria-label={`${ASK_COPY.name}. ${ASK_COPY.only_you}.`}
      className="fr:mt-1.5 fr:mb-2 fr:ml-10 fr:flex fr:max-w-ask-column fr:flex-col fr:gap-3 fr:rounded-pane fr:border fr:border-house-gold-line fr:bg-pane fr:px-4 fr:py-3.5 fr:shadow-ask-glow"
    >
      <header className="fr:flex fr:items-start fr:gap-2">
        <div className="fr:flex fr:min-w-0 fr:flex-1 fr:flex-col fr:gap-1">
          <p className="fr:m-0 fr:flex fr:items-center fr:gap-2">
            <Crest />
            <FrappIntelligenceMark size="body" />
          </p>
          <p className="fr:m-0 fr:flex fr:items-center fr:gap-1.5 fr:text-meta fr:text-text-muted">
            <S.lock
              aria-hidden="true"
              className="fr:size-icon-small fr:shrink-0"
            />
            {ASK_COPY.only_you}
          </p>
        </div>
        {exchange.phase === "working" ? null : (
          <IconButton
            size="small"
            label={ASK_COPY.dismiss}
            onClick={() => channel.conversation.dismissFromChannel(exchange.id)}
          >
            <S.close aria-hidden="true" />
          </IconButton>
        )}
      </header>
      <AskTurn
        here={exchange.origin?.channelId}
        exchange={exchange}
        cards={channel.conversation}
        busy={working && exchange.phase !== "working"}
        onRetry={() => channel.retry(exchange.id)}
        onThinkHarder={() => channel.retry(exchange.id, true)}
        onAnswerConsent={() => channel.retry(exchange.id)}
      />
      {exchange.phase === "working" ? null : (
        <PostTurn exchange={exchange} stage={post} />
      )}
    </article>
  );
});

/**
 * Posts a finished turn for everyone here, or says why it stays. A card, a
 * refusal and a turn with nothing found have nothing to post; nor does an
 * answer with no receipt, since the receipt is what is posted.
 */
function PostTurn({
  exchange,
  stage,
}: {
  exchange: AskExchange;
  stage: AskPostStage | null;
}) {
  const state = askTurnPostState(exchange, stage);
  if (state.kind === "post" && stage) {
    return (
      <div>
        <Button onClick={() => stage.stage(exchange.id)}>
          {ASK_POST_COPY.action}
        </Button>
      </div>
    );
  }
  const why =
    state.kind === "checking"
      ? ASK_POST_COPY.checking
      : state.kind === "stays"
        ? state.reason
        : null;
  return why ? (
    <p role="status" className="fr:m-0 fr:text-meta fr:text-text-muted">
      {why}
    </p>
  ) : null;
}
