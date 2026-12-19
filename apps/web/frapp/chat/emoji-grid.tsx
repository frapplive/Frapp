"use client";

import {
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactNode,
} from "react";
import {
  GroupedVirtuoso,
  type CalculateViewLocation,
  type GroupedVirtuosoHandle,
} from "react-virtuoso";
import {
  EMOJI_COLUMNS,
  FREQUENT_EMOJI_HEADING,
  emojiLabel,
  emojiPickerSections,
} from "@repo/chat-core/emoji";
import { SKIN_TONES, withSkinTone, type SkinTone } from "@repo/chat-core/emoji-skin";
import { CHAT_PICKER_WORDS } from "@repo/validation";
import { cn } from "../ui/cn";
import { Emoji } from "../ui/emoji";
import { SearchField } from "../ui/field";
import { FOCUS_CLASS } from "../ui/focus";
import { IconButton } from "../ui/icon-button";
import { S } from "../ui/symbol";
import {
  chooseSkinTone,
  useFrequentEmoji,
  useSkinTone,
} from "./emoji-choices";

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

/** A raised hand, the skin tone button's face (U+270B). */
const HAND = String.fromCodePoint(0x270b);

/** Each section's symbol, a line glyph, never an emoji (#6735). */
const SECTION_GLYPHS: Record<string, ReactNode> = {
  [FREQUENT_EMOJI_HEADING]: <S.frequent aria-hidden="true" />,
  "Smileys & emotion": <S.status aria-hidden="true" />,
  "People & body": <S.bodies aria-hidden="true" />,
  "Animals & nature": <S.nature aria-hidden="true" />,
  "Food & drink": <S.food aria-hidden="true" />,
  "Travel & places": <S.travel aria-hidden="true" />,
  Activities: <S.activities aria-hidden="true" />,
  Objects: <S.thinkHarder aria-hidden="true" />,
  Symbols: <S.symbols aria-hidden="true" />,
  Flags: <S.report aria-hidden="true" />,
};

const CELL_CLASS = cn(
  "fr:grid fr:size-control fr:cursor-pointer fr:place-items-center fr:rounded-tile fr:border-0 fr:bg-transparent fr:p-0 fr:text-title",
  FOCUS_CLASS,
);
const CELL_ACTIVE_CLASS = "fr:bg-fill-active";

interface Line {
  /** The flat index of its first emoji. */
  start: number;
  emojis: string[];
  section: number;
}

/** The sections laid out in lines of `EMOJI_COLUMNS`, for the list. */
function layout(sections: { emojis: string[] }[]) {
  const lines: Line[] = [];
  const counts: number[] = [];
  const firstLine: number[] = [];
  let start = 0;
  sections.forEach((section, index) => {
    firstLine.push(lines.length);
    let count = 0;
    for (let i = 0; i < section.emojis.length; i += EMOJI_COLUMNS) {
      lines.push({
        start: start + i,
        emojis: section.emojis.slice(i, i + EMOJI_COLUMNS),
        section: index,
      });
      count += 1;
    }
    counts.push(count);
    start += section.emojis.length;
  });
  return { lines, counts, firstLine };
}

/**
 * Virtuoso counts a line as in view once its top passes the list's top, so
 * a line sitting behind the sticky section name would stay hidden as the
 * arrows reach it. Measuring the rendered section name lets the offset
 * scale with the browser's default text size instead of assuming 16px.
 */
export function belowSectionName(sectionHeight: number): CalculateViewLocation {
  return ({
    itemTop,
    itemBottom,
    viewportTop,
    viewportBottom,
    locationParams,
  }) => {
    if (itemTop < viewportTop + sectionHeight) {
      return { ...locationParams, align: "start" };
    }
    if (itemBottom > viewportBottom) return { ...locationParams, align: "end" };
    return null;
  };
}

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

export function EmojiGrid({
  onPick,
}: {
  onPick: (emoji: string) => void;
}) {
  const [search, setSearch] = useState("");
  const [active, setActive] = useState(0);
  const [navigating, setNavigating] = useState(false);
  const [choosingTone, setChoosingTone] = useState(false);
  const [topSection, setTopSection] = useState(0);
  const frequent = useFrequentEmoji();
  const tone = useSkinTone();
  const list = useRef<GroupedVirtuosoHandle>(null);
  const listBox = useRef<HTMLDivElement>(null);
  const header = useRef<HTMLDivElement>(null);
  const id = useId();
  const sections = useMemo(
    () => emojiPickerSections(search, { frequent, tone }),
    [search, frequent, tone],
  );
  const { lines, counts } = useMemo(
    () => layout(sections),
    [sections],
  );
  const total = lines.length === 0 ? 0 : lines.at(-1)!.start + lines.at(-1)!.emojis.length;
  const at = Math.min(active, Math.max(0, total - 1));
  const activeEmoji = total > 0 ? emojiAt(lines, at) : null;
  const optionId = (index: number) => `${id}-emoji-${index}`;
  // The browsing sections, kept while a search is typed, for the symbols
  // row: a symbol pressed during a search clears it and lands where the
  // section will be once the list is back.
  const browsing = useMemo(
    () => emojiPickerSections("", { frequent, tone }),
    [frequent, tone],
  );
  const browsingLayout = useMemo(() => layout(browsing), [browsing]);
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
    const line = browsingLayout.lines[browsingLayout.firstLine[section] ?? 0];
    setActive(line?.start ?? 0);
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
    const sectionHeight =
      listBox.current
        ?.querySelector<HTMLElement>("[data-section-name]")
        ?.getBoundingClientRect().height ?? 0;
    // eslint-disable-next-line no-restricted-syntax -- Virtuoso's own scrollIntoView, not the DOM's: it scrolls only the list's scroller, to a line by index, so nothing around the picker moves.
    list.current?.scrollIntoView({
      index: lineOf(lines, next),
      calculateViewLocation: belowSectionName(sectionHeight),
    });
  };

  /** The same column on the line above or below, or its last emoji. */
  const moveLine = (by: -1 | 1) => {
    const line = lineOf(lines, at);
    const target = lines[line + by];
    if (!target) return;
    const column = at - lines[line]!.start;
    move(target.start + Math.min(column, target.emojis.length - 1));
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
          className="fr:flex-1"
        />
        <IconButton
          size="small"
          label={CHAT_PICKER_WORDS.skinToneNamed(
            CHAT_PICKER_WORDS.skinTones[tone],
          )}
          word={CHAT_PICKER_WORDS.skinTone}
          aria-expanded={choosingTone}
          onClick={() => setChoosingTone((open) => !open)}
        >
          <span className="fr:text-title" aria-hidden="true">
            <Emoji emoji={withSkinTone(HAND, tone)} />
          </span>
        </IconButton>
      </div>
      {choosingTone ? (
        <div
          role="group"
          aria-label={CHAT_PICKER_WORDS.skinTone}
          className="fr:flex fr:justify-between fr:px-3 fr:pb-2"
        >
          {SKIN_TONES.map((option: SkinTone) => (
            <button
              key={option}
              type="button"
              aria-pressed={option === tone}
              aria-label={CHAT_PICKER_WORDS.skinTones[option]}
              onClick={() => {
                chooseSkinTone(option);
                setChoosingTone(false);
                // Back to the search, where the keys work.
                header.current?.querySelector("input")?.focus();
              }}
              className={cn(
                CELL_CLASS,
                "fr:hover:bg-fill-active",
                option === tone && CELL_ACTIVE_CLASS,
              )}
            >
              <Emoji emoji={withSkinTone(HAND, option)} />
            </button>
          ))}
        </div>
      ) : null}
      {total === 0 ? (
        <p className="fr:m-0 fr:flex fr:h-picker-list fr:items-center fr:justify-center fr:text-meta fr:text-text-muted">
          {CHAT_PICKER_WORDS.noEmoji}
        </p>
      ) : (
        // The height sits on a box around the list, not on the list:
        // Virtuoso writes `height: 100%` inline on its own scroller, which
        // beats a class there (#6725).
        <div
          ref={listBox}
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
              <p
                role="presentation"
                data-section-name=""
                className="fr:m-0 fr:bg-float fr:px-1 fr:pt-2 fr:pb-1 fr:text-caption fr:text-text-faint"
              >
                {sections[index]?.name || CHAT_PICKER_WORDS.searchResults}
              </p>
            )}
            itemContent={(index) => {
              const line = lines[index]!;
              return (
                <div role="presentation" className="fr:grid fr:grid-cols-8">
                  {line.emojis.map((emoji, column) => {
                    const flat = line.start + column;
                    return (
                      <button
                        key={emoji}
                        id={optionId(flat)}
                        type="button"
                        role="option"
                        aria-selected={flat === at}
                        tabIndex={-1}
                        aria-label={emojiLabel(emoji) ?? emoji}
                        onMouseEnter={() => setActive(flat)}
                        onMouseDown={(event) => event.preventDefault()}
                        onClick={() => onPick(emoji)}
                        className={cn(
                          CELL_CLASS,
                          "fr:w-full",
                          flat === at && CELL_ACTIVE_CLASS,
                        )}
                      >
                        <Emoji emoji={emoji} />
                      </button>
                    );
                  })}
                </div>
              );
            }}
          />
        </div>
      )}
      <div
        aria-hidden="true"
        className="fr:flex fr:h-control fr:items-center fr:gap-2 fr:border-t fr:border-line fr:px-4 fr:text-meta"
      >
        {activeEmoji ? (
          <>
            <span className="fr:text-title">
              <Emoji emoji={activeEmoji} />
            </span>
            <span className="fr:truncate fr:text-text-muted">
              {emojiLabel(activeEmoji) ?? ""}
            </span>
          </>
        ) : null}
      </div>
      <div
        role="toolbar"
        aria-label={CHAT_PICKER_WORDS.sections}
        className="fr:flex fr:justify-between fr:border-t fr:border-line fr:px-2 fr:py-1"
      >
        {browsing.map((section, index) => (
          <IconButton
            key={section.key}
            size="small"
            label={section.name}
            tone={!search && index === topSection ? "on" : "plain"}
            aria-current={!search && index === topSection ? "true" : undefined}
            onClick={() => jump(index)}
          >
            {SECTION_GLYPHS[section.name] ?? <S.otherEmoji aria-hidden="true" />}
          </IconButton>
        ))}
      </div>
    </div>
  );
}

function emojiAt(lines: readonly Line[], at: number): string | null {
  const line = lines[lineOf(lines, at)];
  return line?.emojis[at - line.start] ?? null;
}
