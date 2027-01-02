"use client";

import * as RadixTabs from "@radix-ui/react-tabs";
import { useRef, type KeyboardEvent, type ReactNode } from "react";
import type { ControlSize } from "../control-size/control-size";
import { FOCUS_CLASS, REACH_CLASS } from "../focus/focus.web";
import { webLook } from "../look/web";
import { usePaneHeaderFold } from "../pane-fold/pane-fold.web";
import { Picker } from "../picker/picker.web";
import { pressAttributes } from "../press-name/press-name.web";
import { rovingTarget } from "../roving/roving.web";
import type { SegmentsLook } from "./segments.look";
import {
  type ChoiceProps,
  segmentPicks,
  segmentSays,
  type SegmentOption,
  type SegmentsSaid,
  segmentTrack,
  trackPicks,
} from "./segments.model";

export type { SegmentOption } from "./segments.model";

const uiClass = webLook<SegmentsLook>("segments");

/** A track is a button's height: `base` (36), or `small` (32). */
export type SegmentSize = Extract<ControlSize, "base" | "small">;

const PRESS_CLASS = `fr:cursor-pointer fr:whitespace-nowrap fr:transition-colors fr:select-none fr:disabled:cursor-default ${FOCUS_CLASS}`;
const SEGMENT_CLASS = `${PRESS_CLASS} ${REACH_CLASS}`;

/**
 * A track whose segments go on to a second line: its own height while one
 * line holds them, then as tall as its lines, in a corner its first and last
 * segments stay inside of.
 */
const wrapsClass = (size: SegmentSize) =>
  `fr:h-auto fr:flex-wrap fr:rounded-pane ${size === "small" ? "fr:min-h-control-small" : "fr:min-h-control"}`;
/**
 * One of its segments fills its line. By touch it is as tall as a finger
 * needs, as a reach past its edge would take the press of the line by it.
 */
const WRAPS_SEGMENT_CLASS = `${PRESS_CLASS} fr:grow fr:py-1 fr:pointer-coarse:min-h-touch`;

/** Even shares, until a phone's window is too narrow for them. */
const SHARE_CLASS = `${SEGMENT_CLASS} fr:flex-1 fr:max-rail:flex-auto`;

/** What a segment says, with the room beside it. */
function Inside<T extends string>({
  option,
  size,
}: {
  option: SegmentOption<T>;
  size: SegmentSize;
}) {
  const { inside, count } = segmentPicks(option, { held: false, size });
  return (
    <>
      <span className={uiClass("pad", inside)} />
      <span className={uiClass("words", inside, "fr:truncate")}>
        {option.label}
      </span>
      {option.count === undefined ? null : (
        <span className={uiClass("count", count, "fr:tabular-nums")}>
          {option.count}
        </span>
      )}
      <span className={uiClass("pad", inside)} />
    </>
  );
}

/**
 * Arrow keys move along the track and pick, as a radio group does
 * (`rovingTarget`, which `RadioGroup` shares).
 */
function useRovingKeys<T extends string>(
  options: readonly SegmentOption<T>[],
  value: T | null,
  onChange: (value: T) => void,
  /** Arrows only move the focus; Space or Enter picks. */
  moveOnly: boolean,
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
  moveOnly = false,
  wraps = false,
}: SegmentsSaid<T> & {
  role: "tablist" | "radiogroup";
  size: SegmentSize;
  moveOnly?: boolean;
  wraps?: boolean;
}) {
  const { onKeyDown, refFor } = useRovingKeys(
    options,
    value,
    onChange,
    moveOnly,
  );
  // With nothing held yet, the first usable segment takes the tab stop.
  const tabStop =
    value ?? options.find((option) => !option.disabled)?.value ?? null;
  return (
    <div
      role={role}
      aria-label={label}
      onKeyDown={onKeyDown}
      className={uiClass(
        "track",
        trackPicks(size),
        wraps ? `fr:inline-flex ${wrapsClass(size)}` : "fr:inline-flex",
      )}
    >
      {options.map((option) => {
        const held = option.value === value;
        const { segment, live } = segmentPicks(option, { held, size });
        return (
          <button
            key={option.value}
            {...pressAttributes(segmentTrack(track ?? label, option.value))}
            ref={refFor(option.value)}
            type="button"
            role={role === "tablist" ? "tab" : "radio"}
            aria-label={segmentSays(option)}
            aria-selected={role === "tablist" ? held : undefined}
            aria-checked={role === "radiogroup" ? held : undefined}
            tabIndex={option.value === tabStop ? 0 : -1}
            disabled={option.disabled}
            onClick={() => onChange(option.value)}
            className={uiClass(
              "segment",
              { ...segment, ...live },
              wraps ? WRAPS_SEGMENT_CLASS : SEGMENT_CLASS,
            )}
          >
            <Inside option={option} size={size} />
          </button>
        );
      })}
    </div>
  );
}

/**
 * A page's views, in its header and nowhere else: a switch over a list stays
 * banned. A page with one view draws no switch: pass one option, or none, and
 * nothing renders. In a header that has folded to its narrow form, three or
 * more views fold to one picker that shows the current view, so the title keeps
 * its room; two views stay a switch until the header folds tight (#7670), and
 * then fold too.
 */
export function ViewSwitch<T extends string>({
  views,
  value,
  onChange,
  label,
  none = label,
  track,
  size = "base",
}: Omit<SegmentsSaid<T>, "options"> & {
  views: readonly SegmentOption<T>[];
  /** What the folded switch says while none is held: "All suggestions". */
  none?: string;
  size?: SegmentSize;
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
    />
  );
}

/**
 * Two to four short answers that stay visible in a form or on a row (Proof:
 * None, Photo, Link; attendance: Here, Late, Excused). Where a press on the
 * held one takes it back (`clearable`), the arrow keys only move the focus: an
 * arrow that picked would write, or clear, each answer it passed.
 */
export function Choice<T extends string>({
  size = "small",
  clearable = false,
  ...said
}: ChoiceProps<T> & {
  size?: SegmentSize;
  /**
   * Its answers go on to a second line where one can't hold their words, as
   * four in a form do in a phone's window. Left out, the words are cut.
   */
  wraps?: boolean;
}) {
  return (
    <Segments
      {...said}
      role="radiogroup"
      size={size}
      moveOnly={clearable}
      onChange={(next) => {
        if (next !== said.value || clearable) said.onChange(next);
      }}
    />
  );
}

/**
 * Sections inside one page or one card: the segments, and the section they show
 * under them. Each tab's content is mounted only while it is shown.
 */
export function Tabs<T extends string>({
  tabs,
  value,
  onChange,
  label,
  track,
  stretch = true,
}: Omit<SegmentsSaid<T>, "options" | "value"> & {
  tabs: readonly (SegmentOption<T> & { content: ReactNode })[];
  value: T;
  /**
   * Off in a small card or a popover: the track is as wide as its words and
   * centered, and its section sits close under it.
   */
  stretch?: boolean;
}) {
  const stackClass = `fr:flex fr:flex-col ${stretch ? "fr:gap-5" : "fr:gap-2"}`;
  return (
    <RadixTabs.Root
      value={value}
      onValueChange={(next) => onChange(next as T)}
      className={stackClass}
    >
      <div
        className={
          stretch ? undefined : "fr:flex fr:shrink-0 fr:justify-center fr:px-2"
        }
      >
        <RadixTabs.List
          aria-label={label}
          className={uiClass("track", {}, "fr:shrink")}
        >
          {tabs.map((tab) => {
            const { segment, live } = segmentPicks(tab, {
              held: tab.value === value,
              size: "base",
            });
            return (
              <RadixTabs.Trigger
                key={tab.value}
                {...pressAttributes(segmentTrack(track ?? label, tab.value))}
                value={tab.value}
                disabled={tab.disabled}
                aria-label={segmentSays(tab)}
                className={uiClass(
                  "segment",
                  { ...segment, ...live },
                  stretch ? SHARE_CLASS : SEGMENT_CLASS,
                )}
              >
                <Inside option={tab} size="base" />
              </RadixTabs.Trigger>
            );
          })}
        </RadixTabs.List>
      </div>
      {tabs.map((tab) => (
        <RadixTabs.Content
          key={tab.value}
          value={tab.value}
          className={`${stackClass} ${FOCUS_CLASS}`}
        >
          {tab.content}
        </RadixTabs.Content>
      ))}
    </RadixTabs.Root>
  );
}
