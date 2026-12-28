import type { ReactNode } from "react";
import { MESSAGE_WORDS } from "@repo/validation";
import { cn } from "../ui/cn";
import { MessageBody } from "./message-body";
import { MessageCard } from "./message-card";
import { OnAccentContext } from "./on-accent";
import { ReplyBubble } from "@repo/ui/web/reply-quote";
import { RowByline, RowFace } from "./row-author";
import { EditedMark, PinnedMark, showsPinned } from "./row-marks";
import {
  ForwardedCopy,
  hasBubbleWords,
  SendingSpoken,
  Words,
} from "./row-words";
import type { RowParts } from "./use-row-parts";

/**
 * The most of the row a bubble takes: 85%, 75% from 640 wide, and never
 * past 36rem. The stack measures itself (`fr:@container`).
 */
const BUBBLE_MEASURE_CLASS =
  "fr:flex fr:min-w-0 fr:max-w-17/20 fr:@bubble-wide:max-w-3/4";
const BUBBLE_CLASS =
  "fr:min-w-0 fr:max-w-bubble fr:rounded-bubble fr:px-3 fr:py-1.5 fr:text-body fr:break-words fr:whitespace-pre-wrap";
/**
 * Theirs: raised, with its edge, which is load-bearing: raised on the pane is
 * about 1.1:1, too faint to be an edge alone.
 */
const BUBBLE_THEIRS_CLASS =
  "fr:border fr:border-line fr:bg-raised fr:text-text";
/** Yours: the chapter's colour under its own text (`OnAccentContext`). */
const BUBBLE_OWN_CLASS = "fr:bg-accent-primary fr:text-accent-on-primary";

/**
 * A bubble's corners: round, except on the speaker's side toward a bubble
 * of the same stack, which tucks (top on a follow-on, bottom on all but the
 * last), as the phone's `tucked` does.
 */
const tuckedClass = (own: boolean, startsRun: boolean, endsRun: boolean) =>
  cn(
    !startsRun &&
      (own ? "fr:rounded-tr-bubble-tucked" : "fr:rounded-tl-bubble-tucked"),
    !endsRun &&
      (own ? "fr:rounded-br-bubble-tucked" : "fr:rounded-bl-bubble-tucked"),
  );

/**
 * Whether a message's reactions ride its bubble's lower corner, overlapping
 * it by 8 (#8029): when they come straight under its words. Under a card,
 * files or a line they sit below, as in Cozy.
 */
export function chipsRideBubble(
  { message, card }: Pick<RowParts, "message" | "card">,
  offers: { albumOffer: boolean; agendaOffer: boolean },
): boolean {
  return (
    hasBubbleWords(message) &&
    !card &&
    !message.forwarded_from &&
    message.attachment_count === 0 &&
    !(message.link_preview && !message.is_deleted) &&
    !offers.albumOffer &&
    !offers.agendaOffer &&
    !message.gif
  );
}

/**
 * A message in Bubbles: the face's gutter, then the stack of its byline,
 * quote, bubble and card. `children` is what sits under them.
 */
export function BubbleRow({
  parts,
  startsRun,
  endsRun,
  own,
  time,
  inFlight,
  chipsOnBubble,
  children,
}: {
  parts: RowParts;
  startsRun: boolean;
  endsRun: boolean;
  /** The viewer's own message: on the right, in the chapter's colour. */
  own: boolean;
  time: string;
  /** Still sending. */
  inFlight: boolean;
  chipsOnBubble: boolean;
  children: ReactNode;
}) {
  const { message, kit, author, flair, flag, card, note, chips, onChip } =
    parts;
  const { quote, openQuote } = parts;
  const who = { author, flair, kit };
  // A bubble holds words: a card, files, a GIF and a forwarded copy draw
  // bare beside it. Minutes' note is words.
  const bubbleWords = card ? note : hasBubbleWords(message);
  const bubble = bubbleWords ? (
    <div className={BUBBLE_MEASURE_CLASS}>
      <div
        data-slot={own ? "bubble-own" : "bubble-theirs"}
        className={cn(
          BUBBLE_CLASS,
          own ? BUBBLE_OWN_CLASS : BUBBLE_THEIRS_CLASS,
          tuckedClass(own, startsRun, endsRun),
          // A send in flight dims the bubble, not its words' colour.
          inFlight && "fr:opacity-in-flight",
          // Room under the words for the chips riding its corner.
          chipsOnBubble && "fr:pb-3.5",
        )}
      >
        <OnAccentContext.Provider value={own}>
          {note ? (
            <MessageBody content={note} chips={chips} />
          ) : (
            <Words
              message={message}
              chips={chips}
              onChip={onChip}
              copy={false}
            />
          )}
        </OnAccentContext.Provider>
        <EditedMark message={message} own={own} />
        <PinnedMark message={message} own={own} />
      </div>
    </div>
  ) : null;
  const drawnCard = card ? (
    <MessageCard message={message} card={card} kit={kit} />
  ) : null;
  return (
    <>
      {own ? null : (
        // The face's gutter is held on every row of theirs, so a stack's
        // bubbles line up; the face itself sits beside the last.
        <span
          data-slot="bubble-gutter"
          className="fr:flex fr:w-face-large fr:shrink-0 fr:items-end"
        >
          {endsRun ? <RowFace {...who} atFoot /> : null}
        </span>
      )}
      <div
        data-slot="bubble-stack"
        className={cn(
          "fr:@container fr:flex fr:min-w-0 fr:flex-1 fr:flex-col",
          own ? "fr:items-end" : "fr:items-start",
        )}
      >
        {startsRun ? (
          <RowByline
            {...who}
            message={message}
            time={time}
            own={own}
            flag={flag}
          />
        ) : null}
        {quote ? <ReplyBubble quote={quote} onOpen={openQuote} /> : null}
        {bubble}
        {drawnCard ? (
          // A card frames itself, on the speaker's side; one still
          // sending is dimmed in the bubble's place.
          <div
            className={cn(
              "fr:flex fr:w-full fr:flex-col",
              own ? "fr:items-end" : "fr:items-start",
              inFlight && "fr:opacity-in-flight",
            )}
          >
            {drawnCard}
          </div>
        ) : (
          <ForwardedCopy
            message={message}
            chips={chips}
            forward={kit.forwardOf(message)}
          />
        )}
        {showsPinned(message) && !bubble ? (
          <div
            data-slot="card-marks"
            className="fr:mt-1 fr:text-small fr:text-text-faint"
          >
            {MESSAGE_WORDS.pinned}
          </div>
        ) : null}
        <SendingSpoken message={message} />
        {children}
      </div>
    </>
  );
}
