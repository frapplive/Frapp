import { createElement } from "react";
import { Pressable } from "react-native";
import { MESSAGE_MENU_WORDS, SIDE_PANE_WORDS } from "@repo/validation";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { draw, drawnAlike, words } from "../../testing/parts";
import type { MenuEntry } from "../menu/menu.model";
import { pinnedMessageLook } from "./pinned-message.look";
import { PinnedMessage as PhonePin } from "./pinned-message.phone";
import { pinnedMessageStates } from "./pinned-message.states";
import { PinnedMessage as WebPin } from "./pinned-message.web";

const menus = vi.hoisted(() => {
  type Menu = { label: string; entries: readonly unknown[] };
  const drawn: Menu[] = [];
  return { drawn, MoreMenu: (menu: Menu) => void drawn.push(menu) };
});
vi.mock("next/link", () => ({ default: "a" }));
vi.mock("../menu/menu.web", () => ({ MoreMenu: menus.MoreMenu }));
vi.mock("../menu/menu.phone", () => ({ MoreMenu: menus.MoreMenu }));
vi.mock("../hover-word/hover-word.web", () => ({
  HoverWord: ({ children }: { children: unknown }) => children,
}));

const SENT = { sentAt: "2026-11-22T19:02:00Z", sentOn: "Sunday" };
const onGo = vi.fn<() => void>();
const onUnpin = vi.fn<() => void>();
beforeEach(() => {
  menus.drawn.length = 0;
  vi.clearAllMocks();
});

describe.each(Object.entries(pinnedMessageStates))(
  "%s",
  (_, { props, unpins }) => {
    it("looks and reads alike on both", () => {
      const all = {
        ...props,
        onGo,
        onUnpin: unpins ? onUnpin : undefined,
        children: createElement("hr"),
      };
      const web = draw(WebPin, { ...all, ...SENT });
      const phone = draw(PhonePin, all);
      const { onWeb, onPhone } = drawnAlike(pinnedMessageLook, web, phone);
      expect(onWeb).toEqual(onPhone);
      expect(onWeb.map(([part]) => part)).toEqual([
        "frame",
        "head",
        "sent",
        "author",
        "words",
        "foot",
        "by",
      ]);
      expect(words(web)).toEqual(words(phone));
      for (const drawn of [web, phone])
        expect(drawn.findAllByType("hr")).toHaveLength(1);
      // A menu each for whoever can unpin, and none of one row for anyone else.
      expect(menus.drawn).toHaveLength(unpins ? 2 : 0);
      for (const { entries } of menus.drawn)
        expect(
          (entries as MenuEntry[]).map(
            (entry) => typeof entry === "object" && entry.label,
          ),
        ).toEqual([SIDE_PANE_WORDS.goToMessage, MESSAGE_MENU_WORDS.unpin]);
    });
  },
);

const pin = Object.values(pinnedMessageStates)[0]!.props;

it("goes to its message by a press on the phone, whoever's it is", () => {
  const phone = draw(PhonePin, { ...pin, onGo, onUnpin });
  phone.findByType(Pressable).props.onPress();
  expect(onGo).toHaveBeenCalledTimes(1);
});

it("goes there on web by a press on what does nothing else, for whoever can't unpin", () => {
  const press = (inside: unknown, onIt = true) => ({
    currentTarget: { contains: () => onIt },
    target: { closest: () => inside },
  });
  const member = draw(WebPin, { ...pin, ...SENT, onGo }).findByType("article");
  member.props.onClick(press({}));
  // In the photo viewer, which is drawn from it but not on it.
  member.props.onClick(press(null, false));
  expect(onGo).not.toHaveBeenCalled();
  member.props.onClick(press(null));
  expect(onGo).toHaveBeenCalledTimes(1);
  const officer = draw(WebPin, { ...pin, ...SENT, onGo, onUnpin });
  expect(officer.findByType("article").props.onClick).toBeUndefined();
});
