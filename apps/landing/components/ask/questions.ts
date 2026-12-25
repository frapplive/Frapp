import type { StaticImageData } from "next/image";
import fiveKAnswer from "./pictures/5k-answer.webp";
import fiveKAsked from "./pictures/5k-asked.webp";
import dueAnswer from "./pictures/due-answer.webp";
import dueAsked from "./pictures/due-asked.webp";
import pointsAnswer from "./pictures/points-answer.webp";
import pointsAsked from "./pictures/points-asked.webp";
import weekendAnswer from "./pictures/weekend-answer.webp";
import weekendAsked from "./pictures/weekend-asked.webp";

/** The sockets on the switchboard, row by row: where Frapp Intelligence looks. */
export const SOCKETS = [
  ["Channels", "Members", "Files", "Minutes"],
  ["Calendar", "Study hours", "Tasks", "Points"],
] as const;
export type Socket = (typeof SOCKETS)[number][number];

export type Question = {
  id: string;
  asked: string;
  /** What the phone answers, for somebody who can't see it. */
  answer: string;
  /** Where the answer is. */
  from: readonly Socket[];
  /** The question and its answer as the app shows them, one over the other. */
  pictures: readonly [asked: StaticImageData, answer: StaticImageData];
};

export const QUESTIONS: readonly Question[] = [
  {
    id: "weekend",
    asked: "whats on this weekend",
    answer:
      "Trail cleanup on Saturday, then Friendsgiving and the weekly meeting on Sunday. 1 source.",
    from: ["Calendar"],
    pictures: [weekendAsked, weekendAnswer],
  },
  {
    id: "due",
    asked: "what do i have due",
    answer:
      "Bring the folding chairs today, and sign the retreat waiver Sunday. 1 source.",
    from: ["Tasks"],
    pictures: [dueAsked, dueAnswer],
  },
  {
    id: "points",
    asked: "how many points do i have",
    answer:
      "You have 60 this semester. Attendance gave you the most, with 36. 1 source.",
    from: ["Points"],
    pictures: [pointsAsked, pointsAnswer],
  },
  {
    id: "5k",
    asked: "how did the 5k go last spring",
    answer:
      "212 people ran and it raised $2,140. The shirts came late, so order them by March 20 this time. 2 sources.",
    from: ["Files", "Minutes"],
    pictures: [fiveKAsked, fiveKAnswer],
  },
];
