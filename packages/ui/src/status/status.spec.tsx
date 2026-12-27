import { color, size } from "@repo/theme/phone";
import { describe, expect, it } from "vitest";
import {
  draw,
  drawnAlike,
  partsOnPhone,
  partsOnWeb,
  styleOnPhone,
} from "../../testing/parts";
import { statusLook } from "./status.look";
import { STATUSES } from "./status.model";
import { StatusGlyph as PhoneGlyph } from "./status.phone";
import { statusStates } from "./status.states";
import { StatusGlyph as WebGlyph } from "./status.web";

describe.each(Object.entries(statusStates))("%s", (_, { props, stroke }) => {
  it("is one line in its color, the same on both", () => {
    const web = draw(WebGlyph, props);
    const phone = draw(PhoneGlyph, props);
    expect(partsOnWeb(statusLook, web)).toEqual(["frame", "line"]);
    expect(partsOnPhone(statusLook, phone)).toEqual(["frame", "line"]);
    const { onWeb, onPhone } = drawnAlike(statusLook, web, phone);
    expect(onWeb).toEqual(onPhone);
    const line = (root: typeof web) =>
      root.findAll(({ props: { d } }) => d)[0]!.props.d;
    expect(line(phone)).toBe(line(web));
    expect(styleOnPhone(statusLook, phone, "line")).toEqual(
      expect.objectContaining({ stroke: color[stroke] }),
    );
  });
});

it("is as big as a row's symbol unless it is told", () => {
  const across = (name: string) =>
    styleOnPhone(
      statusLook,
      draw(PhoneGlyph, statusStates[name]!.props),
      "frame",
    ).width;
  expect(across("late")).toBe(size.icon);
  expect(across("beside a page's own words")).toBe(size.iconLarge);
});

it("draws each its own picture, but late: that is waiting's clock", () => {
  const { late, waiting, ...rest } = STATUSES;
  expect(late).toEqual(waiting);
  const lines = [waiting, ...Object.values(rest)].map(({ symbol }) => symbol);
  expect(new Set(lines).size).toBe(lines.length);
});
