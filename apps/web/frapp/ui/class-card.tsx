"use client";

import Link from "next/link";
import { Children, type ComponentProps, type ReactNode } from "react";
import { ClassCard } from "@repo/ui/web/class-card";
import { cn } from "./cn";
import { FOCUS_CLASS } from "@repo/ui/web/focus";
import { PAPER_CLASS } from "./paper";
import { pressAttributes } from "@repo/ui/web/press-name";

/** A class under the pointer (`@repo/ui`'s `ClassCard`). */
export function PressedClassCard({
  track,
  label,
  href,
  ...drawn
}: {
  track: string;
  /** All it says, in one line. */
  label: string;
  href: string;
} & Pick<
  ComponentProps<typeof ClassCard>,
  "code" | "name" | "line" | "color"
>) {
  return (
    <Link
      {...pressAttributes(track)}
      href={href}
      aria-label={label}
      className={cn(PAPER_CLASS, "fr:h-full fr:rounded-group", FOCUS_CLASS)}
    >
      <ClassCard {...drawn} />
    </Link>
  );
}

/** Classes, as many across as there is room for. */
export function ClassGrid({ children }: { children: ReactNode }) {
  return (
    <div className="fr:@container">
      <div
        role="list"
        className="fr:grid fr:grid-cols-2 fr:gap-3 fr:@three-up:grid-cols-3 fr:@bubble-wide:grid-cols-4 fr:@two-up:grid-cols-5"
      >
        {Children.map(children, (child) => (
          <div role="listitem" className="fr:min-w-0">
            {child}
          </div>
        ))}
      </div>
    </div>
  );
}
