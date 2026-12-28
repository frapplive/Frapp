import {
  EMOJI_COLUMNS,
  emojiLabel,
  type EmojiLine as Line,
  emojiLines,
  emojiPickerSections,
} from "@repo/chat-core/emoji";
import type { SkinTone } from "@repo/chat-core/emoji-skin";
import { scrollbar } from "@repo/theme/phone";
import {
  EMOJI_LINE_ON_PHONE,
  EMOJI_NAME_HEIGHT,
  EmojiLine,
  EmojiSectionName,
  EmojiSections,
  NoEmoji,
  SkinToneButton,
  SkinTones,
} from "@repo/ui/phone/emoji-grid";
import { Sheet, SheetSearch } from "@repo/ui/phone/sheet";
import { CHAT_PICKER_WORDS } from "@repo/validation";
import { useEffect, useMemo, useRef, useState } from "react";
import { SectionList, StyleSheet, View, type ViewToken } from "react-native";
import {
  chooseSkinTone,
  useFrequentEmoji,
  useSkinTone,
} from "@/lib/chat/emoji-choices";

type Section = { key: string; title: string; data: Line[] };

/** What the tallest phone shows of its lines, so the list opens full. */
const LINES_IN_VIEW = 20;
const nameOf = (emoji: string) => emojiLabel(emoji) ?? emoji;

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
  for (const { data } of sections) {
    push(EMOJI_NAME_HEIGHT);
    for (let at = 0; at < data.length; at += 1) push(EMOJI_LINE_ON_PHONE);
    push(0);
  }
  return layout;
}

type PickerProps = { onClose: () => void; onPick: (emoji: string) => void };

/**
 * The emoji picker on the phone (#6978, direction A, Paul's pick of
 * 2026-12-03): web's panel as a tall sheet. The member's frequently used
 * emoji and every group, with the skin tone at the title's end, a row of
 * section symbols under them, and the search in the bar's row at the foot.
 *
 * A pick closes it. The caller decides what counts as a use: a reaction
 * counts only when it adds one.
 */
export function EmojiPicker({
  open,
  ...picker
}: PickerProps & { open: boolean }) {
  return open ? <OpenEmojiPicker {...picker} /> : null;
}

function OpenEmojiPicker({ onClose, onPick }: PickerProps) {
  const tone = useSkinTone();
  const [choosingTone, setChoosingTone] = useState(false);
  return (
    <Sheet
      open
      scrolls={false}
      onClose={onClose}
      title={CHAT_PICKER_WORDS.emoji}
      titleEnd={
        <SkinToneButton
          tone={tone}
          open={choosingTone}
          onPress={() => setChoosingTone((shown) => !shown)}
        />
      }
      height="tall"
      edge="flush"
    >
      {choosingTone ? (
        <SkinTones
          tone={tone}
          onPick={(picked) => {
            chooseSkinTone(picked);
            setChoosingTone(false);
          }}
        />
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
  const sections = useMemo((): Section[] => {
    const shown = searching
      ? emojiPickerSections(search, { frequent, tone })
      : browsing;
    const lines = emojiLines(shown);
    return shown.map(({ key, name }, index) => ({
      key,
      title: name || CHAT_PICKER_WORDS.searchResults,
      data: lines[index]!,
    }));
  }, [searching, search, frequent, tone, browsing]);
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
        <NoEmoji />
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
            <EmojiSectionName>{section.title}</EmojiSectionName>
          )}
          renderItem={({ item }) => (
            <EmojiLine
              emojis={item.emojis}
              columns={EMOJI_COLUMNS}
              nameOf={nameOf}
              onPick={onPick}
            />
          )}
        />
      )}
      <EmojiSections
        sections={browsing}
        at={searching ? null : topSection}
        onJump={jump}
      />
    </View>
  );
}

const styles = StyleSheet.create({ fill: { flex: 1 } });
