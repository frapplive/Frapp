"use client";

import {
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
} from "react";
import {
  GroupedVirtuoso,
  type CalculateViewLocation,
  type GroupedVirtuosoHandle,
} from "react-virtuoso";
import {
  EMOJI_COLUMNS,
  emojiLabel,
  type EmojiLine as Line,
  emojiLines,
  type EmojiPickerSection,
  emojiPickerSections,
} from "@repo/chat-core/emoji";
import {
  EMOJI_NAME_HEIGHT,
  EmojiInHand,
  EmojiLine,
  EmojiSectionName,
  EmojiSections,
  NoEmoji,
  SkinToneButton,
  SkinTones,
} from "@repo/ui/web/emoji-grid";
import { SearchField } from "@repo/ui/web/field";
import { CHAT_PICKER_WORDS } from "@repo/validation";
import { chooseSkinTone, useFrequentEmoji, useSkinTone } from "./emoji-choices";

/**
 * The emoji picker's panel (#6735, direction A): search with the skin tone
 * at its end, then the member's frequently used emoji and every group under
 * names that stay on screen while it scrolls, a footer naming the emoji in
 * hand, and a row of section symbols along the foot, as Slack's and
 * WhatsApp's web pickers lay theirs out.
 *
 * Its own chunk (`emoji-picker.tsx` loads it on first open), because it
 * carries the ~110 KB catalogue, which a message row must not.
 *
 * The keys stay in the search field, as they do in Slack's: arrows move the
 * highlight, Enter picks it (the first match, straight after typing), and
 * Escape clears the search, then closes. Left and right edit the words while
 * there are any, until up or down has moved into the grid.
 */

const nameOf = (emoji: string) => emojiLabel(emoji) ?? emoji;

/** The sections' lines in one run, which is how the list counts them. */
function layout(sections: readonly EmojiPickerSection[]) {
  const each = emojiLines(sections);
  return {
    counts: each.map((lines) => lines.length),
    lines: each.flatMap((lines, section) =>
      lines.map((line) => ({ ...line, section })),
    ),
  };
}

/**
 * A section's name stays over the top of the list, and Virtuoso counts a line
 * as in view once its top passes the list's top, so a line under the name
 * would stay hidden as the arrows reach it.
 */
const belowSectionName: CalculateViewLocation = ({
  itemTop,
  itemBottom,
  viewportTop,
  viewportBottom,
  locationParams,
}) => {
  if (itemTop < viewportTop + EMOJI_NAME_HEIGHT) {
    return { ...locationParams, align: "start" };
  }
  if (itemBottom > viewportBottom) return { ...locationParams, align: "end" };
  return null;
};

/** The line holding flat index `at`. */
function lineOf(lines: readonly Line[], at: number): number {
  let low = 0;
  let high = lines.length - 1;
  while (low < high) {
    const mid = (low + high + 1) >> 1;
    if (lines[mid]!.start <= at) low = mid;
    else high = mid - 1;
  }
  return low;
}

export function EmojiGrid({ onPick }: { onPick: (emoji: string) => void }) {
  const [search, setSearch] = useState("");
  const [active, setActive] = useState(0);
  const [navigating, setNavigating] = useState(false);
  const [choosingTone, setChoosingTone] = useState(false);
  const [topSection, setTopSection] = useState(0);
  const frequent = useFrequentEmoji();
  const tone = useSkinTone();
  const list = useRef<GroupedVirtuosoHandle>(null);
  const header = useRef<HTMLDivElement>(null);
  const id = useId();
  const sections = useMemo(
    () => emojiPickerSections(search, { frequent, tone }),
    [search, frequent, tone],
  );
  const { lines, counts } = useMemo(() => layout(sections), [sections]);
  const last = lines.at(-1);
  const total = last ? last.start + last.emojis.length : 0;
  const at = Math.min(active, Math.max(0, total - 1));
  const line = lines[lineOf(lines, at)];
  const activeEmoji = line?.emojis[at - line.start];
  const optionId = (index: number) => `${id}-emoji-${index}`;
  // The browsing sections, kept while a search is typed, for the symbols
  // row: a symbol pressed during a search clears it and lands where the
  // section will be once the list is back.
  const browsing = useMemo(
    () => emojiPickerSections("", { frequent, tone }),
    [frequent, tone],
  );
  const pendingJump = useRef<number | null>(null);
  useEffect(() => {
    if (pendingJump.current === null || search) return;
    list.current?.scrollToIndex({
      groupIndex: pendingJump.current,
      align: "start",
    });
    pendingJump.current = null;
  }, [search, counts]);

  const jump = (section: number) => {
    setActive(emojiLines(browsing)[section]?.[0]?.start ?? 0);
    setNavigating(false);
    pendingJump.current = section;
    if (search) setSearch("");
    else {
      list.current?.scrollToIndex({ groupIndex: section, align: "start" });
      pendingJump.current = null;
    }
  };

  const move = (to: number) => {
    const next = Math.max(0, Math.min(total - 1, to));
    setActive(next);
    // eslint-disable-next-line no-restricted-syntax -- Virtuoso's own scrollIntoView, not the DOM's: it scrolls only the list's scroller, to a line by index, so nothing around the picker moves.
    list.current?.scrollIntoView({
      index: lineOf(lines, next),
      calculateViewLocation: belowSectionName,
    });
  };

  /** The same column on the line above or below, or its last emoji. */
  const moveLine = (by: -1 | 1) => {
    const target = lines[lineOf(lines, at) + by];
    if (!target || !line) return;
    move(target.start + Math.min(at - line.start, target.emojis.length - 1));
  };

  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (total === 0) return;
    const grid = navigating || !search;
    switch (event.key) {
      case "ArrowDown":
        moveLine(1);
        setNavigating(true);
        break;
      case "ArrowUp":
        moveLine(-1);
        setNavigating(true);
        break;
      case "ArrowRight":
        if (!grid) return;
        move(at + 1);
        break;
      case "ArrowLeft":
        if (!grid) return;
        move(at - 1);
        break;
      case "Enter":
        if (activeEmoji) onPick(activeEmoji);
        break;
      default:
        return;
    }
    event.preventDefault();
  };

  return (
    <div className="fr:flex fr:flex-col">
      <div
        ref={header}
        className="fr:flex fr:items-center fr:gap-2 fr:px-3 fr:pt-3 fr:pb-2"
      >
        <div className="fr:flex-1">
          <SearchField
            size="base"
            autoFocus
            value={search}
            onChange={(value) => {
              setSearch(value);
              setActive(0);
              setNavigating(false);
            }}
            onKeyDown={onKeyDown}
            activeDescendant={activeEmoji ? optionId(at) : undefined}
            controls={`${id}-list`}
            placeholder={CHAT_PICKER_WORDS.searchEmoji}
          />
        </div>
        <SkinToneButton
          tone={tone}
          open={choosingTone}
          onPress={() => setChoosingTone((open) => !open)}
        />
      </div>
      {choosingTone ? (
        <SkinTones
          tone={tone}
          onPick={(picked) => {
            chooseSkinTone(picked);
            setChoosingTone(false);
            // Back to the search, where the keys work.
            header.current?.querySelector("input")?.focus();
          }}
        />
      ) : null}
      {total === 0 ? (
        <NoEmoji />
      ) : (
        // The height sits on a box around the list, not on the list:
        // Virtuoso writes `height: 100%` inline on its own scroller, which
        // beats a class there (#6725).
        <div
          id={`${id}-list`}
          role="listbox"
          aria-label={CHAT_PICKER_WORDS.emoji}
          className="fr:h-picker-list fr:px-3"
        >
          <GroupedVirtuoso
            ref={list}
            groupCounts={counts}
            rangeChanged={({ startIndex }) =>
              setTopSection(lines[startIndex]?.section ?? 0)
            }
            groupContent={(index) => (
              <EmojiSectionName>
                {sections[index]?.name || CHAT_PICKER_WORDS.searchResults}
              </EmojiSectionName>
            )}
            itemContent={(index) => {
              const { start, emojis } = lines[index]!;
              const column = at - start;
              return (
                <EmojiLine
                  emojis={emojis}
                  columns={EMOJI_COLUMNS}
                  nameOf={nameOf}
                  onPick={onPick}
                  lit={column >= 0 && column < emojis.length ? column : null}
                  idOf={(of) => optionId(start + of)}
                  onPoint={(of) => setActive(start + of)}
                />
              );
            }}
          />
        </div>
      )}
      <EmojiInHand
        emoji={activeEmoji}
        name={activeEmoji && emojiLabel(activeEmoji)}
      />
      <EmojiSections
        sections={browsing}
        at={search ? null : topSection}
        onJump={jump}
      />
    </div>
  );
}
