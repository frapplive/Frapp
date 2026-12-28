"use client";

import { useEffect, useRef, useState } from "react";
import {
  suggestionChapterBars,
  suggestionWhen,
  suggestionWho,
} from "@repo/hooks/suggestions-board";
import {
  useSuggestion,
  useSuggestionUpvoters,
} from "@repo/hooks/use-suggestions";
import { formatMessageTime } from "@repo/formatting";
import {
  moreLabel,
  SUGGESTION_WORDS as WORDS,
  type Suggestion,
  type SuggestionCard,
  type SuggestionComment,
} from "@repo/validation";
import { cn } from "../ui/cn";
import { EmojiText } from "@repo/ui/web/emoji";
import { ContextMenu, MoreMenu, type MenuEntry } from "@repo/ui/web/menu";
import { Pane, PaneBody } from "../ui/pane";
import { PaneHeader } from "../ui/pane-header";
import { ProgressBar } from "@repo/ui/web/progress";
import { scrollWithin } from "@repo/ui/web/scroll-within";
import { LinkButton } from "@repo/ui/web/link-button";
import { EmptyLine } from "@repo/ui/web/empty-line";
import { ErrorCard } from "@repo/ui/web/error-card";
import { Skeleton, SkeletonRow, SkeletonWords } from "@repo/ui/web/skeleton";
import { SuggestionComposer } from "./composer";
import { UpvoteButton } from "@repo/ui/web/upvote";
import { StateSymbol, UpvoterFaces, WhoFace } from "./parts";

/**
 * One suggestion, open beside the board (or in its place, in a narrow
 * window): what it asks for, who in your chapter wants it, and what every
 * chapter says about it, with the comment box at its foot. Frapp's team
 * sees each chapter's upvotes instead, and its box answers as Frapp.
 */
export function SuggestionPane({
  opened,
  team,
  back,
  onClose,
  onUpvote,
  cardMenu,
  commentMenu,
}: {
  opened: ReturnType<typeof useSuggestion>;
  team: boolean;
  /** Where the list went, when this has its place. */
  back?: { to: string; onBack: () => void };
  onClose: () => void;
  onUpvote: (card: SuggestionCard) => void;
  cardMenu: (card: SuggestionCard) => readonly MenuEntry[];
  commentMenu: (
    card: SuggestionCard,
    comment: SuggestionComment,
  ) => readonly MenuEntry[];
}) {
  const { read, suggestion, gone } = opened;
  const card = gone ? null : opened.card;
  return (
    <Pane width={back ? "fill" : "side"} aria-label={WORDS.one}>
      <PaneHeader
        title={WORDS.one}
        compact
        back={back}
        more={card ? cardMenu(card) : undefined}
        onClose={back ? undefined : onClose}
      />
      <PaneBody className="fr:gap-4">
        {gone ? (
          <EmptyLine line={WORDS.gone} flush />
        ) : read.isError && !suggestion ? (
          <ErrorCard
            title={WORDS.oneFailed}
            error={read.error}
            retrying={read.isFetching}
            onRetry={() => void read.refetch()}
          />
        ) : card ? (
          <>
            <Ask card={card} suggestion={suggestion} />
            {suggestion?.chapters ? (
              <ChapterUpvotes suggestion={suggestion} />
            ) : team ? null : (
              <Upvotes card={card} onUpvote={onUpvote} />
            )}
            {suggestion ? (
              <Thread suggestion={suggestion} menuFor={commentMenu} />
            ) : (
              <Skeleton label={WORDS.loadingOne}>
                <SkeletonRow />
              </Skeleton>
            )}
          </>
        ) : (
          <Skeleton
            label={WORDS.loadingOne}
            className="fr:flex fr:flex-col fr:gap-3"
          >
            <SkeletonWords width="long" />
            <SkeletonRow />
          </Skeleton>
        )}
      </PaneBody>
      {suggestion && !gone ? (
        <SuggestionComposer
          key={suggestion.id}
          id={suggestion.id}
          asFrapp={team}
        />
      ) : null}
    </Pane>
  );
}

/** What it asks for, whose it is, and the details if there are any. */
function Ask({
  card,
  suggestion,
}: {
  card: SuggestionCard;
  suggestion: Suggestion | null;
}) {
  return (
    <div className="fr:flex fr:flex-col fr:gap-3">
      <h2 className="fr:m-0 fr:text-display-small fr:break-words">
        <EmojiText text={card.title} />
      </h2>
      <div className="fr:flex fr:items-center fr:gap-2.5">
        <WhoFace author={card.author} />
        <p className="fr:m-0 fr:min-w-0 fr:flex-1 fr:text-meta fr:text-text-muted">
          <span className="fr:font-semibold fr:text-text">
            {suggestionWho(card)}
          </span>
          {" · "}
          {suggestionWhen(suggestion ?? card)}
        </p>
        <StateSymbol state={card.state} worded />
      </div>
      {suggestion?.details ? (
        <p className="fr:m-0 fr:text-body fr:break-words fr:whitespace-pre-wrap">
          <EmojiText text={suggestion.details} />
        </p>
      ) : null}
    </div>
  );
}

/** Your upvote, and who else in your chapter gave one. */
function Upvotes({
  card,
  onUpvote,
}: {
  card: SuggestionCard;
  onUpvote: (card: SuggestionCard) => void;
}) {
  const who = useSuggestionUpvoters(card);
  return (
    <div className="fr:flex fr:flex-wrap fr:items-center fr:gap-3">
      <UpvoteButton
        count={card.upvotes}
        yours={card.upvoted}
        onPress={() => onUpvote(card)}
      />
      <UpvoterFaces card={card} />
      {who ? (
        <p className="fr:m-0 fr:min-w-pane-title-floor fr:flex-1 fr:text-small fr:text-text-muted">
          {who}
        </p>
      ) : null}
    </div>
  );
}

/** Every chapter's upvotes, most first: what Frapp's team decides by. */
function ChapterUpvotes({ suggestion }: { suggestion: Suggestion }) {
  const [all, setAll] = useState(false);
  const { bars, more } = suggestionChapterBars(suggestion, all);
  return (
    <section
      aria-label={WORDS.upvotes}
      className="fr:flex fr:flex-col fr:items-start fr:gap-2"
    >
      <p className="fr:m-0 fr:flex fr:gap-2 fr:text-label fr:text-text-muted">
        <span className="fr:font-semibold">{WORDS.upvotes}</span>
        {`${WORDS.people(suggestion.upvotes)} · ${WORDS.chapters(suggestion.chapters?.length ?? 0)}`}
      </p>
      {bars.length > 0 ? (
        <ul className="fr:m-0 fr:flex fr:w-full fr:list-none fr:flex-col fr:gap-2 fr:p-0 fr:text-label">
          {bars.map((chapter, at) => (
            <li
              // Two chapters can share a name.
              key={`${chapter.name}:${at}`}
              className="fr:flex fr:items-center fr:gap-3"
            >
              <span className="fr:min-w-0 fr:flex-1 fr:truncate">
                {chapter.name}
              </span>
              <span className="fr:flex-1">
                <ProgressBar share={chapter.share} tone="others" />
              </span>
              <span className="fr:w-7 fr:shrink-0 fr:text-right fr:font-semibold">
                {chapter.upvotes.toLocaleString("en-US")}
              </span>
            </li>
          ))}
        </ul>
      ) : null}
      {more > 0 ? (
        <LinkButton
          label={WORDS.moreChapters(more)}
          track="More chapters"
          onClick={() => setAll(true)}
        />
      ) : null}
    </section>
  );
}

/** What every chapter says about it, oldest first. */
function Thread({
  suggestion,
  menuFor,
}: {
  suggestion: Suggestion;
  menuFor: (
    card: SuggestionCard,
    comment: SuggestionComment,
  ) => readonly MenuEntry[];
}) {
  const { thread } = suggestion;
  const foot = useRef<HTMLDivElement>(null);
  const count = useRef(thread.length);
  const last = thread.at(-1);
  // One you just sent is brought into view; anyone else's is left where it is.
  useEffect(() => {
    const grew = thread.length > count.current;
    count.current = thread.length;
    if (grew && last?.mine) scrollWithin(foot.current);
  }, [thread.length, last?.mine]);
  if (thread.length === 0) return null;
  return (
    <>
      <hr className="fr:m-0 fr:w-full fr:border-0 fr:border-t fr:border-line" />
      <ul
        aria-label={WORDS.comments(thread.length)}
        className="fr:m-0 fr:flex fr:list-none fr:flex-col fr:gap-4 fr:p-0"
      >
        {thread.map((comment) => (
          <Comment
            key={comment.id}
            comment={comment}
            entries={menuFor(suggestion, comment)}
          />
        ))}
      </ul>
      <div ref={foot} aria-hidden="true" />
    </>
  );
}

function Comment({
  comment,
  entries,
}: {
  comment: SuggestionComment;
  entries: readonly MenuEntry[];
}) {
  const who = suggestionWho(comment);
  const label = moreLabel(who);
  const [menuOpen, setMenuOpen] = useState(false);
  return (
    <ContextMenu entries={entries} label={label}>
      <li className="fr:group fr:flex fr:gap-2.5">
        <WhoFace
          author={comment.author}
          fromTeam={comment.from_team}
          person={comment.person}
          size="medium"
        />
        <div className="fr:min-w-0 fr:flex-1">
          <p className="fr:m-0 fr:flex fr:flex-wrap fr:items-baseline fr:gap-x-2 fr:text-small fr:text-text-muted">
            <span
              className={
                comment.from_team
                  ? "fr:text-label fr:font-semibold fr:text-house-gold"
                  : "fr:text-label fr:font-semibold fr:text-text"
              }
            >
              {who}
            </span>
            <span>{formatMessageTime(comment.created_at)}</span>
          </p>
          <p className="fr:m-0 fr:text-body fr:break-words fr:whitespace-pre-wrap">
            <EmojiText text={comment.body} />
          </p>
        </div>
        <div
          className={cn(
            "fr:shrink-0",
            !menuOpen &&
              "fr:opacity-hidden fr:group-hover:opacity-shown fr:focus-visible-within:opacity-shown fr:pointer-coarse:opacity-shown",
          )}
        >
          <MoreMenu
            label={label}
            entries={entries}
            size="small"
            onOpenChange={setMenuOpen}
          />
        </div>
      </li>
    </ContextMenu>
  );
}
