"use client";

import { settingMark } from "@repo/hooks/settings-search";
import { useAddLine } from "@repo/hooks/use-add-line";
import { webLook } from "../look/web";
import { Symbol } from "../symbol/symbol.web";
import type { AddLineLook } from "./add-line.look";
import type { AddLineProps } from "./add-line.model";

const uiClass = webLook<AddLineLook>("add-line");

/** Its line is under the words while they are typed. */
const FIELD_CLASS =
  "fr:w-full fr:min-w-0 fr:border-0 fr:border-b fr:border-transparent fr:bg-transparent fr:px-0 fr:font-sans fr:caret-accent-text fr:outline-none fr:placeholder:text-text-muted fr:focus:border-accent-text";

/**
 * Enter adds, and keeps the caret here for the next one. A line that isn't
 * taken stays in the field.
 */
export function AddLine({
  label,
  placeholder,
  maxLength,
  disabled = false,
  autoFocus = false,
  gripSpace = false,
  setting,
  onAdd,
}: AddLineProps & {
  /** Line the plus up under the titles of a list with grips. */
  gripSpace?: boolean;
}) {
  const { value, setValue, submit } = useAddLine(onAdd);
  return (
    <form
      {...(setting ? settingMark(setting) : null)}
      onSubmit={(event) => {
        event.preventDefault();
        submit();
      }}
      className={uiClass(
        "frame",
        { under: gripSpace ? "grips" : undefined },
        "fr:border-t fr:border-line fr:first:border-t-0",
      )}
    >
      <span aria-hidden="true" className={uiClass("symbol")}>
        <Symbol name="plus" size="small" />
      </span>
      <input
        autoFocus={autoFocus}
        aria-label={label}
        value={value}
        onChange={(event) => setValue(event.target.value)}
        disabled={disabled}
        placeholder={placeholder}
        maxLength={maxLength}
        enterKeyHint="done"
        autoComplete="off"
        className={uiClass(
          "field",
          { now: disabled ? "held" : undefined },
          FIELD_CLASS,
        )}
      />
    </form>
  );
}
