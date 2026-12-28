"use client";

import { useContext, useState } from "react";
import {
  AWAY_LINE_SYMBOL,
  AWAY_ROW_SYMBOL,
  awayMore,
  shownAwayLines,
  useAwayCard,
  type AwayCardShows,
  type AwayLine,
  type AwayStretch,
} from "@repo/hooks";
import {
  ASK_COPY,
  AWAY_CARD_WORDS,
  CHANNELS_HOME_WORDS,
  CONTROL_WORDS,
} from "@repo/validation";
import { chatDeepLink } from "@/lib/chat/chat-links";
import { AnalyticsContext } from "@/lib/providers/analytics-provider";
import { useIsRolePreviewActive } from "@/lib/stores/role-preview-store";
import type { MenuEntry } from "@repo/ui/web/menu";
import { Recap, RecapFoot, RecapLine, RecapLoading } from "@repo/ui/web/recap";
import { useAway } from "./away-host";
import { useGoToConversation } from "./open-channel";
import { useShellAccess } from "./use-shell-access";

/**
 * "While you were away" over the sidebar's channels (#8298; `useAwayCard`,
 * one rule with the phone): after hours away, a few lines on what mattered,
 * each opening its message, or the last message of up to three channels
 * where there is no summary. It leaves once those are read, or on its x.
 */
export function AwayCard() {
  const stretch = useAway()?.hold.stretch;
  return stretch ? <StretchCard key={stretch.at} stretch={stretch} /> : null;
}

function StretchCard({ stretch }: { stretch: AwayStretch }) {
  const { hold, report } = useAway()!;
  const go = useGoToConversation();
  const card = useAwayCard({
    stretch,
    hold,
    ai: {
      council: useShellAccess().access.kind === "council",
      // Asking is a POST, which the preview refuses (#7552).
      off: useIsRolePreviewActive(),
    },
    send: useContext(AnalyticsContext),
  });
  if (!card) return null;
  const { shows } = card;
  return (
    <div className="fr:mt-0.5 fr:mb-1.5 fr:shrink-0">
      <Recap
        small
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
            <RecapLoading small label={AWAY_CARD_WORDS.loading} />
            <RecapFoot small whose={ASK_COPY.name} />
          </>
        ) : shows.kind === "lines" ? (
          <Lines
            shows={shows}
            onOpen={(line) => {
              card.opened(line);
              go(chatDeepLink(line));
            }}
            onReport={(summary) =>
              report({ ...summary, onReported: card.reported })
            }
          />
        ) : (
          shows.rows.map((row) => (
            <RecapLine
              small
              key={row.channelId}
              symbol={AWAY_ROW_SYMBOL[row.kind]}
              forYou={row.kind === "mention"}
              says={row.name}
              from={row.preview}
              channel={row}
              track="While you were away channel"
              onPress={() => go(chatDeepLink({ channelId: row.channelId }))}
            />
          ))
        )}
      </Recap>
    </div>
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
  onReport: (
    summary: NonNullable<Extract<AwayCardShows, { kind: "lines" }>["report"]>,
  ) => void;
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
          small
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
        small
        whose={ASK_COPY.name}
        more={awayMore(more, all, () => setAll(!all))}
      />
    </>
  );
}
