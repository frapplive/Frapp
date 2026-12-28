import { Fragment, memo } from "react";
import { dayDividerLabel, type DecoratedRow } from "@repo/chat-core/grouping";
import type { ThreadRow } from "@repo/chat-core/blocks";
import type { ConversationReadStatus } from "@repo/chat-core/channel-preview";
import {
  ASK_TURNS_ABOVE_ALL,
  arrivalDays,
  type AskPostStage,
  type placeMovedIn,
} from "@repo/hooks";
import { useLocalDay } from "@repo/hooks/use-now";
import { DayLine, NewLine } from "@repo/ui/web/day-line";
import { MovedInTile } from "@repo/ui/web/moved-in";
import type { AlbumOfferKit } from "./album-offer";
import { ChannelAskTurn } from "../ask/ask-in-channel";
import { MessageRow, type RowKit } from "./message-row";

/**
 * The timeline's messages with what stands between them: a day's line, the
 * "New" line, who moved in, and what this member asked Frapp. Its own part, so
 * a scroll, which changes only which rows are on screen, draws none of them
 * again (#9145): every prop must keep its identity between scrolls.
 */
export const TimelineRows = memo(function TimelineRows({
  rows,
  tiles,
  askTurnsByRow,
  askPost,
  dividerKey,
  kit,
  receipt,
  albumOffer,
  addingAgendaId,
  landingId,
}: {
  rows: readonly DecoratedRow<ThreadRow>[];
  /** Who moved in, by the row they stand above. */
  tiles: ReturnType<typeof placeMovedIn> | null;
  /** This member's Ask turns, by the row they stand under. */
  askTurnsByRow: ReadonlyMap<string, readonly { id: string }[]>;
  askPost: AskPostStage | null;
  /** The row the "New" line stands above. */
  dividerKey: string | null;
  kit: RowKit;
  receipt?: { messageId: string; status: ConversationReadStatus } | null;
  albumOffer?: { anchorId: string; kit: AlbumOfferKit } | null;
  addingAgendaId: string | null;
  /** The message a jump reached. */
  landingId: string | null;
}) {
  // "Today" on a day's line turns to "Yesterday" at midnight, with no prop
  // changed to say so.
  useLocalDay();
  // Each tile under its own day: before the row's day line when it moved in
  // on the day above, with a day line of its own when its day is new.
  const movedInBefore = (index: number) => {
    const placed = tiles?.get(index);
    if (!placed) return { tiles: null, rowDayDrawn: false };
    const { tiles: drawn, rowDayDrawn } = arrivalDays(
      placed,
      rows[index - 1]?.row.message.created_at,
      rows[index]?.row.message.created_at,
    );
    const rowCreated = rows[index]?.row.message.created_at;
    const rowDay = rowCreated ? dayDividerLabel(rowCreated) : null;
    return {
      rowDayDrawn,
      tiles: drawn.map(({ arrival, dayLine }) => (
        <Fragment key={`moved-in:${arrival.id}`}>
          {dayLine ? (
            // Only the row's own day is the row's day line: a tile's
            // earlier day isn't the one the float stands in for.
            <div data-day-line={dayLine === rowDay ? index : undefined}>
              <DayLine label={dayLine} />
            </div>
          ) : null}
          {/* Drawn from when they joined, never stored as a message, so nobody
              can reply to it, react to it or report it (#6560). */}
          <div role="listitem" className="fr:flex fr:py-2">
            <MovedInTile name={arrival.name} src={arrival.photo} />
          </div>
        </Fragment>
      )),
    };
  };
  // A row with the "New" line, a moved-in tile or one of this member's Ask
  // turns drawn above it starts a run, so the row above ends one: Bubbles
  // rounds that bubble and draws its face, and the row under names its
  // sender again.
  const breaksAbove = (index: number) => {
    const row = rows[index];
    if (!row || index === 0) return false;
    const above = rows[index - 1]!.row.message.client_message_id;
    return (
      dividerKey === row.row.message.client_message_id ||
      !!tiles?.get(index) ||
      (askTurnsByRow.get(above)?.length ?? 0) > 0
    );
  };
  const turnsUnder = (key: string) =>
    askTurnsByRow
      .get(key)
      ?.map((turn) => (
        <ChannelAskTurn key={turn.id} id={turn.id} post={askPost} />
      ));

  return (
    <>
      {turnsUnder(ASK_TURNS_ABOVE_ALL)}
      {rows.map((decorated, index) => {
        const { row } = decorated;
        const key = row.message.client_message_id;
        const rowReceipt =
          receipt !== undefined
            ? row.message.id === receipt?.messageId
              ? receipt.status
              : null
            : undefined;
        const rowAlbumOffer =
          albumOffer !== undefined
            ? row.message.id === albumOffer?.anchorId
              ? albumOffer.kit
              : null
            : undefined;
        const arrivals = movedInBefore(index);
        return (
          <Fragment key={key}>
            {arrivals.tiles}
            {decorated.startsDay && !arrivals.rowDayDrawn ? (
              <div data-day-line={index}>
                <DayLine label={dayDividerLabel(row.message.created_at)} />
              </div>
            ) : null}
            {dividerKey === key ? <NewLine /> : null}
            <div data-row-index={index}>
              <MessageRow
                message={row.message}
                startsRun={
                  decorated.startsRun ||
                  dividerKey === key ||
                  breaksAbove(index)
                }
                endsRun={decorated.endsRun || breaksAbove(index + 1)}
                tombstone={row.visibility === "tombstone"}
                lit={row.message.id === landingId}
                receipt={rowReceipt}
                albumOffer={rowAlbumOffer}
                agendaPending={addingAgendaId === row.message.id}
                hints
                kit={kit}
              />
            </div>
            {turnsUnder(key)}
          </Fragment>
        );
      })}
      {movedInBefore(rows.length).tiles}
    </>
  );
});
