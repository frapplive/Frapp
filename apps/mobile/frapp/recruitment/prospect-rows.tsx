import {
  rushCardLine,
  rushCardMark,
  type RushPipelineCandidate,
} from "@repo/hooks";
import { RUSH_CLOSED_REASON_LABELS } from "@repo/validation";
import { Face } from "../ui/face";
import type { MenuEntry } from "../ui/menu";
import { Group, Row } from "../ui/row";
import { StatusSymbol } from "../ui/status-symbol";

/**
 * Prospect rows on the phone (R14Phones, phone 1): the prospect's face, the
 * name, and one quiet line (`rushCardLine`, the board card's line on web);
 * at the end the board card's one symbol (`rushCardMark`): a follow-up due,
 * someone else who may be them, or gone quiet, with its word on a press. A closed
 * prospect's line is why they were closed, as the Closed chip on the
 * chair's board lists them. A row opens the prospect.
 */
export function ProspectRows({
  candidates,
  staleDays,
  today,
  closed = false,
  onOpen,
  menuFor,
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
}) {
  return (
    <Group>
      {candidates.map((candidate) => {
        const mark = rushCardMark(candidate, staleDays, today, closed);
        const line =
          candidate.closed_reason != null
            ? RUSH_CLOSED_REASON_LABELS[candidate.closed_reason]
            : rushCardLine(candidate, today);
        // The line already says a bid's acceptance waits to be confirmed.
        const shown = mark?.kind === "waiting" ? null : mark;
        return (
          <Row
            key={candidate.id}
            lead={<Face name={candidate.display_name} />}
            title={candidate.display_name}
            meta={line}
            label={[candidate.display_name, line, shown?.word]
              .filter(Boolean)
              .join(", ")}
            trailing={
              shown ? (
                <StatusSymbol status={shown.status} word={shown.word} />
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
