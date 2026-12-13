import { createContext, useContext } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import {
  ASK_COPY,
  askSourceBackworkId,
  askSourceChip,
  canOpenAskSource,
  type AskSource,
} from "@repo/validation";
import { askSourceOpening } from "@/lib/ask/source-route";
import { color, font, radius, size, space, text } from "../theme";
import { Symbol } from "../ui/symbol";
import { touchReach } from "../ui/touch";
import { usePointWords } from "@repo/hooks/use-point-words";

/**
 * An answer's sources (R11Answer): the numbered marker after each cited
 * sentence and the chip under the words, each opening its source the one
 * way (`useSourceOpener`). Shared by an answer on the Ask page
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

/** A small squared number after the sentence it backs. */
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
  return (
    <Text
      accessibilityRole={opens ? "link" : undefined}
      accessibilityLabel={`Source ${number}: ${name}`}
      onPress={opens ? open : undefined}
      suppressHighlighting
      style={styles.marker}
    >
      {/* No-break spaces: the marker wraps whole, with the sentence it ends. */}
      {`\u00A0${number}\u00A0`}
    </Text>
  );
}

/**
 * One source as a chip (R11Answer): the number its markers carry, its name
 * and when it is from. What kind of source it is goes in its accessible
 * name, so a long thread stays short. A file is dimmed in place while its
 * link is fetched: no spinner (P4.2).
 */
export function SourceChip({
  number,
  source,
}: {
  number: number;
  source: AskSource;
}) {
  const { opens, pending, open } = useSourceOpener(source);
  const pointWords = usePointWords();
  const { name: words, when, meta } = askSourceChip(source, pointWords);
  const backwork = askSourceBackworkId(source) !== null;
  const label = [`Source ${number}: ${words}`, meta].filter(Boolean).join(", ");
  const face = (
    <>
      <Text style={styles.chipNumber}>{number}</Text>
      <Text style={styles.chipName} numberOfLines={1}>
        {words}
      </Text>
      {when ? <Text style={styles.chipWhen}>{when}</Text> : null}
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
      <View accessible accessibilityLabel={label} style={styles.chip}>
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
      style={({ pressed }) => [styles.chip, pressed && styles.chipPressed]}
    >
      {face}
    </Pressable>
  );
}

/** An answer's sources under its words, one chip each, as one list. */
export function SourceChips({ sources }: { sources: readonly AskSource[] }) {
  if (sources.length === 0) return null;
  return (
    <View
      accessibilityRole="list"
      accessibilityLabel={ASK_COPY.sources}
      style={styles.chips}
    >
      {sources.map((source, index) => (
        <SourceChip key={source.id} number={index + 1} source={source} />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  marker: {
    ...text("small", "semibold"),
    color: color.textMuted,
    backgroundColor: color.fillActive,
  },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: space[1.5] },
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
