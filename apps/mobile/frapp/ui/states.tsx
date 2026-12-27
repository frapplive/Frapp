import type { ReactNode } from "react";
import { useHoldContent } from "./content-ready";
import { StyleSheet, Text, View } from "react-native";
import { useErrorCardRecord } from "@repo/hooks/error-card-record";
import { canTryAgain, errorCopy } from "@repo/hooks/error-copy";
import { ERROR_CARD_WORDS } from "@repo/validation";
import { color, radius, size, space, text } from "@repo/theme/phone";
import { Button } from "@repo/ui/phone/button";
import { useOwnInset } from "@repo/ui/phone/edge";
import { Symbol } from "@repo/ui/phone/symbol";

/**
 * The empty line: one muted line where the rows would be, and at most one
 * quiet action after it. For what is gone, off, offline or not this person's,
 * a picker with nothing to pick, and one quiet section among others. A screen
 * or a list with nothing in it yet is an `EmptyPlace`. Never a card, never a
 * paragraph. Inside a `Group` it reads as the group's only row.
 *
 * `waiting`: whether there is nothing isn't known yet, so a bar stands in the
 * line's own height instead of the words.
 */
export function EmptyLine({
  line,
  action,
  waiting = false,
}: {
  /** The screen's line, or `nothingMatchesLine(query)` for a search miss. */
  line: string;
  /** The first action, as a `LinkButton`: "Give a task". */
  action?: ReactNode;
  waiting?: boolean;
}) {
  const edge = { paddingHorizontal: useOwnInset(size.controlInset) };
  if (waiting) {
    return (
      <View style={[styles.empty, edge]}>
        <SkeletonLine />
        {/* The words' own height, so they land without moving anything. */}
        <Text style={styles.emptyLine}>{"\u00a0"}</Text>
      </View>
    );
  }
  return (
    <View style={[styles.empty, edge]}>
      <Text style={styles.emptyLine}>{line}</Text>
      {action}
    </View>
  );
}

/**
 * The error card: the one place a card survives. It says in
 * plain words what happened and what to do, with one quiet button to try
 * again; never a status code or a server's message. A part of a page
 * that failed to load draws this where it would have been, so it never
 * reads as empty or zero.
 *
 * Hand it the failure (`error`) and it reads its line from the words both
 * apps share (`errorCopy`: no connection, signed out, your role can't, it
 * may have been deleted), and offers Try again only where trying again can
 * work (`canTryAgain`): a refusal is never offered a retry it would refuse
 * again. A screen that knows better passes its own `body`. The same props
 * and the same rule as web's.
 */
export function ErrorCard({
  title = ERROR_CARD_WORDS.title,
  error,
  body,
  onRetry,
  retryLabel = ERROR_CARD_WORDS.retry,
  retrying = false,
}: {
  /** What failed, in the screen's words: "The directory didn't load". */
  title?: string;
  /** The failure itself, as the query or the mutation reports it. */
  error?: unknown;
  /** The screen's own line, in place of the failure's shared words. */
  body?: string | null;
  onRetry?: () => void;
  retryLabel?: string;
  /** The retry is in flight: the button dims in place. */
  retrying?: boolean;
}) {
  useErrorCardRecord(error);
  const line = body ?? (error === undefined ? null : errorCopy(error));
  const retry = onRetry && (error === undefined || canTryAgain(error));
  const inset = useOwnInset(size.screenInset);
  return (
    <View
      style={[styles.error, { marginHorizontal: inset }]}
      accessibilityRole="alert"
    >
      <Symbol name="problem" tint={color.bad} />
      <View style={styles.errorWords}>
        <Text style={styles.errorTitle}>{title}</Text>
        {line ? <Text style={styles.errorBody}>{line}</Text> : null}
      </View>
      {retry ? (
        <Button
          size="small"
          label={retryLabel}
          track="Retry"
          pending={retrying}
          onPress={onRetry}
        />
      ) : null}
    </View>
  );
}

type SkeletonWidth = "short" | "medium" | "long" | "full";

/** One bar where a line of text will be. */
export function SkeletonLine({
  width = "medium",
  size: line = "title",
}: {
  width?: SkeletonWidth;
  /** Which line it stands for: a row's title or its meta line. */
  size?: "title" | "meta";
}) {
  return (
    <View
      style={[
        styles.bar,
        line === "meta" && styles.barMeta,
        { width: WIDTH[width] },
      ]}
    />
  );
}

/** A face that is loading: a name card's, or one in a row of people. */
export function SkeletonFace({ size: step }: { size: "card" | "strip" }) {
  return <View style={[styles.lead, FACE[step]]} />;
}

/** One bar in the middle of a line of words, holding that line's height. */
export function SkeletonWords({
  size: line,
  width,
}: {
  size: "pageName" | "display" | "title" | "body" | "label" | "meta";
  width?: SkeletonWidth;
}) {
  return (
    <View style={[styles.words, { height: text(line).lineHeight }]}>
      <SkeletonLine width={width} size={line === "meta" ? "meta" : "title"} />
    </View>
  );
}

/** The head of one record that is loading (an event's, a task's): its name large, what it is, when, and a quiet line. */
export function SkeletonHead() {
  return (
    <View style={styles.head}>
      <SkeletonWords size="pageName" width="long" />
      <SkeletonWords size="label" width="short" />
      <SkeletonWords size="body" />
      <SkeletonWords size="meta" width="short" />
    </View>
  );
}

/** A row that is loading: its lead's shape, its title and its meta line. */
export function SkeletonRow({
  lead = "person",
  size: step = "large",
  meta = step === "large",
  width = "medium",
}: {
  /** `member` is a Directory row's bigger face, and `circle` a task's row. */
  lead?: "person" | "member" | "thing" | "circle" | "none";
  /** The size of the `Row` it becomes. */
  size?: "large" | "base" | "compact";
  /** Whether that row has a line under its title. */
  meta?: boolean;
  width?: SkeletonWidth;
}) {
  return (
    <View
      style={[
        styles.row,
        step === "base" && styles.rowBase,
        step === "compact" && styles.rowCompact,
      ]}
    >
      {lead === "none" ? null : (
        <View
          style={
            lead === "circle"
              ? styles.leadCircle
              : [
                  styles.lead,
                  lead === "thing" && styles.leadThing,
                  lead === "member" && styles.leadMember,
                ]
          }
        />
      )}
      <View style={styles.rowWords}>
        <SkeletonLine width={width} />
        {meta ? <SkeletonLine width="short" size="meta" /> : null}
      </View>
    </View>
  );
}

/** An event's ticket that is loading, the bigger next one, or the small one atop Chat. */
export function SkeletonTicket({
  next = false,
  small = false,
}: {
  next?: boolean;
  small?: boolean;
}) {
  const inset = useOwnInset(size.screenInset);
  return (
    <View
      style={[
        styles.ticket,
        next && styles.ticketNext,
        small && styles.ticketSmall,
        { marginHorizontal: inset },
      ]}
    />
  );
}

/** Tasks' cards that are loading, one under another. */
export function SkeletonTasks({ count = 2 }: { count?: number }) {
  return (
    <View style={styles.tasks}>
      {Array.from({ length: count }, (_, card) => (
        <View key={card} style={styles.task} />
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
  const lines = over === "page" ? 2 : 1;
  return (
    <View style={styles.classes}>
      {Array.from({ length: lines }, (_, line) => (
        <View key={line} style={styles.classLine}>
          {Array.from({ length: over === "page" ? 2 : 3 }, (_, card) => (
            <View
              key={card}
              style={[styles.class, over === "page" && styles.classWide]}
            />
          ))}
        </View>
      ))}
    </View>
  );
}

/** A heading that is loading: a day's own line, or a `SectionHeader`. */
export function SkeletonHeading({
  over = "day",
}: {
  over?: "day" | "section";
}) {
  const inset = useOwnInset(size.screenInset);
  return (
    <View
      style={[
        styles.heading,
        over === "section" && styles.headingSection,
        { paddingHorizontal: inset },
      ]}
    >
      <SkeletonLine width="short" />
    </View>
  );
}

/** A control that is loading: a search field across the row it is on, or a chip. */
export function SkeletonControl({
  size: step = "large",
}: {
  /**
   * `picker` is a small control (32) as wide as a picker's usual words.
   */
  size?: "large" | "chip" | "picker";
}) {
  return (
    <View
      style={[
        styles.control,
        step === "chip" && styles.controlChip,
        step === "picker" && styles.controlPicker,
      ]}
    />
  );
}

/**
 * Loading, in the shape of what loads: the same group, the same row
 * heights, a bar where each line of text will be. Still, not shimmering: the
 * new look has four motion classes and none of them is a loop. It tells a
 * screen reader once that it is loading, and the bars themselves stay
 * silent.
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

const WIDTH = {
  short: "25%",
  medium: "40%",
  long: "60%",
  full: "100%",
} as const;

const styles = StyleSheet.create({
  empty: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    columnGap: space[2],
    paddingVertical: space[3.5],
  },
  emptyLine: { ...text("label"), color: color.textMuted },
  error: {
    flexDirection: "row",
    alignItems: "center",
    gap: space[3],
    paddingHorizontal: size.controlInset,
    paddingVertical: space[3],
    borderRadius: radius.group,
    borderWidth: 1,
    borderColor: color.line,
    backgroundColor: color.raised,
  },
  errorWords: { flex: 1 },
  errorTitle: { ...text("body", "medium"), color: color.text },
  errorBody: { ...text("meta"), color: color.textMuted },
  bar: {
    height: space[2.5],
    borderRadius: radius.bar,
    backgroundColor: color.fillActive,
  },
  barMeta: { height: space[2] },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: space[3],
    minHeight: size.rowLarge,
    paddingHorizontal: size.controlInset,
    // As `Row`'s, so a face makes both the same height.
    paddingVertical: space[1.5],
  },
  rowBase: { minHeight: size.row },
  rowCompact: { minHeight: size.rowCompact },
  lead: {
    width: size.faceMedium,
    height: size.faceMedium,
    borderRadius: radius.full,
    backgroundColor: color.fillActive,
  },
  faceCard: { width: size.faceCard, height: size.faceCard },
  words: { alignSelf: "stretch", justifyContent: "center" },
  head: { gap: space[1], paddingHorizontal: size.screenInset },
  leadThing: { borderRadius: radius.tile },
  leadMember: { width: size.faceLarge, height: size.faceLarge },
  ticket: {
    height: size.ticket,
    borderRadius: radius.control,
    backgroundColor: color.fillHover,
  },
  faceStrip: { width: size.faceStrip, height: size.faceStrip },
  tasks: { gap: space[2.5], paddingHorizontal: size.screenInset },
  task: {
    height: size.taskCard,
    borderRadius: radius.group,
    backgroundColor: color.fillHover,
  },
  classes: {
    gap: space[3],
    paddingHorizontal: size.screenInset,
    overflow: "hidden",
  },
  classLine: { flexDirection: "row", gap: space[2.5] },
  class: {
    width: size.classCardWide,
    height: size.classCard,
    borderRadius: radius.group,
    backgroundColor: color.fillHover,
  },
  classWide: { width: undefined, flex: 1 },
  ticketNext: { height: size.ticketNext },
  ticketSmall: { height: size.ticketSmall },
  leadCircle: {
    width: size.icon,
    height: size.icon,
    borderWidth: 2,
    borderColor: color.fillActive,
    borderRadius: radius.full,
  },
  rowWords: { flex: 1, gap: space[2] },
  control: {
    height: size.controlLarge,
    borderRadius: radius.button,
    backgroundColor: color.fillHover,
  },
  controlChip: { width: size.timeColumn, height: size.chip },
  /** A small picker with its usual words in it. */
  controlPicker: { width: size.answerColumn, height: size.controlSmall },
  /** A picker or button standing alone, with its usual words in it. */
  heading: { height: text("label").lineHeight, justifyContent: "center" },
  headingSection: { height: size.controlSmall },
});

const FACE = {
  card: styles.faceCard,
  strip: styles.faceStrip,
} as const;
