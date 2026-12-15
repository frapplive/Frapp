"use client";

import { useCallback, useMemo } from "react";
import type { AskMarker } from "@repo/chat-core/ask-markdown";
import { askPostedView, type AskPostedAnswer } from "@repo/validation";
import { AskMarkdown } from "./ask-markdown";
import { AskSourcesFold, CitationMarker } from "./ask-sources";

/** A posted answer carries no names to draw. */
const NO_ENTITIES: [] = [];

/**
 * A Frapp Intelligence answer as it reads once posted to a channel (#4713,
 * `spec/behavior/ai.md` § Posting an answer to the channel): its words with
 * one marker per source at the end of each item or paragraph, what a reader
 * should know (cut short, or a source not everyone here can open). The
 * asker's own records are named as theirs (`askPostedSourceTitle`), and its
 * sources folded into a count that opens them (Paul, 2026-12-15). The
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
  const { sources, notes } = useMemo(
    () => askPostedView(posted, askerName),
    [posted, askerName],
  );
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
        quotes={[]}
      />
    ),
    [sources],
  );
  return (
    <div className="fr:flex fr:flex-col fr:gap-2">
      <div className="fr:text-body fr:break-words fr:text-text">
        <AskMarkdown
          text={text}
          citations={citations}
          entities={NO_ENTITIES}
          marker={marker}
        />
      </div>
      {notes.length > 0 ? (
        <ul className="fr:m-0 fr:flex fr:list-none fr:flex-col fr:gap-1 fr:p-0 fr:text-meta fr:text-text-muted">
          {notes.map((note) => (
            <li key={note}>{note}</li>
          ))}
        </ul>
      ) : null}
      <AskSourcesFold sources={sources} />
    </div>
  );
}
