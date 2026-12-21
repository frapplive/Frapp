"use client";

import { useEffect, useState, type ReactNode } from "react";
import type { AskOpeningMode } from "@repo/hooks";
import {
  ASK_STARTER,
  askDayLine,
  askGreeting,
  type AskSuggestion,
} from "@repo/validation";
import { cn } from "../ui/cn";
import { FOCUS_CLASS } from "../ui/focus";
import { S } from "../ui/symbol";
import { AskQuestionBubble } from "./ask-answer";

/**
 * The day and a greeting by name, a little above the middle of the pane
 * (R11Start, R10New). Read once, so it doesn't change under the member's
 * eyes. No paragraph about how it works (Paul, 2026-11-17).
 */
export function AskGreeting({
  displayName,
  hidden = false,
}: {
  displayName: string | null;
  /** Holds its place unseen while the first-open record is read. */
  hidden?: boolean;
}) {
  const [now] = useState(() => new Date());
  return (
    <div
      aria-hidden={hidden || undefined}
      className={cn(
        "fr:flex fr:flex-col fr:items-center fr:gap-1 fr:pt-12 fr:text-center",
        hidden && "fr:invisible",
      )}
    >
      <p className="fr:m-0 fr:text-meta fr:text-text-muted">
        {askDayLine(now)}
      </p>
      <p className="fr:m-0 fr:text-display-small fr:text-text">
        {askGreeting(now, displayName)}
      </p>
    </div>
  );
}

/**
 * Before the first question (R11Start): the greeting, then the field and
 * what New starts (`children`), then up to four things this member could ask
 * right now, read from their own account (`useAskSuggestions`). A tapped
 * suggestion is sent as one, never as words the member typed.
 *
 * On a member's first open in this browser the greeting is an exchange that
 * already happened instead: "What can you do?" and Frapp's answer, our copy
 * and never sent (`useAskStarter`).
 */
export function AskStart({
  displayName,
  mode,
  onStarterShown,
  canAct,
  suggestions,
  onPick,
  children,
}: {
  displayName: string | null;
  mode: AskOpeningMode;
  /** The starter is on screen: the record may now say it was seen. */
  onStarterShown: () => void;
  canAct: boolean;
  suggestions: readonly AskSuggestion[];
  onPick: (suggestion: AskSuggestion) => void;
  /** The field and New's actions. */
  children: ReactNode;
}) {
  const starter = mode === "starter";
  useEffect(() => {
    if (starter) onStarterShown();
  }, [starter, canAct, onStarterShown]);
  return (
    <div className="fr:flex fr:flex-col fr:gap-5">
      {starter ? (
        <div className="fr:flex fr:flex-col fr:gap-3 fr:pt-6">
          <p className="fr:m-0 fr:text-center fr:text-display-small fr:text-text">
            {ASK_STARTER.hello(displayName)}
          </p>
          <AskQuestionBubble>{ASK_STARTER.question}</AskQuestionBubble>
          <p className="fr:m-0 fr:text-body fr:text-text">
            {ASK_STARTER.answer}
          </p>
          {canAct ? (
            <p className="fr:m-0 fr:text-body fr:text-text">
              {ASK_STARTER.answer_act}
            </p>
          ) : null}
          <p className="fr:m-0 fr:text-body fr:text-text">
            {ASK_STARTER.channel}
          </p>
        </div>
      ) : (
        <AskGreeting displayName={displayName} hidden={mode === "deciding"} />
      )}
      {children}
      {suggestions.length > 0 ? (
        <ul className="fr:m-0 fr:list-none fr:p-0">
          {suggestions.map((suggestion) => (
            <li
              key={suggestion.text}
              className="fr:border-t fr:border-line fr:first:border-t-0"
            >
              <button
                type="button"
                onClick={() => onPick(suggestion)}
                className={cn(
                  "fr:flex fr:min-h-row-compact fr:w-full fr:cursor-pointer fr:items-center fr:gap-3 fr:rounded-tile fr:border-0 fr:bg-transparent fr:px-2 fr:py-2.5 fr:text-left fr:text-label fr:text-text-muted fr:transition-colors fr:hover:bg-fill-hover fr:hover:text-text",
                  FOCUS_CLASS,
                )}
              >
                <S.ask
                  aria-hidden="true"
                  className="fr:size-icon-small fr:shrink-0"
                />
                <span className="fr:min-w-0 fr:flex-1">{suggestion.text}</span>
                <S.open
                  aria-hidden="true"
                  className="fr:size-icon-small fr:shrink-0"
                />
              </button>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}
