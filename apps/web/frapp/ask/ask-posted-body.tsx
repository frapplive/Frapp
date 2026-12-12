"use client";

import { useCallback } from "react";
import type { AskMarker } from "@repo/chat-core/ask-markdown";
import {
  ASK_COPY,
  ASK_POST_COPY,
  askPostedSourceTitle,
  type AskPostedAnswer,
  type AskSource,
} from "@repo/validation";
import { AskMarkdown } from "./ask-markdown";
import { CitationMarker, SourceChip } from "./ask-sources";

/** A posted answer carries no names to draw. */
const NO_ENTITIES: [] = [];

/**
 * A Frapp Intelligence answer as it reads once posted to a channel (#4713,
 * `spec/behavior/ai.md` § Posting an answer to the channel): its words with
 * a marker at each cited sentence, its sources as chips, and what a reader
 * should know (cut short, or a source not everyone here can open). The
 * asker's own records are named as theirs (`askPostedSourceTitle`). The
 * words are the row's `content`, which the markers count into.
 */
export function AskPostedBody({
  text,
  posted,
  askerName,
}: {
  text: string;
  posted: AskPostedAnswer;
  /** The asker's name, or `null` when the roster can't name them. */
  askerName: string | null;
}) {
  const sources: AskSource[] = posted.sources.map((source, index) => ({
    id: String(index),
    kind: source.kind,
    title: askPostedSourceTitle(source, askerName),
    detail: source.detail,
    date: source.date,
    target: source.target,
  }));
  // A posted citation keeps no quote; the marker names its source alone.
  const citations = posted.citations.map((citation) => ({
    ...citation,
    quote: "",
  }));
  const marker = useCallback(
    (placed: AskMarker) => (
      <CitationMarker
        number={placed.source + 1}
        source={sources[placed.source]}
        quote=""
      />
    ),
    // `sources` is rebuilt each render from `posted`, which is what changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [posted, askerName],
  );
  const notes: string[] = [
    ...(posted.truncated ? [ASK_COPY.truncated] : []),
    ...(posted.sources.some((source) => source.limited)
      ? [ASK_POST_COPY.limited]
      : []),
  ];
  return (
    <div className="fr:flex fr:flex-col fr:gap-2">
      <div className="fr:text-body fr:break-words fr:whitespace-pre-wrap fr:text-text">
        <AskMarkdown
          text={text}
          citations={citations}
          entities={NO_ENTITIES}
          marker={marker}
        />
      </div>
      {sources.length > 0 ? (
        <ol
          aria-label={ASK_COPY.sources}
          className="fr:m-0 fr:flex fr:list-none fr:flex-wrap fr:gap-1.5 fr:p-0"
        >
          {sources.map((source, index) => (
            <SourceChip key={source.id} number={index + 1} source={source} />
          ))}
        </ol>
      ) : null}
      {notes.length > 0 ? (
        <ul className="fr:m-0 fr:flex fr:list-none fr:flex-col fr:gap-1 fr:p-0 fr:text-meta fr:text-text-muted">
          {notes.map((note) => (
            <li key={note}>{note}</li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}
