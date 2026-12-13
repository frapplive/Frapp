import {
  createContext,
  useCallback,
  useContext,
  useState,
  type ReactNode,
} from "react";
import { Linking, Pressable, StyleSheet, Text, View } from "react-native";
import {
  useAskSignal,
  useAskThumbs,
  useChannels,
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
  askAnswerEntities,
  askFeedbackReportReason,
  askLeftOutLine,
  askOffersThinkHarder,
  askQuestionShown,
  askSourceBackworkId,
  askSourceChip,
  askUnavailableLine,
  askUnavailableOffersRetry,
  canOpenAskSource,
  moreLabel,
  type AiReportReason,
  type AskAnswer,
  type AskSource,
} from "@repo/validation";
import { color, font, radius, size, space, text } from "../theme";
import { Button, IconButton } from "../ui/button";
import { Chip } from "../ui/chip";
import { copyText } from "../ui/copy";
import { MoreMenu, type MenuEntry } from "../ui/menu";
import { useAccent, useUi } from "../ui/provider";
import { Symbol, type SymbolName } from "../ui/symbol";
import { touchReach } from "../ui/touch";
import { askSourceOpening } from "@/lib/ask/source-route";
import { AskAnswerCards, AskCardFold, AskProposalCard } from "./ask-card";
import { AskMarkdown, AskPreviewMarkdown } from "./ask-markdown";
import { AskSteps } from "./ask-steps";
import { ReportAnswerSheet } from "./report-answer-sheet";
import { usePointWords } from "@repo/hooks/use-point-words";

/**
 * How the turns on the page open what an answer points at, given once by
 * the page (`ask-screen.tsx`): a source (`useAskSourceOpener`), and a
 * channel the answer names.
 */
export interface AskOpeners {
  /** Opens a source of the turn `owner` (its exchange's id). */
  openSource: (owner: string, source: AskSource) => void;
  /** `<owner>:<source id>` while a file's link is fetched. */
  openingKey: string | null;
  openChannel: (channelId: string) => void;
}

const OpenersContext = createContext<AskOpeners | null>(null);

/** Gives the turns under it their openers. */
export const AskOpenersProvider = OpenersContext.Provider;

/** The turn being drawn, so a source knows whose it is. */
const TurnContext = createContext<string>("");

/** Called when a source under this answer is opened, to count it. */
const SourceOpened = createContext<(() => void) | null>(null);

/**
 * What the member asked, in a bubble on the right in the chapter's colour
 * (R11Answer). A long paste folds behind Show more (`askQuestionShown`).
 * Web's `AskQuestionBubble` mirrored.
 */
export function AskQuestionBubble({ children }: { children: string }) {
  const accent = useAccent();
  const { text: words, long } = askQuestionShown(children);
  const [open, setOpen] = useState(false);
  return (
    <View style={styles.question}>
      <View
        accessibilityRole="header"
        style={[
          styles.bubble,
          { borderColor: accent.border, backgroundColor: accent.subtleBg },
        ]}
      >
        <Text
          style={styles.bubbleWords}
          numberOfLines={long && !open ? 6 : undefined}
        >
          {words}
        </Text>
      </View>
      {long ? (
        <Pressable
          accessibilityRole="button"
          accessibilityState={{ expanded: open }}
          hitSlop={touchReach(space[5])}
          onPress={() => setOpen((was) => !was)}
        >
          <Text style={styles.more}>
            {open ? ASK_COPY.question_less : ASK_COPY.question_more}
          </Text>
        </Pressable>
      ) : null}
    </View>
  );
}

/**
 * A line where the answer would be, when Frapp couldn't answer (R15Ask):
 * a symbol, the app's own sentence, and the one thing to do, if any. Quiet,
 * never red, as Obvious draws a failed answer.
 */
function AskNotice({
  symbol,
  line,
  action,
}: {
  symbol: SymbolName;
  line: string;
  action?: ReactNode;
}) {
  return (
    <View style={styles.notice}>
      <Symbol name={symbol} tint={color.textMuted} />
      <Text style={styles.noticeLine}>{line}</Text>
      {action}
    </View>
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
        symbol="unavailable"
        line={line}
        action={
          <Button
            size="base"
            variant="main"
            label={ASK_COPY.consent_action}
            pending={busy}
            onPress={onAnswerConsent}
          />
        }
      />
    );
  }
  if (askUnavailableOffersRetry(answer.reason)) {
    return (
      <AskNotice
        symbol="unavailable"
        line={line}
        action={
          <Button
            size="base"
            label={ASK_COPY.try_again}
            pending={busy}
            onPress={onRetry}
          />
        }
      />
    );
  }
  // The two limits say when it is back; the chapter's switch says who.
  return <AskNotice symbol="waiting" line={line} />;
}

/**
 * One turn of the conversation (R11Answer): what the member asked, then
 * what Frapp came back with. Web's `AskTurn` mirrored. Who said what is told
 * by shape: the question is a bubble on the right, the answer plain text on
 * the left with no frame, as ChatGPT, Claude and Perplexity draw it.
 *
 * Above the answer one quiet line says how long Frapp thought; under it the
 * numbered sources, then a quiet row: Copy, the thumbs, and "..." holding
 * Think harder and Report this (Paul, 2026-11-13: "report shouldn't be so
 * obvious"). A request comes back as its card (`./ask-card`, 3E7), in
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
  const answer = exchange.phase === "done" ? exchange.answer : null;
  if (exchange.removed) {
    // A kept answer taken out (#7369, #7425): one muted line in its place,
    // which never says what kind of thing went.
    return (
      <View style={styles.turn}>
        <AskQuestionBubble>{exchange.question}</AskQuestionBubble>
        <Text style={styles.meta}>{ASK_HISTORY_COPY.removedAnswer}</Text>
      </View>
    );
  }
  return (
    <TurnContext.Provider value={exchange.id}>
      <View style={styles.turn}>
        <AskQuestionBubble>{exchange.question}</AskQuestionBubble>
        <View accessibilityLiveRegion="polite" style={styles.reply}>
          {exchange.keptCard ? (
            <KeptCard
              exchange={exchange}
              suggestionId={exchange.keptCard.suggestionId}
              cards={cards}
            />
          ) : null}
          <AskSteps turn={exchange} />
          {exchange.phase === "working" && exchange.preview ? (
            <StreamingText text={exchange.preview} />
          ) : null}
          {exchange.phase === "failed" && exchange.failure ? (
            <AskNotice
              symbol="unavailable"
              line={exchange.failure.message}
              action={
                exchange.failure.retryable ? (
                  <Button
                    size="base"
                    label={ASK_COPY.try_again}
                    pending={busy}
                    onPress={onRetry}
                  />
                ) : undefined
              }
            />
          ) : null}
          {exchange.phase === "done" && exchange.proposal ? (
            <AskProposalCard
              proposal={exchange.proposal}
              resolution={exchange.resolution}
              onProposal={(proposal) =>
                cards.setProposal(exchange.id, proposal)
              }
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
                // A kept answer is read back as it was shown: Think harder,
                // the thumbs and Report belong to the live turn.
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
        </View>
      </View>
    </TurnContext.Provider>
  );
}

/**
 * The card a kept turn ended in (#7369), read back as it stands now: still
 * waiting, it is the live card again, its end recorded like any other;
 * made, dismissed or run out, the fold the cards draw for what the server
 * says became of it (#7740); never saved, "no longer waiting".
 */
function KeptCard({
  exchange,
  suggestionId,
  cards,
}: {
  exchange: AskExchange;
  suggestionId: string | null;
  cards: AskTurnCards;
}) {
  if (!suggestionId) {
    return <AskCardFold headline={null} resolution={{ kind: "gone" }} />;
  }
  return (
    <AskAnswerCards
      ids={[suggestionId]}
      ended={exchange.cards ?? NO_ENDS}
      onEnded={(id, end) => cards.resolveCard(exchange.id, id, end)}
    />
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
function StreamingText({ text: words }: { text: string }) {
  const { reduceMotion } = useUi();
  const [paced] = useState(() => !reduceMotion);
  return <AskPreviewMarkdown text={useSmoothText(words, paced)} />;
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
        <Text style={styles.words}>{ASK_COPY.refused}</Text>
        {actions}
      </>
    );
  }
  if (answer.status === "not_found") {
    // R15Ask: the app's own sentence, with Think harder under it, then the
    // quiet row: a "couldn't find that" can be rated and reported too.
    return (
      <View style={styles.notFound}>
        <Text style={styles.words}>{ASK_COPY.not_found}</Text>
        <Notes answer={answer} />
        {onThinkHarder ? (
          <Button
            size="base"
            label={ASK_EFFORT_COPY.action}
            pending={busy}
            onPress={onThinkHarder}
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
      </View>
    );
  }
  const body = (
    <>
      {answer.text ? <AnswerText answer={answer} /> : null}
      {answer.own_words ? (
        <Text style={styles.meta}>{ASK_COPY.own_words}</Text>
      ) : null}
      <Notes answer={answer} />
      {answer.sources.length > 0 ? (
        <View
          accessibilityRole="list"
          accessibilityLabel={ASK_COPY.sources}
          style={styles.chips}
        >
          {answer.sources.map((source, index) => (
            <SourceChip key={source.id} number={index + 1} source={source} />
          ))}
        </View>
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
    <View style={styles.notes}>
      {notes.map((note) => (
        <Text key={note} style={styles.meta}>
          {note}
        </Text>
      ))}
    </View>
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
    <SourceOpened.Provider value={() => signal(askId, "source_opened")}>
      {children}
    </SourceOpened.Provider>
  );
}

/**
 * How one source opens, the one rule its marker and its chip both follow:
 * whether it opens at all (`canOpenAskSource`), whether its file's link is
 * being fetched, and the press, which counts `source_opened`. A file pressed
 * while another file's link is still out isn't counted: one browser opens
 * at a time, so that press opens nothing. A screen still opens then, and is
 * counted.
 */
function useSourceOpener(source: AskSource | undefined): {
  opens: boolean;
  pending: boolean;
  open: () => void;
} {
  const openers = useContext(OpenersContext);
  const owner = useContext(TurnContext);
  const opened = useContext(SourceOpened);
  const opens = !!source && !!openers && canOpenAskSource(source);
  const pending = !!source && openers?.openingKey === `${owner}:${source.id}`;
  return {
    opens,
    pending,
    open: () => {
      if (!source || !openers || !opens) return;
      const file = askSourceOpening(source)?.kind !== "route";
      if (!(file && openers.openingKey)) opened?.();
      openers.openSource(owner, source);
    },
  };
}

/** The answer's words, with a marker at each cited sentence. */
function AnswerText({ answer }: { answer: AskAnswer }) {
  const openers = useContext(OpenersContext);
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
      />
    ),
    [answer.sources],
  );
  return (
    <AskMarkdown
      text={answer.text}
      citations={answer.citations}
      entities={entities}
      marker={marker}
      canOpenChannel={canOpenChannel}
      onOpenChannel={openers?.openChannel}
    />
  );
}

/** A small squared number after the sentence it backs. */
function CitationMarker({
  number,
  source,
}: {
  number: number;
  source: AskSource | undefined;
}) {
  const { opens, open } = useSourceOpener(source);
  if (!source) return null;
  const { name } = askSourceChip(source);
  return (
    <Text
      accessibilityRole={opens ? "link" : undefined}
      accessibilityLabel={`Source ${number}: ${name}`}
      onPress={opens ? open : undefined}
      suppressHighlighting
      style={styles.marker}
    >
      {/* No-break spaces: the marker wraps whole, with the sentence it ends. */}
      {`\u00A0${number}\u00A0`}
    </Text>
  );
}

/**
 * One source as a chip (R11Answer): the number its markers carry, its name
 * and when it is from. What kind of source it is goes in its accessible
 * name, so a long thread stays short. A file is dimmed in place while its
 * link is fetched: no spinner (P4.2).
 */
function SourceChip({ number, source }: { number: number; source: AskSource }) {
  const { opens, pending, open } = useSourceOpener(source);
  const pointWords = usePointWords();
  const { name: words, when, meta } = askSourceChip(source, pointWords);
  const backwork = askSourceBackworkId(source) !== null;
  const label = [`Source ${number}: ${words}`, meta].filter(Boolean).join(", ");
  const face = (
    <>
      <Text style={styles.chipNumber}>{number}</Text>
      <Text style={styles.chipName} numberOfLines={1}>
        {words}
      </Text>
      {when ? <Text style={styles.chipWhen}>{when}</Text> : null}
      {backwork ? (
        <Symbol
          name="download"
          size="small"
          tint={pending ? color.textOff : color.textMuted}
        />
      ) : null}
    </>
  );
  if (!opens) {
    return (
      <View accessible accessibilityLabel={label} style={styles.chip}>
        {face}
      </View>
    );
  }
  return (
    <Pressable
      accessibilityRole={backwork ? "button" : "link"}
      accessibilityLabel={backwork ? `${label}. Download` : label}
      accessibilityState={{ busy: pending }}
      hitSlop={touchReach(size.chip)}
      onPress={open}
      style={({ pressed }) => [styles.chip, pressed && styles.chipPressed]}
    >
      {face}
    </Pressable>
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
    <View style={styles.contacts}>
      {contacts.map((contact) => (
        <View
          key={contact.user_id}
          accessibilityLabel={contact.name}
          style={styles.contact}
        >
          <Text style={styles.meta}>{contact.name}</Text>
          <View style={styles.contactCard}>
            {contact.phone ? (
              <ContactLine
                label="Phone"
                value={contact.phone}
                href={`tel:${contact.phone}`}
                first
              />
            ) : null}
            {contact.email ? (
              <ContactLine
                label="Email"
                value={contact.email}
                href={`mailto:${contact.email}`}
                first={!contact.phone}
              />
            ) : null}
          </View>
        </View>
      ))}
    </View>
  );
}

function ContactLine({
  label,
  value,
  href,
  first,
}: {
  label: string;
  value: string;
  href: string;
  first: boolean;
}) {
  return (
    <View style={[styles.contactLine, !first && styles.contactRule]}>
      <Text style={styles.contactLabel}>{label}</Text>
      <Text
        accessibilityRole="link"
        onPress={() => void Linking.openURL(href).catch(() => undefined)}
        style={styles.contactValue}
        numberOfLines={1}
      >
        {value}
      </Text>
      <IconButton
        size="base"
        symbol="copy"
        label={`Copy ${label.toLowerCase()}`}
        onPress={() => copyText(value, ASK_COPY.copied_answer)}
      />
    </View>
  );
}

/** What the answer's "..." is named for: "More for this answer". */
const ANSWER_NAME = "this answer";

/**
 * The quiet row under an answer (R11Answer): Copy, the thumbs, and "..."
 * with Think harder and Report this. Under it, what a thumbs down opens:
 * why, in one press, and the offer to send the answer to the Frapp team.
 * The thumbs are drawn only for an answer whose turn the server kept a
 * trace of (`answer.ask_id`). Web's `AnswerActions` mirrored; a thumb a
 * member gave wears the chapter's colour, as Feather's lines can't be
 * filled.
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
      onSelect: () => {
        setFromOffer(false);
        setReporting({ reason: null });
      },
    },
  ];
  return (
    <View style={styles.actions}>
      <View style={styles.actionRow}>
        {answer.status === "answered" && answer.text ? (
          <IconButton
            size="base"
            symbol="copy"
            label={ASK_COPY.copy_answer}
            onPress={() =>
              copyText(askPlainWords(answer.text), ASK_COPY.copied_answer)
            }
          />
        ) : null}
        {answer.ask_id ? (
          <>
            <IconButton
              size="base"
              symbol="thumbsUp"
              label={ASK_FEEDBACK_COPY.up}
              tone={rating === "up" ? "on" : "plain"}
              onPress={() => thumbs.rate("up")}
            />
            <IconButton
              size="base"
              symbol="thumbsDown"
              label={ASK_FEEDBACK_COPY.down}
              tone={rating === "down" ? "on" : "plain"}
              onPress={() => {
                setOfferDone(false);
                thumbs.rate("down");
              }}
            />
          </>
        ) : null}
        <MoreMenu label={moreLabel(ANSWER_NAME)} size="base" entries={more} />
      </View>
      {thumbs.failed ? (
        <Text accessibilityRole="alert" style={styles.failed}>
          {ASK_FEEDBACK_COPY.failed}
        </Text>
      ) : rating === "up" || (rating === "down" && offerDone) ? (
        // "Not now", or a report sent from the offer, folds the reasons away.
        <Text style={styles.meta}>{ASK_FEEDBACK_COPY.thanks}</Text>
      ) : rating === "down" ? (
        <View style={styles.offer}>
          <Text style={styles.meta}>{ASK_FEEDBACK_COPY.prompt}</Text>
          <View style={styles.reasons}>
            {ASK_FEEDBACK_REASONS.map((reason) => (
              <Chip
                key={reason}
                label={ASK_FEEDBACK_COPY.reasons[reason]}
                pressed={thumbs.state.reason === reason}
                onPress={() => thumbs.giveReason(reason)}
              />
            ))}
          </View>
          {/* Only when a report would keep the answer (it came with its
              receipt), and not once it is reported. */}
          {answer.report_receipt && !reported ? (
            <View style={styles.sendOffer}>
              <Text style={styles.meta}>{ASK_FEEDBACK_COPY.send.line}</Text>
              <View style={styles.sendButtons}>
                <Button
                  size="base"
                  label={ASK_FEEDBACK_COPY.send.action}
                  onPress={() => {
                    setFromOffer(true);
                    setReporting({
                      reason: thumbs.state.reason
                        ? askFeedbackReportReason(thumbs.state.reason)
                        : null,
                    });
                  }}
                />
                <Button
                  size="base"
                  label={ASK_FEEDBACK_COPY.send.dismiss}
                  onPress={() => setOfferDone(true)}
                />
              </View>
            </View>
          ) : null}
        </View>
      ) : null}
      {reporting ? (
        <ReportAnswerSheet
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
    </View>
  );
}

const styles = StyleSheet.create({
  turn: { gap: space[3] },
  reply: { gap: space[3] },
  question: {
    alignSelf: "flex-end",
    alignItems: "flex-end",
    maxWidth: "80%",
    gap: space[1],
  },
  bubble: {
    borderWidth: 1,
    borderRadius: radius.bubble,
    borderBottomRightRadius: radius.bubbleTucked,
    paddingHorizontal: space[3.5],
    paddingVertical: space[2],
  },
  bubbleWords: { ...text("label"), color: color.text },
  more: {
    ...text("meta"),
    color: color.textMuted,
    paddingHorizontal: space[1],
  },
  notice: {
    flexDirection: "row",
    alignItems: "center",
    gap: space[3],
    borderRadius: radius.group,
    borderWidth: 1,
    borderColor: color.line,
    backgroundColor: color.raised,
    paddingHorizontal: size.controlInset,
    paddingVertical: space[2.5],
  },
  noticeLine: { flex: 1, ...text("label"), color: color.text },
  words: { ...text("body"), color: color.text },
  meta: { ...text("meta"), color: color.textMuted },
  failed: { ...text("meta"), color: color.bad },
  notFound: { alignItems: "flex-start", gap: space[2] },
  notes: { gap: space[1] },
  marker: {
    ...text("small", "semibold"),
    color: color.textMuted,
    backgroundColor: color.fillActive,
  },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: space[1.5] },
  chip: {
    flexDirection: "row",
    alignItems: "center",
    gap: space[1.5],
    maxWidth: "100%",
    height: size.chip,
    paddingLeft: space[1.5],
    paddingRight: space[2.5],
    borderRadius: radius.chip,
    borderWidth: 1,
    borderColor: color.lineStrong,
  },
  chipPressed: { backgroundColor: color.fillActive },
  chipNumber: {
    ...text("small", "semibold"),
    color: color.textMuted,
    backgroundColor: color.fillActive,
    borderRadius: radius.bar,
    paddingHorizontal: space[1],
    fontVariant: ["tabular-nums"],
    overflow: "hidden",
  },
  chipName: {
    flexShrink: 1,
    ...text("meta"),
    fontFamily: font.semibold,
    color: color.text,
  },
  chipWhen: { ...text("meta"), color: color.textMuted },
  contacts: { gap: space[3] },
  contact: { gap: space[1.5] },
  contactCard: {
    overflow: "hidden",
    borderRadius: radius.group,
    borderWidth: 1,
    borderColor: color.line,
    backgroundColor: color.raised,
  },
  contactLine: {
    flexDirection: "row",
    alignItems: "center",
    gap: space[3],
    minHeight: size.rowCompact,
    paddingHorizontal: size.controlInset,
  },
  contactRule: {
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: color.line,
  },
  contactLabel: { width: space[16], ...text("meta"), color: color.textMuted },
  contactValue: { flex: 1, ...text("label"), color: color.text },
  actions: { gap: space[2] },
  actionRow: {
    flexDirection: "row",
    alignItems: "center",
    marginLeft: -space[2],
  },
  offer: { gap: space[2] },
  reasons: { flexDirection: "row", flexWrap: "wrap", gap: space[1.5] },
  sendOffer: { gap: space[2] },
  sendButtons: { flexDirection: "row", flexWrap: "wrap", gap: space[2] },
});
