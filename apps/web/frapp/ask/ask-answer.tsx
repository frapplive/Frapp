"use client";

import { CircleMinus, Clock, type LucideIcon } from "lucide-react";
import { useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { useSmoothText, type AskExchange } from "@repo/hooks";
import { askPlainWords } from "@repo/chat-core/ask-markdown";
import {
  ASK_COPY,
  ASK_EFFORT_COPY,
  PLACEHOLDER_LINE,
  askLeftOutLine,
  askOffersThinkHarder,
  askQuestionShown,
  askUnavailableLine,
  askUnavailableOffersRetry,
  type AskAnswer,
} from "@repo/validation";
import { Button } from "../ui/button";
import { cn } from "../ui/cn";
import { FOCUS_CLASS } from "../ui/focus";

/**
 * What the member asked, in a bubble on the right in the chapter's colour
 * (R11Answer). A long paste folds behind Show more (`askQuestionShown`).
 */
export function AskQuestionBubble({ children }: { children: string }) {
  const { text, long } = askQuestionShown(children);
  const [open, setOpen] = useState(false);
  // Whether the six-line clamp hides anything at this width.
  const words = useRef<HTMLSpanElement>(null);
  const [cut, setCut] = useState(true);
  useLayoutEffect(() => {
    const element = words.current;
    if (!long || open || !element) return;
    setCut(element.scrollHeight > element.clientHeight + 1);
  }, [long, open, text]);
  return (
    <div className="fr:ml-auto fr:flex fr:w-fit fr:max-w-4/5 fr:flex-col fr:items-end fr:gap-1">
      <h3 className="fr:m-0 fr:rounded-bubble fr:rounded-br-bubble-tucked fr:border fr:border-accent-border fr:bg-accent-subtle-bg fr:px-3.5 fr:py-2 fr:text-label fr:font-regular fr:break-words fr:whitespace-pre-wrap fr:text-text">
        <span
          ref={words}
          className={cn("fr:block", long && !open && "fr:line-clamp-6")}
        >
          {text}
        </span>
      </h3>
      {long && (open || cut) ? (
        <button
          type="button"
          aria-expanded={open}
          onClick={() => setOpen((was) => !was)}
          className={cn(
            "fr:cursor-pointer fr:rounded-mark fr:border-0 fr:bg-transparent fr:px-1 fr:text-meta fr:text-text-muted fr:hover:text-text",
            FOCUS_CLASS,
          )}
        >
          {open ? ASK_COPY.question_less : ASK_COPY.question_more}
        </button>
      ) : null}
    </div>
  );
}

/**
 * A line where the answer would be, when Frapp couldn't answer (R15Ask):
 * a symbol, the app's own sentence, and the one thing to do, if any. Quiet,
 * never red, as Obvious draws a failed answer.
 */
function AskNotice({
  icon: Icon,
  line,
  action,
}: {
  icon: LucideIcon;
  line: string;
  action?: ReactNode;
}) {
  return (
    <div className="fr:flex fr:items-center fr:gap-3 fr:rounded-group fr:border fr:border-line fr:bg-raised fr:px-control-inset fr:py-2.5">
      <Icon
        aria-hidden="true"
        className="fr:size-icon fr:shrink-0 fr:text-text-muted"
      />
      <p className="fr:m-0 fr:min-w-0 fr:flex-1 fr:text-label fr:text-text">
        {line}
      </p>
      {action}
    </div>
  );
}

/** Why Frapp didn't try, and the one way on (R15Ask). */
function UnavailableNotice({
  answer,
  busy,
  onRetry,
  onAnswerConsent,
}: {
  answer: AskAnswer;
  busy: boolean;
  onRetry: () => void;
  onAnswerConsent: () => void;
}) {
  const line = askUnavailableLine(answer.reason);
  if (answer.reason === "consent_required") {
    return (
      <AskNotice
        icon={CircleMinus}
        line={line}
        action={
          <Button
            size="small"
            variant="main"
            pending={busy}
            onClick={onAnswerConsent}
          >
            {ASK_COPY.consent_action}
          </Button>
        }
      />
    );
  }
  if (askUnavailableOffersRetry(answer.reason)) {
    return (
      <AskNotice
        icon={CircleMinus}
        line={line}
        action={
          <Button size="small" pending={busy} onClick={onRetry}>
            {ASK_COPY.try_again}
          </Button>
        }
      />
    );
  }
  // The two limits say when it is back; the chapter's switch says who.
  return <AskNotice icon={Clock} line={line} />;
}

/**
 * One turn of the conversation (R11Answer): what the member asked, then what
 * Frapp came back with. Who said what is told by shape: the question is a
 * bubble on the right, the answer plain text on the left with no frame, as
 * ChatGPT, Claude and Perplexity draw it.
 *
 * The answer's words are drawn plain here. The line above it that says how
 * long Frapp thought, and its markers, sources, contact cards and quiet row
 * (Copy, the thumbs, and "..." holding Think harder and Report this), are
 * the next step of #7365. A request's card is the cards' own step (3E6);
 * until it is built, the turn says so in one line.
 */
export function AskTurn({
  exchange,
  busy,
  onRetry,
  onThinkHarder,
  onAnswerConsent,
}: {
  exchange: AskExchange;
  /** Another turn is being answered, so asking this one again waits. */
  busy: boolean;
  onRetry: () => void;
  onThinkHarder: () => void;
  /** Opens Meet Frapp Intelligence again, for a turn it wasn't on for. */
  onAnswerConsent: () => void;
}) {
  const answer = exchange.phase === "done" ? exchange.answer : null;
  return (
    <article className="fr:flex fr:flex-col fr:gap-3">
      <AskQuestionBubble>{exchange.question}</AskQuestionBubble>
      <div aria-live="polite" className="fr:flex fr:flex-col fr:gap-3">
        {exchange.phase === "working" && exchange.preview ? (
          <StreamingText text={exchange.preview} />
        ) : null}
        {exchange.phase === "failed" && exchange.failure ? (
          <AskNotice
            icon={CircleMinus}
            line={exchange.failure.message}
            action={
              exchange.failure.retryable ? (
                <Button size="small" pending={busy} onClick={onRetry}>
                  {ASK_COPY.try_again}
                </Button>
              ) : undefined
            }
          />
        ) : null}
        {exchange.phase === "done" && exchange.proposal ? <CardsLater /> : null}
        {answer ? (
          <AnswerBody
            answer={answer}
            busy={busy}
            onRetry={onRetry}
            onAnswerConsent={onAnswerConsent}
            onThinkHarder={
              askOffersThinkHarder(answer, exchange.effort)
                ? onThinkHarder
                : undefined
            }
          />
        ) : null}
      </div>
    </article>
  );
}

/** Where a request's card goes, until the cards are built (3E6). */
function CardsLater() {
  return (
    <p className="fr:m-0 fr:text-meta fr:text-text-muted">{PLACEHOLDER_LINE}</p>
  );
}

/** The streamed preview, paced so it flows (`useSmoothText`). */
function StreamingText({ text }: { text: string }) {
  const [paced] = useState(
    () =>
      typeof window === "undefined" ||
      !window.matchMedia?.("(prefers-reduced-motion: reduce)").matches,
  );
  return (
    <div className="fr:text-body fr:break-words fr:whitespace-pre-wrap fr:text-text">
      {useSmoothText(text, paced)}
    </div>
  );
}

function AnswerBody({
  answer,
  busy,
  onRetry,
  onAnswerConsent,
  onThinkHarder,
}: {
  answer: AskAnswer;
  busy: boolean;
  onRetry: () => void;
  onAnswerConsent: () => void;
  /** Set where this answer offers Think harder. */
  onThinkHarder?: () => void;
}) {
  if (answer.status === "unavailable") {
    return (
      <UnavailableNotice
        answer={answer}
        busy={busy}
        onRetry={onRetry}
        onAnswerConsent={onAnswerConsent}
      />
    );
  }
  if (answer.status === "refused") {
    return (
      <p className="fr:m-0 fr:text-body fr:text-text">{ASK_COPY.refused}</p>
    );
  }
  if (answer.status === "not_found") {
    // R15Ask: the app's own sentence, with Think harder under it.
    return (
      <div className="fr:flex fr:flex-col fr:items-start fr:gap-2">
        <p className="fr:m-0 fr:text-body fr:text-text">{ASK_COPY.not_found}</p>
        <Notes answer={answer} />
        {onThinkHarder ? (
          <Button size="small" pending={busy} onClick={onThinkHarder}>
            {ASK_EFFORT_COPY.action}
          </Button>
        ) : null}
      </div>
    );
  }
  return (
    <>
      {answer.text ? (
        <p className="fr:m-0 fr:text-body fr:break-words fr:whitespace-pre-wrap fr:text-text">
          {askPlainWords(answer.text)}
        </p>
      ) : null}
      {answer.own_words ? (
        <p className="fr:m-0 fr:text-meta fr:text-text-muted">
          {ASK_COPY.own_words}
        </p>
      ) : null}
      <Notes answer={answer} />
      {answer.proposals?.length ? <CardsLater /> : null}
    </>
  );
}

/** What the member should know before relying on the answer, each only when true. */
function Notes({ answer }: { answer: AskAnswer }) {
  const notes = [
    answer.unverified_citations > 0 ? ASK_COPY.unverified : null,
    answer.truncated ? ASK_COPY.truncated : null,
    answer.left_out_messages > 0
      ? askLeftOutLine(answer.left_out_messages)
      : null,
  ].filter((note): note is string => note !== null);
  if (notes.length === 0) return null;
  return (
    <ul className="fr:m-0 fr:flex fr:list-none fr:flex-col fr:gap-1 fr:p-0 fr:text-meta fr:text-text-muted">
      {notes.map((note) => (
        <li key={note}>{note}</li>
      ))}
    </ul>
  );
}
