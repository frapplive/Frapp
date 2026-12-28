import type { ReactNode } from "react";
import { Pressable } from "react-native";
import { act, type ReactTestInstance } from "react-test-renderer";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  draw,
  drawnAlike,
  partsOnPhone,
  partsOnWeb,
  words,
} from "../../testing/parts";
import { menuRowLook } from "../menu-row/menu-row.look";
import { Symbol as PhoneSymbol } from "../symbol/symbol.phone";
import { Symbol as WebSymbol } from "../symbol/symbol.web";
import { PickerList as PhoneList } from "./picker.phone";
import { pickerListStates } from "./picker.states";
import { PickerList as WebList } from "./picker.web";
import { matchingOptions, runsOf } from "./picker.model";

vi.mock("../haptics/haptics.phone", () => ({ selectionHaptic: vi.fn() }));
vi.mock("../popover/popover.phone", () => ({ Popover: () => null }));
vi.mock("../sheet/sheet.phone", () => ({
  Sheet: () => null,
  SheetSearch: "SheetSearch",
}));
// It draws only the rows in view, and there is no view here.
vi.mock("react-native", async (real) => ({
  ...(await real<object>()),
  FlatList: ({
    data,
    renderItem,
  }: {
    data: unknown[];
    renderItem: (at: { item: unknown }) => ReactNode;
  }) => (
    <>
      {data.map((item, at) => (
        <i key={at}>{renderItem({ item })}</i>
      ))}
    </>
  ),
}));
// It reads the page around it.
vi.mock("cmdk", () => ({
  Command: Object.assign(
    ({ children }: { children: ReactNode }) => <div>{children}</div>,
    {
      Input: ({ placeholder }: { placeholder: string }) => (
        <input placeholder={placeholder} />
      ),
      List: ({ children }: { children: ReactNode }) => <div>{children}</div>,
      Group: ({
        heading,
        children,
      }: {
        heading: ReactNode;
        children: ReactNode;
      }) => (
        <div>
          {heading}
          {children}
        </div>
      ),
      Item: ({
        children,
        className,
        onSelect,
      }: {
        children: ReactNode;
        className: string;
        onSelect: () => void;
      }) => (
        <button className={className} onClick={onSelect}>
          {children}
        </button>
      ),
    },
  ),
}));

const onPick = vi.fn();
beforeEach(() => void vi.clearAllMocks());

const web = (props: object) => draw(WebList as never, { onPick, ...props });
const phone = (props: object) => draw(PhoneList as never, { onPick, ...props });
const checksIn = (root: ReactTestInstance, of: typeof WebSymbol) =>
  root.findAllByType(of).filter(({ props }) => props.name === "check").length;

describe.each(Object.entries(pickerListStates))(
  "%s",
  (_, { props, draws, checks, searches = false, says }) => {
    it("draws the same rows, in one look, on both", () => {
      const onWeb = web(props);
      const onPhone = phone(props);
      expect(partsOnWeb(menuRowLook, onWeb)).toEqual(draws);
      expect(partsOnPhone(menuRowLook, onPhone)).toEqual(draws);
      const beside = drawnAlike(
        menuRowLook,
        onWeb,
        phone({ ...props, beside: true }),
        undefined,
        { by: "touch" },
      );
      // Beside its pill there is no room for a heading, nor a need of one.
      expect(beside.onWeb.filter(([part]) => part !== "heading")).toEqual(
        beside.onPhone,
      );
      expect(checksIn(onWeb, WebSymbol)).toBe(checks);
      expect(checksIn(onPhone, PhoneSymbol as typeof WebSymbol)).toBe(checks);
      if (says) expect(words(onWeb)).toEqual([says]);
      if (says) expect(words(onPhone)).toEqual([says]);
    });

    it("can be searched once there are more than a few", () => {
      expect(web(props).findAllByType("input")).toHaveLength(searches ? 1 : 0);
      expect(phone(props).findAllByType("SheetSearch" as never)).toHaveLength(
        searches ? 1 : 0,
      );
    });
  },
);

it("says why a held option can't be let go, once it is pressed", () => {
  const props = {
    value: null,
    options: [
      { value: "a", label: "Actives", held: "Someone has to vote" },
      { value: "b", label: "Chairs" },
    ],
  };
  const onWeb = web(props);
  const onPhone = phone(props);
  const rows = () => [
    [onWeb.findAllByType("button")[0]!.props.onClick, onWeb] as const,
    [onPhone.findAllByType(Pressable)[0]!.props.onPress, onPhone] as const,
  ];
  for (const [press, root] of rows()) {
    expect(words(root)).not.toContain("Someone has to vote");
    act(() => press());
    expect(words(root)).toContain("Someone has to vote");
  }
  expect(onPick).not.toHaveBeenCalled();
  act(() => onWeb.findAllByType("button")[1]!.props.onClick());
  act(() => onPhone.findAllByType(Pressable)[1]!.props.onPress());
  expect(onPick.mock.calls).toEqual([["b"], ["b"]]);
});

it("matches by the start of each word, with no case and no accents", () => {
  const options = [
    { value: "a", label: "Vice President" },
    { value: "b", label: "René", detail: "Treasurer" },
  ];
  const found = (query: string) =>
    matchingOptions(options, query).map(({ value }) => value);
  expect(found("vi pre")).toEqual(["a"]);
  expect(found("rene")).toEqual(["b"]);
  expect(found("treas")).toEqual(["b"]);
  expect(found("resident")).toEqual([]);
  expect(found("  ")).toEqual(["a", "b"]);
});

it("keeps the order it is given when a heading comes round again", () => {
  const groups = ["Soon", "Soon", undefined, "Soon"];
  expect(
    runsOf(
      groups.map((group, at) => ({ value: `${at}`, label: `${at}`, group })),
    ).map(({ group, options }) => [group, options.length]),
  ).toEqual([
    ["Soon", 2],
    [undefined, 1],
    ["Soon", 1],
  ]);
});
