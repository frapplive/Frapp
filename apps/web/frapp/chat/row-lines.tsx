import type { ReactNode } from "react";
import type { ChatDensity } from "@repo/chat-core/density";
import { formatTimeOfDay, formatTimestampFull } from "@repo/formatting";
import { replyAnatomy, size, space } from "@repo/theme/tokens";
import { SentTime } from "@repo/ui/web/byline";
import { ReplyLine } from "@repo/ui/web/reply-quote";
import { cn } from "../ui/cn";
import { RowByline, RowFace, RowLead } from "./row-author";
import { RowCard } from "./row-card";
import { LEAD_GAP_CLASS, RUN_START_FACE_CLASS } from "./row-lead";
import { ForwardedCopy, RowWords, SendingSpoken } from "./row-words";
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
const GUTTER_CLASS =
  "fr:flex fr:h-6 fr:w-14 fr:shrink-0 fr:items-center fr:justify-end fr:whitespace-nowrap";
/** With the row, by opacity, so a screen reader hears when each was sent. */
const GUTTER_REVEAL_CLASS =
  "fr:opacity-hidden fr:group-hover:opacity-shown fr:group-focus-visible-within:opacity-shown fr:pointer-coarse:opacity-shown";

/** The run's first row always shows its time; a follow-on's comes with it. */
function GutterTime({ at, shown }: { at: string; shown: boolean }) {
  return (
    <span
      data-slot={shown ? "compact-time" : "gutter-time"}
      className={cn(GUTTER_CLASS, shown ? null : GUTTER_REVEAL_CLASS)}
    >
      <SentTime
        time={formatTimeOfDay(at)}
        sentAt={at}
        sentOn={formatTimestampFull(at)}
        gutter
      />
    </span>
  );
}

/**
 * A message in Cozy (the face, then the name line, then the words) or in
 * Compact (the time in a gutter, and the name leading the words). `children`
 * is what sits under the words.
 */
export function LineRow({
  parts,
  lead,
  startsRun,
  children,
}: {
  parts: RowParts;
  lead: Exclude<ChatDensity, "bubbles">;
  startsRun: boolean;
  children: ReactNode;
}) {
  const { message, quote, openQuote, sending, drawsWords } = parts;
  const compact = lead === "compact";
  const name = compact && startsRun ? <RowLead parts={parts} /> : null;
  const line = (
    <>
      {compact ? (
        <GutterTime at={message.created_at} shown={startsRun} />
      ) : (
        <span
          className={cn("fr:w-face-large fr:shrink-0", RUN_START_FACE_CLASS)}
        >
          {startsRun ? <RowFace parts={parts} /> : null}
        </span>
      )}
      <div className="fr:min-w-0 fr:flex-1">
        {startsRun && !compact ? <RowByline parts={parts} /> : null}
        {/* With no words for it to lead, the name takes a line of its own. */}
        {drawsWords ? (
          <RowWords parts={parts} sending={sending} lead={name} />
        ) : (
          name
        )}
        <RowCard parts={parts} />
        <ForwardedCopy parts={parts} />
        <SendingSpoken sending={sending} />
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
