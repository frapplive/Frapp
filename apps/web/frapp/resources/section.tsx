import Link from "next/link";
import type { ReactNode } from "react";
import { cn } from "../ui/cn";
import { FOCUS_CLASS, REACH_CLASS } from "../ui/focus";
import { SectionHeader } from "../ui/section-header";
import { S } from "../ui/symbol";

/** A heading in Resources, its count, and what is under it. */
export function Section({
  title,
  count,
  action,
  children,
}: {
  title: string;
  count?: number;
  action?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section className="fr:flex fr:min-w-0 fr:shrink-0 fr:flex-col fr:gap-1.5">
      <SectionHeader
        size="title"
        title={title}
        count={count?.toLocaleString("en-US")}
        action={action}
      />
      {children}
    </section>
  );
}

/** The way to all of what a section shows some of: "All meetings". */
export function SectionLink({
  href,
  children,
}: {
  href: string;
  children: string;
}) {
  return (
    <Link
      href={href}
      className={cn(
        "fr:flex fr:items-center fr:gap-1 fr:rounded-chip fr:text-label fr:font-semibold fr:text-text-muted fr:no-underline fr:hover:text-text",
        FOCUS_CLASS,
        REACH_CLASS,
      )}
    >
      {children}
      <S.open aria-hidden="true" className="fr:size-icon-small" />
    </Link>
  );
}
