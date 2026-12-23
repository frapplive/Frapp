import {
  rushCardLine,
  rushCardMark,
  type RushPipelineCandidate,
} from "@repo/hooks";
import { RUSH_ACTION_WORDS } from "@repo/hooks/rush-prospect-actions";
import { CircleButton } from "../ui/day-list";
import { Face } from "../ui/face";
import type { MenuEntry } from "../ui/menu";
import { Group, Row } from "../ui/row";
import { StatusSymbol } from "../ui/status-symbol";

/**
 * Prospect rows on the phone (R14Phones, phone 1): the prospect's face, the
 * name, and one quiet line (`rushCardLine`, the board card's line on web);
 * at the end the board card's one symbol (`rushCardMark`): a follow-up due,
 * someone else who may be them, or gone quiet, with its word on a press; then
 * the ring that marks someone given a bid joined. A row opens the prospect.
 */
export function ProspectRows({
  candidates,
  staleDays,
  today,
  closed = false,
  onOpen,
  menuFor,
  onMarkJoined,
}: {
  candidates: readonly RushPipelineCandidate[];
  staleDays: number;
  /** `YYYY-MM-DD` on this phone. */
  today: string;
  /** These rows are in a Closed stage, which only their place says. */
  closed?: boolean;
  onOpen: (candidate: RushPipelineCandidate) => void;
  /** A row's long-press menu (the chair's Move to), when it has one. */
  menuFor?: (candidate: RushPipelineCandidate) => MenuEntry[] | undefined;
  /** Marks a row's prospect joined, or `null` for a row without the ring. */
  onMarkJoined?: (candidate: RushPipelineCandidate) => (() => void) | null;
}) {
  return (
    <Group>
      {candidates.map((candidate) => {
        const mark = rushCardMark(candidate, staleDays, today, closed);
        const line = rushCardLine(candidate, today);
        const markJoined = onMarkJoined?.(candidate) ?? null;
        return (
          <Row
            key={candidate.id}
            lead={<Face name={candidate.display_name} />}
            title={candidate.display_name}
            meta={line}
            label={[candidate.display_name, line, mark?.word]
              .filter(Boolean)
              .join(", ")}
            trailing={
              mark || markJoined ? (
                <>
                  {mark ? (
                    <StatusSymbol status={mark.status} word={mark.word} />
                  ) : null}
                  {markJoined ? (
                    <CircleButton
                      label={`${RUSH_ACTION_WORDS.joined}: ${candidate.display_name}`}
                      track="stage-board: mark joined"
                      onPress={markJoined}
                    />
                  ) : null}
                </>
              ) : null
            }
            menu={menuFor?.(candidate)}
            menuAs="sheet"
            more
            onOpen={() => onOpen(candidate)}
          />
        );
      })}
    </Group>
  );
}
