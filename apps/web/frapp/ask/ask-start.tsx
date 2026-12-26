"use client";

import { useEffect, useState } from "react";
import type { AskOpeningMode } from "@repo/hooks";
import { askSuggestionSymbol } from "@repo/hooks/ask-symbols";
import { Crest } from "@repo/ui/web/crest";
import { ASK_STARTER, askGreeting, type AskSuggestion } from "@repo/validation";
import { cn } from "../ui/cn";
import { FOCUS_CLASS } from "../ui/focus";
import { S } from "../ui/symbol";
import { AskQuestionBubble } from "./ask-answer";

const HELLO_CLASS =
  "fr:m-0 fr:text-center fr:text-display fr:font-regular fr:text-balance fr:text-text";
const ANSWER_CLASS = "fr:m-0 fr:text-answer fr:text-text";

/**
 * Frapp's crest and a greeting by name, in the middle of the pane. Read once,
 * so it doesn't change under the member's eyes. No paragraph about how it
 * works (Paul, 2026-11-17).
 */
function AskGreeting({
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
        "fr:flex fr:grow fr:flex-col fr:items-center fr:justify-center fr:gap-4.5",
        hidden && "fr:invisible",
      )}
    >
      <Crest size="large" light />
      <p className={HELLO_CLASS}>{askGreeting(now, displayName)}</p>
    </div>
  );
}

/** Things this member could ask right now, a row each. */
function AskSuggestions({
  suggestions,
  onPick,
}: {
  suggestions: readonly AskSuggestion[];
  onPick: (suggestion: AskSuggestion) => void;
}) {
  if (suggestions.length === 0) return null;
  return (
    <ul className="fr:-mx-2 fr:my-0 fr:list-none fr:p-0">
      {suggestions.map((suggestion) => {
        const Icon = S[askSuggestionSymbol(suggestion)];
        return (
          <li key={suggestion.text}>
            <button
              type="button"
              onClick={() => onPick(suggestion)}
              className={cn(
                "fr:flex fr:min-h-12 fr:w-full fr:cursor-pointer fr:items-center fr:gap-3.5 fr:rounded-tile fr:border-0 fr:bg-transparent fr:px-2 fr:py-2.5 fr:text-left fr:text-body-large fr:text-text fr:transition-colors fr:hover:bg-fill-hover fr:active:bg-fill-active",
                FOCUS_CLASS,
              )}
            >
              <Icon
                aria-hidden="true"
                className="fr:size-icon fr:shrink-0 fr:text-house-gold"
              />
              <span className="fr:min-w-0 fr:flex-1">{suggestion.text}</span>
            </button>
          </li>
        );
      })}
    </ul>
  );
}

/**
 * Before a thread's first question: the greeting, then up to four things this
 * member could ask right now, read from their own account
 * (`useAskSuggestions`), over the field at the pane's foot, where it stays
 * once the thread has turns. A pressed suggestion is sent as one, never as
 * words the member typed.
 *
 * On a member's first open in this browser the greeting is an exchange that
 * already happened instead: "What can you do?" and Frapp's answer, our copy
 * and never sent (`useAskStarter`). The phone's twin is
 * `apps/mobile/frapp/ask/ask-start.tsx`.
 */
export function AskStart({
  displayName,
  mode,
  onStarterShown,
  canAct,
  suggestions,
  onPick,
}: {
  displayName: string | null;
  mode: AskOpeningMode;
  /** The starter is on screen: the record may now say it was seen. */
  onStarterShown: () => void;
  canAct: boolean;
  suggestions: readonly AskSuggestion[];
  onPick: (suggestion: AskSuggestion) => void;
}) {
  const starter = mode === "starter";
  useEffect(() => {
    if (starter) onStarterShown();
  }, [starter, canAct, onStarterShown]);
  return (
    <div className="fr:flex fr:grow fr:flex-col fr:gap-5">
      {starter ? (
        <div className="fr:flex fr:grow fr:flex-col fr:gap-3 fr:pt-6">
          <p className={HELLO_CLASS}>{ASK_STARTER.hello(displayName)}</p>
          <AskQuestionBubble>{ASK_STARTER.question}</AskQuestionBubble>
          <p className={ANSWER_CLASS}>{ASK_STARTER.answer}</p>
          {canAct ? (
            <p className={ANSWER_CLASS}>{ASK_STARTER.answer_act}</p>
          ) : null}
          <p className={ANSWER_CLASS}>{ASK_STARTER.channel}</p>
        </div>
      ) : (
        <AskGreeting displayName={displayName} hidden={mode === "deciding"} />
      )}
      <AskSuggestions suggestions={suggestions} onPick={onPick} />
    </div>
  );
}
