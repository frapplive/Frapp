import type { ReactNode } from "react";

/** A fact row's frame, for a row drawn without `Fact` (a list's first row). */
export const FACT_ROW_CLASS =
  "fr:flex fr:min-h-row-compact fr:items-start fr:gap-3 fr:border-t fr:border-line fr:px-4 fr:py-2.5 fr:first:border-t-0";

/**
 * One label and its answer, a third and two thirds of the row: the rows of
 * a channel's Details, a category's Who can see and post, and New
 * channel's lists (#7899). One home, so they can't drift; the phone's is
 * `apps/mobile/frapp/chat/fact.tsx`.
 */
export function Fact({
  label,
  children,
}: {
  label: string;
  children: ReactNode;
}) {
  return (
    <div className={FACT_ROW_CLASS}>
      <dt className="fr:w-1/3 fr:shrink-0 fr:pt-1 fr:text-meta fr:text-text-muted">
        {label}
      </dt>
      <dd className="fr:m-0 fr:min-w-0 fr:flex-1 fr:text-label fr:break-words">
        {children}
      </dd>
    </div>
  );
}
