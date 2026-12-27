"use client";

import { useId, type ComponentPropsWithRef, type ReactNode } from "react";
import { cn } from "./cn";

/**
 * A row of a form typed where it stands, its name first and what is typed at
 * its end, as the phone's `TypeRow` (`calendar/form-rows.tsx`): a press
 * anywhere on it starts typing. What is wrong with it stands under it.
 */
export function TypeRow({
  title,
  error,
  ...field
}: Omit<ComponentPropsWithRef<"input">, "id" | "className" | "title"> & {
  title: string;
  error?: string | null;
}) {
  const id = useId();
  return (
    <div role="listitem" className={TYPE_ROW_CLASS}>
      <label
        htmlFor={id}
        className="fr:flex fr:min-h-row fr:cursor-text fr:items-center fr:gap-3 fr:px-control-inset"
      >
        <span className={TYPE_ROW_NAME_CLASS}>{title}</span>
        <input
          id={id}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? `${id}-wrong` : undefined}
          className="fr:h-control fr:min-w-0 fr:flex-1 fr:border-0 fr:border-b fr:border-transparent fr:bg-transparent fr:p-0 fr:text-right fr:font-sans fr:text-body fr:text-text fr:caret-accent-text fr:outline-none fr:placeholder:text-text-muted fr:focus:border-accent-text"
          {...field}
        />
      </label>
      <RowProblem id={`${id}-wrong`}>{error}</RowProblem>
    </div>
  );
}

/** What every row of such a form wears, and its name. */
export const TYPE_ROW_CLASS = "fr:border-t fr:border-line fr:first:border-t-0";
export const TYPE_ROW_NAME_CLASS =
  "fr:shrink-0 fr:text-body fr:font-semibold fr:text-text";

/** What is wrong with a row, under it, while it stands. */
export function RowProblem({
  id,
  children,
}: {
  id?: string;
  children: ReactNode;
}) {
  if (!children) return null;
  return (
    <p
      id={id}
      role="alert"
      className={cn(
        "fr:m-0 fr:px-control-inset fr:pb-3 fr:text-meta fr:text-bad",
      )}
    >
      {children}
    </p>
  );
}
