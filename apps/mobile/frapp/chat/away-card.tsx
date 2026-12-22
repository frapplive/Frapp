import { type ReactNode, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { useIsFocused } from "expo-router";
import {
  shownAwayLines,
  useActiveChapterId,
  useAwayCard,
  useAwayStretch,
  useViewerUserId,
  type AwayCardShows,
  type AwayLine,
  type AwayRow,
  type AwayStretch,
  type AwayStretchHold,
} from "@repo/hooks";
import {
  ASK_COPY,
  AWAY_CARD_WORDS,
  CHANNELS_HOME_WORDS,
  type AwaySummaryPointKind,
} from "@repo/validation";
import { awayHost } from "@/lib/chat/away-host";
import { useRolePreview } from "@/lib/role-preview-store";
import { useIsCouncil } from "@/lib/tenant-kind";
import { useLatestTrack } from "@/lib/use-latest-track";
import { ReportAnswerSheet } from "../ask/report-answer-sheet";
import { channelPath, threadPath } from "../shell/places";
import { color, radius, size, space, text } from "../theme";
import { IconButton } from "../ui/button";
import { emojiText } from "../ui/emoji";
import { LongPress } from "../ui/menu";
import { pressTag } from "../ui/press-name";
import { Row } from "../ui/row";
import { SkeletonLine } from "../ui/states";
import { Symbol, type SymbolName } from "../ui/symbol";
import { UnreadCount } from "../ui/unread-marks";

const ROW_SYMBOL: Record<AwayRow["kind"], SymbolName> = {
  mention: "mention",
  announcement: "announcement",
  busy: "channel",
};

const LINE_SYMBOL: Record<AwaySummaryPointKind, SymbolName> = {
  for_you: "mention",
  decision: "done",
  date: "event",
  topic: "chat",
};

/** A line of words, and a whole row at its fullest: two of them, and whose. */
const LINE = text("body").lineHeight ?? 0;
const LOADING_LINE = 2 * LINE + (text("meta").lineHeight ?? 0) + 2 * space[1.5];

/** A summary being reported: its id, and the text the report may carry. */
type Reporting = { summaryId: string; receipt: string | null };

/**
 * "While you were away" at the top of chat home (#5464, #8298;
 * `useAwayCard`, one rule with web): after hours away, a few lines on what
 * mattered, each opening its message, or the last message of up to three
 * channels where there is no summary. It leaves once those are read, or on
 * its x.
 */
export function AwayCard({
  onOpenPath,
}: {
  onOpenPath: (path: string) => void;
}) {
  const hold = useAwayStretch({
    viewerId: useViewerUserId(),
    chapterId: useActiveChapterId(),
    watching: useIsFocused(),
    host: awayHost,
  });
  // Held over the card, which may be read away under an open report.
  const [reporting, setReporting] = useState<
    (Reporting & { onReported: () => void }) | null
  >(null);
  return (
    <>
      {hold.stretch ? (
        <StretchCard
          key={hold.stretch.at}
          stretch={hold.stretch}
          hold={hold}
          onOpenPath={onOpenPath}
          onReport={(summary, onReported) =>
            setReporting({ ...summary, onReported })
          }
        />
      ) : null}
      {reporting ? (
        <ReportAnswerSheet
          subject="chat_summary"
          askId={reporting.summaryId}
          receipt={reporting.receipt}
          onClose={() => setReporting(null)}
          onReported={reporting.onReported}
        />
      ) : null}
    </>
  );
}

function StretchCard({
  stretch,
  hold,
  onOpenPath,
  onReport,
}: {
  stretch: AwayStretch;
  hold: AwayStretchHold;
  onOpenPath: (path: string) => void;
  onReport: (summary: Reporting, onReported: () => void) => void;
}) {
  const card = useAwayCard({
    stretch,
    hold,
    ai: { council: useIsCouncil(), off: useRolePreview() !== null },
    send: useLatestTrack(),
  });
  if (!card) return null;
  const { shows } = card;
  return (
    <View style={styles.card}>
      <View style={styles.head}>
        <View style={styles.words}>
          <Text style={styles.title}>{AWAY_CARD_WORDS.title}</Text>
          <Text style={styles.quiet}>{card.since}</Text>
        </View>
        <IconButton
          size="base"
          symbol="close"
          label={AWAY_CARD_WORDS.close}
          onPress={card.close}
        />
      </View>
      {shows.kind === "loading" ? (
        <Loading />
      ) : shows.kind === "lines" ? (
        <Lines
          shows={shows}
          onOpen={(line) => {
            card.opened(line);
            onOpenPath(
              line.threadRootId
                ? threadPath(line.channelId, line.threadRootId)
                : channelPath(line.channelId, line.messageId),
            );
          }}
          onReport={(summary) => onReport(summary, card.reported)}
        />
      ) : (
        shows.rows.map((row) => (
          <Row
            key={row.channelId}
            size="compact"
            track="While you were away channel"
            lead={
              <View style={styles.tile}>
                <Symbol
                  name={ROW_SYMBOL[row.kind]}
                  size="small"
                  tint={row.kind === "mention" ? color.bad : color.textMuted}
                />
              </View>
            }
            title={row.name}
            meta={row.preview ?? undefined}
            emphasis="unread"
            trailing={
              row.mentions > 0 ? (
                <UnreadCount count={row.mentions} />
              ) : undefined
            }
            onOpen={() => onOpenPath(channelPath(row.channelId))}
          />
        ))
      )}
    </View>
  );
}

/** The summary's lines, three until Show more, and whose words they are. */
function Lines({
  shows,
  onOpen,
  onReport,
}: {
  shows: Extract<AwayCardShows, { kind: "lines" }>;
  onOpen: (line: AwayLine) => void;
  onReport: (summary: Reporting) => void;
}) {
  const [all, setAll] = useState(false);
  const { lines, more } = shownAwayLines(shows.lines, all);
  const { report } = shows;
  const word = all
    ? CHANNELS_HOME_WORDS.showLess
    : CHANNELS_HOME_WORDS.showMore(more);
  return (
    <>
      {lines.map((line) => (
        <LongPress
          key={line.key}
          track="While you were away line"
          label={`${line.text}, ${line.from}`}
          onPress={() => onOpen(line)}
          entries={[
            {
              label: CHANNELS_HOME_WORDS.openMessage,
              icon: "goTo",
              onSelect: () => onOpen(line),
            },
            ...(report
              ? [
                  {
                    label: AWAY_CARD_WORDS.report,
                    icon: "report" as const,
                    onSelect: () => onReport(report),
                  },
                ]
              : []),
          ]}
          style={styles.line}
        >
          <View style={styles.lineSymbol}>
            <Symbol
              name={LINE_SYMBOL[line.kind]}
              size="small"
              tint={line.kind === "for_you" ? color.bad : color.textMuted}
            />
          </View>
          <View style={styles.words}>
            <Text style={styles.lineText}>{emojiText(line.text, "body")}</Text>
            <Text style={styles.quiet}>{line.from}</Text>
          </View>
        </LongPress>
      ))}
      <Foot>
        {more > 0 ? (
          <Pressable
            {...pressTag(
              all
                ? "While you were away show less"
                : "While you were away show more",
            )}
            accessibilityRole="button"
            accessibilityLabel={word}
            accessibilityState={{ expanded: all }}
            onPress={() => setAll(!all)}
            style={styles.more}
          >
            <View style={styles.lineSymbol}>
              <Symbol
                name={all ? "collapse" : "expand"}
                size="small"
                tint={color.textMuted}
              />
            </View>
            <Text style={styles.moreWord}>{word}</Text>
          </Pressable>
        ) : null}
      </Foot>
    </>
  );
}

/**
 * The card at the size its lines will take, so nothing under it moves when
 * they land. Not the kit's `Skeleton`: that holds the screen as not ready,
 * and the channels are there to use the whole time.
 */
function Loading() {
  return (
    <View
      accessible
      accessibilityRole="progressbar"
      accessibilityLabel={AWAY_CARD_WORDS.loading}
      accessibilityState={{ busy: true }}
    >
      <View
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
      >
        {[0, 1, 2].map((index) => (
          <View key={index} style={[styles.line, styles.lineLoading]}>
            <View style={styles.lineSymbol}>
              <View style={styles.symbolLoading} />
            </View>
            <View style={[styles.words, styles.barsLoading]}>
              <SkeletonLine width="full" />
              <SkeletonLine width="medium" size="meta" />
            </View>
          </View>
        ))}
        <Foot>
          <View style={styles.more} />
        </Foot>
      </View>
    </View>
  );
}

/** Whose words the lines are, after what shows more of them. */
function Foot({ children }: { children: ReactNode }) {
  return (
    <View style={styles.foot}>
      {children}
      <Text style={styles.mark}>{ASK_COPY.name}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    marginHorizontal: size.screenInset,
    marginBottom: space[1],
    paddingBottom: space[1],
    borderRadius: radius.group,
    borderWidth: 1,
    borderColor: color.line,
    backgroundColor: color.raised,
    overflow: "hidden",
  },
  head: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: space[2],
    paddingTop: space[2],
    paddingLeft: size.controlInset,
    paddingRight: space[1],
  },
  words: { flex: 1 },
  title: { ...text("body", "bold"), color: color.text },
  quiet: { ...text("meta"), color: color.textMuted },
  tile: {
    width: size.face,
    height: size.face,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: radius.tile,
    backgroundColor: color.fillHover,
  },
  line: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: space[3],
    paddingHorizontal: size.controlInset,
    paddingVertical: space[1.5],
  },
  // As tall as the first line of words, so the symbol sits on it.
  lineSymbol: {
    height: LINE,
    width: size.iconSmall,
    alignItems: "center",
    justifyContent: "center",
  },
  lineText: { ...text("body", "medium"), color: color.text },
  // Two lines of words over the line that says where they came from.
  lineLoading: {
    height: LOADING_LINE,
  },
  symbolLoading: {
    width: size.iconSmall,
    height: size.iconSmall,
    borderRadius: radius.bar,
    backgroundColor: color.fillActive,
  },
  barsLoading: { gap: space[2.5], paddingTop: space[1.5] },
  foot: {
    flexDirection: "row",
    alignItems: "center",
    gap: space[3],
    minHeight: space[7],
    paddingHorizontal: size.controlInset,
  },
  more: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    gap: space[3],
    minHeight: size.control,
  },
  moreWord: { ...text("label"), color: color.textMuted, flex: 1 },
  mark: { ...text("small"), color: color.textFaint },
});
