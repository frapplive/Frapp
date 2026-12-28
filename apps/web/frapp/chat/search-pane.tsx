"use client";

import { Fragment, type ReactNode } from "react";
import { formatDay, formatTimestampFull } from "@repo/formatting";
import { litParts } from "@repo/hooks/lit-words";
import { useConversationSearch } from "@repo/hooks/use-conversation-search";
import type { SearchDatePreset } from "@repo/hooks/chat-search-filters";
import { SIDE_PANE_WORDS } from "@repo/validation";
import { useChatViewerId } from "@/lib/chat/viewer-id";
import { Chip } from "@repo/ui/web/chip";
import { Emoji, EmojiText } from "@repo/ui/web/emoji";
import { cn } from "../ui/cn";
import { DateField } from "@repo/ui/web/date-field";
import { EmptyPlace } from "@repo/ui/web/empty-place";
import { Face } from "@repo/ui/web/face";
import { SearchField } from "@repo/ui/web/field";
import { FOCUS_CLASS } from "@repo/ui/web/focus";
import { HoverWord } from "@repo/ui/web/hover-word";
import { Pane, paneEdgeClass } from "../ui/pane";
import { PaneHeader } from "../ui/pane-header";
import { Picker } from "@repo/ui/web/picker";
import { EmptyLine } from "@repo/ui/web/empty-line";
import { ErrorCard } from "@repo/ui/web/error-card";
import { Skeleton, SkeletonRow } from "@repo/ui/web/skeleton";

/** A message a search found, and the conversation it is in. */
export type SearchHit = { channelId: string; messageId: string };

/**
 * Search inside a conversation (R15Messages): beside it, where Members and
 * a thread open. It starts inside this conversation, and turning the chip
 * off searches every conversation the member can read. Two filters, From
 * and Date; picking a result goes to its message, in its own conversation
 * when that is another one.
 *
 * What it asks for and what the answer says are `useConversationSearch`,
 * which web and the phone share. The match is lit where the words appear as
 * typed: the server sends the message, not a snippet around the match (#1356).
 */
export function SearchPane({
  channelId,
  name,
  direct,
  onOpen,
  onClose,
  back,
}: {
  channelId: string;
  /** The conversation's name: "Brothers", or the person. */
  name: string;
  direct: boolean;
  /** Goes to a result's message. */
  onOpen: (hit: SearchHit) => void;
  onClose: () => void;
  /** In a narrow window, back to the conversation. */
  back?: { to: string; onBack: () => void };
}) {
  const viewerId = useChatViewerId();
  const search = useConversationSearch({ channelId, viewerId });

  // The pane's one edge: its own in a side pane, `panePad` when it fills (#6769).
  const edgeClass = paneEdgeClass(back ? "fill" : "side");
  return (
    <Pane width={back ? "fill" : "side"} aria-label={SIDE_PANE_WORDS.search}>
      <PaneHeader
        compact
        title={SIDE_PANE_WORDS.search}
        back={back}
        onClose={back ? undefined : onClose}
      />
      <div
        className={cn(
          "fr:flex fr:shrink-0 fr:flex-col fr:gap-2.5 fr:pb-3",
          edgeClass,
        )}
      >
        <SearchField
          autoFocus
          value={search.query}
          onChange={search.setQuery}
          placeholder={SIDE_PANE_WORDS.searchPlaceholder}
          // Escape clears what was typed; on the empty field it closes the
          // pane, as it closes a thread.
          onLeave={back ? back.onBack : onClose}
        />
        <div className="fr:flex fr:flex-wrap fr:items-center fr:gap-2 fr:pointer-coarse:gap-y-4.5">
          <Chip
            label={SIDE_PANE_WORDS.searchIn(name, direct)}
            pressed={search.here}
            onPress={search.toggleHere}
          />
          <Picker size="chip" label={SIDE_PANE_WORDS.from} {...search.from} />
          <Picker<SearchDatePreset>
            size="chip"
            label={SIDE_PANE_WORDS.date}
            {...search.date}
          />
        </div>
        {search.days ? (
          <div className="fr:flex fr:flex-wrap fr:items-center fr:gap-2 fr:pointer-coarse:gap-y-4.5">
            <DateField
              size="chip"
              label={SIDE_PANE_WORDS.dateFrom}
              placeholder={SIDE_PANE_WORDS.dateFrom}
              value={search.days.from}
              onChange={search.days.setFrom}
            />
            <DateField
              size="chip"
              label={SIDE_PANE_WORDS.dateTo}
              placeholder={SIDE_PANE_WORDS.dateTo}
              value={search.days.to}
              onChange={search.days.setTo}
            />
          </div>
        ) : null}
      </div>
      {/* The count, said to a screen reader. Always here, and only its words
          change, because a region added with its words isn't announced. */}
      <p role="status" aria-live="polite" className="fr:sr-only">
        {search.counted}
      </p>
      <div
        data-scroll-gutter
        className={cn(
          "fr:min-h-0 fr:flex-1 fr:overflow-y-auto fr:pb-4",
          edgeClass,
        )}
      >
        {search.shows === "hint" ? (
          <EmptyLine line={search.line} />
        ) : search.shows === "none" ? (
          <EmptyPlace place="search" line={search.line} />
        ) : search.shows === "searching" ? (
          <Skeleton label={SIDE_PANE_WORDS.searching}>
            <SkeletonRow lead="person" />
            <SkeletonRow lead="person" width="long" />
            <SkeletonRow lead="person" width="short" />
          </Skeleton>
        ) : search.shows === "failed" ? (
          <ErrorCard
            title={SIDE_PANE_WORDS.searchFailed}
            error={search.error}
            onRetry={search.retry}
          />
        ) : (
          <>
            <p
              aria-hidden={search.timedOut ? undefined : true}
              className="fr:m-0 fr:pb-2 fr:text-meta fr:text-text-muted"
            >
              {search.line}
            </p>
            <ul className="fr:m-0 fr:flex fr:list-none fr:flex-col fr:p-0">
              {search.hits.map((hit) => (
                <li key={hit.id}>
                  <button
                    type="button"
                    onClick={() =>
                      onOpen({
                        channelId: hit.channelId,
                        messageId: hit.id,
                      })
                    }
                    className={cn(
                      "fr:flex fr:w-full fr:cursor-pointer fr:items-start fr:gap-3 fr:rounded-control fr:border-0 fr:bg-transparent fr:px-2 fr:py-2 fr:text-left fr:text-text fr:hover:bg-fill-hover",
                      FOCUS_CLASS,
                    )}
                  >
                    <span className="fr:mt-0.5">
                      <Face
                        name={hit.author}
                        src={hit.avatar}
                        tint={hit.tint}
                        size="medium"
                      />
                    </span>
                    <span className="fr:min-w-0 fr:flex-1">
                      <span className="fr:flex fr:items-baseline fr:gap-2">
                        <span className="fr:min-w-0 fr:flex-1 fr:truncate fr:text-label fr:font-semibold">
                          <EmojiText text={hit.author} />
                        </span>
                        <HoverWord
                          word={formatTimestampFull(hit.createdAt) ?? undefined}
                          verbatim
                        >
                          <time
                            dateTime={hit.createdAt}
                            className="fr:shrink-0 fr:text-small fr:text-text-faint"
                          >
                            {formatDay(hit.createdAt)}
                          </time>
                        </HoverWord>
                      </span>
                      {hit.place ? (
                        <span className="fr:block fr:truncate fr:text-small fr:text-text-faint">
                          <EmojiText text={hit.place} />
                        </span>
                      ) : null}
                      <span className="fr:line-clamp-3 fr:text-label fr:break-words fr:text-text-muted">
                        {lit(hit.text, search.words)}
                      </span>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          </>
        )}
      </div>
    </Pane>
  );
}

const MARK_TIGHT_CLASS =
  "fr:rounded-mark fr:bg-accent-subtle-bg fr:text-accent-text";
const MARK_CLASS = `${MARK_TIGHT_CLASS} fr:px-0.5`;

/**
 * A text with each place a searched word appears lit (`litParts`), each
 * emoji in it drawn as Noto's.
 */
export function lit(
  text: string,
  words: readonly string[],
  /** Inside a name: the lit letters keep their place in the word. */
  tight = false,
): ReactNode {
  if (words.length === 0) return <EmojiText text={text} />;
  const markClass = tight ? MARK_TIGHT_CLASS : MARK_CLASS;
  const drawn = (key: number, isLit: boolean, node: ReactNode) =>
    isLit ? (
      <mark key={key} className={markClass}>
        {node}
      </mark>
    ) : (
      <Fragment key={key}>{node}</Fragment>
    );
  return litParts(text, words).map((part, index) =>
    part.kind === "emoji" ? (
      drawn(index, part.lit, <Emoji emoji={part.emoji} />)
    ) : (
      <Fragment key={index}>
        {part.runs.map((run, at) => drawn(at, run.lit, run.text))}
      </Fragment>
    ),
  );
}
