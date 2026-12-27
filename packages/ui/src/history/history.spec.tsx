import { describe, expect, it } from "vitest";
import { draw, partsOnPhone, partsOnWeb, words } from "../../testing/parts";
import { historyLook } from "./history.look";
import { History as PhoneHistory } from "./history.phone";
import { historyStates } from "./history.states";
import { History as WebHistory } from "./history.web";

describe.each(Object.entries(historyStates))("%s", (_, { props, draws }) => {
  it("draws its parts on web", () => {
    expect(partsOnWeb(historyLook, draw(WebHistory, props))).toEqual(draws);
  });

  it("draws its parts on the phone", () => {
    expect(partsOnPhone(historyLook, draw(PhoneHistory, props))).toEqual(draws);
  });

  it("says the same words on both", () => {
    expect(words(draw(PhoneHistory, props))).toEqual(
      words(draw(WebHistory, props)),
    );
  });
});
