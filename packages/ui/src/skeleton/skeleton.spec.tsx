import { size, space, text } from "@repo/theme/phone";
import type { ComponentType } from "react";
import { describe, expect, it } from "vitest";
import {
  draw,
  drawnAlike,
  partsOnPhone,
  partsOnWeb,
  styleOnPhone,
} from "../../testing/parts";
import { EdgeTaken } from "../edge/edge.phone";
import { contentIsLoading } from "../hold-content/hold-content.model";
import { skeletonLook } from "./skeleton.look";
import * as onPhone from "./skeleton.phone";
import * as states from "./skeleton.states";
import * as onWeb from "./skeleton.web";

type Drawing = ComponentType<object>;
const shapes = [
  ["SkeletonLine", states.skeletonLineStates],
  ["SkeletonWords", states.skeletonWordsStates],
  ["SkeletonFace", states.skeletonFaceStates],
  ["SkeletonRow", states.skeletonRowStates],
  ["SkeletonTicket", states.skeletonTicketStates],
  ["SkeletonControl", states.skeletonControlStates],
  ["SkeletonHeading", states.skeletonHeadingStates],
] as const;

describe.each(
  shapes.flatMap(([shape, all]) =>
    Object.entries(all).map(([state, { props, draws }]) => ({
      shape,
      state,
      props: props as object,
      draws,
    })),
  ),
)("$shape, $state", ({ shape, props, draws }) => {
  // One size both sides have, for a row whose usual one differs.
  const said = shape === "SkeletonRow" ? { size: "base", ...props } : props;

  it("draws its parts on both, in one look", () => {
    const web = draw(onWeb[shape] as Drawing, said);
    const phone = draw(onPhone[shape] as Drawing, said);
    expect(partsOnWeb(skeletonLook, web)).toEqual(draws);
    expect(partsOnPhone(skeletonLook, phone)).toEqual(draws);
    const alike = drawnAlike(skeletonLook, web, phone);
    expect(alike.onWeb).toEqual(alike.onPhone);
  });
});

/** The words' own height, and the bar's in it. */
it.each([
  ["pageName", 20],
  ["displayLarge", 20],
  ["display", 20],
  ["heading", 10],
  ["title", 10],
  ["body", 10],
  ["label", 8],
  ["meta", 8],
] as const)(
  "stands as tall as a line of %s, across its column",
  (role, bar) => {
    const root = draw(onPhone.SkeletonWords, { size: role });
    expect(styleOnPhone(skeletonLook, root, "words")).toMatchObject({
      alignSelf: "stretch",
      height: text(role).lineHeight,
    });
    expect(styleOnPhone(skeletonLook, root, "line").height).toBe(bar);
  },
);

it.each([
  [undefined, size.rowLarge],
  ["base", size.row],
  ["compact", size.rowCompact],
] as const)("a row stands as tall as the one it becomes (%s)", (kind, tall) => {
  const root = draw(onPhone.SkeletonRow, { size: kind });
  expect(styleOnPhone(skeletonLook, root, "row")).toMatchObject({
    minHeight: tall,
    gap: space[3],
    paddingHorizontal: size.controlInset,
  });
});

it("draws as many cards as will come", () => {
  expect(partsOnWeb(skeletonLook, draw(onWeb.SkeletonTasks, {}))).toEqual([
    "tasks",
    "task",
    "task",
  ]);
  expect(
    partsOnPhone(skeletonLook, draw(onPhone.SkeletonTasks, { count: 1 })),
  ).toEqual(["tasks", "task"]);
  expect(
    partsOnWeb(skeletonLook, draw(onWeb.SkeletonClassCards, { count: 6 })),
  ).toHaveLength(6);
  expect(
    partsOnPhone(
      skeletonLook,
      draw(onPhone.SkeletonClassCards, { over: "page" }),
    ),
  ).toHaveLength(4);
});

it.each([
  ["SkeletonTicket", "ticket", "marginHorizontal"],
  ["SkeletonTasks", "tasks", "paddingHorizontal"],
  ["SkeletonHeading", "heading", "paddingHorizontal"],
] as const)(
  "%s adds the screen's inset, and none where a box has",
  (shape, part, side) => {
    const Shape = onPhone[shape] as Drawing;
    const inset = (taken: boolean) =>
      styleOnPhone(
        skeletonLook,
        draw(EdgeTaken.Provider, { value: taken, children: <Shape /> }),
        part,
      )[side];
    expect(inset(false)).toBe(size.screenInset);
    expect(inset(true)).toBe(0);
  },
);

it("says once what is loading, and holds the page's content", () => {
  const props = { label: "Loading the directory", children: null };
  expect(contentIsLoading()).toBe(false);
  const [web] = draw(onWeb.Skeleton, props).findAllByProps({ role: "status" });
  expect(web!.props["aria-label"]).toBe(props.label);
  expect(contentIsLoading()).toBe(true);
  const [phone] = draw(onPhone.Skeleton, props).findAllByProps({
    accessibilityRole: "progressbar",
  });
  expect(phone!.props.accessibilityLabel).toBe(props.label);
});

describe("shapes made of these", () => {
  it.each([
    ["SkeletonNameCard", {}],
    ["SkeletonRecord", { label: "Loading the event" }],
  ] as const)("%s has the same parts on both", (shape, props) => {
    const parts = partsOnWeb(
      skeletonLook,
      draw(onWeb[shape] as Drawing, props),
    );
    expect(parts.length).toBeGreaterThan(6);
    expect(
      partsOnPhone(skeletonLook, draw(onPhone[shape] as Drawing, props)),
    ).toEqual(parts);
  });
});
