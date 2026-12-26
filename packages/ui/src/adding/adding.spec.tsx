import { size } from "@repo/theme/phone";
import { describe, expect, it } from "vitest";
import {
  draw,
  partsOnPhone,
  partsOnWeb,
  styleOnPhone,
  words,
} from "../../testing/parts";
import { addingLook } from "./adding.look";
import { Adding as PhoneAdding } from "./adding.phone";
import { addingStates } from "./adding.states";
import { Adding as WebAdding } from "./adding.web";

describe.each(Object.entries(addingStates))("%s", (_, { props, draws }) => {
  it("draws its parts and says its words on both", () => {
    const [web, phone] = [draw(WebAdding, props), draw(PhoneAdding, props)];
    expect(partsOnWeb(addingLook, web)).toEqual(draws);
    expect(partsOnPhone(addingLook, phone)).toEqual(draws);
    expect(words(phone)).toEqual(words(web));
  });

  it("is tall enough for a finger", () => {
    const { minHeight } = styleOnPhone(
      addingLook,
      draw(PhoneAdding, props),
      "frame",
    );
    expect(minHeight).toBe(size.touch);
  });
});
