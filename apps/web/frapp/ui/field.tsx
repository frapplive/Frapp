"use client";

import {
  createContext,
  useContext,
  useEffect,
  useId,
  useRef,
  type ComponentPropsWithRef,
  type KeyboardEvent,
  type ReactNode,
} from "react";
import { CONTROL_WORDS } from "@repo/validation";
import { cn } from "./cn";
import type { ControlSize } from "./control-size";
import {
  FIELD_BOX_CLASS,
  FIELD_FOCUS_CLASS,
  FIELD_FOCUS_WITHIN_CLASS,
  FIELD_INVALID_CLASS,
  FIELD_INVALID_ON_HOUSE_CLASS,
  FIELD_LINE_CLASS,
  FIELD_ON_HOUSE_CLASS,
  FIELD_REST_CLASS,
} from "./filled-field";
import { FOCUS_CLASS, REACH_CLASS } from "./focus";
import { useOnHouse } from "./on-house";
import { Symbol } from "@repo/ui/web/symbol";

/**
 * The field set: what a person types into. A text field, a text area and a
 * search field here; a date and a time are picked, never typed into a native
 * input (`date-field.tsx`, `time-field.tsx`), and a value from a list is the
 * `Picker` (`picker.tsx`).
 *
 * `Field` gives any of them its label and its error. The label sits above
 * the control, small and muted, as R9bLeave's Edit profile draws it. The
 * error line shows only when one is passed, and a screen passes it on blur or
 * on submit, never while the person is still typing. A screen reader
 * hears it once as it appears, and again on landing on the control. There is no
 * helper sentence: a label that needs one is the wrong label.
 *
 * A field is round and filled (`filled-field.ts`): the buttons' grey fill
 * with no outline, and its edge in the chapter's colour while it is typed in,
 * not the white ring a button draws.
 */
type FieldControl = {
  /** The control's id, which the label points at. */
  id: string;
  labelId: string;
  /**
   * The label's words, for what the control opens and names itself (a
   * date's month, a time's list), which the label element can't point at.
   */
  label: string;
  /** The error line's id, when there is one. */
  describedBy: string | undefined;
  invalid: boolean;
};

const FieldContext = createContext<FieldControl | null>(null);

/**
 * What the `Field` around a control wired for it: its id, its label and its
 * error. `null` outside a `Field`, where the control names itself.
 */
export function useFieldControl(): FieldControl | null {
  return useContext(FieldContext);
}

export function Field({
  label,
  labelHidden = false,
  error,
  wrong,
  className,
  children,
}: {
  label: string;
  /**
   * The page's title already asks for this one field ("What's your
   * email?"): the label isn't drawn, and a screen reader still hears it.
   */
  labelHidden?: boolean;
  /** What is wrong, in plain words. Pass it on blur or on submit. */
  error?: string | null;
  /**
   * What is wrong with it, said in the label's place: over the house, where a
   * line under the field would crowd the button. Null while nothing is.
   */
  wrong?: string | null;
  className?: string;
  /** One control from the field set. */
  children: ReactNode;
}) {
  const id = useId();
  const onHouse = useOnHouse();
  const control: FieldControl = {
    id: `${id}-control`,
    labelId: `${id}-label`,
    label,
    describedBy: error ? `${id}-error` : wrong ? `${id}-wrong` : undefined,
    invalid: Boolean(error ?? wrong),
  };
  const labelAway = labelHidden || Boolean(wrong);
  return (
    <FieldContext value={control}>
      {/*
        No `gap` here: the error's live region is always in the flow, and a
        gap would open under every field that has no error. The label and
        the error line carry the space instead.
      */}
      <div className={cn("fr:flex fr:min-w-0 fr:flex-col", className)}>
        <label
          id={control.labelId}
          htmlFor={control.id}
          className={
            labelAway
              ? "fr:sr-only"
              : cn(
                  "fr:mb-2 fr:text-meta",
                  // Over the picture, where muted words would be lost.
                  onHouse ? "fr:text-text" : "fr:text-text-muted",
                )
          }
        >
          {label}
        </label>
        {wrong === undefined ? null : (
          <p
            // On the page before what it says is, which is what gets it read out.
            role="alert"
            id={`${id}-wrong`}
            className={cn(
              wrong ? "fr:m-0 fr:mb-2 fr:text-meta fr:text-bad" : "fr:sr-only",
            )}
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
        <div aria-live="polite" className="fr:min-w-0">
          {error ? (
            <p
              id={`${id}-error`}
              className="fr:mx-0 fr:mt-2 fr:mb-0 fr:text-meta fr:text-bad"
            >
              {error}
            </p>
          ) : null}
        </div>
      </div>
    </FieldContext>
  );
}

/** Every field's look but its floor, its corner and its size (`filled-field.ts`). */
const FIELD_CLASS = cn(
  "fr:w-full fr:min-w-0 fr:font-sans fr:text-text fr:outline-none fr:placeholder:text-text-faint fr:disabled:cursor-default fr:disabled:opacity-disabled",
  FIELD_FOCUS_CLASS,
);

/** Its floor and its edge, at rest and with something wrong in it. */
const floorClass = (onHouse: boolean) =>
  onHouse
    ? cn(FIELD_ON_HOUSE_CLASS, FIELD_INVALID_ON_HOUSE_CLASS)
    : cn(FIELD_REST_CLASS, FIELD_INVALID_CLASS);

/**
 * What is typed starts at the one in-control inset at every size (#6706),
 * so a base field's words sit under a large field's.
 */
const FIELD_SIZE_CLASSES = {
  /** On a pane. */
  large: "fr:h-control-large fr:px-control-inset fr:text-body",
  /** In a dialog or a popover. */
  base: "fr:h-control fr:px-control-inset fr:text-label",
  /** In a form's row, in line with the rows' pills. */
  small: "fr:h-control-small fr:px-control-inset fr:text-label",
} as const satisfies Record<FieldSize | "small", string>;

/**
 * Over the house, in words big enough that Safari on an iPhone doesn't zoom
 * the page in on the field as it is tapped.
 */
const FIELD_ON_HOUSE_SIZE_CLASS =
  "fr:h-control-large fr:px-control-inset fr:text-body-large";

/** A field is `large` (44) on a pane and `base` (36) in a dialog or a popover. */
export type FieldSize = Extract<ControlSize, "base" | "large">;

export type TextFieldProps = Omit<ComponentPropsWithRef<"input">, "size"> & {
  /** Or `small` (32) in a form's row, where every other control is a pill. */
  size?: FieldSize | "small";
};

/**
 * One line of text. React keeps `autoFocus` off the element, so it is marked
 * for a step that comes up out of sight (`frapp/start/stage.tsx`).
 */
export function TextField({
  size = "large",
  type,
  className,
  ...props
}: TextFieldProps) {
  const field = useFieldControl();
  const onHouse = useOnHouse();
  return (
    <input
      type={type ?? "text"}
      id={field?.id}
      aria-describedby={field?.describedBy}
      aria-invalid={field?.invalid ? true : undefined}
      data-autofocus={props.autoFocus ? "" : undefined}
      className={cn(
        FIELD_CLASS,
        floorClass(onHouse),
        "fr:text-ellipsis",
        FIELD_LINE_CLASS,
        onHouse ? FIELD_ON_HOUSE_SIZE_CLASS : FIELD_SIZE_CLASSES[size],
        className,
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
  className,
  ...props
}: ComponentPropsWithRef<"textarea">) {
  const field = useFieldControl();
  const onHouse = useOnHouse();
  return (
    <textarea
      id={field?.id}
      aria-describedby={field?.describedBy}
      aria-invalid={field?.invalid ? true : undefined}
      className={cn(
        FIELD_CLASS,
        floorClass(onHouse),
        FIELD_BOX_CLASS,
        "fr:block fr:resize-none fr:px-control-inset fr:py-2.5",
        onHouse
          ? "fr:min-h-field-message fr:text-body-large"
          : "fr:min-h-field-area fr:text-body",
        className,
      )}
      {...props}
    />
  );
}

const SEARCH_SIZE_CLASSES = {
  large: "fr:h-control-large fr:pl-control-inset fr:text-body",
  base: "fr:h-control fr:pl-control-inset fr:text-label",
} as const satisfies Record<FieldSize, string>;
const SEARCH_ON_HOUSE_SIZE_CLASS =
  "fr:h-control-large fr:pl-control-inset fr:text-body-large";

/**
 * The search field: a pill with the search symbol, and an X once it holds
 * text. Its placeholder says what it searches, with the count where the list
 * has one ("Search 47 actives"). Escape clears what was typed; Escape on an
 * empty field leaves it.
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
  className,
}: {
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  /** Its accessible name, when the placeholder is not enough. */
  label?: string;
  size?: FieldSize;
  autoFocus?: boolean;
  disabled?: boolean;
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
  className?: string;
}) {
  const field = useFieldControl();
  const onHouse = useOnHouse();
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
    onLeave?.();
  };
  return (
    <div
      className={cn(
        "fr:flex fr:min-w-0 fr:items-center fr:gap-2.5 fr:pr-1.5 fr:has-[:disabled]:opacity-disabled",
        FIELD_LINE_CLASS,
        onHouse ? FIELD_ON_HOUSE_CLASS : FIELD_REST_CLASS,
        FIELD_FOCUS_WITHIN_CLASS,
        onHouse ? SEARCH_ON_HOUSE_SIZE_CLASS : SEARCH_SIZE_CLASSES[size],
        className,
      )}
    >
      <Symbol
        name="search"
        className={cn(
          "fr:size-4.5 fr:shrink-0",
          value ? "fr:text-text-muted" : "fr:text-text-faint",
        )}
      />
      <input
        ref={input}
        type="text"
        role="searchbox"
        id={field?.id}
        aria-label={field ? undefined : label}
        aria-describedby={field?.describedBy}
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
        className="fr:h-full fr:min-w-0 fr:flex-1 fr:border-0 fr:bg-transparent fr:p-0 fr:font-sans fr:text-ellipsis fr:text-text fr:outline-none fr:placeholder:text-text-faint"
      />
      {value ? (
        <button
          type="button"
          aria-label={CONTROL_WORDS.clearSearch}
          onClick={clear}
          className={cn(
            "fr:grid fr:shrink-0 fr:cursor-pointer fr:place-items-center fr:rounded-button fr:border-0 fr:bg-transparent fr:p-0 fr:text-text-muted fr:transition-colors fr:hover:bg-fill-hover fr:hover:text-text fr:active:bg-fill-active",
            size === "base" ? "fr:size-7" : "fr:size-control-small",
            FOCUS_CLASS,
            REACH_CLASS,
          )}
        >
          <Symbol name="close" className="fr:size-4.5" />
        </button>
      ) : null}
    </div>
  );
}
