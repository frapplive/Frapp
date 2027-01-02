"use client";

import { failureLine } from "@repo/hooks/error-copy";
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import {
  type ComposerTarget,
  targetDeleted,
} from "@repo/chat-core/composer-target";
import type {
  MemberLookup,
  MessageActions,
} from "@repo/chat-core/message-actions";
import type { ClosableCardKind } from "@repo/chat-core/chat-client";
import type { ComposerHold } from "@repo/chat-core/composer-hold";
import { reactionChipsComing, visibleReactions } from "@repo/chat-core/blocks";
import { decorateThread } from "@repo/chat-core/grouping";
import { useThreadJump } from "@repo/hooks/thread-jump";
import { reactionToggle } from "@repo/chat-core/reaction-spelling";
import type { ChatMessage } from "@repo/chat-core/types";
import { countsAsUnsaved } from "@repo/chat-core/unsaved-work";
import {
  MESSAGE_WORDS,
  NO_DRAFT_PICKS,
  SIDE_PANE_WORDS,
  type DraftPicks,
  type MentionPick,
  type MentionRolePick,
} from "@repo/validation";
import { useMessageThread } from "@/lib/chat/use-message-thread";
import { useNetwork } from "@/lib/providers/network-provider";
import { useThreadBlockList } from "@/lib/chat/use-thread-block-list";
import { Button } from "@repo/ui/web/button";
import { EmptyPlace } from "@repo/ui/web/empty-place";
import type { MenuEntry } from "@repo/ui/web/menu";
import { usePageSeen } from "../new-version/use-page-seen";
import { cn } from "../ui/cn";
import { Pane, paneEdgeClass } from "../ui/pane";
import { paneEscape } from "../ui/pane-escape";
import { PaneHeader } from "../ui/pane-header";
import { scrollWithin } from "@repo/ui/web/scroll-within";
import { ErrorCard } from "@repo/ui/web/error-card";
import { Skeleton, SkeletonRow } from "@repo/ui/web/skeleton";
import { errorToast } from "@repo/ui/web/toast";
import { threadTitle } from "@repo/hooks/chat-row-facts";
import { useThreadMessages } from "@repo/hooks/thread-messages";
import { useRosterCatchUp } from "@repo/hooks/use-members";
import { useComposerSendLater } from "@repo/hooks/use-scheduled-messages";
import { useAtNewest } from "./at-newest";
import { Composer } from "./composer";
import { ComposerClosed, ComposerHeld } from "./composer-held";
import { ScheduledLine } from "./scheduled";
import { JumpLine } from "./jump-line";
import type { ComposerMentions } from "@repo/hooks/composer-mentions";
import type { MessageExtras } from "./message-extras";
import { MessageRow, type RowKit } from "./message-row";
import { TypingRow } from "./typing-row";
import { useMessageMenu } from "./use-message-menu";

/** What a thread needs from the conversation it opened beside. */
export type ThreadTools = {
  viewerId: string | null;
  /** The conversation's own: a sender's name and face, a person's name. */
  authorOf: RowKit["authorOf"];
  nameOf: RowKit["nameOf"];
  /** A name, face or chip's profile, and the copies' facts (#7590). */
  openProfile: RowKit["openProfile"];
  mentionedIn: RowKit["mentionedIn"];
  forwardOf: RowKit["forwardOf"];
  /** The Holiday season's flair the conversation read (#6919). */
  flair?: RowKit["flair"];
  /** The conversation's density, which its thread draws too. */
  density?: RowKit["density"];
  /** Who is still in the chapter, for a menu's Report (`rosterMembership`). */
  isMember: MemberLookup;
  /** `channels:manage`, or `can_remove` between chapters. */
  canManage: boolean;
  /** The member may reply here, and react (`channelWriting`'s `thread`). */
  canReply: boolean;
  canReact: boolean;
  /** And post in the channel, which an edit of the first message needs. */
  canPost: boolean;
  /** Timed out or muted in the channel (#8299): the box that says so. */
  held: ComposerHold | null;
  /** What stands in the composer's place when the member may not reply. */
  closedLine: string | null;
  isAuditLog: boolean;
  /** People from more than one chapter are in it. */
  between: boolean;
  /**
   * The channel's row writes (`useChatChannel`): `null` for the first
   * message, which is a channel message, and the thread for a reply, whose
   * row lives in the thread's own cache.
   */
  react: (id: string, emoji: string, root: string | null) => Promise<void>;
  unreact: (id: string, emoji: string, root: string | null) => Promise<void>;
  edit: (
    id: string,
    text: string,
    root: string | null,
    /** People picked from the `@` list while editing. */
    mentionPicks?: readonly MentionPick[],
    /** Roles picked from the `@` list while editing (#7614). */
    rolePicks?: readonly MentionRolePick[],
  ) => Promise<void>;
  remove: (id: string, root: string | null) => Promise<void>;
  setPinned: (id: string, pinned: boolean) => Promise<void>;
  /** Reminds the viewer of a message, at a time or one they then pick. */
  remind: (messageId: string, at: Date) => void;
  remindPick: (messageId: string) => void;
  report: (messageId: string) => void;
  /**
   * Answers a card (`useChatChannel().act`): `null` for the first message,
   * the thread for a reply. `null` where nothing may be answered.
   */
  act:
    | ((
        id: string,
        actionType: string,
        payload: Record<string, unknown>,
        root: string | null,
      ) => Promise<void>)
    | null;
  /** Who can read the conversation, for what a card counts and names. */
  readerIds: readonly string[] | null;
  /**
   * Closes a poll early (`useChatChannel().closePoll`): `null` for the first
   * message, the thread for a reply. Toasts and rejects on failure.
   */
  closePoll: (id: string, root: string | null) => Promise<void>;
  /**
   * Closes a sign-up, form or Find a time early (`useChatChannel().closeCard`,
   * #7590), as `closePoll` does. Toasts and rejects on failure.
   */
  closeCard: (
    id: string,
    root: string | null,
    kind: ClosableCardKind,
  ) => Promise<void>;
  /** Asks where to forward a message (#6524): the conversation's own picker. */
  forward: (message: ChatMessage) => void;
  /** Who `@` offers in a reply: the conversation's own (#6450 step 3d). */
  mentions?: ComposerMentions | null;
  /**
   * The conversation's Flag, GIF star, Remove preview and moderation rows
   * (#7590, `useMessageExtras`), and the flag each row draws. Mention is the
   * conversation's draft's, so a thread leaves it out.
   */
  extrasFor?: (message: ChatMessage, actions: MessageActions) => MessageExtras;
  flagOf?: RowKit["flagOf"];
  /**
   * A Find a time's Make the event (#7590): the conversation's New event,
   * which takes the pane from the thread, as a profile does.
   */
  scheduleFindTime?: RowKit["scheduleFindTime"];
  /**
   * A form card's Fill or Responses (#7590): the form takes the pane from
   * the thread, as a profile does.
   */
  openForm?: RowKit["openForm"];
};

/**
 * Unsent replies, by thread, for this tab: closing and reopening a thread,
 * or the window narrowing so it takes the middle, keeps what was being
 * typed, as today's thread does. Cleared when sent. The words and the `@`
 * and `+` picks in them are one entry, so neither is kept without the
 * other (#6844).
 */
const threadDrafts = new Map<string, { text: string; picks: DraftPicks }>();
countsAsUnsaved(() => threadDrafts.size > 0);
const NO_DRAFT = { text: "", picks: NO_DRAFT_PICKS };

/**
 * A thread (R6Thread): its first message, a line with how many replied, the
 * replies, and a composer that replies in it. It takes the one pane beside
 * the conversation; its X closes it, and in a narrow window it takes the
 * conversation's place with a back arrow.
 *
 * Today's thread underneath (`useMessageThread`): its own cache of replies
 * fed by the open channel's realtime, the read cursor it moves as replies
 * show, whether the member follows it, and who is typing in it. Replying
 * follows the thread, as the server does.
 */
export function ThreadPane({
  channelId,
  name,
  direct,
  rootId,
  heldRoot,
  tools,
  onClose,
  back,
  seek = null,
  onSought,
}: {
  channelId: string;
  /** The channel's name, or a group's people. */
  name: string;
  /** A group conversation, named for its people rather than with a "#". */
  direct: boolean;
  rootId: string;
  /**
   * The first message as the open channel holds it, kept current by its
   * realtime; `null` outside the loaded window, when the thread's own read
   * stands in.
   */
  heldRoot: ChatMessage | null;
  tools: ThreadTools;
  onClose: () => void;
  /** In a narrow window, back to the conversation. */
  back?: { to: string; onBack: () => void };
  /**
   * A reply to bring on screen, as a link to it names it
   * (`&thread=<root>&message=<reply>`, #7194): scrolled to and lit, with
   * older replies paged back for while it isn't loaded, by the jump rules
   * the conversation keeps (`useMessageJump`, `@repo/chat-core/jump`): one
   * failed read ends it, the bound holds, a reply the block list hasn't
   * answered for waits, and one out of reach says why.
   */
  seek?: string | null;
  /**
   * The reply is on screen, or can't be reached (the thread itself among
   * the ways it can't): the link is spent.
   */
  onSought?: (messageId: string) => void;
}) {
  const { viewerId } = tools;
  // Under the title: "# Brothers", or a group's people (R6Thread).
  const conversation = direct ? name : `# ${name}`;
  const thread = useMessageThread(channelId, rootId, viewerId, usePageSeen());
  const root = heldRoot ?? thread.root;
  const { thread: blocked, blockState } = useThreadBlockList(
    thread.messages,
    viewerId,
  );
  const rows = useMemo(() => decorateThread(blocked.rows), [blocked.rows]);
  // As the conversation: a new member is named above their reply. The
  // channel's own catch-up never sees replies, nor a first message it
  // doesn't hold.
  const drawn = useThreadMessages(root, thread.messages);
  useRosterCatchUp([], drawn);

  const draftKey = `${channelId}:${rootId}`;
  const [{ text: draft, picks: draftPicks }, setDraftState] = useState(
    () => threadDrafts.get(draftKey) ?? NO_DRAFT,
  );
  const keepDraft = useCallback(
    (change: { text?: string; picks?: DraftPicks }) => {
      const next = { ...(threadDrafts.get(draftKey) ?? NO_DRAFT), ...change };
      // No words, no entry: the picks go with them.
      if (next.text) threadDrafts.set(draftKey, next);
      else threadDrafts.delete(draftKey);
      setDraftState(next.text ? next : NO_DRAFT);
    },
    [draftKey],
  );
  const setDraft = useCallback(
    (text: string) => keepDraft({ text }),
    [keepDraft],
  );
  const setDraftPicks = useCallback(
    (picks: DraftPicks) => keepDraft({ picks }),
    [keepDraft],
  );
  const [target, setTarget] = useState<ComposerTarget | null>(null);
  // A message deleted underneath its edit takes the edit with it.
  if (targetDeleted(target, drawn)) setTarget(null);

  // The first message's writes patch the channel's cache; a reply's, the
  // thread's. While the channel doesn't hold the first message, its write
  // patches nothing drawn here, so it is read again once the write settles.
  const { refreshRoot } = thread;
  const rootOf = useCallback(
    (messageId: string) => (messageId === rootId ? null : rootId),
    [rootId],
  );
  const settle = useCallback(
    (messageId: string, write: Promise<void>) => {
      const reread = messageId === rootId && !heldRoot;
      return write.then(
        () => (reread ? refreshRoot() : undefined),
        () => undefined,
      );
    },
    [rootId, heldRoot, refreshRoot],
  );

  const { send: sendReply, retry, discard } = thread;
  const { isOffline } = useNetwork();
  const sendLater = useComposerSendLater(channelId, isOffline, rootId);
  // A reply that didn't send stays as a row with Retry; the toast says why.
  const notSent = useCallback((error: string | null) => {
    if (error)
      errorToast({
        line: `${SIDE_PANE_WORDS.replyNotSent} ${error}`,
        track: "thread-pane: reply not sent",
      });
  }, []);
  const {
    authorOf,
    nameOf,
    openProfile,
    mentionedIn,
    forwardOf,
    react,
    unreact,
    edit,
    remove,
    setPinned,
    remind,
    remindPick,
    report,
    isMember,
    canManage,
    canReply,
    canReact,
    canPost,
    held,
    closedLine,
    isAuditLog,
    between,
    act,
    readerIds,
    closePoll,
    closeCard,
    forward,
    mentions,
    extrasFor,
  } = tools;
  const menu = useMessageMenu({
    channelId,
    threadRootId: rootId,
    viewerId,
    blockState,
    isMember,
    canPost,
    canReply,
    canManage,
    isAuditLog,
    between,
    takesAnswers: act !== null,
    list: null,
    extrasFor,
    startEdit: setTarget,
    setPinned,
    remind,
    remindPick,
    report,
    forward,
    remove: ({ id }) => void settle(id, remove(id, rootOf(id))),
    closePoll: ({ id }) => void settle(id, closePoll(id, rootOf(id))),
    closeCard: ({ id }, kind) =>
      void settle(id, closeCard(id, rootOf(id), kind)),
  });
  const { menuOf } = menu;

  const pane = useRef<HTMLElement | null>(null);
  const list = useRef<HTMLDivElement | null>(null);
  const kit = useMemo<RowKit>(
    () => ({
      viewerId,
      authorOf,
      nameOf,
      openProfile,
      mentionedIn,
      forwardOf,
      flair: tools.flair,
      density: tools.density,
      reactionsOf: (message) =>
        visibleReactions(message.reactions, blockState, viewerId),
      reactionsComing: (message) =>
        reactionChipsComing(message.reactions, blockState, viewerId),
      menuOf,
      canReply: false,
      startReply: () => undefined,
      canReact,
      toggleReaction: reactionToggle(
        viewerId,
        (id, emoji) => settle(id, react(id, emoji, rootOf(id))),
        (id, emoji) => settle(id, unreact(id, emoji, rootOf(id))),
      ),
      retry: (message) =>
        void retry(message.client_message_id).then(({ error }) =>
          notSent(error),
        ),
      discard: (message) => discard(message.client_message_id),
      replay: null,
      openThread: null,
      jumpTo: (messageId) =>
        scrollWithin(
          list.current?.querySelector(
            `[data-message-id="${CSS.escape(messageId)}"]`,
          ),
          { block: "center", container: list.current },
        ),
      flagOf: tools.flagOf,
      act: act
        ? (message, actionType, payload) =>
            void settle(
              message.id,
              act(message.id, actionType, payload, rootOf(message.id)),
            )
        : null,
      readerIds,
      scheduleFindTime: tools.scheduleFindTime,
      openForm: tools.openForm,
    }),
    [
      viewerId,
      authorOf,
      nameOf,
      openProfile,
      mentionedIn,
      forwardOf,
      blockState,
      menuOf,
      canReact,
      react,
      unreact,
      settle,
      rootOf,
      retry,
      discard,
      notSent,
      act,
      readerIds,
      tools.flagOf,
      tools.flair,
      tools.density,
      tools.scheduleFindTime,
      tools.openForm,
    ],
  );

  // A new reply keeps the list at its end while the member is there; the
  // first replies to load put it there.
  const newest = useAtNewest();
  const replyCount = thread.messages.length;
  // The list mounts once the first message is here, which may be after the
  // replies, so its arrival scrolls too.
  const hasRoot = root !== null;
  useLayoutEffect(() => {
    const node = list.current;
    if (node && newest.isThere()) newest.pin(node);
  }, [replyCount, hasRoot, newest]);
  useEffect(() => {
    if (hasRoot && list.current) return newest.watch(list.current);
  }, [hasRoot, newest]);

  // A link to a reply (#7194): once its row is drawn, scroll to it and light
  // it for a moment. Reached or not, the link is let go (`onSought`), and so
  // is one into a thread that didn't load.
  const { jumping, olderFailed, readOlder } = useThreadJump({
    named: seek,
    hasRoot,
    thread,
    rows: blocked.rows,
    failed: Boolean(thread.repliesError) && replyCount === 0,
    onSettled: onSought,
  });
  // Earlier replies takes the keyboard's place with it once the last page is
  // in (#9041): the pane takes it, so Escape and Tab stay the thread's.
  const { hasOlder } = thread;
  const readingOlder = useRef(false);
  useLayoutEffect(() => {
    if (hasOlder || !readingOlder.current) return;
    readingOlder.current = false;
    if (document.activeElement === document.body) {
      pane.current?.focus({ preventScroll: true });
    }
  }, [hasOlder]);
  const { landing } = jumping;
  const litId = landing?.id ?? null;
  useEffect(() => {
    if (!landing) return;
    const box = list.current;
    const node = box?.querySelector(
      `[data-message-id="${CSS.escape(landing.id)}"]`,
    );
    if (!box || !node) return;
    scrollWithin(node, { block: "center", container: box });
    // The reader is where the link put them, not always at the newest.
    newest.placed(box);
  }, [landing, newest]);

  // The line under the first message: the thread's own count while older
  // replies aren't loaded yet, else the replies held. Unsent ones never
  // count, as today's thread reads it.
  const shown = Math.max(
    thread.messages.filter((m) => m._status === "confirmed").length,
    root?.thread?.reply_count ?? 0,
  );
  const following = thread.followState === "following";

  const more: MenuEntry[] = [
    {
      label: following ? SIDE_PANE_WORDS.unfollow : SIDE_PANE_WORDS.follow,
      icon: following ? "unfollow" : "follow",
      onSelect: () =>
        void thread
          .setFollow(following ? "none" : "following")
          .catch((error: unknown) =>
            errorToast({
              line: failureLine(error, SIDE_PANE_WORDS.followFailed),
              track: "thread-pane: follow failed",
            }),
          ),
    },
  ];

  // The pane's one edge: its own in a side pane, `panePad` when it fills (#6769).
  const edgeClass = paneEdgeClass(back ? "fill" : "side");
  let body: ReactNode;
  if (!root && thread.metaError) {
    body = (
      <div
        className={cn(
          "fr:flex fr:flex-1 fr:items-center fr:justify-center",
          edgeClass,
        )}
      >
        <ErrorCard
          title={SIDE_PANE_WORDS.threadFailed}
          error={thread.metaError}
          onRetry={thread.retryLoad}
        />
      </div>
    );
  } else if (!root) {
    body = (
      <Skeleton
        label={SIDE_PANE_WORDS.threadLoading}
        className={cn("fr:flex-1 fr:pt-2", edgeClass)}
      >
        <SkeletonRow lead="person" />
        <SkeletonRow lead="person" width="short" />
      </Skeleton>
    );
  } else {
    body = (
      <div
        ref={list}
        role="list"
        aria-label={SIDE_PANE_WORDS.thread}
        onScroll={(event) => newest.onScroll(event.currentTarget)}
        data-scroll-gutter
        className={cn(
          "fr:min-h-0 fr:flex-1 fr:overflow-y-auto fr:pt-1.5 fr:pb-2",
          edgeClass,
        )}
      >
        <div className="fr:flex fr:flex-col">
          <MessageRow
            message={root}
            startsRun
            endsRun
            tombstone={false}
            kit={kit}
          />
          <ReplyLine count={shown} />
          {thread.hasOlder ? (
            <div className="fr:flex fr:flex-col fr:items-center fr:gap-1 fr:py-1">
              <Button
                label={SIDE_PANE_WORDS.earlierReplies}
                size="small"
                variant="quiet"
                pending={thread.isLoadingOlder}
                onClick={() => {
                  readingOlder.current = true;
                  void readOlder();
                }}
              />
              {olderFailed ? (
                <p className="fr:m-0 fr:text-meta fr:text-bad">
                  {SIDE_PANE_WORDS.earlierFailed}
                </p>
              ) : null}
            </div>
          ) : null}
          {thread.repliesError && rows.length === 0 ? (
            <ErrorCard
              title={SIDE_PANE_WORDS.threadFailed}
              error={thread.repliesError}
              onRetry={thread.retryLoad}
            />
          ) : thread.isLoading && rows.length === 0 ? (
            <Skeleton label={SIDE_PANE_WORDS.threadLoading}>
              <SkeletonRow lead="person" />
            </Skeleton>
          ) : rows.length === 0 && blocked.heldCount === 0 ? (
            <EmptyPlace place="thread" />
          ) : null}
          {blocked.heldCount > 0 ? (
            <p className="fr:m-0 fr:py-2 fr:text-center fr:text-meta fr:text-text-faint">
              {MESSAGE_WORDS.hiddenCount(blocked.heldCount)}
            </p>
          ) : null}
          {rows.map(({ row, startsRun, endsRun }) => (
            <MessageRow
              key={row.message.client_message_id}
              message={row.message}
              startsRun={startsRun}
              endsRun={endsRun}
              tombstone={row.visibility === "tombstone"}
              lit={row.message.id === litId}
              kit={kit}
            />
          ))}
          {between ? null : (
            <TypingRow
              typingUsers={thread.typingUsers}
              blockState={blockState}
              viewerId={viewerId}
              onTypists={null}
            />
          )}
        </div>
      </div>
    );
  }

  return (
    <Pane
      ref={pane}
      width={back ? "fill" : "side"}
      tabIndex={-1}
      aria-label={SIDE_PANE_WORDS.thread}
      className="fr:outline-none"
      // Escape closes the thread, or goes back from it in a narrow window.
      onKeyDown={paneEscape(back?.onBack ?? onClose)}
    >
      <PaneHeader
        compact
        stacked
        // The first message's first line (`threadTitle`), "Thread" without.
        title={
          threadTitle(root, blockState, viewerId) ?? SIDE_PANE_WORDS.thread
        }
        meta={back ? undefined : conversation}
        back={back}
        more={more}
        onClose={back ? undefined : onClose}
      />
      <JumpLine notice={jumping.notice} onDismiss={jumping.dismiss} />
      {body}
      {between ? null : (
        <ScheduledLine channelId={channelId} threadRootId={rootId} />
      )}
      {canReply ? (
        <Composer
          className={cn("fr:pt-2 fr:pb-3.5", edgeClass)}
          placeholder={SIDE_PANE_WORDS.threadPlaceholder}
          draft={draft}
          offline={isOffline}
          onDraftChange={setDraft}
          target={target}
          onCancelTarget={() => setTarget(null)}
          onTyping={thread.emitTyping}
          hold={isOffline ? SIDE_PANE_WORDS.offline : null}
          mentions={mentions}
          draftPicks={draftPicks}
          onDraftPicksChange={setDraftPicks}
          uploadTo={channelId}
          uploadThreadRootId={rootId}
          dropZone={pane}
          onSend={(text, attachments, mentionPicks, rolePicks) => {
            void sendReply(
              text,
              undefined,
              mentionPicks,
              undefined,
              rolePicks,
              attachments,
            ).then(({ error }) => notSent(error));
            // Refused before it becomes a row (signed out): the words, and
            // the people picked in them, stay in the box rather than vanish.
            if (!viewerId) return false;
            setDraft("");
            newest.come();
          }}
          // A GIF reply leaves the draft in place; one that fails stays as a
          // row with Retry, as a typed reply does.
          onSendGif={(gif) => {
            newest.come();
            void thread.sendGif(gif).then(({ error }) => notSent(error));
          }}
          // Rejects on failure, so the composer keeps the edit open.
          onSaveEdit={(messageId, text, mentionPicks, rolePicks) =>
            edit(
              messageId,
              text,
              rootOf(messageId),
              mentionPicks,
              rolePicks,
            ).then(() => {
              if (messageId === rootId && !heldRoot) refreshRoot();
            })
          }
          sendLater={between ? null : sendLater}
        />
      ) : held ? (
        <ComposerHeld
          hold={held}
          className={cn("fr:pt-2 fr:pb-3.5", edgeClass)}
        />
      ) : closedLine ? (
        <ComposerClosed
          line={closedLine}
          className={cn("fr:pt-2 fr:pb-3.5", edgeClass)}
        />
      ) : null}
      {menu.node}
    </Pane>
  );
}

const RULE_CLASS = "fr:h-px fr:flex-1 fr:bg-line";

/** Under the first message: how many replied (R6Thread). */
function ReplyLine({ count }: { count: number }) {
  if (count === 0) return null;
  return (
    <div className="fr:my-3 fr:flex fr:items-center fr:gap-3.5 fr:text-small fr:font-semibold fr:text-text-faint">
      <span className={RULE_CLASS} />
      {MESSAGE_WORDS.replies(count)}
      <span className={RULE_CLASS} />
    </div>
  );
}
