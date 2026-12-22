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
  useAskSignal,
  useAskThumbs,
  useChannels,
  useSmoothText,
  type AskConversation,
  type AskExchange,
} from "@repo/hooks";
import { useAskLinks } from "@repo/hooks/use-ask-links";
import { askPlainWords, type AskMarker } from "@repo/chat-core/ask-markdown";
import {
  AI_REPORT_COPY,
  ASK_COPY,
  ASK_EFFORT_COPY,
  ASK_FEEDBACK_COPY,
  ASK_FEEDBACK_REASONS,
  ASK_HISTORY_COPY,
  askAnswerEntities,
  askFeedbackReportReason,
  askLeftOutLines,
  askOffersThinkHarder,
  askQuestionShown,
  askUnavailableLine,
  askUnavailableOffersRetry,
  moreLabel,
  type AiReportReason,
  type AskAnswer,
  type AskLink,
  type AskSource,
} from "@repo/validation";
import { ownOrigins } from "../chat/own-link";
import { Button } from "../ui/button";
import { Chip } from "../ui/chip";
import { cn } from "../ui/cn";
import { copyText } from "../ui/copy";
import { useFailureToast } from "../ui/failure-toast";
import { FOCUS_CLASS } from "../ui/focus";
import { IconButton } from "../ui/icon-button";
import { MoreMenu, type MenuEntry } from "../ui/menu";
import { S, type SymbolIcon } from "../ui/symbol";
import { AskAnswerCards, AskCardFold, AskProposalCard } from "./ask-card";
import { AskLinksCard } from "./ask-links-card";
import { AskMarkdown, AskPreviewMarkdown } from "./ask-markdown";
import { AskSteps } from "./ask-steps";
import { ReportAnswerDialog } from "./report-answer-dialog";
import {
  AskSourceList,
  AskSourcesButton,
  AskSourcesFold,
  CitationMarker,
  SourceOpened,
} from "./ask-sources";
import { AskAttachedChips, AskQuestionPhotos } from "./ask-attach";

/** An answer with no sources to fold. */
const NO_SOURCES: readonly AskSource[] = [];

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
  icon: SymbolIcon;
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
        icon={S.excused}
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
        icon={S.excused}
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
  return <AskNotice icon={S.time} line={line} />;
}

/**
 * One turn of the conversation (R11Answer): what the member asked, then what
 * Frapp came back with. Who said what is told by shape: the question is a
 * bubble on the right, the answer plain text on the left with no frame, as
 * ChatGPT, Claude and Perplexity draw it.
 *
 * Above the answer one quiet line says how long Frapp thought; under it the
 * numbered sources, then a quiet row: Copy, the thumbs, and "..." holding
 * Think harder and Report this (Paul, 2026-11-13: "report shouldn't be so
 * obvious"). A request comes back as its card (`./ask-card`, 3E6), in
 * place of an answer or under one.
 */
export function AskTurn({
  exchange,
  busy,
  onRetry,
  onThinkHarder,
  onAnswerConsent,
  cards,
  quoted = false,
}: {
  exchange: AskExchange;
  /**
   * The question is quoted by whatever draws the turn (a channel's private
   * row, #7370), so no bubble is drawn for it here.
   */
  quoted?: boolean;
  /** What a turn's cards record as they are decided (`useAsk`). */
  cards: AskTurnCards;
  /** Another turn is being answered, so asking this one again waits. */
  busy: boolean;
  onRetry: () => void;
  onThinkHarder: () => void;
  /** Opens Meet Frapp Intelligence again, for a turn it wasn't on for. */
  onAnswerConsent: () => void;
}) {
  const answer =
    exchange.phase === "done" && !exchange.removed ? exchange.answer : null;
  return (
    <article className="fr:flex fr:flex-col fr:gap-3">
      {quoted ? null : (
        <div className="fr:flex fr:flex-col fr:gap-1.5">
          {/* What went with the question, over it (the canvas's screen 17). */}
          <AskQuestionPhotos photos={exchange.photos} />
          <AskAttachedChips
            chips={exchange.attached ?? []}
            className="fr:ml-auto fr:max-w-4/5 fr:justify-end"
          />
          <AskQuestionBubble>{exchange.question}</AskQuestionBubble>
        </div>
      )}
      <div aria-live="polite" className="fr:flex fr:flex-col fr:gap-3">
        {exchange.removed ? (
          // A kept answer taken out (#7425): one line, naming nothing it read.
          <p className="fr:m-0 fr:text-body fr:text-text-muted">
            {ASK_HISTORY_COPY.removedAnswer}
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
            <AskCardFold headline={null} resolution={{ kind: "gone" }} />
          )
        ) : null}
        <AskSteps turn={exchange} />
        {exchange.phase === "working" && exchange.preview ? (
          <StreamingText text={exchange.preview} />
        ) : null}
        {exchange.phase === "failed" && exchange.failure ? (
          <AskNotice
            icon={S.excused}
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
              // A kept answer is the one that was shown; its Think harder
              // belonged to the live turn.
              !exchange.kept && askOffersThinkHarder(answer, exchange.effort)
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
  AskConversation,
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
  return (
    <div className="fr:text-body fr:break-words fr:text-text">
      <AskPreviewMarkdown text={useSmoothText(text, paced)} />
    </div>
  );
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
  const actions = askId ? (
    <AnswerActions
      key={askId}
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
        <p className="fr:m-0 fr:text-body fr:text-text">{ASK_COPY.refused}</p>
        {actions}
      </>
    );
  }
  if (answer.status === "not_found") {
    // R15Ask: the app's own sentence, with Think harder under it, then the
    // quiet row: a "couldn't find that" can be rated and reported too.
    return (
      <div className="fr:flex fr:flex-col fr:items-start fr:gap-2">
        <p className="fr:m-0 fr:text-body fr:text-text">{ASK_COPY.not_found}</p>
        <Notes answer={answer} />
        {onThinkHarder ? (
          <Button size="small" pending={busy} onClick={onThinkHarder}>
            {ASK_EFFORT_COPY.action}
          </Button>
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
      {actions ?? <AskSourcesFold sources={answer.sources} />}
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
  const notes = [
    answer.unverified_citations > 0 ? ASK_COPY.unverified : null,
    answer.truncated ? ASK_COPY.truncated : null,
    ...askLeftOutLines(answer.left_out_messages, answer.unlinked_messages),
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
  const entities = askAnswerEntities(answer);
  const names = entities.some((entity) => entity.type === "channel");
  const channels: unknown = useChannels({ enabled: names }).data;
  const canOpenChannel = useCallback(
    (channelId: string) =>
      Array.isArray(channels) &&
      channels.some(
        (channel: { id?: unknown } | null) => channel?.id === channelId,
      ),
    [channels],
  );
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
    <div className="fr:text-body fr:break-words fr:text-text">
      <AskMarkdown
        text={answer.text}
        citations={answer.citations}
        entities={entities}
        links={links}
        marker={marker}
        canOpenChannel={canOpenChannel}
      />
    </div>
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
      <IconButton
        track="ask-answer: Copy"
        size="small"
        label={`Copy ${label.toLowerCase()}`}
        onClick={() => copyText(value, ASK_COPY.copied_answer, "Copy answer")}
      >
        <S.copy aria-hidden="true" />
      </IconButton>
    </div>
  );
}

/** What the answer's "..." is named for: "More for this answer". */
const ANSWER_NAME = "this answer";

/**
 * The quiet row under an answer (R11Answer): Copy, the thumbs, and "..."
 * with Think harder and Report this. Under it, what a thumbs down opens:
 * why, in one press, and the offer to send the answer to the Frapp team.
 * The thumbs are drawn only for an answer whose turn the server kept a
 * trace of (`answer.ask_id`).
 */
function AnswerActions({
  askId,
  answer,
  busy,
  onThinkHarder,
  sources = NO_SOURCES,
}: {
  askId: string;
  answer: AskAnswer;
  busy: boolean;
  onThinkHarder?: () => void;
  /** Folded into a button at the row's end, opening their list under it. */
  sources?: readonly AskSource[];
}) {
  const [sourcesOpen, setSourcesOpen] = useState(false);
  const sourceListId = useId();
  const thumbs = useAskThumbs(answer.ask_id);
  useFailureToast(thumbs.failure, {
    track: "Ask thumbs: failed",
    retry: thumbs.retry,
  });
  // Report this is open, on the reason a thumbs down already gave, if any.
  const [reporting, setReporting] = useState<{
    reason: AiReportReason | null;
  } | null>(null);
  // Reported by either way in; the offer under a thumbs down only folds the
  // reasons away when the report was sent from it, or on "Not now".
  const [reported, setReported] = useState(false);
  const [offerDone, setOfferDone] = useState(false);
  const [fromOffer, setFromOffer] = useState(false);
  const rating = thumbs.state.rating;
  const more: MenuEntry[] = [
    ...(onThinkHarder
      ? [
          {
            label: ASK_EFFORT_COPY.action,
            icon: <S.thinkHarder />,
            disabled: busy,
            onSelect: onThinkHarder,
          },
        ]
      : []),
    {
      label: reported ? AI_REPORT_COPY.reported : AI_REPORT_COPY.action,
      icon: <S.report />,
      disabled: reported,
      onSelect: () => {
        setFromOffer(false);
        setReporting({ reason: null });
      },
    },
  ];
  return (
    <div className="fr:flex fr:flex-col fr:gap-2">
      <div className="fr:-ml-2 fr:flex fr:items-center">
        {answer.status === "answered" && answer.text ? (
          <IconButton
            size="small"
            label={ASK_COPY.copy_answer}
            onClick={() =>
              copyText(
                askPlainWords(answer),
                ASK_COPY.copied_answer,
                "Copy answer",
              )
            }
          >
            <S.copy aria-hidden="true" />
          </IconButton>
        ) : null}
        {answer.ask_id ? (
          <>
            <IconButton
              size="small"
              label={ASK_FEEDBACK_COPY.up}
              aria-pressed={rating === "up"}
              onClick={() => thumbs.rate("up")}
            >
              <S.thumbsUp
                aria-hidden="true"
                fill={rating === "up" ? "currentColor" : "none"}
              />
            </IconButton>
            <IconButton
              size="small"
              label={ASK_FEEDBACK_COPY.down}
              aria-pressed={rating === "down"}
              onClick={() => {
                setOfferDone(false);
                thumbs.rate("down");
              }}
            >
              <S.thumbsDown
                aria-hidden="true"
                fill={rating === "down" ? "currentColor" : "none"}
              />
            </IconButton>
          </>
        ) : null}
        <MoreMenu label={moreLabel(ANSWER_NAME)} size="small" entries={more} />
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
        <AskSourceList sources={sources} id={sourceListId} />
      ) : null}
      {rating === "up" ? (
        <p className="fr:m-0 fr:text-meta fr:text-text-muted">
          {ASK_FEEDBACK_COPY.thanks}
        </p>
      ) : rating === "down" && offerDone ? (
        // "Not now", or a report sent from the offer, folds the reasons away.
        <p className="fr:m-0 fr:text-meta fr:text-text-muted">
          {ASK_FEEDBACK_COPY.thanks}
        </p>
      ) : rating === "down" ? (
        <div className="fr:flex fr:flex-col fr:gap-2">
          <p className="fr:m-0 fr:text-meta fr:text-text-muted">
            {ASK_FEEDBACK_COPY.prompt}
          </p>
          <div className="fr:flex fr:flex-wrap fr:gap-1.5 fr:pointer-coarse:gap-x-2 fr:pointer-coarse:gap-y-4.5">
            {ASK_FEEDBACK_REASONS.map((reason) => (
              <Chip
                key={reason}
                pressed={thumbs.state.reason === reason}
                onPress={() => thumbs.giveReason(reason)}
              >
                {ASK_FEEDBACK_COPY.reasons[reason]}
              </Chip>
            ))}
          </div>
          {/* Only when a report would keep the answer (it came with its
              receipt), and not once it is reported. */}
          {answer.report_receipt && !reported ? (
            <div className="fr:flex fr:flex-wrap fr:items-center fr:gap-2 fr:pointer-coarse:gap-y-4.5">
              <p className="fr:m-0 fr:text-meta fr:text-text-muted">
                {ASK_FEEDBACK_COPY.send.line}
              </p>
              <Button
                size="small"
                onClick={() => {
                  setFromOffer(true);
                  setReporting({
                    reason: thumbs.state.reason
                      ? askFeedbackReportReason(thumbs.state.reason)
                      : null,
                  });
                }}
              >
                {ASK_FEEDBACK_COPY.send.action}
              </Button>
              <Button
                size="small"
                variant="quiet"
                onClick={() => setOfferDone(true)}
              >
                {ASK_FEEDBACK_COPY.send.dismiss}
              </Button>
            </div>
          ) : null}
        </div>
      ) : null}
      {reporting ? (
        <ReportAnswerDialog
          askId={askId}
          receipt={answer.report_receipt ?? null}
          initialReason={reporting.reason}
          onClose={() => setReporting(null)}
          onReported={() => {
            setReported(true);
            if (fromOffer) setOfferDone(true);
          }}
        />
      ) : null}
    </div>
  );
}
