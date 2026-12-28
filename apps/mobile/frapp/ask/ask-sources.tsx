import { createContext, useContext, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import {
  ASK_COPY,
  askSourceBackworkId,
  type AskAnswer,
  askSourceChip,
  askSourceSaid,
  canOpenAskSource,
  type AskSource,
  ASK_SOURCE_OPEN_FAILED,
} from "@repo/validation";
import { askSourceOpening } from "@/lib/ask/source-route";
import { color, opacity, radius, size, space, text } from "@repo/theme/phone";
import { Source } from "@repo/ui/phone/turn";
import { Symbol } from "@repo/ui/phone/symbol";
import { touchReach } from "@repo/ui/phone/touch";
import { askSourceSymbol } from "@repo/hooks/ask-symbols";
import { usePointWords } from "@repo/hooks/use-point-words";
import { errorToast } from "@repo/ui/phone/toast";

/**
 * An answer's sources: the numbered marker at the end of each cited item, and
 * the sources folded into a count under the words (Paul, 2026-12-15), each
 * opening its source the one way (`useSourceOpener`). Shared by an answer on
 * the Ask page (`./ask-answer`) and an answer posted to a channel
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
 * How one source opens, the one rule its marker and its row both follow:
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
 * One source in the list: what kind it is by its sign, its name and the part
 * of it, and its day. The number its markers carry is in its accessible name.
 * A file is dimmed in place while its link is fetched: no spinner.
 */
function SourceRow({
  number,
  source,
  said,
}: {
  number: number;
  source: AskSource;
  said: string | null;
}) {
  const { opens, pending, open } = useSourceOpener(source);
  const { name, part, when, meta } = askSourceChip(source, usePointWords());
  const backwork = askSourceBackworkId(source) !== null;
  const label = [`Source ${number}: ${name}`, said, meta]
    .filter(Boolean)
    .join(", ");
  const face = (
    <Source
      icon={
        <Symbol
          name={backwork ? "download" : askSourceSymbol(source)}
          tint={color.textMuted}
        />
      }
      name={name}
      kind={part ?? said}
      day={when}
    />
  );
  if (!opens) {
    return (
      <View accessible accessibilityLabel={label}>
        {face}
      </View>
    );
  }
  return (
    <Pressable
      accessibilityRole={backwork ? "button" : "link"}
      accessibilityLabel={backwork ? `${label}. Download` : label}
      accessibilityState={{ busy: pending }}
      onPress={open}
      style={({ pressed }) => (pressed || pending ? styles.pressed : null)}
    >
      {face}
    </Pressable>
  );
}

/**
 * The button an answer's sources fold into (Paul, 2026-12-15), at the end of
 * the row under the answer, as ChatGPT's "Sources" and Perplexity's "10
 * sources" sit. It opens the list in place (`AskSourceList`). Web's
 * `AskSourcesButton` mirrored.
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
      hitSlop={PILL_REACH}
      onPress={onToggle}
      style={({ pressed }) => [
        styles.pill,
        (open || pressed) && styles.pillPressed,
      ]}
    >
      <Text style={styles.count}>{count}</Text>
    </Pressable>
  );
}

/** The folded sources, open. */
export function AskSourceList({
  sources,
  citations = [],
}: Partial<Pick<AskAnswer, "citations">> & {
  sources: readonly AskSource[];
}) {
  return (
    <View
      accessibilityRole="list"
      accessibilityLabel={ASK_COPY.sources}
      style={styles.list}
    >
      {sources.map((source, index) => (
        <SourceRow
          key={source.id}
          number={index + 1}
          source={source}
          said={askSourceSaid(source, index, citations)}
        />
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

const PILL_REACH = touchReach(size.controlSmall);

const styles = StyleSheet.create({
  marker: {
    ...text("small", "semibold"),
    color: color.houseGold,
    backgroundColor: color.houseGoldWash,
  },
  list: { alignItems: "stretch", gap: space[2] },
  fold: { alignItems: "flex-start", gap: space[2] },
  pressed: { opacity: opacity.pressed },
  pill: {
    height: size.controlSmall,
    justifyContent: "center",
    paddingHorizontal: space[3],
    borderRadius: radius.button,
    backgroundColor: color.fillControl,
  },
  pillPressed: { backgroundColor: color.fillControlPressed },
  count: { ...text("body", "medium"), color: color.text },
});

/** Says that a source didn't open (`useAskSourceOpener`'s `failed`). */
export function sayCantOpenSource(): void {
  errorToast({ line: ASK_SOURCE_OPEN_FAILED });
}
