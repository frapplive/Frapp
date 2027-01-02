"use client";

import { type ComponentPropsWithoutRef, useId } from "react";
import { webLook } from "../look/web";
import type { FormRowLook } from "./form-row.look";
import type {
  FormRowProps,
  RowProblemProps,
  TypeRowProps,
} from "./form-row.model";

export type { TypeRowProps } from "./form-row.model";

const uiClass = webLook<FormRowLook>("form-row");

/** The group draws no rule: each row but the first carries its own. */
const RULED_CLASS = "fr:border-t fr:border-line fr:first:border-t-0";
/** The field draws only the line under it while it is typed in. */
const ENTRY_CLASS =
  "fr:h-control fr:border-0 fr:border-b fr:border-transparent fr:bg-transparent fr:p-0 fr:font-sans fr:caret-accent-text fr:outline-none fr:placeholder:text-text-muted fr:focus:border-accent-text";

/** What each kind of row asks a browser for. */
const KINDS = {
  number: { inputMode: "numeric" },
  decimal: { inputMode: "decimal" },
  phone: { type: "tel", autoComplete: "tel" },
} as const satisfies Record<
  NonNullable<TypeRowProps["kind"]>,
  ComponentPropsWithoutRef<"input">
>;

export function FormRow({
  title,
  error,
  errorId,
  children,
}: FormRowProps & {
  /** Its error's id, for the fields it holds to be described by. */
  errorId?: string;
}) {
  return (
    <div role={title ? "listitem" : undefined} className={RULED_CLASS}>
      <div className={uiClass("line", { holds: title ? "end" : "whole" })}>
        {title ? (
          <>
            <span className={uiClass("title")}>{title}</span>
            <span role="group" aria-label={title} className={uiClass("end")}>
              {children}
            </span>
          </>
        ) : (
          children
        )}
      </div>
      <RowProblem id={errorId} error={error} />
    </div>
  );
}

export function TypeRow({
  title,
  error,
  kind,
  onChange,
  ...field
}: TypeRowProps) {
  const id = useId();
  const wrongId = `${id}-wrong`;
  return (
    <div role="listitem" className={RULED_CLASS}>
      <label
        htmlFor={id}
        className={uiClass("line", { holds: "end" }, "fr:cursor-text")}
      >
        <span className={uiClass("title")}>{title}</span>
        <input
          {...field}
          {...(kind && KINDS[kind])}
          id={id}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? wrongId : undefined}
          onChange={(event) => onChange(event.target.value)}
          className={uiClass("value", {}, ENTRY_CLASS)}
        />
      </label>
      <RowProblem id={wrongId} error={error} />
    </div>
  );
}

/** What is wrong with what stands over it. */
export function RowProblem({ id, error }: RowProblemProps & { id?: string }) {
  if (!error) return null;
  return (
    <p id={id} role="alert" className={uiClass("problem")}>
      {error}
    </p>
  );
}
