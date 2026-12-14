import {
  rushCardLine,
  rushRowMark,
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
 * at the end the follow-up mark when one is due or the prospect has gone
 * quiet (`rushRowMark`), as a symbol with its word on a press. A closed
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
        const mark = rushRowMark(candidate, staleDays, today, closed);
        const line =
          candidate.closed_reason != null
            ? RUSH_CLOSED_REASON_LABELS[candidate.closed_reason]
            : rushCardLine(candidate, today);
        const loud = mark && mark.tone !== "planned" ? mark : null;
        return (
          <Row
            key={candidate.id}
            lead={<Face name={candidate.display_name} />}
            title={candidate.display_name}
            meta={line}
            label={[candidate.display_name, line, loud?.label]
              .filter(Boolean)
              .join(", ")}
            trailing={
              loud ? <StatusSymbol status="waiting" word={loud.label} /> : null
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
