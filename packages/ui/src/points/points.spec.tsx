import { createElement } from "react";
import { describe, expect, it } from "vitest";
import {
  draw,
  partsOnPhone,
  partsOnWeb,
  styleOnPhone,
  words,
} from "../../testing/parts";
import { pointsLook } from "./points.look";
import * as phone from "./points.phone";
import { pointStates } from "./points.states";
import * as web from "./points.web";

describe.each(Object.entries(pointStates))("%s", (_, { props, draws }) => {
  const [onWeb, onPhone] = [draw(web.Point, props), draw(phone.Point, props)];
  it("draws its parts and says its words on both", () => {
    expect(partsOnWeb(pointsLook, onWeb)).toEqual(draws);
    expect(partsOnPhone(pointsLook, onPhone)).toEqual(draws);
    expect(words(onPhone)).toEqual(words(onWeb));
  });

  it("stands in a list with room between its lines", () => {
    const list = draw(phone.Points, {
      children: createElement(phone.Point, props),
    });
    expect(styleOnPhone(pointsLook, list, "frame").gap).toBeGreaterThan(0);
    expect(partsOnWeb(pointsLook, onWeb)).not.toContain("frame");
  });
});

it("hands a line being written the look of the words it stands for", () => {
  const worn: unknown[] = [];
  const props = {
    words: (at: unknown) => {
      worn.push(at);
      return null;
    },
  };
  draw(web.Point, props);
  draw(phone.Point, props);
  expect(worn[0]).toContain("ui-points-words");
  expect(worn[1]).toMatchObject({ testID: "points.words" });
});
