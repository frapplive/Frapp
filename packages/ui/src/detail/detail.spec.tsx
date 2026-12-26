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
import { detailLook } from "./detail.look";
import type { DetailsProps } from "./detail.model";
import { Details as PhoneDetails } from "./detail.phone";
import { detailStates } from "./detail.states";
import { Details as WebDetails } from "./detail.web";

describe.each(Object.entries(detailStates))("%s", (_, { props, draws }) => {
  it("draws its parts on web", () => {
    expect(partsOnWeb(detailLook, draw(WebDetails, props))).toEqual(draws);
  });

  it("draws its parts on the phone", () => {
    expect(partsOnPhone(detailLook, draw(PhoneDetails, props))).toEqual(draws);
  });

  it("says the same words on both", () => {
    expect(words(draw(PhoneDetails, props))).toEqual(
      words(draw(WebDetails, props)),
    );
  });
});

it("reads on every type's color", () => {
  const props = { details: [{ icon: "o", words: "Everyone" }], on: "ticket" };
  const { color } = styleOnPhone(
    detailLook,
    draw(PhoneDetails, props as DetailsProps),
    "words",
  );
  for (const { near } of Object.values(ticket))
    expect(
      contrastRatio(parseHex(color as string)!, parseHex(near)!),
    ).toBeGreaterThanOrEqual(AA_NORMAL);
});
