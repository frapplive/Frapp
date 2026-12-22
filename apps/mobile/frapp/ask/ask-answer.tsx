import { useCallback, useState, type ReactNode } from "react";
import { Linking, Pressable, StyleSheet, Text, View } from "react-native";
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
import { webAppOrigin } from "@/lib/onboarding/chapter-wizard/invite-link";
import { color, radius, size, space, text } from "../theme";
import { Button, IconButton } from "../ui/button";
import { Chip } from "../ui/chip";
import { copyText } from "../ui/copy";
import { MoreMenu, type MenuEntry } from "../ui/menu";
import { useAccent, useUi } from "../ui/provider";
import { Symbol, type SymbolName } from "../ui/symbol";
import { touchReach } from "../ui/touch";
import { AskAnswerCards, AskCardFold, AskProposalCard } from "./ask-card";
import { AskLinksCard } from "./ask-links-card";
import { AskMarkdown, AskPreviewMarkdown } from "./ask-markdown";
import {
  AskSourceList,
  AskSourceOpened,
  AskSourceOwner,
  AskSourcesButton,
  AskSourcesFold,
  CitationMarker,
  useAskOpeners,
} from "./ask-sources";
import { AskAttachedChips, AskQuestionPhotos } from "./ask-attach";
import { AskSteps } from "./ask-steps";
import { ReportAnswerSheet } from "./report-answer-sheet";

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
  const answer = exchange.phase === "done" ? exchange.answer : null;
  if (exchange.removed) {
    // A kept answer taken out (#7369, #7425): one muted line in its place,
    // which never says what kind of thing went.
    return (
      <View style={styles.turn}>
        {quoted ? null : (
          <AskQuestionBubble>{exchange.question}</AskQuestionBubble>
        )}
        <Text style={styles.meta}>{ASK_HISTORY_COPY.removedAnswer}</Text>
      </View>
    );
  }
  return (
    <AskSourceOwner value={exchange.id}>
      <View style={styles.turn}>
        {quoted ? null : (
          <View style={styles.asked}>
            {/* What went with the question, over it (the canvas's screen 17). */}
            <AskQuestionPhotos photos={exchange.photos} />
            <AskAttachedChips chips={exchange.attached ?? []} end />
            <AskQuestionBubble>{exchange.question}</AskQuestionBubble>
          </View>
        )}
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
    </AskSourceOwner>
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

const NO_SOURCES: readonly AskSource[] = [];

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
  const links = useAskLinks(answer, [webAppOrigin()]);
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
      {answer.text ? <AnswerText answer={answer} links={links} /> : null}
      {answer.own_words ? (
        <Text style={styles.meta}>{ASK_COPY.own_words}</Text>
      ) : null}
      {links.length > 0 ? <AskLinksCard answer={answer} links={links} /> : null}
      <Notes answer={answer} />
      <AskContacts answer={answer} />
      {cards}
      {/* The sources fold into a count at the end of the row (Paul,
          2026-12-15); an answer with no row keeps the count alone. */}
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
    <AskSourceOpened value={() => signal(askId, "source_opened")}>
      {children}
    </AskSourceOpened>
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
  const openers = useAskOpeners();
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
      links={links}
      marker={marker}
      canOpenChannel={canOpenChannel}
      onOpenChannel={openers?.openChannel}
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
        track="ask-answer: Copy"
        size="base"
        symbol="copy"
        label={`Copy ${label.toLowerCase()}`}
        onPress={() =>
          copyText(value, ASK_COPY.copied_answer, "Copy answer part")
        }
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
 * member gave wears the chapter's colour, as an `on` button does.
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
  const sources = answer.status === "answered" ? answer.sources : NO_SOURCES;
  const [sourcesOpen, setSourcesOpen] = useState(false);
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
              copyText(
                askPlainWords(answer),
                ASK_COPY.copied_answer,
                "Copy answer",
              )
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
        {sources.length > 0 ? (
          <View style={styles.sourcesButton}>
            <AskSourcesButton
              sources={sources}
              open={sourcesOpen}
              onToggle={() => setSourcesOpen((was) => !was)}
            />
          </View>
        ) : null}
      </View>
      {sourcesOpen && sources.length > 0 ? (
        <AskSourceList sources={sources} />
      ) : null}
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
  asked: { gap: space[1.5] },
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
    flexWrap: "wrap",
    alignItems: "center",
    marginLeft: -space[2],
  },
  sourcesButton: { marginLeft: space[1.5] },
  offer: { gap: space[2] },
  reasons: { flexDirection: "row", flexWrap: "wrap", gap: space[1.5] },
  sendOffer: { gap: space[2] },
  sendButtons: { flexDirection: "row", flexWrap: "wrap", gap: space[2] },
});
