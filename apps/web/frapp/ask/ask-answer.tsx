"use client";

import Link from "next/link";
import {
  CircleMinus,
  Clock,
  Copy,
  Download,
  Flag,
  Lightbulb,
  ThumbsDown,
  ThumbsUp,
  type LucideIcon,
} from "lucide-react";
import {
  createContext,
  useCallback,
  useContext,
  useLayoutEffect,
  useRef,
  useState,
  type ComponentPropsWithRef,
  type ReactNode,
  type Ref,
} from "react";
import {
  useAskSignal,
  useAskThumbs,
  useChannels,
  useFetchBackworkResource,
  useMinutesMeetings,
  useSmoothText,
  type AskConversation,
  type AskExchange,
} from "@repo/hooks";
import { askPlainWords, type AskMarker } from "@repo/chat-core/ask-markdown";
import {
  AI_REPORT_COPY,
  ASK_COPY,
  ASK_EFFORT_COPY,
  ASK_FEEDBACK_COPY,
  ASK_FEEDBACK_REASONS,
  ASK_HISTORY_COPY,
  ASK_SOURCE_OPEN_FAILED,
  askAnswerEntities,
  askFeedbackReportReason,
  askLeftOutLine,
  askOffersThinkHarder,
  askQuestionShown,
  askSourceBackworkId,
  askSourceChip,
  askSourceOpenTarget,
  askUnavailableLine,
  askUnavailableOffersRetry,
  moreLabel,
  type AiReportReason,
  type AskAnswer,
  type AskSource,
} from "@repo/validation";
import { Button } from "../ui/button";
import { Chip } from "../ui/chip";
import { cn } from "../ui/cn";
import { copyText } from "../ui/copy";
import { FOCUS_CLASS } from "../ui/focus";
import { HoverWord } from "../ui/hover-word";
import { IconButton } from "../ui/icon-button";
import { MoreMenu, type MenuEntry } from "../ui/menu";
import { toast } from "../ui/toast";
import { AskAnswerCards, AskCardFold, AskProposalCard } from "./ask-card";
import { AskMarkdown, AskPreviewMarkdown } from "./ask-markdown";
import { AskSteps } from "./ask-steps";
import { ReportAnswerDialog } from "./report-answer-dialog";
import { saveBackworkFile } from "../resources/backwork/backwork-file";
import { askSourceHref } from "./source-href";
import { usePointWords } from "@repo/hooks/use-point-words";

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
}) {
  const answer =
    exchange.phase === "done" && !exchange.removed ? exchange.answer : null;
  return (
    <article className="fr:flex fr:flex-col fr:gap-3">
      <AskQuestionBubble>{exchange.question}</AskQuestionBubble>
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
    <div className="fr:text-body fr:break-words fr:whitespace-pre-wrap fr:text-text">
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
  const actions = askId ? (
    <AnswerActions
      key={askId}
      askId={askId}
      answer={answer}
      busy={busy}
      onThinkHarder={onThinkHarder}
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
      {answer.text ? <AnswerText answer={answer} /> : null}
      {answer.own_words ? (
        <p className="fr:m-0 fr:text-meta fr:text-text-muted">
          {ASK_COPY.own_words}
        </p>
      ) : null}
      <Notes answer={answer} />
      {answer.sources.length > 0 ? (
        <ol
          aria-label={ASK_COPY.sources}
          className="fr:m-0 fr:flex fr:list-none fr:flex-wrap fr:gap-1.5 fr:p-0"
        >
          {answer.sources.map((source, index) => (
            <SourceChip key={source.id} number={index + 1} source={source} />
          ))}
        </ol>
      ) : null}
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

/** Called when a source under this answer is opened, to count it. */
const SourceOpened = createContext<(() => void) | null>(null);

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
function AnswerText({ answer }: { answer: AskAnswer }) {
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
    (placed: AskMarker) => (
      <CitationMarker
        number={placed.source + 1}
        source={answer.sources[placed.source]}
        quote={answer.citations[placed.index]?.quote ?? ""}
      />
    ),
    [answer.sources, answer.citations],
  );
  return (
    <div className="fr:text-body fr:break-words fr:whitespace-pre-wrap fr:text-text">
      <AskMarkdown
        text={answer.text}
        citations={answer.citations}
        entities={entities}
        marker={marker}
        canOpenChannel={canOpenChannel}
      />
    </div>
  );
}

/** A marker's look: a small squared number after the sentence it backs. */
const MARKER_CLASS =
  "fr:mx-0.5 fr:inline-flex fr:h-4.5 fr:min-w-4.5 fr:items-center fr:justify-center fr:rounded-mark fr:border-0 fr:bg-fill-active fr:px-1 fr:align-text-top fr:text-small fr:font-semibold fr:text-text-muted fr:no-underline";

/** A source chip's look. */
const SOURCE_CHIP_CLASS =
  "fr:inline-flex fr:h-chip fr:max-w-full fr:items-center fr:gap-1.5 fr:rounded-chip fr:border fr:border-line-strong fr:bg-transparent fr:pr-2.5 fr:pl-1.5 fr:text-meta fr:text-text fr:no-underline";

/**
 * How one source opens, the one rule its marker and its chip both follow: a
 * backwork file downloads, a source with a page opens it as a link that
 * counts `source_opened`, and any other is plain text. `children` is drawn
 * with whether a download is being fetched. Any other props (a `HoverWord`'s
 * ref and handlers) go on the element itself.
 */
function SourceOpener({
  source,
  label,
  className,
  pressClassName,
  children,
  ...rest
}: Omit<ComponentPropsWithRef<"button">, "children" | "className"> & {
  source: AskSource;
  /** Its accessible name: "Source 2: Chapter, Minutes, November 15". */
  label: string;
  className: string;
  /** Added when it opens something. */
  pressClassName: string;
  children: (pending: boolean) => ReactNode;
}) {
  const opened = useContext(SourceOpened);
  const fetchResource = useFetchBackworkResource();
  const [pending, setPending] = useState(false);
  // Minutes open on their meeting's page (3B12, #7290), found in the
  // minutes list, which is read only for a minutes source.
  const minutes = useMinutesMeetings({
    enabled: askSourceOpenTarget(source)?.type === "meeting",
  });
  const href = askSourceHref(source, minutes.byId);
  const backworkId = askSourceBackworkId(source);
  const pressableClass = cn(className, pressClassName, FOCUS_CLASS);
  if (backworkId) {
    // The answer never carries a link: a press asks for a fresh signed one,
    // so the member's access is checked again at that moment. The tab is
    // opened inside the press, before the fetch, so a popup blocker lets it
    // through; it is closed again if the file can't be had.
    return (
      <button
        type="button"
        {...rest}
        className={cn(pressableClass, "fr:cursor-pointer")}
        aria-label={`${label}. Download`}
        aria-busy={pending}
        onClick={() => {
          if (pending) return;
          opened?.();
          setPending(true);
          void saveBackworkFile(fetchResource, backworkId)
            .catch(() => toast({ line: ASK_SOURCE_OPEN_FAILED }))
            .finally(() => setPending(false));
        }}
      >
        {children(pending)}
      </button>
    );
  }
  const { ref, ...props } = rest;
  if (href) {
    return (
      <Link
        {...(props as ComponentPropsWithRef<"a">)}
        ref={ref as unknown as Ref<HTMLAnchorElement>}
        href={href}
        className={pressableClass}
        aria-label={label}
        onClick={() => opened?.()}
      >
        {children(false)}
      </Link>
    );
  }
  return (
    <span
      {...(props as ComponentPropsWithRef<"span">)}
      ref={ref as unknown as Ref<HTMLSpanElement>}
      className={className}
      aria-label={label}
    >
      {children(false)}
    </span>
  );
}

function CitationMarker({
  number,
  source,
  quote,
}: {
  number: number;
  source: AskSource | undefined;
  quote: string;
}) {
  if (!source) return null;
  const { name } = askSourceChip(source);
  // The words found in the source, on hover, so the claim can be checked.
  return (
    <HoverWord word={quote ? `${name}: "${quote}"` : name}>
      <SourceOpener
        source={source}
        label={`Source ${number}: ${name}`}
        className={MARKER_CLASS}
        pressClassName="fr:hover:text-text"
      >
        {() => number}
      </SourceOpener>
    </HoverWord>
  );
}

/**
 * One source as a chip (R11Answer): the number its markers carry, its name
 * and when it is from. What kind of source it is goes in its accessible
 * name, so a long thread stays short.
 */
function SourceChip({ number, source }: { number: number; source: AskSource }) {
  const pointWords = usePointWords();
  const { name: words, when, meta } = askSourceChip(source, pointWords);
  const backwork = askSourceBackworkId(source) !== null;
  return (
    <li className="fr:max-w-full fr:min-w-0">
      <SourceOpener
        source={source}
        label={[`Source ${number}: ${words}`, meta].filter(Boolean).join(", ")}
        className={SOURCE_CHIP_CLASS}
        pressClassName="fr:transition-colors fr:hover:bg-fill-hover"
      >
        {(pending) => (
          <>
            <span
              aria-hidden="true"
              className="fr:shrink-0 fr:rounded-bar fr:bg-fill-active fr:px-1 fr:text-small fr:font-semibold fr:text-text-muted fr:tabular-nums"
            >
              {number}
            </span>
            <span className="fr:min-w-0 fr:truncate fr:font-semibold">
              {words}
            </span>
            {when ? (
              <span className="fr:shrink-0 fr:text-text-muted">{when}</span>
            ) : null}
            {backwork ? (
              // Dimmed in place while its link is fetched: no spinner (P4.2).
              <Download
                aria-hidden="true"
                className={cn(
                  "fr:size-icon-small fr:shrink-0",
                  pending ? "fr:text-text-off" : "fr:text-text-muted",
                )}
              />
            ) : null}
          </>
        )}
      </SourceOpener>
    </li>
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
        size="small"
        label={`Copy ${label.toLowerCase()}`}
        onClick={() => copyText(value, ASK_COPY.copied_answer)}
      >
        <Copy aria-hidden="true" />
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
}: {
  askId: string;
  answer: AskAnswer;
  busy: boolean;
  onThinkHarder?: () => void;
}) {
  const thumbs = useAskThumbs(answer.ask_id);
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
            icon: <Lightbulb />,
            disabled: busy,
            onSelect: onThinkHarder,
          },
        ]
      : []),
    {
      label: reported ? AI_REPORT_COPY.reported : AI_REPORT_COPY.action,
      icon: <Flag />,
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
              copyText(askPlainWords(answer.text), ASK_COPY.copied_answer)
            }
          >
            <Copy aria-hidden="true" />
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
              <ThumbsUp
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
              <ThumbsDown
                aria-hidden="true"
                fill={rating === "down" ? "currentColor" : "none"}
              />
            </IconButton>
          </>
        ) : null}
        <MoreMenu label={moreLabel(ANSWER_NAME)} size="small" entries={more} />
      </div>
      {thumbs.failed ? (
        <p role="alert" className="fr:m-0 fr:text-meta fr:text-bad">
          {ASK_FEEDBACK_COPY.failed}
        </p>
      ) : rating === "up" ? (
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
          <div className="fr:flex fr:flex-wrap fr:gap-1.5">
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
            <div className="fr:flex fr:flex-wrap fr:items-center fr:gap-2">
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
