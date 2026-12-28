import {
  ASK_COPY,
  askReadRows,
  askThinkingLine,
  type AskThinkingTurn,
  type PointWords,
} from "@repo/validation";

export type AskStepsProps = {
  turn: AskThinkingTurn;
  /** The chapter's own word for points. */
  pointWords: PointWords;
};

/** Its recorded name: its words say how long it took. */
export const ASK_STEPS_TRACK = "What Frapp read";

/** The line and what opens under it, `null` where there is nothing to say. */
export const askStepsDrawn = ({ turn, pointWords }: AskStepsProps) => {
  const line = askThinkingLine(turn, pointWords);
  return (
    line && {
      ...line,
      rows: line.thinking ? [] : askReadRows(turn.steps ?? [], pointWords),
    }
  );
};

/** What the line is called while a press opens it, or folds it away. */
export const askStepsLabel = (words: string, open: boolean) =>
  `${words}. ${open ? ASK_COPY.steps_hide : ASK_COPY.steps_show}`;
