import { TASK_VIEW_WORDS } from "./calendar-task-view";

/** The box on a note, a pad's line or a row: what it says and what it does. */
export type PaperBox = {
  done: boolean;
  /** Theirs to see, not to tick. */
  held?: boolean;
  label: string;
  /** What its press is recorded under. */
  track: string;
  onPress: () => void;
};

/** A task's own box, wherever it is drawn. */
export const taskTickBox = (
  title: string,
  box: Omit<PaperBox, "label">,
): PaperBox => ({
  ...box,
  label: box.done ? TASK_VIEW_WORDS.untick(title) : TASK_VIEW_WORDS.tick(title),
});
