import type { ReactNode } from "react";
import { WordLink } from "@repo/ui/web/link-button";
import { SectionHeader } from "@repo/ui/web/section-header";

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
    <WordLink label={children} opens href={href} track="resources: see all" />
  );
}
