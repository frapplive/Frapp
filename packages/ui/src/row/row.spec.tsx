import { color, radius, size, text } from "@repo/theme/phone";
import type { ReactNode } from "react";
import { Pressable, Text } from "react-native";
import { act } from "react-test-renderer";
import { describe, expect, it, vi } from "vitest";
import {
  draw,
  drawnAlike,
  partsOnPhone,
  partsOnWeb,
  styleOnPhone,
  words,
} from "../../testing/parts";
import { Group as PhoneGroup } from "../group/group.phone";
import { Symbol as PhoneSymbol } from "../symbol/symbol.phone";
import { Symbol as WebSymbol } from "../symbol/symbol.web";
import { rowLook } from "./row.look";
import { Row as PhoneRow } from "./row.phone";
import { rowStates } from "./row.states";
import { Row as WebRow } from "./row.web";

vi.mock("../menu/menu.web", () => ({
  ContextMenu: ({ children }: { children: ReactNode }) => children,
}));
vi.mock("next/link", () => ({ default: "a" }));
vi.mock("../haptics/haptics.phone", () => ({ commitHaptic: vi.fn() }));

const FINGER = { by: "touch" };

describe.each(Object.entries(rowStates))(
  "%s",
  (_, { props, draws, symbols = [] }) => {
    it("draws its parts, its symbols and its words, in one look on both", () => {
      const web = draw(WebRow, props);
      const phone = draw(PhoneRow, props);
      expect(partsOnWeb(rowLook, web)).toEqual(draws);
      expect(partsOnPhone(rowLook, phone)).toEqual(draws);
      const alike = drawnAlike(rowLook, web, phone, undefined, FINGER);
      expect(alike.onWeb).toEqual(alike.onPhone);
      expect(words(web)).toEqual(words(phone));
      const names = (at: { props: { name?: string } }[]) =>
        at.map(({ props: { name } }) => name);
      expect(names(web.findAllByType(WebSymbol))).toEqual(symbols);
      expect(names(phone.findAllByType(PhoneSymbol))).toEqual(symbols);
    });

    it("fills under a press only when it opens something, and isn't open", () => {
      const web = draw(WebRow, props);
      const phone = draw(PhoneRow, props);
      const [press] = phone.findAllByType(Pressable);
      if (press) act(() => press.props.onPressIn());
      const alike = drawnAlike(rowLook, web, phone, "press", FINGER);
      expect(alike.onWeb).toEqual(alike.onPhone);
      expect(JSON.stringify(alike.onWeb).includes(color.fillActive)).toBe(
        Boolean(props.onOpen) && !props.current,
      );
    });

    it("is a finger tall on the phone", () => {
      const row = styleOnPhone(rowLook, draw(PhoneRow, props), "row");
      expect(row.minHeight).toBeGreaterThanOrEqual(size.touch);
    });
  },
);

it("says its value with its title on the phone", () => {
  const row = draw(PhoneRow, {
    title: "Semester",
    value: "Fall 2026",
    onOpen: () => {},
  });
  expect(row.findAllByType(Pressable)[0]!.props.accessibilityLabel).toBe(
    "Semester, Fall 2026",
  );
});

it("says a standing in heavier words beside its symbol, on the phone", () => {
  const standing = draw(PhoneRow, {
    title: "Sigma Chi",
    meta: "Suspended",
    metaSymbol: "problem",
  });
  const plain = draw(PhoneRow, { title: "Sigma Chi", meta: "Suspended" });
  expect(styleOnPhone(rowLook, standing, "meta").fontFamily).toBe(
    text("meta", "semibold").fontFamily,
  );
  expect(styleOnPhone(rowLook, plain, "meta").fontFamily).toBe(
    text("meta").fontFamily,
  );
});

it("cuts a setting's title and line nowhere, and a wrapped row's after two", () => {
  const cuts = (wrap: true | "whole") => {
    const props = { title: "Let people find me", meta: "Their line", wrap };
    return {
      phone: draw(PhoneRow, props)
        .findAllByType(Text)
        .map((line) => line.props.numberOfLines as number | undefined),
      web: draw(WebRow, props).findAll(
        ({ type, props: { className } }) =>
          typeof type === "string" && String(className).includes("line-clamp"),
      ).length,
    };
  };
  expect(cuts("whole")).toEqual({ phone: [undefined, undefined], web: 0 });
  expect(cuts(true)).toEqual({ phone: [2, 2], web: 2 });
});

it("rounds a row of its own where no group's box holds it, on the phone", () => {
  const inGroup = (look?: "bare") =>
    styleOnPhone(
      rowLook,
      draw(
        () => (
          <PhoneGroup look={look}>
            <PhoneRow title="Maya Kim" />
          </PhoneGroup>
        ),
        {},
      ),
      "row",
    ).borderRadius;
  expect(inGroup("bare")).toBe(radius.control);
  expect(inGroup()).toBeUndefined();
});

describe("on web", () => {
  const worn = (props: Parameters<typeof WebRow>[0]) =>
    draw(WebRow, props).findByProps({ role: "listitem" }).props
      .className as string;
  const onOpen = () => {};

  it("fills under the pointer only when it opens something, and isn't open", () => {
    const hover = "ui-row-row--hover-row";
    expect(worn({ title: "Maya Kim", onOpen })).toContain(hover);
    expect(worn({ title: "Maya Kim" })).not.toContain(hover);
    expect(worn({ title: "Maya Kim", onOpen, current: true })).not.toContain(
      hover,
    );
  });

  it("stays filled while its right-click menu is open", () => {
    const menu = [{ label: "Copy", icon: "copy" as const, onSelect: onOpen }];
    const open = "ui-row-row--open-row";
    expect(worn({ title: "Maya Kim", menu })).toContain(open);
    expect(worn({ title: "Maya Kim" })).not.toContain(open);
  });

  it("steps in when it belongs to the row over it", () => {
    expect(worn({ title: "Reports", nested: true })).toContain("fr:pl-10");
    expect(worn({ title: "Reports" })).not.toContain("fr:pl-10");
  });

  it("cuts what it is set to before its name", () => {
    const end = (props: Parameters<typeof WebRow>[0]) =>
      draw(WebRow, props).find(
        ({ type, props: { className } }) =>
          type === "div" && String(className).includes("fr:ml-auto"),
      ).props.className as string;
    const set = { title: "Treasurer", value: "Alexandria Featherstone" };
    expect(end(set)).toContain("fr:min-w-row-value fr:flex-1");
    // A line under the name may run on, so there each has its half.
    expect(end({ ...set, meta: "Exec board" })).toContain("fr:max-w-1/2");
    // One that isn't known yet has its place, so nothing moves as it lands.
    expect(end({ ...set, value: null, onOpen })).toBe(end({ ...set, onOpen }));
  });
});
