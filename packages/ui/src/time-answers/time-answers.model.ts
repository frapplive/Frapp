import type { FindTimeRow } from "@repo/chat-core/find-time-card";
import {
  FIND_TIME_ANSWER_LABELS,
  FIND_TIME_ANSWERS,
  type FindTimeAnswer,
} from "@repo/chat-core/find-times";

/** Who said one thing: "Yes", and their names. */
export type TimeSaid = { label: string; names: string };

export type TimeAnswersProps = {
  /** "1.5 hours · EST". */
  facts: string;
  rows: readonly FindTimeRow[];
  canAnswer: boolean;
  onAnswer: (id: string, answer: FindTimeAnswer) => void;
  /** Read once a time is opened. */
  saidOf: (id: string) => readonly TimeSaid[];
  onMake: (id: string) => void;
  /** Under them all: how many have answered. */
  foot: string;
};

/** Each answer, and the heading its column has. */
export const ANSWER_COLUMNS = FIND_TIME_ANSWERS.map((answer) => ({
  answer,
  label: FIND_TIME_ANSWER_LABELS[answer],
}));

export const timeBar = ({
  yesShare,
  maybeShare,
}: Pick<FindTimeRow, "yesShare" | "maybeShare">) =>
  ({
    share: yesShare,
    tone: "good",
    then: { share: maybeShare, tone: "late" },
  }) as const;

/** The names its presses are recorded under; its words say a date. */
export const TIME_TRACKS = {
  time: "find-time-card: time",
  answer: "find-time-card: answer",
  make: "find-time-card: make",
} as const;

export const timePicks = (at: number) =>
  ({ after: at ? "another" : undefined }) as const;
