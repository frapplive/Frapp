"use client";

import { useId, type ComponentProps, type ReactNode } from "react";
import { ChoiceMark } from "../choice-mark/choice-mark.web";
import { FOCUS_CLASS, REACH_CLASS } from "../focus/focus.web";
import { webLook } from "../look/web";
import { pressAttributes, wordsOf } from "../press-name/press-name.web";
import type { CheckboxLook } from "./checkbox.look";
import type { CheckboxProps, RadioProps } from "./checkbox.model";

const uiClass = webLook<CheckboxLook>("checkbox");

/**
 * The browser's own control, clear, over the mark that shows its answer: the
 * keyboard, a form and a screen reader get the real one.
 */
const CONTROL_CLASS =
  // Its own size: Firefox gives a drawn-over control none from its insets.
  `fr:absolute fr:inset-0 fr:m-0 fr:size-full fr:cursor-pointer fr:appearance-none fr:border-0 fr:bg-transparent fr:disabled:cursor-default ${FOCUS_CLASS} ${REACH_CLASS}`;
const CONTROL_CLASSES = {
  round: `fr:rounded-full ${CONTROL_CLASS}`,
  square: `fr:rounded-mark ${CONTROL_CLASS}`,
} as const;
/** The mark's middle on the middle of the first line. */
const MARK_CLASSES = {
  line: "fr:relative fr:mt-px fr:shrink-0",
  row: "fr:relative fr:shrink-0",
} as const;

type InputProps = Omit<
  ComponentProps<"input">,
  "className" | "checked" | "type"
> & { checked: boolean };

function MarkedInput({
  shape,
  at = "line",
  ...input
}: InputProps & { shape: "round" | "square"; at?: "line" | "row" }) {
  return (
    <span className={MARK_CLASSES[at]}>
      <ChoiceMark
        shape={shape}
        checked={input.checked}
        disabled={input.disabled}
      />
      <input
        {...input}
        type={shape === "round" ? "radio" : "checkbox"}
        className={CONTROL_CLASSES[shape]}
      />
    </span>
  );
}

/** Its words are its label: a press on them ticks it, and a link in them opens. */
export function Checkbox({
  checked,
  onCheckedChange,
  disabled = false,
  quiet = false,
  children,
  boxAt = "start",
  track,
}: CheckboxProps & {
  /** The words it answers. */
  children: ReactNode;
  /**
   * `end` for a row of a list people are picked from: the words fill the
   * row, a face before a name, and the box sits at the row's end.
   */
  boxAt?: "start" | "end";
}) {
  const id = useId();
  const at = boxAt === "end" ? "row" : "line";
  return (
    <div
      // On the row, so a press on the box or on its words carries it.
      {...pressAttributes(track ?? wordsOf(children))}
      className={uiClass(
        "frame",
        { at },
        boxAt === "end" ? "fr:flex-row-reverse" : "",
      )}
    >
      <MarkedInput
        id={id}
        shape="square"
        at={at}
        checked={checked}
        disabled={disabled}
        onChange={(event) => onCheckedChange(event.target.checked)}
      />
      <label
        htmlFor={id}
        className={uiClass(
          "words",
          { ink: quiet ? "quiet" : undefined },
          boxAt === "end" ? "fr:flex-1 fr:cursor-pointer" : "fr:cursor-pointer",
        )}
      >
        {children}
      </label>
    </div>
  );
}

/**
 * A radio without its words, on their first line, for a label that holds more
 * than they do. `Radio` is the two together.
 */
export function RadioInput(props: InputProps) {
  return <MarkedInput {...props} shape="round" />;
}

/** Give the answers one `name`, in a `role="radiogroup"` with a name. */
export function Radio({
  name,
  checked,
  onPick,
  track,
  children,
}: RadioProps & {
  name: string;
  /** The words it answers. */
  children: ReactNode;
}) {
  const id = useId();
  return (
    <div
      {...pressAttributes(track ?? wordsOf(children))}
      className={uiClass("frame", { at: "line" })}
    >
      <RadioInput
        id={id}
        name={name}
        checked={checked}
        onChange={(event) => {
          if (event.target.checked) onPick();
        }}
      />
      <label
        htmlFor={id}
        className={uiClass("words", {}, "fr:cursor-pointer fr:break-words")}
      >
        {children}
      </label>
    </div>
  );
}
