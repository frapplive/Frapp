import type { ReactNode } from "react";
import type { ChatDensity } from "@repo/chat-core/density";
import { formatTimeOfDay, formatTimestampFull } from "@repo/formatting";
import { replyAnatomy, size, space } from "@repo/theme/tokens";
import { cn } from "../ui/cn";
import { HoverWord } from "@repo/ui/web/hover-word";
import { MessageBody } from "./message-body";
import { MessageCard } from "./message-card";
import { ReplyLine } from "@repo/ui/web/reply-quote";
import { CompactName, RowByline, RowFace } from "./row-author";
import { LEAD_GAP_CLASS } from "./row-lead";
import { EditedMark, MarksUnderCard, RowMarks } from "./row-marks";
import { hasLeadableWords, SendingSpoken, Words } from "./row-words";
import type { RowParts } from "./use-row-parts";

/**
 * Where a reply's line drops from and its quote starts, from the row's
 * content (`ReplyLine`): in Cozy from the face's centre to the words' edge
 * (the face, then `gap-3.5`); in Compact from the words' edge (the 56 gutter,
 * then `gap-2`) to a run past it, as Compact has no face to draw from.
 */
const REPLY_ANCHOR = {
  cozy: { from: size.faceLarge / 2, to: size.faceLarge + space[3.5] },
  compact: {
    from: space[14] + space[2],
    to: space[14] + space[2] + replyAnatomy.run,
  },
} as const;
/** Compact's lead: the time, in a 56 gutter, set to the words' edge. */
const COMPACT_GUTTER_CLASS =
  "fr:flex fr:w-14 fr:shrink-0 fr:justify-end fr:whitespace-nowrap fr:text-caption fr:text-text-faint";

/**
 * A message in Cozy (the face, then the name line, then the words) or in
 * Compact (the time in a gutter, and the name leading the words). `children`
 * is what sits under the words.
 */
export function LineRow({
  parts,
  lead,
  startsRun,
  time,
  inFlight,
  children,
}: {
  parts: RowParts;
  lead: Exclude<ChatDensity, "bubbles">;
  startsRun: boolean;
  time: string;
  /** Still sending: its words are grey until the server has it. */
  inFlight: boolean;
  children: ReactNode;
}) {
  const { message, kit, author, flair, flag, card, note, chips, onChip } =
    parts;
  const { quote, openQuote } = parts;
  const who = { author, flair, kit };
  const compact = lead === "compact";
  // Words to lead: not a card, and not a message of only files or a GIF.
  const nameLeadsWords =
    compact && startsRun && !card && hasLeadableWords(message);
  const line = (
    <>
      {compact ? (
        // Compact's lead is the time: the run's first row always shows it,
        // a follow-on reveals its own with the row (opacity, so a screen
        // reader still hears when each was sent).
        <HoverWord
          word={formatTimestampFull(message.created_at) ?? undefined}
          verbatim
        >
          <time
            dateTime={message.created_at}
            data-slot={startsRun ? "compact-time" : "gutter-time"}
            className={cn(
              COMPACT_GUTTER_CLASS,
              "fr:h-6 fr:items-center",
              !startsRun &&
                "fr:opacity-hidden fr:group-hover:opacity-shown fr:group-focus-visible-within:opacity-shown fr:pointer-coarse:opacity-shown",
            )}
          >
            {formatTimeOfDay(message.created_at)}
          </time>
        </HoverWord>
      ) : startsRun ? (
        <RowFace {...who} />
      ) : (
        <span className="fr:w-face-large fr:shrink-0" />
      )}
      <div className="fr:min-w-0 fr:flex-1">
        {startsRun && compact && !nameLeadsWords ? (
          // A card, or a message of only files or a GIF: the name takes a
          // line of its own above it.
          <div
            data-slot="author-line"
            className="fr:flex fr:items-baseline fr:gap-2"
          >
            <CompactName {...who} />
          </div>
        ) : null}
        {startsRun && !compact ? (
          <RowByline {...who} message={message} time={time} />
        ) : null}
        {card ? (
          <>
            {/* Minutes sent to the channel carry the sender's note above
                the card, never the fallback line the card already says. */}
            {note ? (
              <div
                className={cn(
                  "fr:text-body fr:break-words fr:whitespace-pre-wrap",
                  inFlight ? "fr:text-text-faint" : "fr:text-text",
                )}
              >
                <MessageBody content={note} chips={chips} />
                <EditedMark message={message} />
              </div>
            ) : null}
            <MessageCard message={message} card={card} kit={kit} />
            <MarksUnderCard message={message} flag={flag} />
          </>
        ) : (
          <div
            className={cn(
              "fr:text-body fr:break-words fr:whitespace-pre-wrap",
              nameLeadsWords && "fr:flow-root",
              inFlight ? "fr:text-text-faint" : "fr:text-text",
            )}
          >
            {nameLeadsWords ? (
              // Compact's name leads the words' first line, floated so the
              // text flows beside it and wraps back under it.
              <span
                data-slot="author-line"
                className="fr:float-left fr:mr-2 fr:flex fr:items-baseline fr:gap-1.5"
              >
                <CompactName {...who} />
              </span>
            ) : null}
            <Words
              message={message}
              chips={chips}
              onChip={onChip}
              forward={kit.forwardOf(message)}
            />
            <EditedMark message={message} />
            {/* After the last line of every row, as today's (#2872). */}
            <RowMarks message={message} flag={flag} />
            <SendingSpoken message={message} />
          </div>
        )}
        {card ? <SendingSpoken message={message} /> : null}
        {children}
      </div>
    </>
  );
  if (!quote) return line;
  // The quote takes a line over the whole row, so its line can rise
  // from the face (Compact: the words' edge) into it (`ReplyLine`).
  const anchor = REPLY_ANCHOR[lead];
  return (
    <div className="fr:flex fr:min-w-0 fr:flex-1 fr:flex-col">
      <ReplyLine
        quote={quote}
        from={anchor.from}
        to={anchor.to}
        onOpen={openQuote}
      />
      <div className={cn("fr:flex", LEAD_GAP_CLASS[lead])}>{line}</div>
    </div>
  );
}
