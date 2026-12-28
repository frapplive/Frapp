"use client";

import { type ComponentPropsWithRef, useState } from "react";
import { cn } from "./cn";
import { FOCUS_CLASS, REACH_CLASS } from "@repo/ui/web/focus";
import { PickerList, type PickerOption } from "@repo/ui/web/picker";
import { Popover } from "@repo/ui/web/popover";
import { pressAttributes } from "@repo/ui/web/press-name";
import { Symbol } from "@repo/ui/web/symbol";

/**
 * What a page is showing, as a word with a chevron beside its name, the
 * phone's `ui/view-word.tsx` on web. `lit` is the chapter's color, while a
 * filter narrows it.
 */
export function ShownWord({
  words,
  lit = false,
  label,
  track,
  className,
  ...props
}: Omit<ComponentPropsWithRef<"button">, "children"> & {
  words: string;
  lit?: boolean;
  /** What it is of, for a screen reader: "Whose tasks". */
  label: string;
  track: string;
}) {
  return (
    <button
      type="button"
      {...pressAttributes(track)}
      aria-label={`${label}, ${words}`}
      className={cn(
        "fr:flex fr:shrink-0 fr:cursor-pointer fr:items-center fr:gap-1 fr:rounded-chip fr:border-0 fr:bg-transparent fr:p-0 fr:font-sans fr:text-body fr:font-semibold fr:whitespace-nowrap fr:transition-opacity fr:active:opacity-pressed",
        lit ? "fr:text-accent-text" : "fr:text-text",
        FOCUS_CLASS,
        REACH_CLASS,
        className,
      )}
      {...props}
    >
      {words}
      <Symbol
        name="expand"
        size="small"
        className={cn(lit ? "fr:text-accent-text" : "fr:text-text-muted")}
      />
    </button>
  );
}

/** One of a page's views, picked from the list its word opens. */
export function ViewWord<T extends string>({
  views,
  value,
  onChange,
  label,
}: {
  views: readonly PickerOption<T>[];
  value: T;
  onChange: (value: T) => void;
  label: string;
}) {
  const [open, setOpen] = useState(false);
  const shown = views.find((view) => view.value === value);
  if (!shown || views.length < 2) return null;
  return (
    <Popover
      track="View word"
      open={open}
      onOpenChange={setOpen}
      width="content"
      padded={false}
      label={label}
      className="fr:min-w-menu"
      trigger={
        <ShownWord
          words={shown.label}
          label={label}
          track="View word"
          aria-haspopup="listbox"
        />
      }
    >
      <PickerList
        value={value}
        options={views}
        label={label}
        onPick={(picked) => {
          setOpen(false);
          if (picked !== value) onChange(picked);
        }}
      />
    </Popover>
  );
}
