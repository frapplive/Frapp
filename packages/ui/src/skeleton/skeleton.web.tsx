"use client";

import type { ReactNode } from "react";
import { Group } from "../group/group.web";
import { useHoldContent } from "../hold-content/hold-content.web";
import { webLook } from "../look/web";
import type { SkeletonLook } from "./skeleton.look";
import {
  BAR_OF,
  type SkeletonControlProps,
  type SkeletonFaceProps,
  type SkeletonHeadingProps,
  type SkeletonLineProps,
  type SkeletonRowProps,
  type SkeletonTicketProps,
  type SkeletonWidth,
  type SkeletonWordsProps,
  ticketKind,
} from "./skeleton.model";

const uiClass = webLook<SkeletonLook>("skeleton");

export type { SkeletonWidth };

/** One bar where a line of words will be. */
export function SkeletonLine({
  width = "medium",
  size = "title",
}: SkeletonLineProps) {
  const line = size === "title" ? undefined : size;
  return (
    <span aria-hidden="true" className={uiClass("line", { width, line })} />
  );
}

/** One bar in the middle of a line of words, holding that line's height. */
export function SkeletonWords({
  width,
  size = "body",
  centered,
}: SkeletonWordsProps) {
  const picks = {
    role: size,
    centered: centered ? "line" : undefined,
  } as const;
  return (
    <span aria-hidden="true" className={uiClass("words", picks)}>
      <SkeletonLine width={width} size={BAR_OF[size]} />
    </span>
  );
}

/** A face that is loading: a row's, an officer's or a name card's. */
export function SkeletonFace({ size = "medium" }: SkeletonFaceProps) {
  const face = size === "medium" ? undefined : size;
  return <span aria-hidden="true" className={uiClass("face", { face })} />;
}

/** As `Row`, until it is drawn here too. */
const ROW_CLASSES = {
  base: "fr:py-2",
  compact: "fr:py-1",
} as const;

/**
 * A row that is loading: its lead's shape, its title and its meta line, at
 * the height of the `Row` it becomes.
 */
export function SkeletonRow({
  lead = "person",
  size = "base",
  meta = size === "base",
  width = "medium",
}: SkeletonRowProps & {
  /** The size of the `Row` it becomes. */
  size?: keyof typeof ROW_CLASSES;
}) {
  const face = lead === "member" ? "large" : undefined;
  const shape = lead === "thing" || lead === "file" ? lead : undefined;
  return (
    <div
      role="listitem"
      aria-hidden="true"
      className={uiClass(
        "row",
        { row: size },
        `fr:gap-3.5 fr:border-t fr:border-line fr:px-control-inset fr:first:border-t-0 ${ROW_CLASSES[size]}`,
      )}
    >
      {lead === "none" ? null : lead === "circle" ? (
        <span className={uiClass("ring")} />
      ) : (
        <span className={uiClass("face", { face, shape })} />
      )}
      <div className={uiClass("about")}>
        <SkeletonWords width={width} />
        {meta ? <SkeletonWords width="short" size="meta" /> : null}
      </div>
    </div>
  );
}

/** An event's ticket that is loading, the bigger next one, or a meeting's. */
export function SkeletonTicket({ height, ...kind }: SkeletonTicketProps) {
  return (
    <span
      aria-hidden="true"
      className={uiClass("ticket", { ticket: ticketKind(kind) })}
      style={height === undefined ? undefined : { height }}
    />
  );
}

/** Tasks' cards that are loading, one under another. */
export function SkeletonTasks({ count = 2 }: { count?: number }) {
  return (
    <div aria-hidden="true" className={uiClass("tasks")}>
      {Array.from({ length: count }, (_, card) => (
        <span key={card} className={uiClass("task")} />
      ))}
    </div>
  );
}

/** Classes that are loading: as `ClassGrid` lays them out. */
export function SkeletonClassCards({ count = 3 }: { count?: number }) {
  return (
    <div aria-hidden="true" className="fr:grid fr:grid-cols-3 fr:gap-3">
      {Array.from({ length: count }, (_, card) => (
        <span key={card} className={uiClass("class")} />
      ))}
    </div>
  );
}

/** A heading that is loading: a `SectionHeader`, or a day's own line. */
export function SkeletonHeading({ over = "section" }: SkeletonHeadingProps) {
  const day = over === "day" ? over : undefined;
  return (
    <div aria-hidden="true" className={uiClass("heading", { over: day })}>
      <SkeletonLine width="short" />
    </div>
  );
}

/** A control that is loading: a switch, a picker, a search field. */
export function SkeletonControl({
  size = "large",
  width,
}: SkeletonControlProps) {
  const control = size === "large" ? undefined : size;
  return (
    <span
      aria-hidden="true"
      className={uiClass("control", { control, across: width })}
    />
  );
}

/**
 * Wraps a loading shape and tells a screen reader once that it is loading,
 * so the bars themselves stay silent.
 */
export function Skeleton({
  label,
  className,
  children,
}: {
  /** What is loading: "Loading the directory". */
  label: string;
  /** How the shapes in it are laid out. */
  className?: string;
  children: ReactNode;
}) {
  // A page's content is not there while a skeleton shows (#7604).
  useHoldContent();
  return (
    <div
      role="status"
      aria-label={label}
      aria-busy="true"
      className={className}
    >
      {children}
    </div>
  );
}

/** A name card that is loading: its face, its name, its line and its status. */
export function SkeletonNameCard() {
  return (
    <div aria-hidden="true" className={uiClass("nameCard")}>
      <SkeletonFace size="card" />
      <div className={uiClass("about")}>
        <SkeletonWords size="display" width="long" />
        <SkeletonWords width="medium" />
        <SkeletonWords width="short" />
      </div>
    </div>
  );
}

/** One record while it loads (an event, a task): its head over its first section. */
export function SkeletonRecord({ label }: { label: string }) {
  return (
    <Skeleton label={label}>
      <div aria-hidden="true" className={uiClass("record")}>
        <div className={uiClass("recordPart")}>
          <SkeletonWords size="pageName" width="long" />
          <SkeletonWords size="label" width="short" />
          <SkeletonWords />
          <SkeletonWords size="meta" width="short" />
        </div>
        <div className={uiClass("recordPart")}>
          <SkeletonHeading />
          <Group>
            <SkeletonRow />
            <SkeletonRow width="short" />
          </Group>
        </div>
      </div>
    </Skeleton>
  );
}
