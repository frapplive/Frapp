import {
  rushCardLine,
  rushCardMark,
  type RushPipelineCandidate,
} from "@repo/hooks";
import { Face } from "../ui/face";
import type { MenuEntry } from "../ui/menu";
import { Group, Row } from "../ui/row";
import { StatusSymbol } from "../ui/status-symbol";

/**
 * Prospect rows on the phone (R14Phones, phone 1): the prospect's face, the
 * name, and one quiet line (`rushCardLine`, the board card's line on web);
 * at the end the board card's one symbol (`rushCardMark`): a follow-up due,
 * someone else who may be them, or gone quiet, with its word on a press. A row
 * opens the prospect.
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
        const line = rushCardLine(candidate, today);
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
              mark ? (
                <StatusSymbol status={mark.status} word={mark.word} />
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
