"use client";

import { matchWords } from "@repo/hooks/lit-words";
import {
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
} from "react";
import {
  memberTitle,
  NEW_MESSAGE_TITLE,
  type DmSearchMember,
} from "@repo/hooks";
import type { OutsidePersonRow } from "@repo/hooks/other-chapters-view";
import { useNewMessage } from "@repo/hooks/use-new-message";
import {
  BETWEEN_WORDS,
  CHANNEL_VIEW_WORDS,
  COMPOSER_WORDS,
  NEW_MESSAGE_WORDS,
} from "@repo/validation";
import type { ChatChannel } from "@/lib/chat/chat-channel";
import { useChatViewerId } from "@/lib/chat/viewer-id";
import { useNetwork } from "@/lib/providers/network-provider";
import { Chip } from "@repo/ui/web/chip";
import { ToField } from "@repo/ui/web/to-field";
import { cn } from "../ui/cn";
import { EmojiText } from "@repo/ui/web/emoji";
import { Face } from "@repo/ui/web/face";
import { Pane, paneEdgeClass } from "../ui/pane";
import { usePaneFrame } from "../ui/pane-frame";
import { PaneHeader } from "../ui/pane-header";
import { scrollWithin } from "@repo/ui/web/scroll-within";
import { LinkButton } from "@repo/ui/web/link-button";
import { EmptyLine } from "@repo/ui/web/empty-line";
import { Skeleton, SkeletonRow } from "@repo/ui/web/skeleton";
import { errorToast, tellAs } from "@repo/ui/web/toast";
import { Composer } from "./composer";
import { OtherChaptersRow, OutsideFailed } from "./other-chapters";
import { LitWords } from "@repo/ui/web/lit";

const OPTION_CLASSES = {
  rest: "fr:bg-transparent",
  active: "fr:bg-fill-active",
} as const;

const SECTION_CLASS =
  "fr:m-0 fr:px-2.5 fr:pt-3 fr:pb-1 fr:text-label fr:font-semibold fr:text-text-muted";

type Option =
  | { kind: "conversation"; id: string; channel: ChatChannel }
  | { kind: "person"; id: string; member: DmSearchMember }
  | { kind: "outside"; id: string; row: OutsidePersonRow };

/**
 * A new message (R15Messages, "A new message"), in the conversation's place
 * beside Messages' list: who it is to, then the message. One name starts a
 * direct conversation and several start a group. A name finds the
 * conversation you already have first, and a message to exactly the people of
 * one goes into it, never into a second conversation with the same people.
 * People at other chapters are found by name too, or from the row that opens
 * the other chapters.
 *
 * Who is offered, what a name finds, starting the conversation and the draft
 * a close keeps are `useNewMessage`'s, shared with the phone's screen.
 */
export function NewMessagePane({
  conversations,
  previewOf,
  onOpen,
  onOpenRequest,
  onOtherChapters,
  onClose,
  back,
}: {
  /** The member's direct conversations as Messages lists them, hidden ones left out. */
  conversations: readonly ChatChannel[];
  /** A conversation's last line, as its row in Messages says it. */
  previewOf: (channel: ChatChannel) => string;
  /** Opens a conversation in this pane's place. */
  onOpen: (channelId: string) => void;
  /** Opens a request already waiting, or the one just sent, in its place. */
  onOpenRequest: (requestId: string) => void;
  /** Opens the other chapters there are to write to. */
  onOtherChapters: () => void;
  onClose: () => void;
  /** In a narrow window, back to Messages' list. */
  back?: { to: string; onBack: () => void };
}) {
  const { isOffline } = useNetwork();
  const frame = usePaneFrame();
  const form = useNewMessage({
    conversations,
    // The one known from the last visit until the live read answers.
    draftOwner: useChatViewerId(),
    openConversation: onOpen,
    openRequest: onOpenRequest,
    tell: tellAs("new-message-pane: already asked"),
    failed: (line) =>
      errorToast({ line, track: "new-message-pane: error copy" }),
  });
  const { chips, query, setQuery, searching, note, nameOf } = form;
  const [active, setActive] = useState(0);
  const input = useRef<HTMLInputElement | null>(null);
  const listId = useId();
  const options = useMemo<Option[]>(
    () => [
      ...form.conversations.map((channel): Option => ({
        kind: "conversation",
        id: `${listId}-c-${channel.id}`,
        channel,
      })),
      ...form.people.map((member): Option => ({
        kind: "person",
        id: `${listId}-p-${member.user_id}`,
        member,
      })),
      ...form.outsidePeople.map((row): Option => ({
        kind: "outside",
        id: `${listId}-o-${row.key}`,
        row,
      })),
    ],
    [form.conversations, form.people, form.outsidePeople, listId],
  );
  const at = Math.min(active, Math.max(options.length - 1, 0));
  const words = useMemo(() => matchWords(query), [query]);

  const choose = (option: Option | undefined) => {
    if (!option) return;
    if (option.kind === "conversation") {
      onOpen(option.channel.id);
      return;
    }
    if (option.kind === "outside") form.pickOutside(option.row.person);
    else form.pick(option.member.user_id);
    setActive(0);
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
    } else if (event.key === "Escape") {
      event.preventDefault();
      // The first Escape belongs to the name being typed.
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

  const headings = {
    conversation: NEW_MESSAGE_WORDS.haveAlready,
    person: NEW_MESSAGE_WORDS.people,
    outside: form.outsideTitle,
  } as const;
  let lastKind: Option["kind"] | null = null;
  const drawnOf = (option: Option) => {
    switch (option.kind) {
      case "conversation": {
        const face = form.faceOf(option.channel);
        return {
          title: form.titleOf(option.channel),
          face,
          line: previewOf(option.channel),
          // Their line is the last message, so only the mark says where they
          // are from.
          from: face?.chapter?.name,
        };
      }
      case "person": {
        const { user_id: userId } = option.member;
        return {
          title: nameOf(userId),
          face: {
            src: form.avatarFor(userId),
            tint: form.avatarTintFor(userId),
          },
          // Their title, as R15Messages draws "Events Chair"; the name alone
          // when they have none.
          line: memberTitle(option.member),
          from: undefined,
        };
      }
      case "outside": {
        const { person, line } = option.row;
        return {
          title: person.name,
          face: form.outsideFace(person),
          line,
          from: undefined,
        };
      }
    }
  };

  // A pane that fills: its edge is `panePad`, the header's too (#6769).
  const edgeClass = paneEdgeClass("fill");
  return (
    <Pane aria-label={NEW_MESSAGE_TITLE}>
      <PaneHeader
        compact
        title={NEW_MESSAGE_TITLE}
        back={back}
        // Over another page its pane has an X of its own.
        onClose={back || frame?.onClose || frame?.back ? undefined : onClose}
      />
      <div className={cn("fr:shrink-0", edgeClass)}>
        <ToField
          label={NEW_MESSAGE_WORDS.to}
          inputLabel={NEW_MESSAGE_WORDS.to}
          inputRef={input}
          chips={chips.map(({ key, name, face, remove }) => (
            <Chip
              label={name}
              key={key}
              lead={<Face name={name} {...face} size="small" />}
              onRemove={() => {
                remove();
                input.current?.focus();
              }}
              removeLabel={NEW_MESSAGE_WORDS.remove(name)}
            />
          ))}
          onBackspaceEmpty={form.removeLast}
          closed={form.alone}
          role="combobox"
          aria-expanded={options.length > 0}
          aria-controls={listId}
          aria-autocomplete="list"
          aria-activedescendant={searching ? activeId : undefined}
          autoComplete="off"
          spellCheck={false}
          autoFocus
          value={query}
          placeholder={
            form.toSomeone ? undefined : NEW_MESSAGE_WORDS.toPlaceholder
          }
          onChange={(event) => {
            setQuery(event.target.value);
            setActive(0);
          }}
          onKeyDown={onKeyDown}
        />
      </div>
      <p role="status" aria-live="polite" className="fr:sr-only">
        {form.heard}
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
          {form.chaptersRow ? (
            <OtherChaptersRow row={form.chaptersRow} onOpen={onOtherChapters} />
          ) : null}
          <div
            id={listId}
            role="listbox"
            aria-label={NEW_MESSAGE_TITLE}
            className="fr:flex fr:flex-col"
          >
            {options.map((option, index) => {
              const heading =
                option.kind !== lastKind ? headings[option.kind] : null;
              lastKind = option.kind;
              const isActive = searching && index === at;
              // Named here: the token lint reads a word inside `cn` as a class.
              const look = isActive ? "active" : "rest";
              const { title, face, line, from } = drawnOf(option);
              // A second line takes the taller row.
              const twoLines = line !== null;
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
                    <Face name={title} {...face} size="medium" />
                    <span className="fr:min-w-0 fr:flex-1">
                      <span className="fr:block fr:truncate fr:text-label">
                        {option.kind === "conversation" ? (
                          <EmojiText text={title} />
                        ) : (
                          <LitWords text={title} words={words} tight />
                        )}
                      </span>
                      {from ? <span className="fr:sr-only">{from}</span> : null}
                      {line === null ? null : (
                        <span className="fr:block fr:truncate fr:text-meta fr:text-text-muted">
                          <EmojiText text={line} />
                        </span>
                      )}
                    </span>
                  </button>
                </div>
              );
            })}
          </div>
          {form.loading ? (
            <Skeleton label={NEW_MESSAGE_WORDS.loading} className="fr:pt-3">
              <SkeletonRow lead="person" />
              <SkeletonRow lead="person" width="long" />
              <SkeletonRow lead="person" width="short" />
            </Skeleton>
          ) : note ? (
            <div className="fr:px-2.5">
              <EmptyLine
                line={note.line}
                action={
                  note.retry ? (
                    <LinkButton
                      label={CHANNEL_VIEW_WORDS.tryAgain}
                      onClick={note.retry}
                    />
                  ) : undefined
                }
                flush
              />
            </div>
          ) : form.full ? (
            <div className="fr:px-2.5">
              <EmptyLine line={form.full} flush />
            </div>
          ) : form.noMatch ? (
            <div className="fr:px-2.5">
              <EmptyLine line={form.noMatch} flush />
            </div>
          ) : null}
          {form.outsideFailed ? (
            <div className="fr:px-2.5 fr:pt-3">
              <OutsideFailed {...form.outsideFailed} />
            </div>
          ) : null}
        </div>
      </div>
      <div aria-live="polite" className={cn("fr:shrink-0", edgeClass)}>
        {form.asRequest ? (
          <p className="fr:m-0 fr:text-meta fr:text-text-muted">
            {BETWEEN_WORDS.goesAsRequest}
          </p>
        ) : null}
      </div>
      <Composer
        // No conversation yet to answer in (#7370).
        askElsewhere="new"
        placeholder={
          form.toSomeone
            ? COMPOSER_WORDS.personPlaceholder(form.toNames)
            : NEW_MESSAGE_WORDS.placeholder
        }
        draft={form.text}
        onDraftChange={form.setText}
        target={null}
        onCancelTarget={() => undefined}
        onTyping={() => undefined}
        onSend={(body) => {
          form.send(body);
          // `false`: the words stay in the box until the conversation has them.
          return false;
        }}
        onSaveEdit={() => Promise.resolve()}
        hold={isOffline ? NEW_MESSAGE_WORDS.offline : null}
        needs={form.needs}
        takesFocus={form.wordsNext}
        busy={form.starting}
        // One left edge with the title and the field above (R15Messages).
        className={cn("fr:pt-3.5 fr:pb-4", edgeClass)}
      />
    </Pane>
  );
}
