import { AA_NORMAL, contrastRatio, parseHex } from "@repo/color";
import { ticket } from "@repo/theme/paper";
import { describe, expect, it } from "vitest";
import {
  draw,
  partsOnPhone,
  partsOnWeb,
  styleOnPhone,
  words,
} from "../../testing/parts";
import { nowLook } from "./now.look";
import { Now as PhoneNow } from "./now.phone";
import { nowStates } from "./now.states";
import { Now as WebNow } from "./now.web";

describe.each(Object.entries(nowStates))("%s", (_, { props, draws }) => {
  it("draws its parts and says its word on both", () => {
    const [web, phone] = [draw(WebNow, props), draw(PhoneNow, props)];
    expect(partsOnWeb(nowLook, web)).toEqual(draws);
    expect(partsOnPhone(nowLook, phone)).toEqual(draws);
    expect(words(phone)).toEqual(words(web));
  });

  it("reads on every ticket", () => {
    const { color } = styleOnPhone(nowLook, draw(PhoneNow, props), "word");
    for (const { near } of Object.values(ticket))
      expect(
        contrastRatio(parseHex(color as string)!, parseHex(near)!),
      ).toBeGreaterThanOrEqual(AA_NORMAL);
  });
});
