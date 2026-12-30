import type { ComponentProps, ReactNode } from "react";
import { act } from "react-test-renderer";
import { Pressable } from "react-native";
import { describe, expect, it, vi } from "vitest";
import { draw, drawnAlike, said } from "../../testing/parts";
import { conversationRowLook } from "./conversation-row.look";
import { ConversationRow as PhoneRow } from "./conversation-row.phone";
import { conversationRowStates } from "./conversation-row.states";
import { ConversationRow as WebRow } from "./conversation-row.web";
import { CONVERSATION_ROW_TRACK } from "./conversation-row.model";
import { pressAttributes } from "../press-name/press-name.web";
import { pressTag } from "../press-name/press-name.phone";

type Menu = ComponentProps<typeof PhoneRow>["menu"];

const menus = vi.hoisted(() => ({ held: vi.fn(), entries: vi.fn() }));
// Their menus open over the page, which there is none of here.
vi.mock("../menu/menu.web", () => ({
  ContextMenu: ({
    entries,
    children,
  }: {
    entries: unknown;
    children: ReactNode;
  }) => {
    menus.entries(entries);
    return children;
  },
}));
vi.mock("../menu/menu.phone", () => ({
  useThingMenu: (entries?: unknown) => ({
    isOpen: false,
    node: null,
    actions: {},
    onLongPress: entries ? menus.held : undefined,
  }),
}));

describe.each(Object.entries(conversationRowStates))("%s", (_, state) => {
  it("looks alike on both but for a finger's room, and opens it", () => {
    const open = vi.fn();
    const web = draw(WebRow, { ...state, onClick: open });
    const phone = draw(PhoneRow, { ...state, onPress: open });
    const { onWeb, onPhone } = drawnAlike(
      conversationRowLook,
      web,
      phone,
      undefined,
      { by: "touch" },
    );
    expect(onWeb).toEqual(onPhone);
    const { title, face, line, unread } = state;
    const chapter = face?.chapter?.name ?? "";
    expect(said(phone).endsWith(`${title}${line ?? ""}`)).toBe(true);
    expect(said(web)).toContain(`${title}${chapter}${unread ?? ""}`);
    const { track = CONVERSATION_ROW_TRACK } = state;
    expect(web.findByType("button").props).toMatchObject(
      pressAttributes(track),
    );
    expect(phone.findByType(Pressable).props).toMatchObject(pressTag(track));
    act(() => {
      web.findByType("button").props.onClick();
      phone.findByType(Pressable).props.onPress();
    });
    expect(open).toHaveBeenCalledTimes(2);
  });
});

it("says what is new in it, whether it was read, and its last line", () => {
  const spoken = (state: string) =>
    draw(PhoneRow, {
      ...conversationRowStates[state]!,
      onPress: vi.fn(),
    }).findByType(Pressable).props.accessibilityLabel;
  expect(spoken("with something new")).toBe(
    "Maya Kim, 2 unread direct messages, See you at the house at 7",
  );
  expect(spoken("your last message read")).toBe("Ravi Shah, Read, You: done");
  expect(spoken("someone at another chapter")).toBe(
    "Kai Reyes, Delta Nu Rho, 1 unread direct message, Can we split the bus?",
  );
  expect(spoken("a hidden one")).toBe("Formal ride");
});

it("is lit on web while it is the one open, whatever points at it", () => {
  const row = (current: boolean) =>
    draw(WebRow, {
      ...conversationRowStates["a hidden one"]!,
      current,
      onClick: vi.fn(),
    }).findByType("button").props;
  expect(row(false)["aria-current"]).toBeUndefined();
  expect(row(false).className).toContain("--hover-fill");
  expect(row(true)["aria-current"]).toBe("page");
  expect(row(true).className).toContain("--at-current");
  expect(row(true).className).not.toContain("--hover-fill");
});

it("opens its menu on a right click or a hold, where it has one", () => {
  const state = conversationRowStates["a hidden one"]!;
  const menu: Menu = [{ label: "Hide", icon: "hide", onSelect: vi.fn() }];
  draw(WebRow, { ...state, onClick: vi.fn() });
  expect(menus.entries).not.toHaveBeenCalled();
  draw(WebRow, { ...state, menu, onClick: vi.fn() });
  expect(menus.entries).toHaveBeenCalledWith(menu);
  const hold = (entries?: Menu) =>
    draw(PhoneRow, { ...state, menu: entries, onPress: vi.fn() }).findByType(
      Pressable,
    ).props.onLongPress;
  expect(hold()).toBeUndefined();
  expect(hold(menu)).toBe(menus.held);
});
