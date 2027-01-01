import type { questBoardLook } from "./quest-board.look";
import type { QuestNoticeProps } from "./quest-board.model";

type Part = keyof typeof questBoardLook.parts;

/**
 * Every state a notice can be in, and the parts either drawing must show in
 * it, in order. Written out, not worked out from the model.
 */
export const questNoticeStates: Record<
  string,
  { props: QuestNoticeProps; draws: Part[] }
> = {
  "open, with its facts": {
    props: {
      wanted: "Wanted",
      title: "Bring a prospect to Thursday cookout",
      facts: "Up to 3 times",
      points: "100",
      place: 0,
      spoken:
        "Bring a prospect to Thursday cookout, 100 recruitment points, up to 3 times",
    },
    draws: [
      "notice",
      "paper",
      "nail",
      "says",
      "wanted",
      "title",
      "facts",
      "seal",
      "points",
    ],
  },
  "one you are working on": {
    props: {
      wanted: "Wanted",
      title: "Work the tabling table, two hours",
      facts: "1 of 3 places left · ends Friday",
      points: "80",
      state: "Working on",
      place: 1,
      spoken:
        "Work the tabling table, two hours, 80 recruitment points, working on",
    },
    draws: [
      "notice",
      "paper",
      "nail",
      "says",
      "wanted",
      "title",
      "facts",
      "seal",
      "points",
      "state",
    ],
  },
  "bare, with a long title": {
    props: {
      wanted: "Wanted",
      title:
        "Get a prospect you met at the involvement fair to come to the house for dinner",
      points: "10,000",
      place: 2,
      spoken:
        "Get a prospect you met at the involvement fair to come to the house for dinner, 10,000 recruitment points",
    },
    draws: [
      "notice",
      "paper",
      "nail",
      "says",
      "wanted",
      "title",
      "seal",
      "points",
    ],
  },
};
