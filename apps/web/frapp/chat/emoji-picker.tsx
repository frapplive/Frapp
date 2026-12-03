"use client";

import { useMemo, useState, type ReactNode } from "react";
import { Virtuoso } from "react-virtuoso";
import { emojiLabel, emojiPickerRows } from "@repo/chat-core/emoji";
import { CHAT_PICKER_WORDS } from "@repo/validation";
import { undrawableEmoji } from "@/lib/chat/drawable-emoji";
import { recordRecentEmoji, useRecentEmoji } from "@/lib/chat/recent-emoji";
import { cn } from "../ui/cn";
import { SearchField } from "../ui/field";
import { FOCUS_CLASS } from "../ui/focus";
import { Popover } from "../ui/popover";

/**
 * The emoji to react with or to write (#6450): today's catalogue, search
 * and recent emoji (`@repo/chat-core/emoji`), drawn as a short popover. The
 * list is long (about 1,850), so only the rows on screen are drawn.
 */
export function EmojiPicker({
  trigger,
  open,
  onOpenChange,
  onPick,
  side = "top",
  align = "end",
}: {
  trigger: ReactNode;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onPick: (emoji: string) => void;
  side?: "top" | "bottom";
  align?: "start" | "end";
}) {
  return (
    <Popover
      trigger={trigger}
      open={open}
      onOpenChange={onOpenChange}
      side={side}
      align={align}
      width="base"
      label={CHAT_PICKER_WORDS.emoji}
    >
      {open ? (
        <EmojiGrid
          onPick={(emoji) => {
            recordRecentEmoji(emoji);
            onPick(emoji);
            onOpenChange(false);
          }}
        />
      ) : null}
    </Popover>
  );
}

const CELL_CLASS = cn(
  "fr:grid fr:size-control fr:cursor-pointer fr:place-items-center fr:rounded-tile fr:border-0 fr:bg-transparent fr:p-0 fr:text-title fr:hover:bg-fill-active",
  FOCUS_CLASS,
);

function EmojiGrid({ onPick }: { onPick: (emoji: string) => void }) {
  const [search, setSearch] = useState("");
  const recent = useRecentEmoji();
  const rows = useMemo(
    () => emojiPickerRows(search, { recent, hidden: undrawableEmoji() }),
    [search, recent],
  );
  return (
    <div className="fr:flex fr:flex-col fr:gap-2">
      <SearchField
        size="small"
        autoFocus
        value={search}
        onChange={setSearch}
        placeholder={CHAT_PICKER_WORDS.searchEmoji}
      />
      {rows.length === 0 ? (
        <p className="fr:m-0 fr:py-4 fr:text-center fr:text-meta fr:text-text-muted">
          {CHAT_PICKER_WORDS.noEmoji}
        </p>
      ) : (
        // The height sits on a box around the list, not on `<Virtuoso>`:
        // Virtuoso writes `height: 100%` inline on its own scroller, which
        // beats a class there, and 100% of an unsized parent collapsed the
        // list to one row (#6725).
        <div className="fr:h-picker-list">
          <Virtuoso
            data={rows}
            computeItemKey={(_, row) => row.key}
            itemContent={(_, row) =>
              row.kind === "heading" ? (
                <p className="fr:m-0 fr:px-1 fr:pt-2 fr:pb-1 fr:text-caption fr:text-text-faint">
                  {row.name}
                </p>
              ) : (
                <div className="fr:flex">
                  {row.emojis.map((emoji) => (
                    <button
                      key={emoji}
                      type="button"
                      aria-label={emojiLabel(emoji) ?? emoji}
                      onClick={() => onPick(emoji)}
                      className={CELL_CLASS}
                    >
                      {emoji}
                    </button>
                  ))}
                </div>
              )
            }
          />
        </div>
      )}
    </div>
  );
}
