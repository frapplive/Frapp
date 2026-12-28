import { color, size } from "@repo/theme/phone";
import { Pressable, ScrollView } from "react-native";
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
import { menuRowLook } from "../menu-row/menu-row.look";
import { Symbol as PhoneSymbol } from "../symbol/symbol.phone";
import { Symbol as WebSymbol } from "../symbol/symbol.web";
import { suggestListLook } from "./suggest-list.look";
import * as onPhone from "./suggest-list.phone";
import { suggestListStates } from "./suggest-list.states";
import * as onWeb from "./suggest-list.web";

type Listed = (typeof suggestListStates)[string];
const onPick = vi.fn<(index: number) => void>();
const web = (listed: Listed, more: { lit?: number; below?: boolean } = {}) =>
  draw(onWeb.SuggestList, { id: "at", lit: 0, onPick, ...listed, ...more });
const phone = ({ label, rows }: Listed) =>
  draw(onPhone.SuggestList, { label, rows, onPick });
const options = (root: ReturnType<typeof web>) =>
  root.findAllByProps({ role: "option" });
const PEOPLE = suggestListStates["people, then roles"]!;

describe.each(Object.entries(suggestListStates))("%s", (_, listed) => {
  it("offers the same rows on both, in one look", () => {
    const said = words(phone(listed));
    const heading = listed.title ? [listed.title] : [];
    expect(words(web(listed))).toEqual([...heading, ...said]);
    const headed = listed.title ? ["heading"] : [];
    expect(partsOnWeb(menuRowLook, web(listed))).toEqual([
      ...headed,
      ...partsOnPhone(menuRowLook, phone(listed)),
    ]);
    const alike = drawnAlike(
      suggestListLook,
      web(listed),
      phone(listed),
      undefined,
      { by: "touch" },
    );
    expect(alike.onWeb).toEqual(alike.onPhone);
    const symbols = (at: { props: { name?: string; tint?: unknown } }[]) =>
      at.map(({ props: { name } }) => name);
    expect(symbols(web(listed).findAllByType(WebSymbol))).toEqual(
      symbols(phone(listed).findAllByType(PhoneSymbol)),
    );
  });

  it("is a finger tall on the phone", () => {
    const row = styleOnPhone(menuRowLook, phone(listed), "row");
    expect(row.minHeight).toBeGreaterThanOrEqual(size.touch);
  });
});

describe("on web", () => {
  it("points at one row, which the field says it is on", () => {
    const at = options(web(PEOPLE, { lit: 2 }));
    expect(at.map(({ props }) => props["aria-selected"])).toEqual([
      false,
      false,
      true,
      false,
    ]);
    expect(at[2]!.props.id).toBe(onWeb.suggestRowId("at", "chairs"));
  });

  it("picks on a click, and leaves the cursor in the field", () => {
    const row = options(web(PEOPLE))[1]!;
    const preventDefault = vi.fn();
    act(() => row.props.onMouseDown({ preventDefault }));
    expect(preventDefault).toHaveBeenCalledTimes(1);
    act(() => row.props.onClick());
    expect(onPick).toHaveBeenLastCalledWith(1);
  });

  it("is named by its heading where it has one", () => {
    const named = (listed: Listed) =>
      web(listed).findByProps({ role: "listbox" }).props;
    expect(named(PEOPLE)["aria-label"]).toBe("People and roles");
    const which = named(suggestListStates["which one a name meant"]!);
    expect(which["aria-label"]).toBeUndefined();
    expect(which["aria-labelledby"]).toBe("at-title");
  });

  it("goes round from either end with the arrows", () => {
    expect(onWeb.suggestStep("ArrowDown", 2, 3)).toBe(0);
    expect(onWeb.suggestStep("ArrowUp", 0, 3)).toBe(2);
    expect(onWeb.suggestStep("Enter", 0, 3)).toBeNull();
  });
});

describe("on the phone", () => {
  it("picks on a tap, with the keyboard up", () => {
    const list = phone(PEOPLE);
    expect(list.findByType(ScrollView).props.keyboardShouldPersistTaps).toBe(
      "always",
    );
    act(() => list.findAllByType(Pressable)[2]!.props.onPress());
    expect(onPick).toHaveBeenLastCalledWith(2);
  });

  it("says a row in one breath", () => {
    const said = phone(PEOPLE)
      .findAllByType(Pressable)
      .map(({ props }) => props.accessibilityLabel);
    expect(said.slice(0, 2)).toEqual([
      "Cole Hartman, Recruitment Chair",
      "Maya Kim",
    ]);
  });

  it("draws a role's symbol in the role's color", () => {
    const tints = phone(PEOPLE)
      .findAllByType(PhoneSymbol)
      .map(({ props }) => props.tint);
    expect(tints).toEqual(["#8fa7ff", color.textMuted]);
  });
});
