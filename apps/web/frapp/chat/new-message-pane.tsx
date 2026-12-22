"use client";

import {
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
} from "react";
import {
  dmChannelIdOf,
  memberLabel,
  memberTitle,
  messageableMembers,
  newMessagePeopleNote,
  otherMemberId,
  searchNewMessage,
  useActiveChapterId,
  useBlockedUserIds,
  useChapterRoster,
  useCreateGroupDm,
  useGetOrCreateDm,
  useMemberDisplayNames,
  useViewerUserId,
  dmSearchNoMatches,
  NEW_MESSAGE_TITLE,
  newGroupFailedBody,
  type DmSearchMember,
  conversationTitle,
} from "@repo/hooks";
import { errorCopy } from "@repo/hooks/error-copy";
import {
  CHANNEL_VIEW_WORDS,
  COMPOSER_WORDS,
  NEW_MESSAGE_WORDS,
} from "@repo/validation";
import type { ChatChannel } from "@/lib/chat/chat-channel";
import { useChatViewerId } from "@/lib/chat/viewer-id";
import { useNetwork } from "@/lib/providers/network-provider";
import { Chip } from "../ui/chip";
import { cn } from "../ui/cn";
import { EmojiText } from "../ui/emoji";
import {
  FILLED_FIELD_CLASS,
  FILLED_FOCUS_WITHIN_CLASS,
  FILLED_HOVER_WITHIN_CLASS,
} from "../ui/filled-field";
import { Face } from "../ui/face";
import { Pane, paneEdgeClass } from "../ui/pane";
import { PaneHeader } from "../ui/pane-header";
import { scrollWithin } from "../ui/scroll-within";
import { LinkButton } from "../ui/section-header";
import { EmptyLine, Skeleton, SkeletonRow } from "../ui/states";
import { useLastFailure } from "@repo/hooks/toast-store";
import { toastStore } from "../ui/toast";
import { Composer } from "./composer";
import {
  keepNewMessageDraft,
  readNewMessageDraft,
  stageFirstMessage,
} from "@repo/chat-core/first-message";
import { lit, matchWords } from "./search-pane";

/** How many conversations sit over the people: they come first, not instead. */
const CONVERSATIONS_SHOWN = 3;

const OPTION_CLASSES = {
  rest: "fr:bg-transparent",
  active: "fr:bg-fill-active",
} as const;

const SECTION_CLASS =
  "fr:m-0 fr:px-2.5 fr:pt-3 fr:pb-1 fr:text-label fr:font-semibold fr:text-text-muted";

type Option =
  | { kind: "conversation"; id: string; channel: ChatChannel }
  | { kind: "person"; id: string; member: DmSearchMember };

/**
 * A new message (R15Messages, "A new message"), in the conversation's place
 * beside Messages' list: who it is to, then the message. One name starts a
 * direct conversation and several start a group, up to ten people. A name
 * finds the conversation you already have first, and a message to exactly
 * the people of one goes into it, never into a second conversation with the
 * same people.
 *
 * Who is offered, and what a name finds, are the shared rules
 * (`messageableMembers`, `searchNewMessage` in `@repo/hooks/dm-search`):
 * never yourself, the system or a member you blocked, and nobody until the
 * block list has been read, which the list says in words.
 *
 * Send makes the conversation and opens it; the words go with it and are
 * sent there, through the outbox every send goes through
 * (`stageFirstMessage`). Until the conversation has queued them the box keeps
 * them, dimmed while it starts, and they stay the kept draft. Closing keeps
 * the people and the words for the pencil to bring back (principle 21), and
 * a start that answers after the pane closed sends nothing.
 */
export function NewMessagePane({
  conversations,
  previewOf,
  onOpen,
  onClose,
  back,
}: {
  /** The member's direct conversations as Messages lists them, hidden ones left out. */
  conversations: readonly ChatChannel[];
  /** A conversation's last line, as its row in Messages says it. */
  previewOf: (channel: ChatChannel) => string;
  /** Opens a conversation in this pane's place. */
  onOpen: (channelId: string) => void;
  onClose: () => void;
  /** In a narrow window, back to Messages' list. */
  back?: { to: string; onBack: () => void };
}) {
  const viewerId = useViewerUserId();
  const chapterId = useActiveChapterId();
  const roster = useChapterRoster();
  const blockList = useBlockedUserIds();
  const { byId, avatarFor, avatarTintFor } = useMemberDisplayNames();
  const { isOffline } = useNetwork();
  const startDm = useGetOrCreateDm({ awaitRefetch: false }).mutateAsync;
  const startGroup = useCreateGroupDm().mutateAsync;

  // Opens on what was left the last time (`@repo/chat-core/first-message`), kept under
  // the id the pencil reads it by: the one known from the last visit until
  // the live read answers.
  const draftOwner = useChatViewerId();
  const [kept] = useState(() => readNewMessageDraft(draftOwner, chapterId));
  const [picked, setPicked] = useState<readonly string[]>(kept.to);
  const [text, setText] = useState(kept.text);
  // Who is signed in became known after the pane opened: what they kept
  // comes back, unless something has been written here since.
  const [keptFor, setKeptFor] = useState(draftOwner);
  if (keptFor !== draftOwner) {
    setKeptFor(draftOwner);
    const theirs = readNewMessageDraft(draftOwner, chapterId);
    if (picked.length === 0 && text === "") {
      setPicked(theirs.to);
      setText(theirs.text);
    }
  }
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const [starting, setStarting] = useState(false);
  const input = useRef<HTMLInputElement | null>(null);
  const listId = useId();
  // Whether the pane is still open when a start it sent answers.
  const open = useRef(true);
  useEffect(() => {
    open.current = true;
    return () => {
      open.current = false;
    };
  }, []);

  useEffect(() => {
    keepNewMessageDraft(draftOwner, chapterId, { to: picked, text });
  }, [draftOwner, chapterId, picked, text]);

  const blockListReady = blockList.status === "ready";
  const people = useMemo(
    () =>
      messageableMembers({
        roster: (roster.data ?? []) as DmSearchMember[],
        viewerId,
        blockedIds: blockList.ids,
        blockListReady,
      }),
    [roster.data, viewerId, blockList.ids, blockListReady],
  );
  // Someone kept from last time who can't be messaged anymore (blocked
  // since, or gone from the chapter) leaves the field once that is known.
  if (
    roster.data !== undefined &&
    blockListReady &&
    viewerId !== null &&
    picked.some((id) => !people.some((member) => member.user_id === id))
  ) {
    setPicked(
      picked.filter((id) => people.some((member) => member.user_id === id)),
    );
  }
  const result = useMemo(
    () =>
      searchNewMessage({
        query,
        pickedIds: picked,
        conversations,
        titleOf: (channel) => conversationTitle(channel, viewerId, byId),
        people,
        names: byId,
        viewerId,
      }),
    [query, picked, conversations, people, byId, viewerId],
  );
  const options = useMemo<Option[]>(
    () => [
      ...result.conversations
        .slice(0, CONVERSATIONS_SHOWN)
        .map((channel): Option => ({
          kind: "conversation",
          id: `${listId}-c-${channel.id}`,
          channel,
        })),
      ...result.people.map((member): Option => ({
        kind: "person",
        id: `${listId}-p-${member.user_id}`,
        member,
      })),
    ],
    [result, listId],
  );
  const at = Math.min(active, Math.max(options.length - 1, 0));
  const searching = query.trim().length > 0;
  const words = useMemo(() => matchWords(query), [query]);
  const nameOf = (userId: string) => memberLabel(byId[userId], userId);

  // Why nobody is listed, so an empty list never reads as "nobody matches".
  const {
    ready: peopleReady,
    loading,
    note,
  } = newMessagePeopleNote({ viewerId, roster, blockList });

  const choose = (option: Option | undefined) => {
    if (!option) return;
    if (option.kind === "conversation") {
      onOpen(option.channel.id);
      return;
    }
    setPicked((now) =>
      now.includes(option.member.user_id)
        ? now
        : [...now, option.member.user_id],
    );
    setQuery("");
    setActive(0);
    input.current?.focus();
  };
  const remove = (userId: string) => {
    setPicked((now) => now.filter((id) => id !== userId));
    input.current?.focus();
  };

  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.nativeEvent.isComposing) return;
    if (event.key === "ArrowDown" && options.length > 0) {
      event.preventDefault();
      setActive((at + 1) % options.length);
    } else if (event.key === "ArrowUp" && options.length > 0) {
      event.preventDefault();
      setActive((at - 1 + options.length) % options.length);
    } else if (event.key === "Enter" && searching) {
      event.preventDefault();
      choose(options[at]);
    } else if (event.key === "Backspace" && query === "" && picked.length > 0) {
      event.preventDefault();
      setPicked(picked.slice(0, -1));
    } else if (event.key === "Escape") {
      event.preventDefault();
      // The first Escape belongs to the name being typed (P7.3).
      if (query) setQuery("");
      else (back?.onBack ?? onClose)();
    }
  };

  // The row the arrows are on stays in view.
  const activeId = options[at]?.id;
  useEffect(() => {
    if (!activeId) return;
    scrollWithin(document.getElementById(activeId));
  }, [activeId]);

  // Why the last try didn't start one, until it is tried again.
  const sayNotStarted = useLastFailure(
    toastStore,
    "new-message-pane: error copy",
  );
  // The words stay in the box, dimmed, until the conversation has them:
  // nothing typed is ever cleared on a promise (`false` tells the composer).
  const send = (words: string): false => {
    if (starting || picked.length === 0) return false;
    setStarting(true);
    sayNotStarted(null);
    void (async () => {
      try {
        const existing = result.exact?.id ?? null;
        const made =
          existing ??
          dmChannelIdOf(
            picked.length === 1
              ? await startDm({ member_id: picked[0]! })
              : await startGroup({ member_ids: [...picked] }),
          );
        if (!made) throw new Error("No conversation came back");
        // Closed, or left for another conversation, while it was starting:
        // nothing is sent and nobody is moved. The draft is still kept.
        if (!open.current) return;
        stageFirstMessage(made, words, () =>
          keepNewMessageDraft(draftOwner, chapterId, { to: [], text: "" }),
        );
        onOpen(made);
      } catch (error) {
        if (!open.current) return;
        // The words are still in the box: nothing was sent.
        setStarting(false);
        sayNotStarted(
          picked.length === 1
            ? errorCopy(error, NEW_MESSAGE_WORDS.startFailed)
            : newGroupFailedBody(error, NEW_MESSAGE_WORDS.startFailed),
        );
      }
    })();
    return false;
  };

  const toNames =
    picked.length === 1
      ? nameOf(picked[0]!)
      : conversationTitle(
          { name: "", type: "GROUP_DM", member_ids: [...picked] },
          viewerId,
          byId,
        );
  let lastKind: Option["kind"] | null = null;

  // A pane that fills: its edge is `panePad`, the header's too (#6769).
  const edgeClass = paneEdgeClass("fill");
  return (
    <Pane aria-label={NEW_MESSAGE_TITLE}>
      <PaneHeader
        compact
        title={NEW_MESSAGE_TITLE}
        back={back}
        onClose={back ? undefined : onClose}
      />
      <div className={cn("fr:shrink-0", edgeClass)}>
        {/* A press anywhere in the field is a press in its box. Under a
            finger each chip's X reaches 9 above and below its chip and 8
            past its edge (`REACH_CLASS`), so the gaps open to keep two
            reaches, or a reach and the field, from overlapping (#6940). */}
        <div
          onClick={() => input.current?.focus()}
          className={cn(
            "fr:flex fr:min-h-control-large fr:cursor-text fr:flex-wrap fr:items-center fr:gap-1.5 fr:pointer-coarse:gap-x-2 fr:pointer-coarse:gap-y-4.5 fr:px-3 fr:py-1.5",
            FILLED_FIELD_CLASS,
            FILLED_HOVER_WITHIN_CLASS,
            FILLED_FOCUS_WITHIN_CLASS,
          )}
        >
          <span
            aria-hidden="true"
            className="fr:pr-1 fr:text-label fr:text-text-muted"
          >
            {NEW_MESSAGE_WORDS.to}
          </span>
          {picked.map((userId) => (
            <Chip
              key={userId}
              lead={
                <Face
                  name={nameOf(userId)}
                  src={avatarFor(userId)}
                  tint={avatarTintFor(userId)}
                  size="small"
                  className="fr:-ml-1.5"
                />
              }
              onRemove={() => remove(userId)}
              removeLabel={NEW_MESSAGE_WORDS.remove(nameOf(userId))}
            >
              <EmojiText text={nameOf(userId)} />
            </Chip>
          ))}
          <input
            ref={input}
            type="text"
            role="combobox"
            aria-label={NEW_MESSAGE_WORDS.to}
            aria-expanded={options.length > 0}
            aria-controls={listId}
            aria-autocomplete="list"
            aria-activedescendant={searching ? activeId : undefined}
            autoComplete="off"
            spellCheck={false}
            autoFocus
            value={query}
            placeholder={
              picked.length === 0 ? NEW_MESSAGE_WORDS.toPlaceholder : undefined
            }
            onChange={(event) => {
              setQuery(event.target.value);
              setActive(0);
            }}
            onKeyDown={onKeyDown}
            className="fr:h-chip fr:min-w-16 fr:flex-1 fr:border-0 fr:bg-transparent fr:p-0 fr:font-sans fr:text-body fr:text-text fr:outline-none fr:placeholder:text-text-faint"
          />
        </div>
      </div>
      <p role="status" aria-live="polite" className="fr:sr-only">
        {searching && peopleReady
          ? options.length === 0
            ? dmSearchNoMatches(query)
            : NEW_MESSAGE_WORDS.resultCount(options.length)
          : ""}
      </p>
      {/* A block that scrolls around a list that doesn't. */}
      <div
        className={cn(
          "fr:min-h-0 fr:flex-1 fr:overflow-y-auto fr:pb-2",
          edgeClass,
        )}
      >
        {/* Rows and lines draw their text 10 in (`px-2.5`) so a row's hover
            bleeds past the edge and its words start on it (#6769). */}
        <div className="fr:-mx-2.5">
          <div
            id={listId}
            role="listbox"
            aria-label={NEW_MESSAGE_TITLE}
            className="fr:flex fr:flex-col"
          >
            {options.map((option, index) => {
              const heading =
                option.kind !== lastKind
                  ? option.kind === "conversation"
                    ? NEW_MESSAGE_WORDS.haveAlready
                    : NEW_MESSAGE_WORDS.people
                  : null;
              lastKind = option.kind;
              const isActive = searching && index === at;
              // Named here: the token lint reads a word inside `cn` as a class.
              const look = isActive ? "active" : "rest";
              const other =
                option.kind === "person"
                  ? option.member.user_id
                  : option.channel.type === "DM"
                    ? otherMemberId(option.channel, viewerId)
                    : null;
              const title =
                option.kind === "person"
                  ? nameOf(option.member.user_id)
                  : conversationTitle(option.channel, viewerId, byId);
              // A person's title under their name, as R15Messages draws
              // "Events Chair"; the name alone when they have none.
              const role =
                option.kind === "person" ? memberTitle(option.member) : null;
              // A second line, a last message or a title, takes the taller row.
              const twoLines = option.kind === "conversation" || role !== null;
              return (
                <div
                  key={option.id}
                  role="group"
                  aria-label={heading ?? undefined}
                >
                  {heading ? (
                    <p aria-hidden="true" className={SECTION_CLASS}>
                      {heading}
                    </p>
                  ) : null}
                  <button
                    type="button"
                    role="option"
                    id={option.id}
                    aria-selected={isActive}
                    tabIndex={-1}
                    onClick={() => choose(option)}
                    className={cn(
                      "fr:flex fr:w-full fr:cursor-pointer fr:items-center fr:gap-3 fr:rounded-control fr:border-0 fr:px-2.5 fr:text-left fr:text-text fr:hover:bg-fill-hover",
                      twoLines ? "fr:min-h-row" : "fr:min-h-row-compact",
                      OPTION_CLASSES[look],
                    )}
                  >
                    <Face
                      name={title}
                      src={other ? avatarFor(other) : null}
                      tint={other ? avatarTintFor(other) : null}
                      size="medium"
                    />
                    <span className="fr:min-w-0 fr:flex-1">
                      <span className="fr:block fr:truncate fr:text-label">
                        {option.kind === "person" ? (
                          lit(title, words, true)
                        ) : (
                          <EmojiText text={title} />
                        )}
                      </span>
                      {option.kind === "conversation" ? (
                        <span className="fr:block fr:truncate fr:text-meta fr:text-text-muted">
                          <EmojiText text={previewOf(option.channel)} />
                        </span>
                      ) : role ? (
                        <span className="fr:block fr:truncate fr:text-meta fr:text-text-muted">
                          <EmojiText text={role} />
                        </span>
                      ) : null}
                    </span>
                  </button>
                </div>
              );
            })}
          </div>
          {loading ? (
            <Skeleton label={NEW_MESSAGE_WORDS.loading} className="fr:pt-3">
              <SkeletonRow lead="person" />
              <SkeletonRow lead="person" width="long" />
              <SkeletonRow lead="person" width="short" />
            </Skeleton>
          ) : note ? (
            <EmptyLine
              className="fr:px-2.5"
              action={
                note.retry ? (
                  <LinkButton onClick={note.retry}>
                    {CHANNEL_VIEW_WORDS.tryAgain}
                  </LinkButton>
                ) : undefined
              }
            >
              {note.line}
            </EmptyLine>
          ) : result.full ? (
            <EmptyLine className="fr:px-2.5">
              {NEW_MESSAGE_WORDS.full}
            </EmptyLine>
          ) : searching && options.length === 0 ? (
            <EmptyLine className="fr:px-2.5">
              {dmSearchNoMatches(query)}
            </EmptyLine>
          ) : null}
        </div>
      </div>
      <Composer
        // No conversation yet to answer in (#7370).
        askElsewhere="new"
        placeholder={
          picked.length > 0
            ? COMPOSER_WORDS.personPlaceholder(toNames)
            : NEW_MESSAGE_WORDS.placeholder
        }
        draft={text}
        onDraftChange={setText}
        target={null}
        onCancelTarget={() => undefined}
        onTyping={() => undefined}
        onSend={send}
        onSaveEdit={() => Promise.resolve()}
        hold={isOffline ? NEW_MESSAGE_WORDS.offline : null}
        needs={picked.length === 0 ? NEW_MESSAGE_WORDS.needsSomeone : null}
        takesFocus={false}
        busy={starting}
        // One left edge with the title and the field above (R15Messages).
        className={cn("fr:pt-3.5 fr:pb-4", edgeClass)}
      />
    </Pane>
  );
}
