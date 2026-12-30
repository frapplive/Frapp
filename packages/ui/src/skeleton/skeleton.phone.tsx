import { size as sizes, space } from "@repo/theme/phone";
import type { ReactNode } from "react";
import { StyleSheet, View } from "react-native";
import { useOwnInset } from "../edge/edge.phone";
import { Group } from "../group/group.phone";
import { useHoldContent } from "../hold-content/hold-content.phone";
import { phoneLook } from "../look/phone";
import { skeletonLook } from "./skeleton.look";
import {
  BAR_OF,
  type SkeletonControlProps,
  type SkeletonFaceProps,
  type SkeletonHeadingProps,
  type SkeletonLineProps,
  type SkeletonRowProps,
  type SkeletonTicketProps,
  type SkeletonWordsProps,
  ticketKind,
} from "./skeleton.model";

const ui = phoneLook(skeletonLook);

/** One bar where a line of words will be. */
export function SkeletonLine({
  width = "medium",
  size = "title",
}: SkeletonLineProps) {
  const line = size === "title" ? undefined : size;
  return <View {...ui("line", { width, line })} />;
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
    <View {...ui("words", picks)}>
      <SkeletonLine width={width} size={BAR_OF[size]} />
    </View>
  );
}

/** A face that is loading: a name card's, or one in a row of people. */
export function SkeletonFace({ size = "medium" }: SkeletonFaceProps) {
  const face = size === "medium" ? undefined : size;
  return <View {...ui("face", { face })} />;
}

/** A row that is loading: its lead's shape, its title and its meta line. */
export function SkeletonRow({
  lead = "person",
  size = "large",
  meta = size === "large",
  width = "medium",
}: SkeletonRowProps & {
  /** The size of the `Row` it becomes. */
  size?: "large" | "base" | "compact";
}) {
  const frame = ui("row", { row: size === "large" ? undefined : size });
  const face = lead === "member" ? "large" : undefined;
  const shape = lead === "thing" || lead === "file" ? lead : undefined;
  return (
    <View {...frame} style={[frame.style, styles.row]}>
      {lead === "none" ? null : (
        <View
          {...(lead === "circle" ? ui("ring") : ui("face", { face, shape }))}
        />
      )}
      <View {...ui("about")}>
        <SkeletonWords width={width} />
        {meta ? <SkeletonWords width="short" size="meta" /> : null}
      </View>
    </View>
  );
}

/** An event's ticket that is loading, the bigger next one, or the small one atop Chat. */
export function SkeletonTicket({ height, ...kind }: SkeletonTicketProps) {
  const marginHorizontal = useOwnInset(sizes.screenInset);
  const ticket = ui("ticket", { ticket: ticketKind(kind) });
  return (
    <View
      {...ticket}
      style={[ticket.style, { marginHorizontal }, height ? { height } : null]}
    />
  );
}

/** Tasks' cards that are loading, one under another. */
export function SkeletonTasks({ count = 2 }: { count?: number }) {
  const paddingHorizontal = useOwnInset(sizes.screenInset);
  const tasks = ui("tasks");
  return (
    <View {...tasks} style={[tasks.style, { paddingHorizontal }]}>
      {Array.from({ length: count }, (_, card) => (
        <View key={card} {...ui("task")} />
      ))}
    </View>
  );
}

/** Classes' cards that are loading, in a line off the edge or two by two. */
export function SkeletonClassCards({
  over = "strip",
}: {
  over?: "strip" | "page";
}) {
  const paddingHorizontal = useOwnInset(sizes.screenInset);
  const page = over === "page";
  const card = ui("class");
  return (
    <View style={[styles.classes, { paddingHorizontal }]}>
      {Array.from({ length: page ? 2 : 1 }, (_, line) => (
        <View key={line} style={styles.line}>
          {Array.from({ length: page ? 2 : 3 }, (_, at) => (
            <View
              key={at}
              {...card}
              style={[card.style, page ? styles.half : styles.one]}
            />
          ))}
        </View>
      ))}
    </View>
  );
}

/** A heading that is loading: a `SectionHeader`, or a day's own line. */
export function SkeletonHeading({ over = "section" }: SkeletonHeadingProps) {
  const paddingHorizontal = useOwnInset(sizes.screenInset);
  const heading = ui("heading", { over: over === "day" ? over : undefined });
  return (
    <View {...heading} style={[heading.style, { paddingHorizontal }]}>
      <SkeletonLine width="short" />
    </View>
  );
}

/** A control that is loading: a search field across the line it is on, or a chip. */
export function SkeletonControl({
  size = "large",
  width,
}: SkeletonControlProps) {
  const control = size === "large" ? undefined : size;
  return <View {...ui("control", { control, across: width })} />;
}

/**
 * Wraps a loading shape and tells a screen reader once that it is loading,
 * so the bars themselves stay silent.
 */
export function Skeleton({
  label,
  children,
}: {
  /** What is loading: "Loading the directory". */
  label: string;
  children: ReactNode;
}) {
  // A screen's content is not there while a skeleton shows (#7604).
  useHoldContent();
  return (
    <View
      accessible
      accessibilityRole="progressbar"
      accessibilityLabel={label}
      accessibilityState={{ busy: true }}
    >
      <View
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
      >
        {children}
      </View>
    </View>
  );
}

/** A name card that is loading: its face, its name, its line and its status. */
export function SkeletonNameCard() {
  return (
    <View {...ui("nameCard")}>
      <SkeletonFace size="card" />
      <View {...ui("about")}>
        <SkeletonWords size="display" width="long" />
        <SkeletonWords width="medium" />
        <SkeletonWords width="short" />
      </View>
    </View>
  );
}

/** One record while it loads (an event, a task): its head over its first section. */
export function SkeletonRecord({ label }: { label: string }) {
  const paddingHorizontal = useOwnInset(sizes.screenInset);
  const part = ui("recordPart");
  return (
    <Skeleton label={label}>
      <View {...ui("record")}>
        <View {...part} style={[part.style, { paddingHorizontal }]}>
          <SkeletonWords size="pageName" width="long" />
          <SkeletonWords size="label" width="short" />
          <SkeletonWords />
          <SkeletonWords size="meta" width="short" />
        </View>
        <View {...part}>
          <SkeletonHeading />
          <Group>
            <SkeletonRow />
            <SkeletonRow width="short" />
          </Group>
        </View>
      </View>
    </Skeleton>
  );
}

const styles = StyleSheet.create({
  /** As `Row`, until it is drawn here too. */
  row: {
    gap: space[3],
    paddingHorizontal: sizes.controlInset,
    paddingVertical: space[1.5],
  },
  classes: { gap: space[3], overflow: "hidden" },
  line: { flexDirection: "row", gap: space[2.5] },
  one: { width: sizes.classCardWide },
  half: { flex: 1 },
});
