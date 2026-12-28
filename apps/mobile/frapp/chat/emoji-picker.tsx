import { useEffect, useMemo, useRef, useState } from "react";
import {
  Pressable,
  SectionList,
  StyleSheet,
  Text,
  View,
  type ViewToken,
} from "react-native";
import {
  EMOJI_COLUMNS,
  FREQUENT_EMOJI_HEADING,
  emojiLabel,
  emojiPickerSections,
  type EmojiPickerSection,
} from "@repo/chat-core/emoji";
import {
  SKIN_TONES,
  withSkinTone,
  type SkinTone,
} from "@repo/chat-core/emoji-skin";
import { type as typeRoles } from "@repo/theme/tokens";
import { CHAT_PICKER_WORDS } from "@repo/validation";
import {
  chooseSkinTone,
  useFrequentEmoji,
  useSkinTone,
} from "@/lib/chat/emoji-choices";
import { color, radius, scrollbar, size, space, text } from "@repo/theme/phone";
import { IconButton } from "@repo/ui/phone/icon-button";
import { Emoji } from "@repo/ui/phone/emoji";
import { Sheet, SheetSearch } from "@repo/ui/phone/sheet";
import type { SymbolName } from "@repo/ui/phone/symbol";

/** A raised hand, the skin tone button's face (U+270B), as on web. */
const HAND = String.fromCodePoint(0x270b);

/** Each section's symbol, a line glyph, never an emoji (#6735). */
const SECTION_SYMBOL: Record<string, SymbolName> = {
  [FREQUENT_EMOJI_HEADING]: "frequent",
  "Smileys & emotion": "smileys",
  "People & body": "bodies",
  "Animals & nature": "nature",
  "Food & drink": "food",
  "Travel & places": "travel",
  Activities: "activities",
  Objects: "objects",
  Symbols: "symbols",
  Flags: "flags",
};

/** One line of the grid: up to `EMOJI_COLUMNS` emoji. */
type Line = { key: string; emojis: string[] };
type Section = { key: string; title: string; data: Line[] };

/** The sections laid out in lines of `EMOJI_COLUMNS`, for the list. */
function pickerLines(sections: readonly EmojiPickerSection[]): Section[] {
  return sections.map((section) => {
    const data: Line[] = [];
    for (let i = 0; i < section.emojis.length; i += EMOJI_COLUMNS) {
      data.push({
        key: `${section.key}-${i}`,
        emojis: section.emojis.slice(i, i + EMOJI_COLUMNS),
      });
    }
    return {
      key: section.key,
      title: section.name || CHAT_PICKER_WORDS.searchResults,
      data,
    };
  });
}

/** A line is one cell tall; a section's name, a caption with room around it. */
const LINE_HEIGHT = size.controlLarge;
/** What the tallest phone shows of them, so the list opens full. */
const LINES_IN_VIEW = 20;
const HEADER_HEIGHT = space[2] + typeRoles.caption.lineHeight + space[1];

/**
 * Where each entry of the list sits, in the order a `SectionList` counts
 * them (each section's name, its lines, then an empty footer), so the
 * symbols along the foot can jump to a section that hasn't been drawn yet.
 */
function pickerLayout(sections: readonly Section[]) {
  const layout: { length: number; offset: number }[] = [];
  let offset = 0;
  const push = (length: number) => {
    layout.push({ length, offset });
    offset += length;
  };
  for (const section of sections) {
    push(HEADER_HEIGHT);
    for (let i = 0; i < section.data.length; i += 1) push(LINE_HEIGHT);
    push(0);
  }
  return layout;
}

/**
 * The emoji picker on the phone (#6978, direction A, Paul's pick of
 * 2026-12-03): web's panel as a tall sheet. The member's frequently used
 * emoji and every group, each drawn in Noto, with the skin tone at the
 * title's end, a row of section symbols under them, and the search in the
 * bar's row at the foot.
 * The sections and search are `@repo/chat-core/emoji`'s, and the frequent
 * row and tone the ones web reads (`lib/chat/emoji-choices`).
 *
 * A pick closes it. The caller decides what counts as a use: a reaction
 * counts only when it adds one.
 */
export function EmojiPicker({
  open,
  ...picker
}: {
  open: boolean;
  onClose: () => void;
  onPick: (emoji: string) => void;
}) {
  return open ? <OpenEmojiPicker {...picker} /> : null;
}

function OpenEmojiPicker({
  onClose,
  onPick,
}: {
  onClose: () => void;
  onPick: (emoji: string) => void;
}) {
  const tone = useSkinTone();
  const [choosingTone, setChoosingTone] = useState(false);
  return (
    <Sheet
      open
      scrolls={false}
      onClose={onClose}
      title={CHAT_PICKER_WORDS.emoji}
      titleEnd={
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={CHAT_PICKER_WORDS.skinToneNamed(
            CHAT_PICKER_WORDS.skinTones[tone],
          )}
          accessibilityState={{ expanded: choosingTone }}
          onPress={() => setChoosingTone((shown) => !shown)}
          style={({ pressed }) => [
            styles.cell,
            styles.toneButton,
            (pressed || choosingTone) && styles.cellOn,
          ]}
        >
          <Text style={styles.emoji}>
            <Emoji emoji={withSkinTone(HAND, tone)} role="title" />
          </Text>
        </Pressable>
      }
      height="tall"
      edge="flush"
    >
      {choosingTone ? (
        <SkinTones tone={tone} onPicked={() => setChoosingTone(false)} />
      ) : null}
      <EmojiGrid
        tone={tone}
        onPick={(emoji) => {
          onClose();
          onPick(emoji);
        }}
      />
    </Sheet>
  );
}

/** The six tones in a row under the title, while one is chosen. */
function SkinTones({
  tone,
  onPicked,
}: {
  tone: SkinTone;
  onPicked: () => void;
}) {
  return (
    <View
      accessibilityRole="radiogroup"
      accessibilityLabel={CHAT_PICKER_WORDS.skinTone}
      style={styles.tones}
    >
      {SKIN_TONES.map((option: SkinTone) => (
        <Pressable
          key={option}
          accessibilityRole="radio"
          accessibilityLabel={CHAT_PICKER_WORDS.skinTones[option]}
          accessibilityState={{ checked: option === tone }}
          onPress={() => {
            chooseSkinTone(option);
            onPicked();
          }}
          style={[
            styles.cell,
            styles.gridCell,
            option === tone && styles.cellOn,
          ]}
        >
          <Text style={styles.emoji}>
            <Emoji emoji={withSkinTone(HAND, option)} role="title" />
          </Text>
        </Pressable>
      ))}
    </View>
  );
}

function EmojiGrid({
  tone,
  onPick,
}: {
  tone: SkinTone;
  onPick: (emoji: string) => void;
}) {
  const [search, setSearch] = useState("");
  const [topSection, setTopSection] = useState(0);
  const frequent = useFrequentEmoji();
  const list = useRef<SectionList<Line, Section>>(null);
  // What the catalogue's search reads: words of only spaces are no search.
  const searching = search.trim() !== "";
  // The browsing sections, for the symbols row, kept while a search is
  // typed: a symbol pressed then clears the search and lands on its section.
  const browsing = useMemo(
    () => emojiPickerSections("", { frequent, tone }),
    [frequent, tone],
  );
  const sections = useMemo(
    () =>
      pickerLines(
        searching ? emojiPickerSections(search, { frequent, tone }) : browsing,
      ),
    [searching, search, frequent, tone, browsing],
  );
  const layout = useMemo(() => pickerLayout(sections), [sections]);
  // The symbol of the section at the top of the list wears the colour. The
  // list refuses a new callback once mounted, so one reads the latest
  // search and sections through a ref.
  const latest = useRef({ searching, browsing });
  useEffect(() => {
    latest.current = { searching, browsing };
  }, [searching, browsing]);
  const [onViewable] = useState(
    () =>
      ({ viewableItems }: { viewableItems: ViewToken<Line>[] }) => {
        const first = viewableItems[0]?.section as Section | undefined;
        if (latest.current.searching || !first) return;
        const at = latest.current.browsing.findIndex(
          (section) => section.key === first.key,
        );
        if (at >= 0) setTopSection(at);
      },
  );
  const jump = (sectionIndex: number) => {
    setSearch("");
    setTopSection(sectionIndex);
    // After the search clears, the browsing sections are the list's.
    requestAnimationFrame(() =>
      list.current?.scrollToLocation({
        sectionIndex,
        // Item 0 is the section's name itself, so this sets the name at
        // the top with no offset of its own.
        itemIndex: 0,
        animated: false,
      }),
    );
  };

  return (
    <View style={styles.fill}>
      <SheetSearch
        value={search}
        onChange={setSearch}
        placeholder={CHAT_PICKER_WORDS.searchEmoji}
      />
      {sections.length === 0 ? (
        <View style={[styles.fill, styles.none]}>
          <Text style={styles.noneText}>{CHAT_PICKER_WORDS.noEmoji}</Text>
        </View>
      ) : (
        <SectionList
          ref={list}
          style={styles.fill}
          sections={sections}
          keyExtractor={(line) => line.key}
          stickySectionHeadersEnabled
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag"
          indicatorStyle={scrollbar.indicatorOnPhone}
          initialNumToRender={LINES_IN_VIEW}
          getItemLayout={(_data, index) => ({
            ...(layout[index] ?? { length: 0, offset: 0 }),
            index,
          })}
          onViewableItemsChanged={onViewable}
          renderSectionHeader={({ section }) => (
            <Text
              accessibilityRole="header"
              style={styles.sectionName}
              numberOfLines={1}
            >
              {section.title}
            </Text>
          )}
          renderItem={({ item }) => (
            <View style={styles.line}>
              {item.emojis.map((emoji) => (
                <Pressable
                  key={emoji}
                  accessibilityRole="button"
                  accessibilityLabel={emojiLabel(emoji) ?? emoji}
                  onPress={() => onPick(emoji)}
                  style={({ pressed }) => [
                    styles.cell,
                    styles.gridCell,
                    pressed && styles.cellOn,
                  ]}
                >
                  <Text style={styles.emoji}>
                    <Emoji emoji={emoji} role="title" />
                  </Text>
                </Pressable>
              ))}
              {/* A short last line keeps its cells the grid's width. */}
              {Array.from(
                { length: EMOJI_COLUMNS - item.emojis.length },
                (_, index) => (
                  <View key={`gap-${index}`} style={styles.gridCell} />
                ),
              )}
            </View>
          )}
        />
      )}
      <View
        accessibilityRole="toolbar"
        accessibilityLabel={CHAT_PICKER_WORDS.sections}
        style={styles.foot}
      >
        {browsing.map((section, index) => (
          // An even share each, so all ten fit the smallest phone.
          <View key={section.key} style={styles.section}>
            <IconButton
              track="emoji-picker: section name"
              size="small"
              symbol={SECTION_SYMBOL[section.name] ?? "smileys"}
              label={section.name}
              tone={!searching && index === topSection ? "on" : "plain"}
              onPress={() => jump(index)}
            />
          </View>
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  tones: {
    flexDirection: "row",
    paddingHorizontal: size.screenInset,
    paddingBottom: space[1],
  },
  cell: {
    height: LINE_HEIGHT,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: radius.control,
  },
  toneButton: { width: LINE_HEIGHT, backgroundColor: color.fillControl },
  gridCell: { flex: 1, height: LINE_HEIGHT },
  cellOn: { backgroundColor: color.fillActive },
  emoji: { ...text("title"), color: color.text },
  line: { flexDirection: "row", paddingHorizontal: size.screenInset },
  sectionName: {
    ...text("caption"),
    color: color.textFaint,
    backgroundColor: color.raised,
    height: HEADER_HEIGHT,
    paddingTop: space[2],
    paddingBottom: space[1],
    paddingHorizontal: size.screenInset,
  },
  section: { flex: 1, alignItems: "center" },
  none: { alignItems: "center", justifyContent: "center" },
  noneText: { ...text("meta"), color: color.textMuted },
  foot: {
    flexDirection: "row",
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: color.line,
    paddingHorizontal: space[2],
    paddingTop: space[1],
  },
});
