import { size } from "@repo/theme/phone";
import { describe, expect, it } from "vitest";
import {
  draw,
  drawnAlike,
  partsOnWeb,
  styleOnPhone,
  words,
} from "../../testing/parts";
import { EdgeTaken } from "../edge/edge.phone";
import { daySectionLook } from "./day-section.look";
import { DaySection as PhoneDay } from "./day-section.phone";
import { daySectionStates } from "./day-section.states";
import { DaySection as WebDay } from "./day-section.web";

describe.each(Object.entries(daySectionStates))("%s", (_, state) => {
  const props = { ...state.props, children: null };
  const [web, phone] = [draw(WebDay, props), draw(PhoneDay, props)];

  it("draws its parts and says its words alike on both", () => {
    expect(partsOnWeb(daySectionLook, web)).toEqual(state.draws);
    const { onWeb, onPhone } = drawnAlike(daySectionLook, web, phone);
    expect(onWeb).toEqual(onPhone);
    expect(words(phone)).toEqual(words(web));
  });

  it("is heard as one name", () => {
    const said = [state.props.heading, state.props.date]
      .filter(Boolean)
      .join(", ");
    expect(web.findByType("section").props["aria-label"]).toBe(said);
    expect(
      phone.findAllByProps({ accessibilityRole: "header" })[0]!.props
        .accessibilityLabel,
    ).toBe(said);
  });
});

it("puts a date that doesn't fit beside its day under it", () => {
  const root = draw(PhoneDay, {
    heading: "Wednesday",
    date: "December 30",
    children: null,
  });
  expect(styleOnPhone(daySectionLook, root, "heading").flexWrap).toBe("wrap");
});

it.each([
  [false, size.screenInset],
  [true, 0],
])("adds the screen's inset, and none where a box has (%s)", (value, inset) => {
  const children = <PhoneDay heading="Today">{null}</PhoneDay>;
  const root = draw(EdgeTaken.Provider, { value, children });
  expect(styleOnPhone(daySectionLook, root, "heading").paddingHorizontal).toBe(
    inset,
  );
});
