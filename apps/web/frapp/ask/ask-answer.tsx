"use client";

import {
  useCallback,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import {
  askChipsShown,
  useAskSignal,
  useSmoothText,
  type AskExchange,
  type AskTurnActions,
} from "@repo/hooks";
import {
  askAnswerNotes,
  askTurnOffersThinkHarder,
  useAskAnswerActions,
  useAskAnswerNames,
} from "@repo/hooks/use-ask-answer-actions";
import { useAskLinks } from "@repo/hooks/use-ask-links";
import { askPlainWords, type AskMarker } from "@repo/chat-core/ask-markdown";
import {
  AI_REPORT_COPY,
  ASK_COPY,
  ASK_EFFORT_COPY,
  ASK_FEEDBACK_COPY,
  ASK_FEEDBACK_REASONS,
  ASK_THREADS_COPY,
  askQuestionShown,
  askUnavailableLine,
  askUnavailableOffersRetry,
  moreLabel,
  type AskAnswer,
  type AskLink,
  type AskSource,
  MESSAGE_MENU_WORDS,
} from "@repo/validation";
import { usePointWords } from "@repo/hooks/use-point-words";
import { Question } from "@repo/ui/web/turn";
import { ownOrigins } from "../chat/own-link";
import { Button } from "@repo/ui/web/button";
import { Chip } from "@repo/ui/web/chip";
import { cn } from "../ui/cn";
import { useFailureToast } from "@repo/ui/web/failure-toast";
import { FOCUS_CLASS } from "@repo/ui/web/focus";
import { IconButton } from "@repo/ui/web/icon-button";
import { MoreMenu, type MenuEntry } from "@repo/ui/web/menu";
import { AskAnswerCards, AskEndedCard, AskProposalCard } from "./ask-card";
import { AskLinksCard } from "./ask-links-card";
import { AskMarkdown, AskPreviewMarkdown } from "./ask-markdown";
import { AskSteps } from "@repo/ui/web/ask-steps";
import { ReportAnswerDialog } from "./report-answer-dialog";
import {
  AskSourceList,
  AskSourcesButton,
  CitationMarker,
  SourceOpened,
} from "./ask-sources";
import { AskAttachedChips, AskQuestionPhotos } from "./ask-attach";
import { CopyButton } from "@repo/ui/web/copy-button";

/** An answer with no sources to fold. */
const NO_SOURCES: readonly AskSource[] = [];

/**
 * What the member asked, in its bubble on the right. A long paste folds behind
 * Show more (`askQuestionShown`).
 */
export function AskQuestionBubble({ children }: { children: string }) {
  const { text, long } = askQuestionShown(children);
  const [open, setOpen] = useState(false);
  // Whether folding hides anything at this width.
  const words = useRef<HTMLHeadingElement>(null);
  const [cut, setCut] = useState(true);
  useLayoutEffect(() => {
    const element = words.current;
    if (!long || open || !element) return;
    setCut(element.scrollHeight > element.clientHeight + 1);
  }, [long, open, text]);
  const more =
    long && (open || cut) ? (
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
    ) : null;
  return (
    <Question at={words} folded={long && !open} more={more}>
      {text}
    </Question>
  );
}

const WORDS_CLASS = "fr:m-0 fr:text-answer fr:text-text";

/**
 * Where the answer would be, when there is none: the app's own sentence, and
 * the one thing to do about it, if any.
 */
function NoAnswer({ line, children }: { line: string; children?: ReactNode }) {
  return (
    <div className={NO_ANSWER_CLASS}>
      <p className={WORDS_CLASS}>{line}</p>
      {children}
    </div>
  );
}

const NO_ANSWER_CLASS = "fr:flex fr:flex-col fr:items-start fr:gap-3.5";

/** Why Frapp didn't try, and the one way on. */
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
  // The two limits say when it is back; the chapter's switch says who.
  return (
    <NoAnswer line={askUnavailableLine(answer.reason)}>
      {answer.reason === "consent_required" ? (
        <Button
          label={ASK_COPY.consent_action}
          variant="main"
          pending={busy}
          onClick={onAnswerConsent}
        />
      ) : askUnavailableOffersRetry(answer.reason) ? (
        <Button label={ASK_COPY.try_again} pending={busy} onClick={onRetry} />
      ) : null}
    </NoAnswer>
  );
}

/**
 * One turn of the conversation: what the member asked, then what Frapp came
 * back with. Who said what is told by shape: the question is a bubble on the
 * right, the answer a page to read with no frame, as ChatGPT, Claude and
 * Perplexity draw it.
 *
 * Over the answer one line says what Frapp is reading, then how long it
 * thought; under it a quiet row: Copy, the thumbs, "..." holding Think harder
 * and Report this (Paul, 2026-11-13: "report shouldn't be so obvious"), and
 * its sources folded into a count. A request comes back as its card
 * (`./ask-card`), in place of an answer or under one.
 */
export function AskTurn({
  exchange,
  busy,
  onRetry,
  onThinkHarder,
  onAnswerConsent,
  cards,
  here,
}: {
  exchange: AskExchange;
  /** What a turn's cards record as they are decided (`useAsk`). */
  cards: AskTurnCards;
  /** Another turn is being answered, so asking this one again waits. */
  busy: boolean;
  onRetry: () => void;
  onThinkHarder: () => void;
  /** Opens Meet Frapp Intelligence again, for a turn it wasn't on for. */
  onAnswerConsent: () => void;
  /** The channel it is drawn in, which its question's chips leave out. */
  here?: string;
}) {
  const pointWords = usePointWords();
  const answer =
    exchange.phase === "done" && !exchange.removed ? exchange.answer : null;
  return (
    <article className="fr:flex fr:flex-col fr:gap-3">
      <div className="fr:flex fr:flex-col fr:gap-1.5">
        {/* What went with the question, over it (the canvas's screen 17). */}
        <AskQuestionPhotos photos={exchange.photos} />
        <AskAttachedChips
          chips={askChipsShown(exchange, here)}
          className="fr:ml-auto fr:max-w-4/5 fr:justify-end"
        />
        <AskQuestionBubble>{exchange.question}</AskQuestionBubble>
      </div>
      <div aria-live="polite" className="fr:flex fr:flex-col fr:gap-3">
        {exchange.removed ? (
          // A kept answer taken out (#7425): one line, naming nothing it read.
          <p className="fr:m-0 fr:text-body fr:text-text-muted">
            {ASK_THREADS_COPY.removedAnswer}
          </p>
        ) : null}
        {exchange.keptCard ? (
          // A kept turn that ended in a card (#7369): the card as it stands
          // now, read live, or "no longer waiting" when none was made.
          exchange.keptCard.suggestionId ? (
            <AskAnswerCards
              ids={[exchange.keptCard.suggestionId]}
              ended={exchange.cards ?? NO_ENDS}
              onEnded={(suggestionId, end) =>
                cards.resolveCard(exchange.id, suggestionId, end)
              }
            />
          ) : (
            <AskEndedCard headline={null} resolution={{ kind: "gone" }} />
          )
        ) : null}
        <AskSteps turn={exchange} pointWords={pointWords} />
        {exchange.preview ? <StreamingText text={exchange.preview} /> : null}
        {exchange.phase === "failed" && exchange.failure ? (
          <NoAnswer line={exchange.failure.message}>
            {exchange.failure.retryable ? (
              <Button
                label={ASK_COPY.try_again}
                pending={busy}
                onClick={onRetry}
              />
            ) : null}
          </NoAnswer>
        ) : null}
        {exchange.phase === "done" && exchange.proposal ? (
          <AskProposalCard
            proposal={exchange.proposal}
            resolution={exchange.resolution}
            onProposal={(proposal) => cards.setProposal(exchange.id, proposal)}
            onResolved={(resolution) =>
              cards.resolveProposal(exchange.id, resolution)
            }
          />
        ) : null}
        {answer ? (
          <AnswerBody
            answer={answer}
            busy={busy}
            onRetry={onRetry}
            onAnswerConsent={onAnswerConsent}
            onThinkHarder={
              askTurnOffersThinkHarder(exchange, answer)
                ? onThinkHarder
                : undefined
            }
            askId={exchange.askId ?? null}
            cards={
              answer.proposals?.length ? (
                <AskAnswerCards
                  ids={answer.proposals}
                  notes={answer.proposal_notes}
                  ended={exchange.cards ?? NO_ENDS}
                  onEnded={(suggestionId, end) =>
                    cards.resolveCard(exchange.id, suggestionId, end)
                  }
                />
              ) : null
            }
          />
        ) : null}
      </div>
    </article>
  );
}

/** What a turn's cards change in the conversation. */
export type AskTurnCards = Pick<
  AskTurnActions,
  "setProposal" | "resolveProposal" | "resolveCard"
>;

/** A turn none of whose answer's cards has ended yet. */
const NO_ENDS: NonNullable<AskExchange["cards"]> = {};

/** The streamed preview, paced so it flows (`useSmoothText`). */
function StreamingText({ text }: { text: string }) {
  const [paced] = useState(
    () =>
      typeof window === "undefined" ||
      !window.matchMedia?.("(prefers-reduced-motion: reduce)").matches,
  );
  return <AskPreviewMarkdown text={useSmoothText(text, paced)} />;
}

function AnswerBody({
  answer,
  askId,
  busy,
  onRetry,
  onAnswerConsent,
  onThinkHarder,
  cards,
}: {
  answer: AskAnswer;
  /** The answer's cards (`answer.proposals`), drawn under its words. */
  cards: ReactNode;
  /** The turn's id, which Report this names. */
  askId: string | null;
  busy: boolean;
  onRetry: () => void;
  onAnswerConsent: () => void;
  /** Set where this answer offers Think harder. */
  onThinkHarder?: () => void;
}) {
  const links = useAskLinks(answer, ownOrigins());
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
  // The sources fold into the row of actions (Paul, 2026-12-15).
  const words =
    answer.status === "answered" &&
    (answer.text !== "" || answer.sources.length > 0);
  const actions =
    askId || words ? (
      <AnswerActions
        key={askId ?? "kept"}
        askId={askId}
        answer={answer}
        busy={busy}
        onThinkHarder={onThinkHarder}
        sources={answer.status === "answered" ? answer.sources : NO_SOURCES}
      />
    ) : null;
  if (answer.status === "refused") {
    return (
      <>
        <p className={WORDS_CLASS}>{ASK_COPY.refused}</p>
        {actions}
      </>
    );
  }
  if (answer.status === "not_found") {
    // The app's own sentence, with Think harder under it, then the quiet row:
    // a "couldn't find that" can be rated and reported too.
    return (
      <div className={NO_ANSWER_CLASS}>
        <p className={WORDS_CLASS}>{ASK_COPY.not_found}</p>
        <Notes answer={answer} />
        {onThinkHarder ? (
          <Button
            label={ASK_EFFORT_COPY.action}
            pending={busy}
            onClick={onThinkHarder}
          />
        ) : null}
        {askId ? (
          <AnswerActions
            key={askId}
            askId={askId}
            answer={answer}
            busy={busy}
          />
        ) : null}
      </div>
    );
  }
  const body = (
    <>
      {answer.text ? <AnswerText answer={answer} links={links} /> : null}
      {answer.own_words ? (
        <p className="fr:m-0 fr:text-meta fr:text-text-muted">
          {ASK_COPY.own_words}
        </p>
      ) : null}
      {links.length > 0 ? <AskLinksCard answer={answer} links={links} /> : null}
      <Notes answer={answer} />
      <AskContacts answer={answer} />
      {cards}
      {actions}
    </>
  );
  return answer.ask_id ? (
    <CountSourceOpens askId={answer.ask_id}>{body}</CountSourceOpens>
  ) : (
    body
  );
}

/** What the member should know before relying on the answer, each only when true. */
function Notes({ answer }: { answer: AskAnswer }) {
  const notes = askAnswerNotes(answer);
  if (notes.length === 0) return null;
  return (
    <ul className="fr:m-0 fr:flex fr:list-none fr:flex-col fr:gap-1 fr:p-0 fr:text-meta fr:text-text-muted">
      {notes.map((note) => (
        <li key={note}>{note}</li>
      ))}
    </ul>
  );
}

/**
 * Counts each source opened under an answer the server kept a trace of
 * (`source_opened`): one word against the answer's id, never which source.
 */
function CountSourceOpens({
  askId,
  children,
}: {
  askId: string;
  children: ReactNode;
}) {
  const signal = useAskSignal();
  return (
    <SourceOpened value={() => signal(askId, "source_opened")}>
      {children}
    </SourceOpened>
  );
}

/** The answer's words, with a marker at each cited sentence. */
function AnswerText({
  answer,
  links,
}: {
  answer: AskAnswer;
  links: readonly AskLink[];
}) {
  const { entities, canOpenChannel } = useAskAnswerNames(answer);
  const marker = useCallback(
    (placed: AskMarker, also: readonly AskMarker[]) => (
      <CitationMarker
        number={placed.source + 1}
        source={answer.sources[placed.source]}
        quotes={[placed, ...also].map(
          (each) => answer.citations[each.index]?.quote ?? "",
        )}
      />
    ),
    [answer.sources, answer.citations],
  );
  return (
    <AskMarkdown
      text={answer.text}
      citations={answer.citations}
      entities={entities}
      links={links}
      sources={answer.sources}
      marker={marker}
      canOpenChannel={canOpenChannel}
    />
  );
}

/**
 * The contact cards under an answer (`answer.contacts`, Paul 2026-12-03):
 * each member's name over their phone and email, which the server filled in
 * and the model never saw. Each value opens the phone or the mail app.
 */
function AskContacts({ answer }: { answer: AskAnswer }) {
  const contacts = answer.contacts;
  if (!contacts?.length) return null;
  return (
    <div className="fr:flex fr:flex-col fr:gap-3">
      {contacts.map((contact) => (
        <section
          key={contact.user_id}
          aria-label={contact.name}
          className="fr:flex fr:flex-col fr:gap-1.5"
        >
          <p className="fr:m-0 fr:text-meta fr:text-text-muted">
            {contact.name}
          </p>
          <div className="fr:flex fr:flex-col fr:overflow-hidden fr:rounded-group fr:border fr:border-line fr:bg-raised">
            {contact.phone ? (
              <ContactLine
                label="Phone"
                value={contact.phone}
                href={`tel:${contact.phone}`}
              />
            ) : null}
            {contact.email ? (
              <ContactLine
                label="Email"
                value={contact.email}
                href={`mailto:${contact.email}`}
              />
            ) : null}
          </div>
        </section>
      ))}
    </div>
  );
}

function ContactLine({
  label,
  value,
  href,
}: {
  label: string;
  value: string;
  href: string;
}) {
  return (
    <div className="fr:flex fr:min-h-row-compact fr:items-center fr:gap-3 fr:border-t fr:border-line fr:px-control-inset fr:first:border-t-0">
      <span className="fr:w-16 fr:shrink-0 fr:text-meta fr:text-text-muted">
        {label}
      </span>
      <a
        href={href}
        className={cn(
          "fr:min-w-0 fr:flex-1 fr:truncate fr:rounded-mark fr:text-label fr:text-text fr:no-underline fr:hover:underline",
          FOCUS_CLASS,
        )}
      >
        {value}
      </a>
      <CopyButton
        value={value}
        label={`Copy ${label.toLowerCase()}`}
        track="Copy answer"
        failed={MESSAGE_MENU_WORDS.copyFailed}
      />
    </div>
  );
}

/** What the answer's "..." is named for: "More for this answer". */
const ANSWER_NAME = "this answer";

/**
 * The quiet row under an answer: Copy, the thumbs, and "..."
 * with Think harder and Report this. Under it, what a thumbs down opens:
 * why, in one press, and the offer to send the answer to the Frapp team.
 * The thumbs are drawn only for an answer whose turn the server kept a
 * trace of (`answer.ask_id`), and "..." only while the turn has its id to
 * report: an answer read back has Copy and its sources.
 */
function AnswerActions({
  askId,
  answer,
  busy,
  onThinkHarder,
  sources = NO_SOURCES,
}: {
  askId: string | null;
  answer: AskAnswer;
  busy: boolean;
  onThinkHarder?: () => void;
  /** Folded into a button at the row's end, opening their list under it. */
  sources?: readonly AskSource[];
}) {
  const [sourcesOpen, setSourcesOpen] = useState(false);
  const sourceListId = useId();
  const row = useAskAnswerActions(answer);
  const { rating, reported, reporting } = row;
  useFailureToast(row.failure, {
    track: "Ask thumbs: failed",
    retry: row.retry,
  });
  const more: MenuEntry[] = [
    ...(onThinkHarder
      ? [
          {
            label: ASK_EFFORT_COPY.action,
            icon: "thinkHarder" as const,
            disabled: busy,
            onSelect: onThinkHarder,
          },
        ]
      : []),
    {
      label: reported ? AI_REPORT_COPY.reported : AI_REPORT_COPY.action,
      icon: "report",
      disabled: reported,
      onSelect: row.report,
    },
  ];
  return (
    <div className="fr:flex fr:flex-col fr:gap-2">
      <div className="fr:-ml-2 fr:flex fr:items-center">
        {answer.status === "answered" && answer.text ? (
          <CopyButton
            value={askPlainWords(answer)}
            label={ASK_COPY.copy_answer}
            failed={MESSAGE_MENU_WORDS.copyFailed}
          />
        ) : null}
        {answer.ask_id ? (
          <>
            <IconButton
              symbol="thumbsUp"
              given={rating === "up"}
              size="small"
              label={ASK_FEEDBACK_COPY.up}
              aria-pressed={rating === "up"}
              onClick={row.rateUp}
            />
            <IconButton
              symbol="thumbsDown"
              given={rating === "down"}
              size="small"
              label={ASK_FEEDBACK_COPY.down}
              aria-pressed={rating === "down"}
              onClick={row.rateDown}
            />
          </>
        ) : null}
        {askId ? (
          <MoreMenu
            label={moreLabel(ANSWER_NAME)}
            size="small"
            entries={more}
          />
        ) : null}
        {sources.length > 0 ? (
          <span className="fr:ml-1.5">
            <AskSourcesButton
              sources={sources}
              open={sourcesOpen}
              onToggle={() => setSourcesOpen((was) => !was)}
              listId={sourceListId}
            />
          </span>
        ) : null}
      </div>
      {sourcesOpen && sources.length > 0 ? (
        <AskSourceList
          sources={sources}
          citations={answer.citations}
          id={sourceListId}
        />
      ) : null}
      {row.under === "thanks" ? (
        // "Not now", or a report sent from the offer, folds the reasons away.
        <p className="fr:m-0 fr:text-meta fr:text-text-muted">
          {ASK_FEEDBACK_COPY.thanks}
        </p>
      ) : row.under === "reasons" ? (
        <div className="fr:flex fr:flex-col fr:gap-2">
          <p className="fr:m-0 fr:text-meta fr:text-text-muted">
            {ASK_FEEDBACK_COPY.prompt}
          </p>
          <div className="fr:flex fr:flex-wrap fr:gap-1.5 fr:pointer-coarse:gap-x-2 fr:pointer-coarse:gap-y-4.5">
            {ASK_FEEDBACK_REASONS.map((reason) => (
              <Chip
                label={ASK_FEEDBACK_COPY.reasons[reason]}
                key={reason}
                pressed={row.reason === reason}
                onPress={() => row.giveReason(reason)}
              />
            ))}
          </div>
          {/* Only when a report would keep the answer (it came with its
              receipt), and not once it is reported. */}
          {row.offersReport ? (
            <div className="fr:flex fr:flex-wrap fr:items-center fr:gap-2 fr:pointer-coarse:gap-y-4.5">
              <p className="fr:m-0 fr:text-meta fr:text-text-muted">
                {ASK_FEEDBACK_COPY.send.line}
              </p>
              <Button
                label={ASK_FEEDBACK_COPY.send.action}
                size="small"
                onClick={row.reportFromOffer}
              />
              <Button
                label={ASK_FEEDBACK_COPY.send.dismiss}
                size="small"
                variant="quiet"
                onClick={row.dismissOffer}
              />
            </div>
          ) : null}
        </div>
      ) : null}
      {reporting && askId ? (
        <ReportAnswerDialog
          askId={askId}
          receipt={answer.report_receipt ?? null}
          initialReason={reporting.reason}
          onClose={row.closeReport}
          onReported={row.onReported}
        />
      ) : null}
    </div>
  );
}
