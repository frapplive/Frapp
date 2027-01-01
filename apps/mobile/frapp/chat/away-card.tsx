import { useState } from "react";
import { StyleSheet, View } from "react-native";
import {
  AWAY_LINE_SYMBOL,
  AWAY_ROW_SYMBOL,
  awayMore,
  shownAwayLines,
  useAwayCard,
  type AwayCardShows,
  type AwayLine,
  type AwayStretch,
  type AwayStretchHold,
} from "@repo/hooks";
import {
  ASK_COPY,
  AWAY_CARD_WORDS,
  CHANNELS_HOME_WORDS,
  CONTROL_WORDS,
} from "@repo/validation";
import { useRolePreview } from "@/lib/role-preview-store";
import { useIsCouncil } from "@repo/hooks/tenant-kind";
import { useLatestTrack } from "@/lib/use-latest-track";
import { useAway, type Reporting } from "../shell/away-host";
import { channelPath, threadPath } from "../shell/places";
import { size, space } from "@repo/theme/phone";
import type { MenuEntry } from "@repo/ui/phone/menu";
import {
  Recap,
  RecapFoot,
  RecapLine,
  RecapLoading,
} from "@repo/ui/phone/recap";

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
  const away = useAway();
  if (!away?.hold.stretch) return null;
  return (
    <StretchCard
      key={away.hold.stretch.at}
      stretch={away.hold.stretch}
      hold={away.hold}
      onOpenPath={onOpenPath}
      onReport={away.report}
    />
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
  onReport: (reporting: Reporting) => void;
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
    <View style={styles.place}>
      <Recap
        title={AWAY_CARD_WORDS.title}
        since={card.since}
        close={{
          label: AWAY_CARD_WORDS.close,
          word: CONTROL_WORDS.close,
          onPress: card.close,
        }}
      >
        {shows.kind === "loading" ? (
          <>
            <RecapLoading label={AWAY_CARD_WORDS.loading} />
            <RecapFoot whose={ASK_COPY.name} />
          </>
        ) : shows.kind === "lines" ? (
          <Lines
            shows={shows}
            onOpen={(line) => {
              card.opened(line);
              onOpenPath(
                line.threadRootId
                  ? threadPath(
                      line.channelId,
                      line.threadRootId,
                      line.messageId,
                    )
                  : channelPath(line.channelId, line.messageId),
              );
            }}
            onReport={(summary) =>
              onReport({ ...summary, onReported: card.reported })
            }
          />
        ) : (
          shows.rows.map((row) => (
            <RecapLine
              key={row.channelId}
              symbol={AWAY_ROW_SYMBOL[row.kind]}
              forYou={row.kind === "mention"}
              says={row.name}
              from={row.preview}
              channel={row}
              track="While you were away channel"
              onPress={() => onOpenPath(channelPath(row.channelId))}
            />
          ))
        )}
      </Recap>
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
  onReport: (summary: Omit<Reporting, "onReported">) => void;
}) {
  const [all, setAll] = useState(false);
  const { lines, more } = shownAwayLines(shows.lines, all);
  const { report } = shows;
  const menuOf = (line: AwayLine): MenuEntry[] => [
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
  ];
  return (
    <>
      {lines.map((line) => (
        <RecapLine
          key={line.key}
          symbol={AWAY_LINE_SYMBOL[line.kind]}
          forYou={line.kind === "for_you"}
          says={line.text}
          from={line.from}
          track="While you were away line"
          menu={menuOf(line)}
          onPress={() => onOpen(line)}
        />
      ))}
      <RecapFoot
        whose={ASK_COPY.name}
        more={awayMore(more, all, () => setAll(!all))}
      />
    </>
  );
}

const styles = StyleSheet.create({
  place: { marginHorizontal: size.screenInset, marginBottom: space[1] },
});
