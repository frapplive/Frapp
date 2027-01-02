import { describe, expect, it } from "vitest";
import { draw, partsOnPhone, partsOnWeb, words } from "../../testing/parts";
import { questBoardLook } from "./quest-board.look";
import { questTilt } from "./quest-board.model";
import { QuestNotice as PhoneNotice } from "./quest-board.phone";
import { questNoticeStates } from "./quest-board.states";
import { QuestNotice as WebNotice } from "./quest-board.web";

describe.each(Object.entries(questNoticeStates))(
  "%s",
  (_, { props, draws }) => {
    it("draws the same parts and words on both", () => {
      const web = draw(WebNotice, props);
      const phone = draw(PhoneNotice, props);
      expect(partsOnWeb(questBoardLook, web)).toEqual(draws);
      expect(partsOnPhone(questBoardLook, phone)).toEqual(draws);
      expect(words(phone)).toEqual(words(web));
    });

    it("is said as one line", () => {
      expect(
        draw(WebNotice, props).findAll(
          ({ type, props: at }) =>
            typeof type === "string" && at["aria-label"] === props.spoken,
        ),
      ).toHaveLength(1);
      expect(
        draw(PhoneNotice, props).findAll(
          ({ props: at }) => at.accessibilityLabel === props.spoken,
        ),
      ).not.toHaveLength(0);
    });
  },
);

describe("questTilt", () => {
  it("never hangs two notices in a row the same way", () => {
    const tilts = [0, 1, 2, 3, 4, 5].map(questTilt);
    tilts
      .slice(1)
      .forEach((tilt, index) => expect(tilt).not.toBe(tilts[index]));
  });
});
