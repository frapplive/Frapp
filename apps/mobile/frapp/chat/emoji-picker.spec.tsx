import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  EMOJI_COLUMNS,
  emojiLines,
  emojiPickerSections,
} from "@repo/chat-core/emoji";
import type { SkinTone } from "@repo/chat-core/emoji-skin";
import { size } from "@repo/theme/phone";
import { CHAT_PICKER_WORDS } from "@repo/validation";

const own = vi.hoisted(() => ({
  tone: 0 as number,
  frequent: [] as string[],
  choose: vi.fn(),
  jump: vi.fn(),
}));
vi.mock("react-native", async () => {
  const { reactNativeStub, RenderingSectionList } =
    await import("@/test/react-native-stub");
  return { ...reactNativeStub, SectionList: RenderingSectionList };
});
vi.mock("@/frapp/face-paint", () => ({
  FacePaint: ({ children }: { children: React.ReactNode }) => children,
}));
vi.mock("@repo/hooks", () => ({ useChapterAccent: () => null }));
vi.mock("@/lib/chat/emoji-choices", () => ({
  chooseSkinTone: own.choose,
  useFrequentEmoji: () => own.frequent,
  useSkinTone: () => own.tone,
}));

import { FrappUi } from "@/frapp/ui/provider";
import { screenText } from "@/test/screen-text";
import { EmojiPicker } from "./emoji-picker";

const THUMBS = String.fromCodePoint(0x1f44d);
const PIZZA = String.fromCodePoint(0x1f355);
/** The catalogue's groups, under the member's own. */
const GROUPS = emojiPickerSections("");

describe("the emoji picker on the phone", () => {
  let tree: ReactTestRenderer | undefined;
  beforeEach(() => {
    own.tone = 0;
    own.frequent = [THUMBS];
    own.choose.mockClear();
  });
  afterEach(() => {
    act(() => tree?.unmount());
    tree = undefined;
  });

  const open = () => {
    const onPick = vi.fn();
    const onClose = vi.fn();
    act(() => {
      tree = create(
        <FrappUi>
          <EmojiPicker open onPick={onPick} onClose={onClose} />
        </FrappUi>,
      );
    });
    return { onPick, onClose };
  };
  const byLabel = (label: string) =>
    tree!.root.findAll(
      ({ type, props }) =>
        typeof type === "string" && props.accessibilityLabel === label,
    );
  const press = (label: string) => {
    const [node] = byLabel(label);
    expect(node, label).toBeDefined();
    act(() => node!.props.onPress({ nativeEvent: {} }));
  };
  const list = () =>
    tree!.root.find(({ type }) => (type as unknown) === "SectionList");
  const type = (words: string) =>
    act(() =>
      tree!.root
        .find(({ type }) => (type as unknown) === "TextInput")
        .props.onChangeText(words),
    );
  /** The section whose symbol wears the chapter's color. */
  const current = () =>
    tree!.root
      .findAll(
        ({ type, props }) =>
          typeof type !== "string" &&
          props.track === "emoji-picker: section" &&
          props.tone === "on",
      )
      .map(({ props }) => props.label);
  const scrolledTo = (key: string) =>
    act(() =>
      list().props.onViewableItemsChanged({
        viewableItems: [{ section: { key } }],
      }),
    );

  it("opens on their own emoji, then every group, and a pick closes it", () => {
    const { onPick, onClose } = open();
    const sections = list().props.sections as { title: string }[];
    expect(sections.map(({ title }) => title)).toEqual([
      CHAT_PICKER_WORDS.frequent,
      ...GROUPS.map(({ name }) => name),
    ]);
    press("pizza");
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(onPick).toHaveBeenCalledWith(PIZZA);
  });

  it("narrows to what the search matches, and says when nothing does", () => {
    open();
    type("pizza");
    expect(byLabel("pizza")).toHaveLength(1);
    expect(byLabel("grinning face")).toHaveLength(0);
    expect(screenText(tree!)).toContain(CHAT_PICKER_WORDS.searchResults);
    type("zzqx");
    expect(screenText(tree!)).toContain(CHAT_PICKER_WORDS.noEmoji);
    // Words of only spaces are no search.
    type("  ");
    expect(byLabel("grinning face")).not.toHaveLength(0);
  });

  it("marks the section at the top of the list, and none in a search", () => {
    open();
    expect(current()).toEqual([CHAT_PICKER_WORDS.frequent]);
    scrolledTo(GROUPS[3]!.key);
    expect(current()).toEqual([GROUPS[3]!.name]);
    type("pizza");
    expect(current()).toEqual([]);
  });

  it("goes to a section, out of a search too", () => {
    vi.stubGlobal("requestAnimationFrame", (run: () => void) => run());
    open();
    type("pizza");
    press(GROUPS[2]!.name);
    expect(byLabel("grinning face")).not.toHaveLength(0);
    expect(current()).toEqual([GROUPS[2]!.name]);
    vi.unstubAllGlobals();
  });

  it("offers the tones, keeps the one picked, and draws in it", () => {
    open();
    const named = (tone: SkinTone) =>
      CHAT_PICKER_WORDS.skinToneNamed(CHAT_PICKER_WORDS.skinTones[tone]);
    press(named(0));
    press(CHAT_PICKER_WORDS.skinTones[4]);
    expect(own.choose).toHaveBeenCalledWith(4);
    expect(byLabel(CHAT_PICKER_WORDS.skinTones[4])).toHaveLength(0);
    act(() => tree!.unmount());
    own.tone = 4;
    open();
    expect(byLabel(named(4))).toHaveLength(1);
  });

  // It jumps to lines it hasn't drawn, so it is told where each one sits.
  it("knows where every line sits", () => {
    open();
    const { getItemLayout } = list().props;
    const [frequent, smileys] = emojiLines(
      emojiPickerSections("", { frequent: own.frequent }),
    );
    // A name, its lines and an empty foot, then the next name.
    const next = 1 + frequent!.length + 1;
    const at = (index: number) => getItemLayout(null, index);
    expect(at(1).length).toBe(size.controlLarge);
    expect(at(next).offset).toBe(
      at(1).offset + frequent!.length * at(1).length,
    );
    const after = next + 1 + smileys!.length + 1;
    expect(at(after).offset).toBe(
      at(next + 1).offset + smileys!.length * at(1).length,
    );
    expect(smileys![0]!.emojis).toHaveLength(EMOJI_COLUMNS);
  });
});
