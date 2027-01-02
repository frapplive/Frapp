import { AA_LARGE, AA_NORMAL, contrastRatio, parseHex } from "@repo/color";
import { paper, ticket } from "@repo/theme/paper";
import { createElement } from "react";
import { StyleSheet } from "react-native";
import { describe, expect, it } from "vitest";
import { TICKET_COLOURS } from "../look/colours";
import {
  draw,
  partsOnPhone,
  partsOnWeb,
  styleOnPhone,
  words,
} from "../../testing/parts";
import { wallLook } from "./wall.look";
import { Wall as PhoneWall, WallDay as PhoneDay } from "./wall.phone";
import { wallDayStates } from "./wall.states";
import { Wall as WebWall, WallDay as WebDay } from "./wall.web";

describe.each(Object.entries(wallDayStates))(
  "a day with %s",
  (_, { props, draws }) => {
    it("draws its parts on web", () => {
      expect(partsOnWeb(wallLook, draw(WebDay, props))).toEqual(draws);
    });

    it("draws its parts on the phone", () => {
      expect(partsOnPhone(wallLook, draw(PhoneDay, props))).toEqual(draws);
    });
  },
);

describe("the wall", () => {
  const props = {
    month: "December",
    letters: ["S", "M", "T", "W", "T", "F", "S"],
    children: createElement(PhoneDay, { number: "1", dots: [] }),
  };

  it("says the month, then a letter a day, then its days on both", () => {
    const said = ["December", ...props.letters, "1"];
    expect(words(draw(PhoneWall, props))).toEqual(said);
    expect(
      words(
        draw(WebWall, {
          ...props,
          children: createElement(WebDay, { number: "1", dots: [] }),
        }),
      ),
    ).toEqual(said);
  });

  it("puts only the way to today under the month where it is narrow, so what turns it stays beside the name, and never on a small one", () => {
    const named = (size?: "small") =>
      draw(WebWall, {
        ...props,
        size,
        today: "Today",
        aside: "turns",
        children: null,
      }).findByType("h2").parent!;
    expect(named().props.className).toContain("wall-narrow/wall:flex-col");
    expect(named().children).toContain("Today");
    expect(named().children).not.toContain("turns");
    expect(named("small").props.className).not.toContain("wall-narrow");
  });

  // Left to its own shape it stood at the top of a day on a narrow wall.
  it("rings the whole of the number picked on web, as on the phone", () => {
    const day = draw(WebDay, { number: "14", dots: [], picked: true });
    expect(day.findByType("svg").props.className).toBe("fr:size-full");
  });

  it("is its band's coral with the lights down, where everything on it shows", () => {
    const wall = draw(PhoneWall, {
      ...props,
      children: [
        ...Object.entries(wallDayStates).map(([key, state]) =>
          createElement(PhoneDay, { key, ...state.props }),
        ),
        createElement(PhoneDay, {
          key: "every dot",
          number: "2",
          dots: TICKET_COLOURS,
        }),
      ],
    });
    const { near, far } = ticket.coral;
    expect(styleOnPhone(wallLook, wall, "card").backgroundColor).toBe(near);
    /** Each paint a part has, everywhere it is drawn. */
    const paints = (
      part: string,
      key: "color" | "stroke" | "backgroundColor",
    ) =>
      wall
        .findAll(({ props: { testID } }) => testID === `wall.${part}`)
        .map(({ props: { style } }) => StyleSheet.flatten(style)[key]);
    for (const [part, key, least] of [
      ["letter", "color", AA_NORMAL],
      ["digits", "color", AA_NORMAL],
      ["ringLine", "stroke", AA_LARGE],
      ["dot", "backgroundColor", AA_LARGE],
    ] as const) {
      const found = paints(part, key);
      expect(found.length, part).toBeGreaterThan(0);
      for (const paint of found)
        for (const side of [near, far])
          expect(
            contrastRatio(parseHex(paint)!, parseHex(side)!),
            `${part} ${paint}`,
          ).toBeGreaterThanOrEqual(least);
    }
  });

  it("marks today in peach and the days outside the month more quietly", () => {
    const digits = (state: string) =>
      styleOnPhone(
        wallLook,
        draw(PhoneDay, wallDayStates[state]!.props),
        "digits",
      );
    expect(digits("today, and picked").color).toBe(paper.inkLate);
    expect(digits("in the week before the month").color).toBe(
      paper.inkLightMuted,
    );
    expect(digits("nothing on it").color).toBe(paper.inkLight);
  });
});
