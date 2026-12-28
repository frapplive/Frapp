import { color, size } from "@repo/theme/phone";
import { Pressable, Text, View } from "react-native";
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
import type { Live } from "../look/look";
import { FOCUS_CLASS } from "../focus/focus.web";
import { Symbol as PhoneSymbol } from "../symbol/symbol.phone";
import { Symbol as WebSymbol } from "../symbol/symbol.web";
import { unreadLook } from "../unread/unread.look";
import { menuRowLook } from "./menu-row.look";
import type { MenuRowSaid, OptionSaid } from "./menu-row.model";
import * as onPhone from "./menu-row.phone";
import { menuRowStates, optionStates } from "./menu-row.states";
import * as onWeb from "./menu-row.web";

const Web = (said: OptionSaid) => (
  <button type="button" className={onWeb.menuRowClass(said)}>
    <onWeb.OptionBody {...said} />
  </button>
);
const Phone = (said: OptionSaid) => (
  <Pressable {...onPhone.menuRow(said)}>
    <onPhone.OptionBody {...said} />
  </Pressable>
);

describe.each(Object.entries(menuRowStates))(
  "%s",
  (_, { props, draws, symbols, dot }) => {
    const alike = (live?: Live) =>
      drawnAlike(menuRowLook, draw(Web, props), draw(Phone, props), live, {
        by: "touch",
      });

    it("draws its parts and its symbols, in one look on both", () => {
      const web = draw(Web, props);
      const phone = draw(Phone, props);
      expect(partsOnWeb(menuRowLook, web)).toEqual(draws);
      expect(partsOnPhone(menuRowLook, phone)).toEqual(draws);
      expect(alike().onWeb).toEqual(alike().onPhone);
      expect(words(web)).toEqual(words(phone));
      const names = (at: { props: { name?: string } }[]) =>
        at.map(({ props: { name } }) => name);
      expect(names(web.findAllByType(WebSymbol))).toEqual(symbols);
      expect(names(phone.findAllByType(PhoneSymbol))).toEqual(symbols);
      const dots = dot ? ["dot"] : [];
      expect(partsOnWeb(unreadLook, web)).toEqual(dots);
      expect(partsOnPhone(unreadLook, phone)).toEqual(dots);
    });

    it("fills under a press, and where a list points, unless it is greyed", () => {
      const filled = (live: Live) =>
        JSON.stringify(alike(live).onWeb).includes(color.fillActive);
      expect(alike("press").onWeb).toEqual(alike("press").onPhone);
      for (const live of ["press", "lit", "open"] as const)
        expect(filled(live)).toBe(!props.disabled);
    });

    it("is a finger tall on the phone", () => {
      const row = styleOnPhone(menuRowLook, draw(Phone, props), "row");
      expect(row.minHeight).toBeGreaterThanOrEqual(size.touch);
    });
  },
);

it("draws its name, and its symbol quieter, in the ink of its row", () => {
  const inks = (said: Partial<Pick<MenuRowSaid, "danger" | "disabled">>) => {
    const row = draw(Phone, { label: "Delete", icon: "delete", ...said });
    const { tint } = row.findByType(PhoneSymbol).props;
    return [styleOnPhone(menuRowLook, row, "label").color, tint];
  };
  expect(inks({})).toEqual([color.text, color.textMuted]);
  expect(inks({ danger: true })).toEqual([color.bad, color.bad]);
  const off = [color.textOff, color.textOff];
  expect(inks({ disabled: true })).toEqual(off);
  expect(inks({ danger: true, disabled: true })).toEqual(off);
});

it("takes a mark of the thing's own in its symbol's place", () => {
  const said = { label: "Omega Tau", mark: <i>crest</i> };
  expect(words(draw(Web, said))).toEqual(["crest", "Omega Tau"]);
  expect(draw(Web, said).findAllByType(WebSymbol)).toEqual([]);
  const phone = draw(Phone, { ...said, mark: <Text>crest</Text> });
  expect(words(phone)).toEqual(["crest", "Omega Tau"]);
});

it("paints a person's name in their role's color until it is greyed", () => {
  const said = {
    label: "Cole Hartman",
    icon: "profile",
    tint: "tomato",
  } as const;
  const tinted = (disabled: boolean) => [
    draw(onWeb.MenuRowBody, { ...said, disabled }).findAll(
      ({ props }) => props.style?.color === "tomato",
    ).length > 0,
    styleOnPhone(
      menuRowLook,
      draw(onPhone.MenuRowBody, { ...said, disabled }),
      "label",
    ).color === "tomato",
  ];
  expect(tinted(false)).toEqual([true, true]);
  expect(tinted(true)).toEqual([false, false]);
});

it("stays filled while it is ticked in a list that stays open", () => {
  const Row = (said: { picked?: boolean }) => (
    <Pressable {...onPhone.menuRow(said)} />
  );
  const fill = (picked?: boolean) =>
    styleOnPhone(menuRowLook, draw(Row, { picked }), "row").backgroundColor;
  expect(fill(true)).toBe(color.fillActive);
  expect(fill()).toBeUndefined();
});

it("lights under the pointer only where it is a button of its own", () => {
  expect(onWeb.menuRowClass()).not.toContain("hover-row");
  expect(onWeb.menuRowClass({ hovers: true })).toContain("hover-row");
  expect(onWeb.menuRowClass({ hovers: true, disabled: true })).not.toContain(
    "hover-row",
  );
  expect(onWeb.menuRowClass({ picked: true })).toContain("picked-row");
});

it("shows the keyboard's focus where it is a button of its own", () => {
  for (const disabled of [false, true])
    expect(onWeb.menuRowClass({ hovers: true, disabled })).toContain(
      FOCUS_CLASS,
    );
  expect(onWeb.menuRowClass()).not.toContain("focus-visible");
});

it("draws the line and the heading of a run of rows alike", () => {
  const webLine = draw(onWeb.MenuLine, {});
  const phoneLine = draw(onPhone.MenuLine, {});
  expect(partsOnWeb(menuRowLook, webLine)).toEqual(["line", "rule"]);
  expect(partsOnPhone(menuRowLook, phoneLine)).toEqual(["line", "rule"]);
  const said = { children: "Recent" };
  const alike = drawnAlike(
    menuRowLook,
    draw(onWeb.MenuHeading, said),
    draw(onPhone.MenuHeading, said),
    undefined,
    { by: "touch" },
  );
  expect(alike.onWeb).toEqual(alike.onPhone);
});

describe("an option in a list", () => {
  it.each(Object.entries(optionStates))(
    "draws %s alike on both",
    (_, { props, draws, symbols }) => {
      const web = draw(Web, props);
      const phone = draw(Phone, props);
      expect(partsOnWeb(menuRowLook, web)).toEqual(draws);
      expect(partsOnPhone(menuRowLook, phone)).toEqual(draws);
      expect(words(web)).toEqual(words(phone));
      const names = (at: { props: { name?: string } }[]) =>
        at.map(({ props: { name } }) => name);
      expect(names(web.findAllByType(WebSymbol))).toEqual(symbols);
      expect(names(phone.findAllByType(PhoneSymbol))).toEqual(symbols);
      const { onWeb: ours, onPhone: theirs } = drawnAlike(
        menuRowLook,
        web,
        phone,
        undefined,
        { by: "touch" },
      );
      expect(ours).toEqual(theirs);
    },
  );

  it("draws a mark of its own for its name, which a reader hears in words", () => {
    const web = draw(onWeb.OptionBody, {
      label: "Frapp Intelligence",
      wordmark: <i>mark</i>,
    });
    expect(words(web)).toEqual(["Frapp Intelligence", "mark"]);
    const phone = draw(onPhone.OptionBody, {
      label: "Frapp Intelligence",
      wordmark: <Text>mark</Text>,
    });
    expect(words(phone)).toEqual(["mark"]);
  });

  const inkOf = (said: Partial<OptionSaid>) =>
    styleOnPhone(
      menuRowLook,
      draw(onPhone.OptionBody, { label: "Late", count: 3, ...said }),
      "count",
    ).color;

  it("says how many it holds, louder when that asks for something", () => {
    expect(inkOf({})).toBe(color.textMuted);
    expect(inkOf({ countTone: "warn" })).toBe(color.warn);
  });

  it("shows at its end the symbol of what it opens", () => {
    const said = { label: "Filter", end: "filter" } as const;
    expect(draw(onWeb.OptionBody, said).findByType(WebSymbol).props.name).toBe(
      "filter",
    );
    expect(
      draw(onPhone.OptionBody, said).findByType(PhoneSymbol).props.name,
    ).toBe("filter");
  });

  it("keeps its check's room until it has one", () => {
    const parts = (checked: boolean) => {
      const said = { label: "Actives", count: 42, keepsRoom: true, checked };
      const web = partsOnWeb(menuRowLook, draw(onWeb.OptionBody, said));
      const phone = partsOnPhone(menuRowLook, draw(onPhone.OptionBody, said));
      expect(web).toEqual(phone);
      return web;
    };
    expect(parts(false)).toContain("room");
    expect(parts(true)).not.toContain("room");
  });

  it("is as wide as a sheet in one, with square ends", () => {
    const Row = () => <Pressable {...onPhone.sheetRow(14)} />;
    const at = styleOnPhone(menuRowLook, draw(Row, {}), "row");
    expect(at).toMatchObject({
      minHeight: size.row,
      borderRadius: 0,
      paddingLeft: 14,
      paddingRight: 14,
    });
  });
});

describe("a tile at a menu's head", () => {
  const tile = (said: Partial<Parameters<typeof onPhone.MenuTile>[0]> = {}) =>
    draw(onPhone.MenuTile, { icon: "reply", word: "Reply", ...said });
  const style = (at: ReturnType<typeof tile>, pressed: boolean) =>
    at.findByType(Pressable).props.style({ pressed });

  it("is its symbol over one word, filled while it is pressed", () => {
    expect(partsOnPhone(menuRowLook, tile())).toEqual(["tile", "tileWord"]);
    expect(words(tile())).toEqual(["Reply"]);
    expect(style(tile(), true)).not.toEqual(style(tile(), false));
    const off = tile({ disabled: true });
    expect(style(off, true)).toEqual(style(off, false));
  });

  it("does what it says", () => {
    const onPress = vi.fn();
    const { props } = tile({ onPress }).findByType(Pressable);
    act(() => props.onPress());
    expect(onPress).toHaveBeenCalledTimes(1);
  });
});

/** A list with more in it than room ends in the middle of a row (#6563). */
it("cuts a long list through a row, and only a long one", () => {
  const list = draw(onPhone.MenuRowList, {
    children: ["a", "b", "c", "d"].map((row) => <Text key={row}>{row}</Text>),
  });
  const scroll = () => list.findAllByProps({ testID: "menu-rows" })[0]!;
  const rows = () =>
    list
      .findAllByType(View)
      .filter(({ props }) => props.onLayout)
      .slice(-4);
  const laid = (height: number) => ({
    nativeEvent: { layout: { x: 0, y: 0, width: 200, height } },
  });
  const cut = () => styleMax(scroll().props.style);
  act(() => {
    rows().forEach((row) => row.props.onLayout(laid(44)));
    scroll().props.onContentSizeChange(200, 176);
    scroll().props.onLayout(laid(176));
  });
  expect(cut()).toBeUndefined();
  act(() => scroll().props.onLayout(laid(132)));
  expect(cut()).toBe(110);
  // Two more rows: measured in all the room again, then cut again.
  act(() => scroll().props.onContentSizeChange(200, 264));
  expect(cut()).toBeUndefined();
  act(() => scroll().props.onLayout(laid(120)));
  expect(cut()).toBe(110);
  // And when a name in one wraps after that, which moves those under it.
  act(() => rows()[1]!.props.onLayout(laid(66)));
  expect(cut()).toBeUndefined();
  act(() => scroll().props.onLayout(laid(140)));
  expect(cut()).toBe(132);
});

it("mutes the name of what is done", () => {
  const ink = (quiet: boolean) => {
    const row = { label: "Pay the deposit", quiet };
    return styleOnPhone(menuRowLook, draw(Phone, row), "row").color;
  };
  expect(ink(true)).toBe(color.textMuted);
  expect(ink(false)).toBe(color.text);
  expect(onWeb.menuRowClass({ quiet: true })).toContain(
    "ui-menu-row-row--tone-quiet",
  );
});

/** It is read on glass, over whatever a conversation holds (WCAG 1.4.3). */
it("has no faint words", () => {
  expect(JSON.stringify(menuRowLook.parts)).not.toContain("textFaint");
});
const styleMax = (style: unknown) =>
  [style]
    .flat(2)
    .map((one) => (one as { maxHeight?: number } | false) || {})
    .find((one) => "maxHeight" in one)?.maxHeight;
