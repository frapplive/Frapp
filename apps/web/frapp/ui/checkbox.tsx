"use client";

import { useId, type ComponentProps, type ReactNode } from "react";
import { ChoiceMark } from "@repo/ui/web/choice-mark";
import { cn } from "./cn";
import { FOCUS_CLASS, REACH_CLASS } from "@repo/ui/web/focus";
import { pressAttributes, wordsOf } from "@repo/ui/web/press-name";

/**
 * A checkbox: one thing agreed to or picked, with its words beside it (the
 * boards' `.ck.sq`). Empty is a ring; ticked is the main button's white with
 * a dark tick, never the chapter's colour, because a tick here is an answer
 * given, not a thing that is on. The look is `ChoiceMark`'s, so a poll's
 * square mark and this box are one drawing.
 *
 * It is the browser's own checkbox drawn by hand, so the keyboard, a form
 * and a screen reader get the real control. The words are its label: a
 * press on them ticks it, and a link among them still opens.
 */
const CONTROL_CLASS =
  // Its own size: Firefox gives a drawn-over control none from its insets.
  "fr:absolute fr:inset-0 fr:m-0 fr:size-full fr:cursor-pointer fr:appearance-none fr:border-0 fr:bg-transparent fr:disabled:cursor-default";

type MarkedInputProps = Omit<
  ComponentProps<"input">,
  "className" | "checked" | "type"
> & {
  checked: boolean;
  /** Where it sits beside its words. */
  className?: string;
};

/** The browser's own control, clear, over the mark that shows its answer. */
function MarkedInput({
  shape,
  className,
  ...input
}: MarkedInputProps & { shape: "round" | "square" }) {
  return (
    <span
      className={cn("fr:relative fr:flex fr:size-icon fr:shrink-0", className)}
    >
      <ChoiceMark
        shape={shape}
        checked={input.checked}
        disabled={input.disabled}
      />
      <input
        {...input}
        type={shape === "round" ? "radio" : "checkbox"}
        className={cn(
          CONTROL_CLASS,
          shape === "round" ? "fr:rounded-full" : "fr:rounded-mark",
          FOCUS_CLASS,
          REACH_CLASS,
        )}
      />
    </span>
  );
}

export function Checkbox({
  checked,
  onCheckedChange,
  disabled = false,
  children,
  boxAt = "start",
  track,
  className,
}: {
  checked: boolean;
  onCheckedChange: (checked: boolean) => void;
  disabled?: boolean;
  /** The words it answers, as its label. */
  children: ReactNode;
  /**
   * `end` for a row of a list people are picked from: the words fill the
   * row, a face before a name, and the box sits at the row's end.
   */
  boxAt?: "start" | "end";
  /** Its recorded name when its words are built at runtime (`press-name`). */
  track?: string;
  className?: string;
}) {
  const id = useId();
  return (
    <div
      // On the row, so a press on the box or on its words carries it.
      {...pressAttributes(track ?? wordsOf(children))}
      className={cn(
        "fr:flex fr:gap-3",
        boxAt === "end"
          ? "fr:flex-row-reverse fr:items-center"
          : "fr:items-start",
        className,
      )}
    >
      {/* The box sits on the first line of its words, whatever they wrap to. */}
      <MarkedInput
        id={id}
        shape="square"
        checked={checked}
        disabled={disabled}
        onChange={(event) => onCheckedChange(event.target.checked)}
        className={boxAt === "start" ? "fr:mt-px" : undefined}
      />
      <label
        htmlFor={id}
        className={cn(
          "fr:cursor-pointer fr:text-body",
          boxAt === "end" && "fr:min-w-0 fr:flex-1",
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
export function RadioInput(props: Omit<MarkedInputProps, "className">) {
  return <MarkedInput {...props} shape="round" className="fr:mt-px" />;
}

/**
 * One answer of several where only one is picked: the browser's own radio,
 * drawn as `ChoiceMark`'s round mark, with its words as its label. Give
 * the answers one `name`, inside a `role="radiogroup"` with a name. First
 * needed by the invite's base role (#8315), over the roles' ticks.
 */
export function Radio({
  name,
  checked,
  onPick,
  children,
  className,
}: {
  name: string;
  checked: boolean;
  onPick: () => void;
  /** The words it answers, as its label. */
  children: ReactNode;
  className?: string;
}) {
  const id = useId();
  return (
    <div className={cn("fr:flex fr:items-start fr:gap-3", className)}>
      <RadioInput
        id={id}
        name={name}
        checked={checked}
        onChange={(event) => {
          if (event.target.checked) onPick();
        }}
      />
      <label htmlFor={id} className="fr:cursor-pointer fr:text-body">
        {children}
      </label>
    </div>
  );
}
