import { Text } from "react-native";
import { describe, expect, it } from "vitest";
import { draw, drawnAlike, said } from "../../testing/parts";
import { warnStripLook } from "./warn-strip.look";
import { WarnStrip as PhoneStrip } from "./warn-strip.phone";
import { warnStripStates } from "./warn-strip.states";
import { WarnStrip as WebStrip } from "./warn-strip.web";

describe.each(Object.entries(warnStripStates))("%s", (_, state) => {
  it("looks alike and says the same on both, its answer last", () => {
    const { answers, ...strip } = state;
    const web = draw(WebStrip, {
      ...strip,
      action: answers && <b>{answers}</b>,
    });
    const phone = draw(PhoneStrip, {
      ...strip,
      action: answers && <Text>{answers}</Text>,
    });
    const { onWeb, onPhone } = drawnAlike(warnStripLook, web, phone);
    expect(onWeb).toEqual(onPhone);
    expect(said(web)).toBe(`${strip.lead}${answers ?? ""}`);
    expect(said(phone)).toBe(said(web));
  });
});
