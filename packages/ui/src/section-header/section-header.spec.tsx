import { size } from "@repo/theme/phone";
import { Pressable, View } from "react-native";
import { describe, expect, it, vi } from "vitest";
import {
  draw,
  drawnAlike,
  partsOnPhone,
  partsOnWeb,
  styleOnPhone,
  words,
} from "../../testing/parts";
import { AddButton as PhoneAdd } from "../add-button/add-button.phone";
import { AddButton as WebAdd } from "../add-button/add-button.web";
import { EdgeTaken } from "../edge/edge.phone";
import { REACH_CLASS } from "../focus/focus.web";
import { LinkButton as PhoneLink } from "../link-button/link-button.phone";
import { LinkButton as WebLink } from "../link-button/link-button.web";
import { Symbol as PhoneSymbol } from "../symbol/symbol.phone";
import { Symbol as WebSymbol } from "../symbol/symbol.web";
import { sectionHeaderLook } from "./section-header.look";
import { SectionHeader as PhoneHeader } from "./section-header.phone";
import { sectionHeaderStates } from "./section-header.states";
import { SectionHeader as WebHeader } from "./section-header.web";

vi.mock("../haptics/haptics.phone", () => ({ pressHaptic: vi.fn() }));

describe.each(Object.entries(sectionHeaderStates))(
  "%s",
  (_, { props, draws, symbols = [], action, add }) => {
    const adds = add
      ? [{ icon: "plus" as const, label: add, onSelect: vi.fn() }]
      : [];
    it("draws its parts and its words, in one look on both", () => {
      const web = draw(WebHeader, {
        ...props,
        add: add && <WebAdd label={add} adds={adds} />,
        action: action && <WebLink label={action} />,
      });
      const phone = draw(PhoneHeader, {
        ...props,
        add: add && <PhoneAdd label={add} adds={adds} />,
        action: action && <PhoneLink label={action} onPress={vi.fn()} />,
      });
      expect(partsOnWeb(sectionHeaderLook, web)).toEqual(draws);
      expect(partsOnPhone(sectionHeaderLook, phone)).toEqual(draws);
      const { onWeb, onPhone } = drawnAlike(sectionHeaderLook, web, phone);
      expect(onWeb).toEqual(onPhone);
      expect(words(web).map(String)).toEqual(words(phone).map(String));
      if (action) expect(words(web)).toContain(action);
      const names = (at: { props: { name?: string } }[]) =>
        at.map(({ props: { name } }) => name);
      expect(names(web.findAllByType(WebSymbol))).toEqual(symbols);
      expect(names(phone.findAllByType(PhoneSymbol))).toEqual(symbols);
    });

    it("is a heading to a screen reader, folded or not", () => {
      expect(draw(WebHeader, props).findAllByType("h2")).toHaveLength(1);
      const headings = draw(PhoneHeader, props).findAll(
        ({ type, props: said }) =>
          typeof type !== "string" && said.accessibilityRole === "header",
      );
      expect(headings[0]!.props.accessibilityLabel).toBe(props.title);
    });
  },
);

it("folds and opens its section, over 44 points of finger", () => {
  const onFoldedChange = vi.fn();
  const props = { title: "House", folded: true, onFoldedChange };
  const web = draw(WebHeader, props).findByType("button").props;
  expect(web["aria-expanded"]).toBe(false);
  expect(web.className).toContain(REACH_CLASS);
  web.onClick();
  const phone = draw(PhoneHeader, props);
  const [line, arrow] = phone.findAllByType(Pressable);
  line!.props.onPress({});
  expect(onFoldedChange.mock.calls).toEqual([[false], [false]]);
  expect(arrow!.props.accessibilityState).toEqual({ expanded: false });
  const { lineHeight } = styleOnPhone(sectionHeaderLook, phone, "title");
  const { top, bottom } = line!.props.hitSlop;
  expect(Number(lineHeight) + top + bottom).toBeGreaterThanOrEqual(size.touch);
});

it("keeps its words in one piece, which an action goes under", () => {
  // How wide each is can't be measured here: what wraps is the frame, and the
  // action is all there is in it beside the words.
  const web = draw(WebHeader, {
    title: "Signed up today",
    count: 4,
    action: <WebLink label="Give to recruiters" />,
  });
  const [head, action] = web.findByProps({
    className: "ui-section-header-frame",
  }).children as (typeof web)[];
  expect(words(head!).map(String)).toEqual(["Signed up today", "4"]);
  expect(words(action!)).toEqual(["Give to recruiters"]);
});

it("keeps its one line in the middle of its height on the phone", () => {
  // The heading is taller than its words, and a box that wraps would stand
  // them at its top there.
  const phone = draw(PhoneHeader, { title: "Excuses", count: "1 to decide" });
  expect(styleOnPhone(sectionHeaderLook, phone, "frame")).toMatchObject({
    minHeight: size.controlSmall,
    alignItems: "center",
    alignContent: "center",
  });
});

it("holds an action to its own width, so a long picker there shortens", () => {
  const props = { title: "Books", count: 2 };
  const web = draw(WebHeader, { ...props, action: <WebLink label="Add" /> });
  const box = (
    web.findByProps({ className: "ui-section-header-frame" })
      .children as (typeof web)[]
  )[1]!;
  expect(box.props.className.split(" ")).toEqual(
    expect.arrayContaining(["fr:max-w-full", "fr:min-w-0"]),
  );
  const phone = draw(PhoneHeader, {
    ...props,
    action: <PhoneLink label="Add" onPress={vi.fn()} />,
  });
  expect(
    phone.findAllByType(View).map((box) => box.props.style),
  ).toContainEqual(expect.objectContaining({ maxWidth: "100%" }));
});

it("adds the screen's inset, and none where a box has", () => {
  const inset = (taken: boolean) =>
    styleOnPhone(
      sectionHeaderLook,
      draw(EdgeTaken.Provider, {
        value: taken,
        children: <PhoneHeader title="People" />,
      }),
      "frame",
    ).paddingHorizontal;
  expect(inset(false)).toBe(size.screenInset);
  expect(inset(true)).toBe(0);
});
