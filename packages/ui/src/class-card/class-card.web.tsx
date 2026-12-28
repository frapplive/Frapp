"use client";

import { Children, type ReactNode } from "react";
import { CardPress } from "../card-press/card-press.web";
import { webLook } from "../look/web";
import type { ClassCardLook } from "./class-card.look";
import { classCardPicks, type ClassCardProps } from "./class-card.model";

const uiClass = webLook<ClassCardLook>("class-card");

/** A class. What a press does is the caller's, around it. */
export function ClassCard(props: ClassCardProps) {
  const { code, name, line } = props;
  const picks = classCardPicks(props);
  return (
    <span className={uiClass("frame")}>
      <span className={uiClass("band", picks)}>
        <span className={uiClass("code")}>{code}</span>
      </span>
      <span className={uiClass("body", picks)}>
        {name ? (
          <span className={uiClass("name", { size: picks.size })}>{name}</span>
        ) : null}
        <span className={uiClass("line", { size: picks.size })}>{line}</span>
      </span>
    </span>
  );
}

/** A class under the pointer. */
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
} & Pick<ClassCardProps, "code" | "name" | "line" | "color">) {
  return (
    <CardPress track={track} label={label} href={href} fills>
      <ClassCard {...drawn} />
    </CardPress>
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
