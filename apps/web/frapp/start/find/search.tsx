"use client";

import { type KeyboardEvent, useId, useRef, useState } from "react";
import type {
  FindFlow,
  FindResults,
  FoundChapter,
} from "@repo/hooks/use-find-flow";
import { START_WORDS } from "@repo/validation";
import { cn } from "../../ui/cn";
import { SearchField } from "../../ui/field";
import { scrollWithin } from "../../ui/scroll-within";
import { Skeleton, SkeletonRow } from "../../ui/states";
import { S } from "../../ui/symbol";
import { useAround, WithResults } from "../stage";
import { Card, CardRow, LinkWords, Opens, RowWords } from "./cards";

/**
 * One search over every chapter Frapp knows, with what it found. The cursor
 * stays in it: Up and Down light a line, and Enter takes the one that is lit.
 */
export function Search({ flow }: { flow: FindFlow }) {
  const { beside } = useAround();
  const list = useId();
  const field = useRef<HTMLDivElement>(null);
  const [moved, setMoved] = useState<number | null>(null);
  const { results } = flow;
  const lit = results && lineEnterTakes(results, moved, beside);
  const lineId = (index: number) => `${list}-${index}`;

  const keys = (event: KeyboardEvent<HTMLInputElement>) => {
    // An input method's Enter finishes the word.
    if (!results || event.nativeEvent.isComposing) return;
    const { rows } = results;
    if (event.key === "Enter" && lit !== null) {
      event.preventDefault();
      const chapter = rows[lit];
      if (chapter) flow.pick(chapter);
      else flow.addByHand();
      return;
    }
    const by = { ArrowDown: 1, ArrowUp: -1 }[event.key];
    if (!by || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey)
      return;
    event.preventDefault();
    // Adding what was typed is the last line.
    const next =
      lit === null
        ? by > 0
          ? 0
          : rows.length
        : Math.max(0, Math.min(rows.length, lit + by));
    setMoved(next);
    scrollWithin(document.getElementById(lineId(next)));
  };

  const askAgain = () => {
    flow.askAgain();
    // Its own button goes with the failure. A phone's keyboard stays as it is.
    if (beside) field.current?.querySelector("input")?.focus();
  };

  return (
    <div ref={field} className="fr:contents">
      <WithResults
        results={
          results ? (
            <Results
              flow={flow}
              results={results}
              lit={lit}
              lineId={lineId}
              onAskAgain={askAgain}
            />
          ) : null
        }
      >
        <SearchField
          value={flow.query}
          onChange={(next) => {
            setMoved(null);
            flow.typeQuery(next);
          }}
          label={START_WORDS.findTitle}
          placeholder={START_WORDS.search}
          // A phone's keyboard waits to be asked for, and an invite that is
          // waiting is what the page is for.
          autoFocus={beside && flow.invites.length === 0}
          onKeyDown={keys}
          activeDescendant={typeof lit === "number" ? lineId(lit) : undefined}
        />
      </WithResults>
      <div role="status" className="fr:sr-only">
        {results && saidAloud(results)}
      </div>
    </div>
  );
}

/**
 * The line Enter takes: wherever the arrows went, or the first chapter found
 * for what is typed now. On a phone nothing is lit until it is moved to.
 */
function lineEnterTakes(
  { state, rows, behind }: FindResults,
  moved: number | null,
  beside: boolean,
): number | null {
  if (moved !== null) return Math.min(moved, rows.length);
  return beside && state === "answered" && !behind && rows.length > 0
    ? 0
    : null;
}

/** How many it found, once an answer is in. */
function saidAloud({ state, rows, behind }: FindResults): string | null {
  if (state !== "answered" || behind) return null;
  return rows.length > 0
    ? START_WORDS.foundCount(rows.length)
    : START_WORDS.noMatch;
}

/**
 * What the search found, with adding what was typed always under it, whatever
 * it answered.
 */
function Results({
  flow,
  results: { state, rows, behind, add },
  lit,
  lineId,
  onAskAgain,
}: {
  flow: FindFlow;
  results: FindResults;
  lit: number | null;
  lineId: (index: number) => string;
  onAskAgain: () => void;
}) {
  const none = state === "answered" && rows.length === 0;
  return (
    <Card
      foot={
        <CardRow
          id={lineId(rows.length)}
          track="find-chapter: add your chapter"
          label={START_WORDS.add(add)}
          lit={lit === rows.length}
          ruled={!none}
          onClick={flow.addByHand}
        >
          <S.plus
            aria-hidden="true"
            className="fr:size-icon fr:shrink-0 fr:text-text-muted"
          />
          <span className="fr:min-w-0 fr:flex-1 fr:truncate fr:text-body fr:font-medium">
            {START_WORDS.add(add)}
          </span>
        </CardRow>
      }
    >
      {state === "failed" ? (
        <div
          role="alert"
          className="fr:flex fr:items-center fr:gap-3 fr:px-3.5 fr:py-3"
        >
          <span className="fr:min-w-0 fr:flex-1 fr:text-label fr:text-text-muted">
            {START_WORDS.searchFailed}
          </span>
          <LinkWords track="find-chapter: search again" onClick={onAskAgain}>
            {START_WORDS.tryAgain}
          </LinkWords>
        </div>
      ) : null}
      {none ? (
        // An answer to what was typed before says nothing about this: it holds
        // its place unseen until this is answered.
        <p
          data-testid="find-nothing"
          className={cn(
            "fr:mx-3.5 fr:mt-3 fr:mb-0 fr:text-label fr:text-text-muted",
            behind && "fr:invisible",
          )}
        >
          {START_WORDS.noMatch}
        </p>
      ) : null}
      {state === "asking" && rows.length === 0 ? (
        <Skeleton label={START_WORDS.searching}>
          <SkeletonRow lead="none" width="long" />
          <SkeletonRow lead="none" width="medium" />
        </Skeleton>
      ) : null}
      <div
        data-testid="find-results"
        aria-busy={behind}
        className={behind ? "fr:opacity-in-flight" : undefined}
      >
        {rows.map((chapter, index) => (
          <Found
            key={chapter.id}
            id={lineId(index)}
            chapter={chapter}
            lit={lit === index}
            ruled={index > 0 || state === "failed"}
            onClick={() => flow.pick(chapter)}
          />
        ))}
      </div>
    </Card>
  );
}

/** A chapter to set up, or one that is on Frapp already. */
function Found({
  chapter: { name, detail, onFrapp },
  ...row
}: {
  id: string;
  chapter: FoundChapter;
  lit: boolean;
  ruled: boolean;
  onClick: () => void;
}) {
  const status = onFrapp ? START_WORDS.onFrapp : START_WORDS.notOnFrapp;
  return (
    <CardRow
      {...row}
      track={
        onFrapp
          ? "find-chapter: chapter on Frapp"
          : "find-chapter: start chapter"
      }
      label={[name, detail, status].filter(Boolean).join(", ")}
    >
      <RowWords title={name} detail={detail} status={status} />
      {onFrapp ? (
        <Opens />
      ) : (
        <span className="fr:shrink-0 fr:rounded-full fr:bg-main-button fr:px-3.5 fr:py-1.5 fr:text-meta fr:font-bold fr:text-on-main-button">
          {START_WORDS.setUp}
        </span>
      )}
    </CardRow>
  );
}
