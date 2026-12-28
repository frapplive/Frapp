import { emojiPickerSections } from "@repo/chat-core/emoji";
import { size } from "@repo/theme/phone";
import { CHAT_PICKER_WORDS } from "@repo/validation";
import { Pressable, StyleSheet } from "react-native";
import { act } from "react-test-renderer";
import { describe, expect, it, vi } from "vitest";
import {
  draw,
  drawnAlike,
  partsOnWeb,
  styleOnPhone,
} from "../../testing/parts";
import { IconButton as PhoneButton } from "../icon-button/icon-button.phone";
import { IconButton as WebButton } from "../icon-button/icon-button.web";
import { phoneLook } from "../look/phone";
import { emojiGridLook } from "./emoji-grid.look";
import { EMOJI_LINE_ON_PHONE, EMOJI_NAME_HEIGHT } from "./emoji-grid.model";
import * as onPhone from "./emoji-grid.phone";
import {
  EMOJI_SECTIONS,
  emojiLineStates,
  emojiSectionsStates,
  skinToneStates,
} from "./emoji-grid.states";
import * as onWeb from "./emoji-grid.web";

vi.mock("../hover-word/hover-word.web", () => ({
  HoverWord: ({ children }: { children: React.ReactNode }) => children,
}));

const COLUMNS = 8;
const onPick = vi.fn<(emoji: string) => void>();
const nameOf = (emoji: string) => `name of ${emoji}`;
type Drawn = ReturnType<typeof draw>;
const alike = (web: Drawn, phone: Drawn) => {
  const { onWeb, onPhone } = drawnAlike(emojiGridLook, web, phone, undefined, {
    by: "touch",
  });
  expect(onWeb).toEqual(onPhone);
  expect(onWeb).not.toHaveLength(0);
};

describe.each(Object.entries(emojiLineStates))("%s", (_, emojis) => {
  const line = { emojis, columns: COLUMNS, nameOf, onPick };
  const phone = () => draw(onPhone.EmojiLine, line);
  const web = (lit: number | null = null) =>
    draw(onWeb.EmojiLine, {
      ...line,
      lit,
      idOf: (column: number) => `emoji-${column}`,
      onPoint: vi.fn(),
    });

  it("is one look on both, and keeps its columns", () => {
    alike(web(), phone());
    const parts = partsOnWeb(emojiGridLook, web());
    const cells = parts.filter((part) => part === "cell" || part === "gap");
    expect(cells).toHaveLength(COLUMNS);
  });

  it("names each emoji and picks it on a press", () => {
    const [first] = phone().findAllByType(Pressable);
    expect(first!.props.accessibilityLabel).toBe(nameOf(emojis[0]!));
    act(() => first!.props.onPress());
    expect(onPick).toHaveBeenLastCalledWith(emojis[0]);
    const cell = web().findByProps({ id: "emoji-1" });
    act(() => cell.props.onClick());
    expect(onPick).toHaveBeenLastCalledWith(emojis[1]);
  });

  it("points at one on web, which the field names by its id", () => {
    const options = web(1).findAllByProps({ role: "option" });
    expect(options.map(({ props }) => props["aria-selected"])).toEqual(
      emojis.map((_emoji, column) => column === 1),
    );
    const lit = options.filter(({ props }) => "data-highlighted" in props);
    expect(lit.filter(({ props }) => props["data-highlighted"] === "")).toEqual(
      [options[1]],
    );
    expect(options[1]!.props.className).toContain(
      "ui-emoji-grid-cell--lit-fill",
    );
  });

  // The arrows scroll lines under a pointer that rests, which enters them.
  it("moves to the emoji a pointer moves on, not to one that came to it", () => {
    const onPoint = vi.fn();
    const drawn = draw(onWeb.EmojiLine, {
      ...line,
      lit: 0,
      idOf: (column: number) => `emoji-${column}`,
      onPoint,
    });
    const { props } = drawn.findByProps({ id: "emoji-1" });
    expect(props.onMouseEnter ?? props.onMouseOver).toBeUndefined();
    act(() => props.onMouseMove());
    expect(onPoint).toHaveBeenCalledWith(1);
  });
});

describe("a section's name", () => {
  const props = { children: "Food & drink" };

  it("is one look on both", () => {
    alike(
      draw(onWeb.EmojiSectionName, props),
      draw(onPhone.EmojiSectionName, props),
    );
  });

  it("is as tall as the lists are told", () => {
    const { paddingTop, paddingBottom, lineHeight } = StyleSheet.flatten(
      phoneLook(emojiGridLook)("name").style,
    ) as Record<string, number>;
    expect(paddingTop! + lineHeight! + paddingBottom!).toBe(EMOJI_NAME_HEIGHT);
    const line = draw(onPhone.EmojiLine, {
      emojis: emojiLineStates["a whole line"]!,
      columns: COLUMNS,
      nameOf,
      onPick,
    });
    const cell = styleOnPhone(emojiGridLook, line, "cell");
    expect(cell.height).toBe(EMOJI_LINE_ON_PHONE);
    expect(cell.height).toBeGreaterThanOrEqual(size.touch);
  });
});

describe.each(Object.entries(emojiSectionsStates))(
  "sections %s",
  (_, { at }) => {
    const props = { sections: EMOJI_SECTIONS, at, onJump: vi.fn() };
    const drawings = {
      web: () => draw(onWeb.EmojiSections, props).findAllByType(WebButton),
      phone: () =>
        draw(onPhone.EmojiSections, props).findAllByType(PhoneButton),
    };

    it("draws a line symbol for each, the same on both", () => {
      alike(
        draw(onWeb.EmojiSections, props),
        draw(onPhone.EmojiSections, props),
      );
      const said = (all: Drawn[]) =>
        all.map(({ props: { symbol, label, tone } }) => [symbol, label, tone]);
      expect(said(drawings.web())).toEqual(said(drawings.phone()));
      const symbols = said(drawings.web()).map(([symbol]) => symbol);
      expect(new Set(symbols).size).toBe(EMOJI_SECTIONS.length);
      expect(symbols).not.toContain("otherEmoji");
      // The catalogue's own names, so one renamed there is caught here.
      expect(EMOJI_SECTIONS.map(({ name }) => name)).toEqual(
        emojiPickerSections("", { frequent: ["1"] }).map(({ name }) => name),
      );
    });

    it("marks the one the list is at", () => {
      const on = drawings.phone().map(({ props: { tone } }) => tone === "on");
      expect(on.indexOf(true)).toBe(at ?? -1);
    });

    it("goes to the one pressed", () => {
      const fifth = drawings.phone()[4]!;
      act(() => fifth.props.onPress());
      expect(props.onJump).toHaveBeenLastCalledWith(4);
    });
  },
);

describe.each(Object.entries(skinToneStates))("%s", (_, { tone, open }) => {
  it("offers the six tones, marking theirs, in one look", () => {
    const picked = vi.fn();
    const props = { tone, onPick: picked };
    alike(draw(onWeb.SkinTones, props), draw(onPhone.SkinTones, props));
    const tones = draw(onPhone.SkinTones, props).findAllByType(Pressable);
    expect(tones).toHaveLength(CHAT_PICKER_WORDS.skinTones.length);
    expect(
      tones.findIndex(({ props }) => props.accessibilityState.checked),
    ).toBe(tone);
    act(() => tones[5]!.props.onPress());
    expect(picked).toHaveBeenCalledWith(5);
  });

  it("names the tone on the button that opens them", () => {
    const props = { tone, open, onPress: vi.fn() };
    const name = CHAT_PICKER_WORDS.skinToneNamed(
      CHAT_PICKER_WORDS.skinTones[tone],
    );
    const web = draw(onWeb.SkinToneButton, props).findByType(WebButton);
    const phone = draw(onPhone.SkinToneButton, props).findByType(PhoneButton);
    expect([web.props.label, phone.props.label]).toEqual([name, name]);
    const { accessibilityState } = phone.findByType(Pressable).props;
    expect([web.props["aria-expanded"], accessibilityState.expanded]).toEqual([
      open,
      open,
    ]);
    // Alone at the end of the phone's title, it needs its circle to read as
    // a button; web's stands in the search's row.
    expect(phone.props.surface).toBe("filled");
  });
});

describe("nothing matches", () => {
  it("says so in one look on both", () => {
    alike(draw(onWeb.NoEmoji, {}), draw(onPhone.NoEmoji, {}));
  });
});

describe("on web, while the panel loads", () => {
  it("is as tall as the panel: a list, the emoji in hand and the sections", () => {
    const frame = draw(onWeb.EmojiFrame, {});
    expect(partsOnWeb(emojiGridLook, frame)).toEqual(["hand", "sections"]);
    expect(frame.findByProps({ "aria-busy": true })).toBeTruthy();
  });
});
