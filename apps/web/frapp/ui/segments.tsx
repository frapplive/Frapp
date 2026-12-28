"use client";

import * as RadixTabs from "@radix-ui/react-tabs";
import { useRef, type KeyboardEvent, type ReactNode } from "react";
import { cn } from "./cn";
import type { ControlSize } from "@repo/ui/control-size";
import { FOCUS_CLASS, REACH_CLASS } from "@repo/ui/web/focus";
import { usePaneHeaderFold } from "@repo/ui/web/pane-fold";
import { Picker } from "@repo/ui/web/picker";
import { pressAttributes } from "@repo/ui/web/press-name";
import { rovingTarget } from "@repo/ui/web/roving";

/**
 * The boards' segment (`.seg`), in its three jobs. One drawing: a rounded
 * track, the current segment a step lighter (`fill-thumb`). Never the chapter's colour:
 * a view is not a selection of a thing (Paul, 2026-12-01, #6445).
 *
 * - `ViewSwitch`: a page's views (Members, Alumni; Open,
 *   Closed). It lives in the page header (on the suggestions board, on the
 *   header's second line) and nowhere else: a switcher sitting over a list
 *   stays banned.
 * - `Tabs`: sections inside one page, across the body at the page's width,
 *   or inside one card.
 * - `Choice`: two to four short answers that stay visible in a form or a row
 *   (Proof: None, Photo, Link; attendance: Here, Late, Excused).
 */
/** On the control's fill, with no outline (#8315); the edge is kept, clear, so the heights hold. */
const TRACK_CLASS =
  "fr:rounded-button fr:border fr:border-transparent fr:bg-fill-control fr:p-0.5";

/**
 * The track is the control: its outer height is a button's of the same
 * size, so a switch lines up with the button or the field beside it
 * (#6706). The segments fill what its edge and padding leave.
 */
const TRACK_SIZE_CLASSES = {
  base: "fr:h-control",
  small: "fr:h-control-small",
} as const satisfies Record<SegmentSize, string>;

const SEGMENT_CLASS =
  "fr:inline-flex fr:cursor-pointer fr:items-center fr:justify-center fr:gap-1.5 fr:rounded-button fr:border-0 fr:font-semibold fr:whitespace-nowrap fr:transition-colors fr:select-none fr:disabled:cursor-default fr:disabled:text-text-off";

/** A segment that is not the held one. `cn` doesn't merge, so held and not held are whole lists. */
const SEGMENT_REST_CLASS =
  "fr:bg-transparent fr:text-text-muted fr:hover:text-text";

const SEGMENT_SIZE_CLASSES = {
  base: "fr:h-full fr:px-3.5 fr:text-label",
  small: "fr:h-full fr:px-3 fr:text-meta",
} as const;

/** The held segment, by what holding it means. */
const SEGMENT_HELD_CLASSES = {
  plain: "fr:bg-fill-thumb fr:text-text",
  ok: "fr:bg-ok-wash fr:text-ok",
  warn: "fr:bg-warn-wash fr:text-warn",
} as const;

type SegmentTone = keyof typeof SEGMENT_HELD_CLASSES;
/** A switch's track is a button's height: `base` (36), or `small` (32). */
export type SegmentSize = Extract<ControlSize, "base" | "small">;

export type SegmentOption<T extends string> = {
  value: T;
  label: string;
  /** How many are in it: "Actives 47". */
  count?: number;
  /** A count that asks for action, drawn in the warning colour: "Tasks 5". */
  countTone?: "warn";
  /** A `Choice` only: what holding this answer means. */
  tone?: SegmentTone;
  disabled?: boolean;
};

/**
 * Arrow keys move along the track and pick, as a radio group does
 * (`rovingTarget`, which `RadioGroup` shares).
 */
function useRovingKeys<T extends string>(
  options: readonly SegmentOption<T>[],
  value: T | null,
  onChange: (value: T) => void,
  /** Arrows only move the focus; Space or Enter picks (a clearable choice). */
  moveOnly = false,
) {
  const refs = useRef(new Map<T, HTMLButtonElement>());
  const onKeyDown = (event: KeyboardEvent) => {
    const usable = options.filter((option) => !option.disabled);
    // From the segment the focus is on (where a key that only moves left
    // it), else from the held one.
    const focused = usable.findIndex(
      (option) => refs.current.get(option.value) === document.activeElement,
    );
    const at =
      focused !== -1
        ? focused
        : usable.findIndex((option) => option.value === value);
    const next = rovingTarget(event, usable, at);
    if (!next) return;
    event.preventDefault();
    if (!moveOnly) onChange(next.value);
    refs.current.get(next.value)?.focus();
  };
  const refFor = (key: T) => (node: HTMLButtonElement | null) => {
    if (node) refs.current.set(key, node);
    else refs.current.delete(key);
  };
  return { onKeyDown, refFor };
}

function Segments<T extends string>({
  role,
  options,
  value,
  onChange,
  label,
  track,
  size,
  stretch,
  clearable = false,
  className,
}: {
  role: "tablist" | "radiogroup";
  options: readonly SegmentOption<T>[];
  value: T | null;
  onChange: (value: T) => void;
  label: string;
  /** Its recorded name when the label is built at runtime (`press-name`). */
  track?: string;
  size: SegmentSize;
  /** Share the width of what holds it, instead of sizing to its words. */
  stretch: boolean;
  /** A press on the held answer clears it, so arrows only move the focus. */
  clearable?: boolean;
  className?: string;
}) {
  const { onKeyDown, refFor } = useRovingKeys(
    options,
    value,
    onChange,
    clearable,
  );
  // With nothing held yet, the first usable segment takes the tab stop.
  const tabStop =
    value ?? options.find((option) => !option.disabled)?.value ?? null;
  return (
    <div
      role={role}
      aria-label={label}
      onKeyDown={onKeyDown}
      className={cn(
        TRACK_CLASS,
        TRACK_SIZE_CLASSES[size],
        stretch ? "fr:flex" : "fr:inline-flex fr:shrink-0",
        className,
      )}
    >
      {options.map((option) => {
        const held = option.value === value;
        const tone: SegmentTone = option.tone ?? "plain";
        return (
          <button
            key={option.value}
            // The group's name and the option's value, both written in code.
            {...pressAttributes(`${track ?? label}: ${option.value}`)}
            ref={refFor(option.value)}
            type="button"
            role={role === "tablist" ? "tab" : "radio"}
            aria-selected={role === "tablist" ? held : undefined}
            aria-checked={role === "radiogroup" ? held : undefined}
            tabIndex={option.value === tabStop ? 0 : -1}
            disabled={option.disabled}
            onClick={() => onChange(option.value)}
            className={cn(
              SEGMENT_CLASS,
              SEGMENT_SIZE_CLASSES[size],
              held ? SEGMENT_HELD_CLASSES[tone] : SEGMENT_REST_CLASS,
              stretch && "fr:min-w-0 fr:flex-1",
              FOCUS_CLASS,
              REACH_CLASS,
            )}
          >
            {option.label}
            {option.count !== undefined ? (
              <span className="fr:tabular-nums">{option.count}</span>
            ) : null}
          </button>
        );
      })}
    </div>
  );
}

/**
 * A page's views, for the page header. A page with one view draws no switch:
 * pass one option, or none, and nothing renders. In a header that has folded
 * to its narrow form, three or more views fold to one picker that shows the
 * current view, so the title keeps its room; two views
 * stay a switch until the header folds tight (#7670), and then fold too.
 */
export function ViewSwitch<T extends string>({
  views,
  value,
  onChange,
  label,
  none = label,
  track,
  size = "base",
  className,
}: {
  views: readonly SegmentOption<T>[];
  /** `null` while the page shows none of them (a search): none is held. */
  value: T | null;
  onChange: (value: T) => void;
  /** What the views are of, for a screen reader: "Calendar views". */
  label: string;
  /** What the folded switch says while none is held: "All suggestions". */
  none?: string;
  /** Its recorded name when the label is built at runtime (`press-name`). */
  track?: string;
  size?: SegmentSize;
  className?: string;
}) {
  const fold = usePaneHeaderFold();
  if (views.length < 2) return null;
  if (fold === "tight" || (fold === "narrow" && views.length > 2)) {
    return (
      <Picker
        label={label}
        placeholder={none}
        value={value}
        onChange={onChange}
        align="end"
        options={views.map((view) => ({
          value: view.value,
          label:
            view.count === undefined
              ? view.label
              : `${view.label} ${view.count}`,
        }))}
      />
    );
  }
  return (
    <Segments
      role="tablist"
      options={views}
      value={value}
      onChange={onChange}
      label={label}
      track={track}
      size={size}
      stretch={false}
      className={className}
    />
  );
}

/** Two to four short answers that stay visible in a form or on a row. */
export function Choice<T extends string>({
  options,
  value,
  onChange,
  label,
  track,
  size = "small",
  clearable = false,
  className,
}: {
  options: readonly SegmentOption<T>[];
  /** `null` while nothing is answered: no segment is held. */
  value: T | null;
  onChange: (value: T) => void;
  /** What is being answered, for a screen reader: "Proof". */
  label: string;
  /** Its recorded name when the label is built at runtime (`press-name`). */
  track?: string;
  size?: SegmentSize;
  /**
   * A press on the held answer takes it back (attendance's Here, Late,
   * Excused), so the arrow keys only move the focus and Space or Enter
   * picks: an arrow that picked would write, or clear, each answer it
   * passed. The phone's `Choice` takes the same prop.
   */
  clearable?: boolean;
  className?: string;
}) {
  return (
    <Segments
      role="radiogroup"
      options={options}
      value={value}
      onChange={onChange}
      label={label}
      track={track}
      size={size}
      stretch={false}
      clearable={clearable}
      className={className}
    />
  );
}

/**
 * Sections inside one page: a full-width segment across the body, and the
 * section it shows under it. Each tab's content stays mounted only while it
 * is shown.
 */
export function Tabs<T extends string>({
  tabs,
  value,
  onChange,
  label,
  track,
  stretch = true,
  className,
}: {
  tabs: readonly (SegmentOption<T> & { content: ReactNode })[];
  value: T;
  onChange: (value: T) => void;
  /** What the sections are of, for a screen reader: "Maya Kim". */
  label: string;
  /** Its recorded name when the label is built at runtime (`press-name`). */
  track?: string;
  /**
   * Off in a small card or a popover: the track is as wide as its words and
   * centred, and its section sits close under it. In a card too narrow for
   * that it keeps to the card, each segment giving up room beside its words.
   */
  stretch?: boolean;
  className?: string;
}) {
  const gapClass = stretch ? "fr:gap-5" : "fr:gap-2";
  return (
    <RadixTabs.Root
      value={value}
      onValueChange={(next) => onChange(next as T)}
      className={cn("fr:flex fr:flex-col", gapClass, className)}
    >
      <div
        className={
          stretch ? undefined : "fr:flex fr:shrink-0 fr:justify-center fr:px-2"
        }
      >
        <RadixTabs.List
          aria-label={label}
          className={cn(
            TRACK_CLASS,
            TRACK_SIZE_CLASSES.base,
            "fr:flex fr:min-w-0",
          )}
        >
          {tabs.map((tab) => (
            <RadixTabs.Trigger
              key={tab.value}
              {...pressAttributes(`${track ?? label}: ${tab.value}`)}
              value={tab.value}
              disabled={tab.disabled}
              // As the phone reads it: "Tasks, 5", never "Tasks5".
              aria-label={
                tab.count === undefined
                  ? undefined
                  : `${tab.label}, ${tab.count}`
              }
              className={cn(
                SEGMENT_CLASS,
                SEGMENT_SIZE_CLASSES.base,
                // Its words stay whole as it narrows, over its own side padding.
                "fr:min-w-0",
                // Even shares, until a phone's window is too narrow for them.
                stretch && "fr:flex-1 fr:max-rail:flex-auto",
                "fr:bg-transparent fr:text-text-muted fr:hover:text-text fr:data-[state=active]:bg-fill-thumb fr:data-[state=active]:text-text",
                FOCUS_CLASS,
                REACH_CLASS,
              )}
            >
              {tab.label}
              {tab.count !== undefined ? (
                <span
                  className={cn(
                    "fr:tabular-nums",
                    tab.countTone === "warn" && "fr:text-warn",
                  )}
                >
                  {tab.count}
                </span>
              ) : null}
            </RadixTabs.Trigger>
          ))}
        </RadixTabs.List>
      </div>
      {tabs.map((tab) => (
        <RadixTabs.Content
          key={tab.value}
          value={tab.value}
          className={cn("fr:flex fr:flex-col", gapClass, FOCUS_CLASS)}
        >
          {tab.content}
        </RadixTabs.Content>
      ))}
    </RadixTabs.Root>
  );
}
