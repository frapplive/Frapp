import { createContext, useContext, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import {
  ASK_COPY,
  ASK_SOURCE_NUMBERS_SHOWN,
  askSourceBackworkId,
  askSourceChip,
  canOpenAskSource,
  type AskSource,
  ASK_SOURCE_OPEN_FAILED,
} from "@repo/validation";
import { askSourceOpening } from "@/lib/ask/source-route";
import { color, font, radius, size, space, text } from "@repo/theme/phone";
import { Symbol } from "../ui/symbol";
import { touchReach } from "../ui/touch";
import { usePointWords } from "@repo/hooks/use-point-words";
import { errorToast } from "../ui/toast";

/**
 * An answer's sources (R11Answer): the numbered marker at the end of each
 * cited item and the sources folded into a count under the words (Paul,
 * 2026-12-15), each opening its source the one way (`useSourceOpener`). Shared by an answer on the Ask page
 * (`./ask-answer`) and an answer posted to a channel
 * (`../chat/ask-answer-card`), as web's `ask-sources.tsx` is.
 */

/**
 * How the answers under it open what they point at, given once by whoever
 * draws them (the Ask page, a posted answer's card): a source
 * (`useAskSourceOpener`), and a channel the answer names.
 */
export interface AskOpeners {
  /** Opens a source of the answer `owner` (a turn's or a message's id). */
  openSource: (owner: string, source: AskSource) => void;
  /** `<owner>:<source id>` while a file's link is fetched. */
  openingKey: string | null;
  /** Left out where an answer names no channel (a posted answer). */
  openChannel?: (channelId: string) => void;
}

const OpenersContext = createContext<AskOpeners | null>(null);

/** Gives the answers under it their openers. */
export const AskOpenersProvider = OpenersContext.Provider;

/** Whose answer is being drawn (a turn's id, a message's id). */
const OwnerContext = createContext<string>("");

/** Names the answer the sources under it belong to. */
export const AskSourceOwner = OwnerContext.Provider;

/** Called when a source under this answer is opened, to count it. */
const SourceOpened = createContext<(() => void) | null>(null);

/** Counts each source opened under it (`source_opened`). */
export const AskSourceOpened = SourceOpened.Provider;

/** Counts one source opened, for a control that opens it another way. */
export function useAskSourceOpened(): (() => void) | null {
  return useContext(SourceOpened);
}

/** The openers the answers under it were given, if any. */
export function useAskOpeners(): AskOpeners | null {
  return useContext(OpenersContext);
}

/**
 * How one source opens, the one rule its marker and its chip both follow:
 * whether it opens at all (`canOpenAskSource`), whether its file's link is
 * being fetched, and the press, which counts `source_opened`. A file pressed
 * while another file's link is still out isn't counted: one browser opens
 * at a time, so that press opens nothing. A screen still opens then, and is
 * counted.
 */
function useSourceOpener(source: AskSource | undefined): {
  opens: boolean;
  pending: boolean;
  open: () => void;
} {
  const openers = useContext(OpenersContext);
  const owner = useContext(OwnerContext);
  const opened = useContext(SourceOpened);
  const opens = !!source && !!openers && canOpenAskSource(source);
  const pending = !!source && openers?.openingKey === `${owner}:${source.id}`;
  return {
    opens,
    pending,
    open: () => {
      if (!source || !openers || !opens) return;
      const file = askSourceOpening(source)?.kind !== "route";
      if (!(file && openers.openingKey)) opened?.();
      openers.openSource(owner, source);
    },
  };
}

/**
 * A small squared number at the end of the item it backs, one per source
 * (`remarkAskMarkersAtEnd`). Drawn inside the answer's `Text`.
 */
export function CitationMarker({
  number,
  source,
}: {
  number: number;
  source: AskSource | undefined;
}) {
  const { opens, open } = useSourceOpener(source);
  if (!source) return null;
  const { name } = askSourceChip(source);
  // No-break spaces, one before the marker and one each side of its number:
  // it wraps whole, with the word it follows, and two markers stay apart.
  return (
    <>
      {"\u00A0"}
      <Text
        accessibilityRole={opens ? "link" : undefined}
        accessibilityLabel={`Source ${number}: ${name}`}
        onPress={opens ? open : undefined}
        suppressHighlighting
        style={styles.marker}
      >
        {`\u00A0${number}\u00A0`}
      </Text>
    </>
  );
}

/**
 * One source as a chip (R11Answer): the number its markers carry, its name
 * and when it is from. What kind of source it is goes in its accessible
 * name, so a long thread stays short. A file is dimmed in place while its
 * link is fetched: no spinner.
 */
function SourceChip({
  number,
  source,
  row = false,
}: {
  number: number;
  source: AskSource;
  /**
   * Drawn as a row of the folded list (`AskSourceList`): no edge, and the
   * name keeps its words, its date moving under it when the line is short.
   */
  row?: boolean;
}) {
  const { opens, pending, open } = useSourceOpener(source);
  const pointWords = usePointWords();
  const { name: words, when, meta } = askSourceChip(source, pointWords);
  const backwork = askSourceBackworkId(source) !== null;
  const label = [`Source ${number}: ${words}`, meta].filter(Boolean).join(", ");
  const face = (
    <>
      <Text style={styles.chipNumber}>{number}</Text>
      {row ? (
        <View style={styles.rowWords}>
          <Text style={styles.chipName}>{words}</Text>
          {when ? <Text style={styles.chipWhen}>{when}</Text> : null}
        </View>
      ) : (
        <>
          <Text style={styles.chipName} numberOfLines={1}>
            {words}
          </Text>
          {when ? <Text style={styles.chipWhen}>{when}</Text> : null}
        </>
      )}
      {backwork ? (
        <Symbol
          name="download"
          size="small"
          tint={pending ? color.textOff : color.textMuted}
        />
      ) : null}
    </>
  );
  if (!opens) {
    return (
      <View
        accessible
        accessibilityLabel={label}
        style={row ? styles.row : styles.chip}
      >
        {face}
      </View>
    );
  }
  return (
    <Pressable
      accessibilityRole={backwork ? "button" : "link"}
      accessibilityLabel={backwork ? `${label}. Download` : label}
      accessibilityState={{ busy: pending }}
      hitSlop={touchReach(size.chip)}
      onPress={open}
      style={({ pressed }) => [
        row ? styles.row : styles.chip,
        pressed && styles.chipPressed,
      ]}
    >
      {face}
    </Pressable>
  );
}

/**
 * The button an answer's sources fold into (Paul, 2026-12-15), at the end
 * of the row under the answer, as ChatGPT's "Sources" and Perplexity's
 * "10 sources" sit: the first few numbers, then the count. It opens the
 * list in place (`AskSourceList`). Web's `AskSourcesButton` mirrored.
 */
export function AskSourcesButton({
  sources,
  open,
  onToggle,
}: {
  sources: readonly AskSource[];
  open: boolean;
  onToggle: () => void;
}) {
  const count = ASK_COPY.sources_count(sources.length);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={count}
      accessibilityState={{ expanded: open }}
      onPress={onToggle}
      style={({ pressed }) => [
        styles.pill,
        (open || pressed) && styles.pillPressed,
      ]}
    >
      <View style={styles.numbers}>
        {sources.slice(0, ASK_SOURCE_NUMBERS_SHOWN).map((source, index) => (
          <Text key={source.id} style={styles.chipNumber}>
            {index + 1}
          </Text>
        ))}
      </View>
      <Text style={styles.count}>{count}</Text>
    </Pressable>
  );
}

/** The folded sources, open: one chip each, its number, name and date. */
export function AskSourceList({ sources }: { sources: readonly AskSource[] }) {
  return (
    <View
      accessibilityRole="list"
      accessibilityLabel={ASK_COPY.sources}
      style={styles.list}
    >
      {sources.map((source, index) => (
        <SourceChip key={source.id} number={index + 1} source={source} row />
      ))}
    </View>
  );
}

/**
 * The button and its list together, for an answer drawn without the row of
 * actions (one posted to a channel).
 */
export function AskSourcesFold({ sources }: { sources: readonly AskSource[] }) {
  const [open, setOpen] = useState(false);
  if (sources.length === 0) return null;
  return (
    <View style={styles.fold}>
      <AskSourcesButton
        sources={sources}
        open={open}
        onToggle={() => setOpen((was) => !was)}
      />
      {open ? <AskSourceList sources={sources} /> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  marker: {
    ...text("small", "semibold"),
    color: color.textMuted,
    backgroundColor: color.fillActive,
  },
  list: { alignItems: "stretch", gap: space[1] },
  row: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: space[2],
    paddingVertical: space[1],
    paddingRight: space[1.5],
    borderRadius: radius.mark,
  },
  rowWords: {
    flexDirection: "row",
    flexWrap: "wrap",
    flexShrink: 1,
    columnGap: space[1.5],
  },
  fold: { alignItems: "flex-start", gap: space[2] },
  /**
   * The folded sources button is a button (#8315): a quiet button's height,
   * fill and roundness, so it sits level with the answer's other actions.
   */
  pill: {
    flexDirection: "row",
    alignItems: "center",
    gap: space[1.5],
    height: size.controlLarge,
    paddingHorizontal: space[3.5],
    borderRadius: radius.button,
    backgroundColor: color.fillControl,
  },
  pillPressed: { backgroundColor: color.fillControlPressed },
  numbers: { flexDirection: "row", gap: space[0.5] },
  count: { ...text("meta"), color: color.text },
  chip: {
    flexDirection: "row",
    alignItems: "center",
    gap: space[1.5],
    maxWidth: "100%",
    height: size.chip,
    paddingLeft: space[1.5],
    paddingRight: space[2.5],
    borderRadius: radius.chip,
    borderWidth: 1,
    borderColor: color.lineStrong,
  },
  chipPressed: { backgroundColor: color.fillActive },
  chipNumber: {
    ...text("small", "semibold"),
    color: color.textMuted,
    backgroundColor: color.fillActive,
    borderRadius: radius.bar,
    paddingHorizontal: space[1],
    fontVariant: ["tabular-nums"],
    overflow: "hidden",
  },
  chipName: {
    flexShrink: 1,
    ...text("meta"),
    fontFamily: font.semibold,
    color: color.text,
  },
  chipWhen: { ...text("meta"), color: color.textMuted },
});

/** Says that a source didn't open (`useAskSourceOpener`'s `failed`). */
export function sayCantOpenSource(): void {
  errorToast({ line: ASK_SOURCE_OPEN_FAILED });
}
