"use client";

import {
  useEffect,
  useId,
  useRef,
  type ComponentPropsWithRef,
  type KeyboardEvent,
  type ReactNode,
} from "react";
import { CONTROL_WORDS } from "@repo/validation";
import {
  BARE_ENTRY_CLASS,
  ENTRY_CLASS,
  type FieldControl,
  FieldControlProvider,
  filledPicks,
  useFieldControl,
} from "../field-control/field-control.web";
import { FOCUS_CLASS, REACH_CLASS } from "../focus/focus.web";
import { webLook } from "../look/web";
import { useOnHouse } from "../stands-on/stands-on.web";
import { Symbol } from "../symbol/symbol.web";
import type { FieldLook } from "./field.look";
import {
  type FieldProps,
  type FieldSize,
  type SearchFieldProps,
  sizePick,
} from "./field.model";

const uiClass = webLook<FieldLook>("field");

/** As wide as where it is put, and it gives way in a row. */
const PLACE_CLASS = "fr:w-full fr:shrink";
const FRAME_CLASS = "fr:shrink";
const LINE_CLASS = `${PLACE_CLASS} fr:text-ellipsis ${ENTRY_CLASS}`;
const AREA_CLASS = `${PLACE_CLASS} fr:block fr:resize-none ${ENTRY_CLASS}`;
const SEARCH_CLASS = "fr:shrink fr:transition-colors";
const QUERY_CLASS = `fr:text-ellipsis ${BARE_ENTRY_CLASS}`;
const CLEAR_CLASS = `fr:cursor-pointer fr:transition-colors ${FOCUS_CLASS} ${REACH_CLASS}`;

/** The line over a list that a kit of its own reads (`cmdk`), as a field draws. */
export const LIST_SEARCH_CLASS = uiClass(
  "line",
  { size: "base", focus: "typing" },
  LINE_CLASS,
);

/**
 * What a person types into: a line, several lines or a search. A date and a
 * time are picked, never typed into a native input, and a value from a list is
 * the `Picker`.
 *
 * A screen reader hears an error once as it appears, and again on landing on
 * the control.
 */
export function Field({
  label,
  labelHidden = false,
  error,
  wrong,
  children,
}: FieldProps & {
  /** One control. */
  children: ReactNode;
}) {
  const id = useId();
  const onHouse = useOnHouse();
  const unseen = labelHidden || Boolean(wrong);
  const asked = filledPicks(onHouse, false);
  const refused = filledPicks(onHouse, true);
  const control: FieldControl = {
    id: `${id}-control`,
    labelId: `${id}-label`,
    label,
    describedBy: error ? `${id}-error` : wrong ? `${id}-wrong` : undefined,
    invalid: Boolean(error || wrong),
  };
  return (
    <FieldControlProvider value={control}>
      <div className={uiClass("frame", {}, FRAME_CLASS)}>
        <label
          id={control.labelId}
          htmlFor={control.id}
          className={unseen ? "fr:sr-only" : uiClass("label", asked)}
        >
          {label}
        </label>
        {wrong === undefined ? null : (
          <p
            // On the page before what it says is, which is what gets it read out.
            role="alert"
            id={`${id}-wrong`}
            className={wrong ? uiClass("label", refused) : "fr:sr-only"}
          >
            {wrong}
          </p>
        )}
        {children}
        {/*
          A screen reader hears an error once, when it appears (#6682): the
          region is on the page before the error is, because one added
          together with its words is not reliably read. Polite, so the
          errors a submit shows don't cut each other off. Landing on the
          control reads the error again, through `aria-describedby`.
        */}
        <div aria-live="polite" className={error ? "fr:min-w-0" : "fr:sr-only"}>
          {error ? (
            <p id={`${id}-error`} className={uiClass("error")}>
              {error}
            </p>
          ) : null}
        </div>
      </div>
    </FieldControlProvider>
  );
}

/** What a control takes from the `Field` around it, and what it is drawn in. */
function useEntry(wrong?: boolean) {
  const field = useFieldControl();
  const onHouse = useOnHouse();
  const invalid = wrong ?? Boolean(field?.invalid);
  return {
    onHouse,
    picks: { ...filledPicks(onHouse, invalid), focus: "typing" } as const,
    said: {
      id: field?.id,
      "aria-describedby": field?.describedBy,
      "aria-invalid": invalid ? true : undefined,
    } as const,
  };
}

type Entry<Tag extends "input" | "textarea"> = Omit<
  ComponentPropsWithRef<Tag>,
  "size" | "className" | "aria-invalid"
> & {
  /** Wrong, where no `Field` around it says so. */
  "aria-invalid"?: boolean;
};

export type TextFieldProps = Entry<"input"> & { size?: FieldSize };

/**
 * One line of text. React keeps `autoFocus` off the element, so it is marked
 * for a step that comes up out of sight (`frapp/start/stage.tsx`).
 */
export function TextField({
  size = "large",
  type = "text",
  "aria-invalid": wrong,
  ...props
}: TextFieldProps) {
  const { onHouse, picks, said } = useEntry(wrong);
  const sized = onHouse ? undefined : sizePick(size);
  return (
    <input
      {...said}
      type={type}
      data-autofocus={props.autoFocus ? "" : undefined}
      className={uiClass(
        "line",
        {
          ...picks,
          size: sized,
          off: props.disabled ? "disabled" : undefined,
        },
        LINE_CLASS,
      )}
      {...props}
    />
  );
}

/**
 * Several lines of text: a reason, a bio, an event's details. It opens at
 * four lines, or over the house at two, and scrolls past that; it is never
 * resized by hand.
 */
export function TextArea({
  "aria-invalid": wrong,
  ...props
}: Entry<"textarea">) {
  const { picks, said } = useEntry(wrong);
  return (
    <textarea
      {...said}
      className={uiClass(
        "area",
        { ...picks, off: props.disabled ? "disabled" : undefined },
        AREA_CLASS,
      )}
      {...props}
    />
  );
}

/**
 * A search: a pill with the search symbol, and an X once it holds text. Its
 * placeholder says what it searches, with the count where the list has one.
 * Escape clears what was typed; Escape on an empty field leaves it.
 */
export function SearchField({
  value,
  onChange,
  placeholder,
  label = CONTROL_WORDS.search,
  size = "large",
  autoFocus,
  disabled,
  onLeave,
  onKeyDown: onKeyDownOuter,
  activeDescendant,
  controls,
}: SearchFieldProps & {
  size?: Extract<FieldSize, "base" | "large">;
  /** Escape on the empty field: after it lets go of the focus. */
  onLeave?: () => void;
  /**
   * Keys for a list the field drives while it keeps the focus (the emoji
   * picker's arrows and Enter). Runs before the field's own Escape.
   */
  onKeyDown?: (event: KeyboardEvent<HTMLInputElement>) => void;
  /** The id of that list's highlighted option, for a screen reader. */
  activeDescendant?: string;
  /** The id of that list. */
  controls?: string;
}) {
  const field = useFieldControl();
  const { onHouse, picks, said } = useEntry();
  const sized = onHouse ? undefined : sizePick(size);
  const input = useRef<HTMLInputElement>(null);
  const clear = () => {
    onChange("");
    input.current?.focus();
  };
  // The first Escape belongs to the text, not to the layer around it. A
  // popover or a dialog hears Escape on the document as the event goes down
  // (Radix's dismissable layer), before any handler on the input runs, so
  // while there is text the field takes the key higher still, at the window.
  useEffect(() => {
    if (!value) return;
    const onEscape = (event: globalThis.KeyboardEvent) => {
      if (event.key !== "Escape" || event.target !== input.current) return;
      event.preventDefault();
      event.stopPropagation();
      onChange("");
    };
    window.addEventListener("keydown", onEscape, { capture: true });
    return () =>
      window.removeEventListener("keydown", onEscape, { capture: true });
  }, [value, onChange]);
  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    onKeyDownOuter?.(event);
    if (event.defaultPrevented) return;
    if (event.key !== "Escape" || value) return;
    event.currentTarget.blur();
    if (!onLeave) return;
    // Its owner has used the key: the page around it stays.
    event.preventDefault();
    onLeave();
  };
  return (
    <div
      className={uiClass(
        "search",
        {
          ...picks,
          size: sized,
          holds: value ? "words" : undefined,
          off: disabled ? "disabled" : undefined,
        },
        SEARCH_CLASS,
      )}
    >
      <Symbol name="search" size="regular" />
      <input
        {...said}
        ref={input}
        type="text"
        role="searchbox"
        aria-label={field ? undefined : label}
        aria-activedescendant={activeDescendant}
        aria-controls={controls}
        autoComplete="off"
        spellCheck={false}
        autoFocus={autoFocus}
        data-autofocus={autoFocus ? "" : undefined}
        disabled={disabled}
        value={value}
        placeholder={placeholder ?? label}
        onChange={(event) => onChange(event.target.value)}
        onKeyDown={onKeyDown}
        className={uiClass("query", { on: picks.on, size: sized }, QUERY_CLASS)}
      />
      {value ? (
        <button
          type="button"
          aria-label={CONTROL_WORDS.clearSearch}
          onClick={clear}
          className={uiClass(
            "clear",
            { hover: "control", press: "control" },
            CLEAR_CLASS,
          )}
        >
          <Symbol name="close" size="small" />
        </button>
      ) : null}
    </div>
  );
}
