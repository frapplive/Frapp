import { createElement } from "react";
import { AA_LARGE, AA_NORMAL, contrastRatio, parseHex } from "@repo/color";
import { describe, expect, it } from "vitest";
import {
  draw,
  partsOnPhone,
  partsOnWeb,
  styleOnPhone,
  words,
} from "../../testing/parts";
import { plateLook } from "./plate.look";
import * as Phone from "./plate.phone";
import { plateTileStates, plateStates, smallPlateStates } from "./plate.states";
import * as Web from "./plate.web";

const opened = (
  { Plate, PlateRow }: typeof Phone | typeof Web,
  { props, rows }: (typeof plateStates)[string],
) =>
  draw(Plate as typeof Phone.Plate, {
    ...props,
    children: rows.map((row) =>
      createElement(PlateRow as typeof Phone.PlateRow, {
        key: row.label,
        ...row,
      }),
    ),
  });

describe.each(Object.entries(plateStates))("%s", (_, state) => {
  const { draws } = state;

  it("draws its parts on web and on the phone", () => {
    expect(partsOnWeb(plateLook, opened(Web, state))).toEqual(draws);
    expect(partsOnPhone(plateLook, opened(Phone, state))).toEqual(draws);
  });

  it("says the same words on both", () => {
    expect(words(opened(Phone, state))).toEqual(words(opened(Web, state)));
  });
});

describe.each([
  ...Object.entries(smallPlateStates).map(([said, { props, draws }]) => ({
    said,
    draws,
    web: () => draw(Web.SmallPlate, props),
    phone: () => draw(Phone.SmallPlate, props),
  })),
  ...Object.entries(plateTileStates).map(([said, { props, draws }]) => ({
    said,
    draws,
    web: () => draw(Web.PlateTile, props),
    phone: () => draw(Phone.PlateTile, props),
  })),
])("$said", ({ draws, ...drawn }) => {
  it("draws its parts and its words on both", () => {
    const web = drawn.web();
    const phone = drawn.phone();
    expect(partsOnWeb(plateLook, web)).toEqual(draws);
    expect(partsOnPhone(plateLook, phone)).toEqual(draws);
    expect(words(phone)).toEqual(words(web));
  });
});

it("gives a long value the room its label leaves, never over it", () => {
  const [opensWith] = Object.values(plateStates);
  const [value] = opened(Web, {
    ...opensWith!,
    rows: [{ label: "Day", value: "Thursday, December 24, 2026" }],
  }).findAll(
    ({ type, children }) =>
      typeof type === "string" && String(children).startsWith("Thursday"),
  );
  // A part's text never shrinks by itself on web.
  expect(value!.props.className.split(" ")).toEqual(
    expect.arrayContaining(["fr:min-w-0", "fr:shrink", "fr:break-words"]),
  );
});

/** What a chapter can pick or type: the ends of the scale, and between. */
const COLOURS = [
  "#000000",
  "#ffffff",
  "#0a1f44",
  "#808080",
  "#ff0000",
  "#0000ff",
  "#ffff00",
  "#00a651",
  "#8b1e2d",
  "#5b2c83",
  "#efb63b",
  "#cfc5b6",
];

describe.each(COLOURS)("on a plate that is %s", (color) => {
  const root = opened(Phone, {
    props: { color, name: "Beta", over: "Name", writing: true },
    rows: [{ label: "School", value: "Westfield", note: "Gone" }],
    draws: [],
  });
  const at = (part: string) => styleOnPhone(plateLook, root, part);
  const reads = (part: string, on: string) =>
    contrastRatio(
      parseHex((at(part).color ?? at(part).borderColor) as string)!,
      parseHex(on)!,
    );
  const end = at("end").backgroundColor as string;
  const rest = String(
    (at("rest") as { experimental_backgroundImage?: string })
      .experimental_backgroundImage,
  ).match(/#[0-9a-f]{6}/gi)!;

  it("can be read, on its bright end and in the dark", () => {
    for (const part of ["name", "over"])
      expect(reads(part, end), part).toBeGreaterThanOrEqual(AA_NORMAL);
    expect(reads("nameBox", end)).toBeGreaterThanOrEqual(AA_LARGE);
    expect(rest).toHaveLength(2);
    for (const side of rest)
      for (const part of ["label", "value", "note"])
        expect(reads(part, side), part).toBeGreaterThanOrEqual(AA_NORMAL);
  });
});

it("puts a caller's press around the whole row", () => {
  for (const { PlateRow } of [Phone, Web]) {
    const drawn = draw(PlateRow as typeof Phone.PlateRow, {
      label: "Held by",
      value: "Devin Okafor",
      around: (it) => createElement("nav", {}, it),
    });
    expect(words(drawn.findByType("nav" as never))).toEqual([
      "Held by",
      "Devin Okafor",
    ]);
  }
});

it("keeps the lines a row was written in, on web as on the phone", () => {
  const drawn = draw(Web.PlateRow, { label: "Wrong date.\nLog it again." });
  const label = drawn.find(
    ({ type, props }) =>
      typeof type === "string" && String(props.className).includes("label"),
  );
  expect(label.props.className).toContain("fr:whitespace-pre-line");
});
