"use client";

import { type ComponentPropsWithRef, useState } from "react";
import { FOCUS_CLASS, REACH_CLASS } from "../focus/focus.web";
import { webLook } from "../look/web";
import { pickOne } from "../picker/picker.model";
import { PickerList, type PickerOption } from "../picker/picker.web";
import { Popover } from "../popover/popover.web";
import { pressAttributes } from "../press-name/press-name.web";
import { Symbol } from "../symbol/symbol.web";
import type { ViewWordLook } from "./view-word.look";
import { type ShownWordSaid, shownWordSays } from "./view-word.model";

const uiClass = webLook<ViewWordLook>("view-word");

const PLACE_CLASS = `fr:cursor-pointer fr:font-sans fr:whitespace-nowrap fr:transition-opacity ${FOCUS_CLASS} ${REACH_CLASS}`;

/** What a page is showing, as a word with a chevron beside its name. */
export function ShownWord({
  words,
  lit = false,
  label,
  track,
  ...props
}: ShownWordSaid &
  Omit<ComponentPropsWithRef<"button">, "children" | "className">) {
  const picks = { filtered: lit ? "on" : undefined } as const;
  return (
    <button
      type="button"
      {...pressAttributes(track)}
      aria-label={shownWordSays({ label, words })}
      className={uiClass(
        "word",
        { ...picks, press: "word", open: "word" },
        PLACE_CLASS,
      )}
      {...props}
    >
      <span className={uiClass("words", {}, "fr:truncate")}>{words}</span>
      <span className={uiClass("chevron", picks)}>
        <Symbol name="expand" size="small" />
      </span>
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
        onPick={pickOne({ value, onChange, close: () => setOpen(false) })}
      />
    </Popover>
  );
}
