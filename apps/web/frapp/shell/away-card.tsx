"use client";

import { useContext, useState, type ReactNode } from "react";
import {
  shownAwayLines,
  useAwayCard,
  type AwayCardShows,
  type AwayLine,
  type AwayRow,
  type AwayStretch,
} from "@repo/hooks";
import {
  ASK_COPY,
  AWAY_CARD_WORDS,
  CHANNELS_HOME_WORDS,
  CONTROL_WORDS,
  type AwaySummaryPointKind,
} from "@repo/validation";
import { chatDeepLink } from "@/lib/chat/chat-links";
import { AnalyticsContext } from "@/lib/providers/analytics-provider";
import { useIsRolePreviewActive } from "@/lib/stores/role-preview-store";
import { cn } from "../ui/cn";
import { EmojiText } from "@repo/ui/web/emoji";
import { FOCUS_INSIDE_CLASS } from "@repo/ui/web/focus";
import { IconButton } from "../ui/icon-button";
import { ContextMenu, type MenuEntry } from "../ui/menu";
import { pressAttributes } from "@repo/ui/web/press-name";
import { SkeletonLine } from "../ui/states";
import { Symbol, type SymbolName } from "@repo/ui/web/symbol";
import { useAway } from "./away-host";
import { Count } from "./count";
import { HOME_ROW_CLASS, QuietLine } from "./home-row";
import { useGoToConversation } from "./open-channel";
import { useShellAccess } from "./use-shell-access";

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

const LINE_CLASS =
  "fr:cursor-pointer fr:items-start fr:px-2 fr:py-1 fr:hover:bg-fill-hover fr:data-[state=open]:bg-fill-active";
const FROM_CLASS = "fr:truncate fr:text-small fr:text-text-muted";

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
    <section
      aria-label={AWAY_CARD_WORDS.title}
      className="fr:mt-0.5 fr:mb-1.5 fr:shrink-0 fr:rounded-group fr:border fr:border-line fr:bg-raised fr:px-0.5 fr:pb-1"
    >
      <div className="fr:flex fr:items-start fr:py-1 fr:pl-2">
        <div className="fr:min-w-0 fr:flex-1 fr:pt-1">
          <div className="fr:text-label fr:font-semibold fr:text-text">
            {AWAY_CARD_WORDS.title}
          </div>
          <div className={FROM_CLASS}>{card.since}</div>
        </div>
        <IconButton
          size="small"
          label={AWAY_CARD_WORDS.close}
          word={CONTROL_WORDS.close}
          onClick={card.close}
        >
          <Symbol name="close" />
        </IconButton>
      </div>
      {shows.kind === "loading" ? (
        <Loading />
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
        <Channels rows={shows.rows} onOpen={go} />
      )}
    </section>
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
      icon: <Symbol name="goTo" />,
      onSelect: () => onOpen(line),
    },
    ...(report
      ? [
          {
            label: AWAY_CARD_WORDS.report,
            icon: <Symbol name="report" />,
            onSelect: () => onReport(report),
          },
        ]
      : []),
  ];
  return (
    <>
      {lines.map((line) => {
        return (
          <ContextMenu key={line.key} entries={menuOf(line)} label={line.text}>
            <button
              type="button"
              {...pressAttributes("While you were away line")}
              onClick={() => onOpen(line)}
              className={cn(HOME_ROW_CLASS, LINE_CLASS, FOCUS_INSIDE_CLASS)}
            >
              <LineSymbol
                icon={LINE_SYMBOL[line.kind]}
                forYou={line.kind === "for_you"}
              />
              <span className="fr:flex fr:min-w-0 fr:flex-1 fr:flex-col">
                <span className="fr:text-label fr:font-medium fr:wrap-break-word fr:text-text">
                  <EmojiText text={line.text} />
                </span>
                <span className={FROM_CLASS}>{line.from}</span>
              </span>
            </button>
          </ContextMenu>
        );
      })}
      <Foot>
        {more > 0 ? (
          <QuietLine
            track={
              all
                ? "While you were away show less"
                : "While you were away show more"
            }
            icon={all ? "collapse" : "expand"}
            expanded={all}
            onClick={() => setAll(!all)}
            className="fr:flex-1 fr:px-2"
          >
            {all
              ? CHANNELS_HOME_WORDS.showLess
              : CHANNELS_HOME_WORDS.showMore(more)}
          </QuietLine>
        ) : null}
      </Foot>
    </>
  );
}

/** Without a summary: each channel's last message, a count for a mention. */
function Channels({
  rows,
  onOpen,
}: {
  rows: readonly AwayRow[];
  onOpen: (address: string) => void;
}) {
  return rows.map((row) => (
    <button
      key={row.channelId}
      type="button"
      {...pressAttributes("While you were away channel")}
      onClick={() => onOpen(chatDeepLink({ channelId: row.channelId }))}
      className={cn(HOME_ROW_CLASS, LINE_CLASS, FOCUS_INSIDE_CLASS)}
    >
      <LineSymbol icon={ROW_SYMBOL[row.kind]} forYou={row.kind === "mention"} />
      <span className="fr:flex fr:min-w-0 fr:flex-1 fr:flex-col">
        <span className="fr:truncate fr:text-label fr:font-semibold fr:text-text">
          <EmojiText text={row.name} />
        </span>
        {row.preview ? (
          <span className={FROM_CLASS}>
            <EmojiText text={row.preview} />
          </span>
        ) : null}
      </span>
      {row.mentions > 0 ? (
        <span className="fr:self-center">
          <Count count={row.mentions} size="small" />
        </span>
      ) : null}
    </button>
  ));
}

/** A line's symbol, on its first line of words. */
function LineSymbol({ icon, forYou }: { icon: SymbolName; forYou: boolean }) {
  return (
    <span className="fr:flex fr:h-lh fr:shrink-0 fr:items-center fr:text-label">
      <Symbol
        name={icon}
        size="small"
        className={forYou ? "fr:text-bad" : "fr:text-text-muted"}
      />
    </span>
  );
}

/**
 * The card at the size its lines will take, so the channels under it don't
 * move when they land. Not the kit's `Skeleton`: that holds the page as not
 * ready, and the sidebar is there to use the whole time.
 */
function Loading() {
  return (
    <div role="status" aria-label={AWAY_CARD_WORDS.loading} aria-busy="true">
      {[0, 1, 2].map((index) => (
        <div
          key={index}
          aria-hidden="true"
          className="fr:flex fr:gap-2.5 fr:px-2 fr:py-1"
        >
          <span className="fr:mt-0.5 fr:size-icon-small fr:shrink-0 fr:rounded-bar fr:bg-fill-active" />
          {/* Two lines of words, and the line that says whose. */}
          <span className="fr:flex fr:flex-1 fr:flex-col">
            <span className="fr:flex fr:h-10 fr:flex-col fr:gap-2.5 fr:pt-1.5">
              <SkeletonLine width="full" />
              <SkeletonLine width="medium" size="meta" />
            </span>
            <span className="fr:h-lh fr:text-small" />
          </span>
        </div>
      ))}
      <Foot>
        <span className="fr:h-nav-row-dense fr:flex-1" />
      </Foot>
    </div>
  );
}

/** Whose words the lines are, after what shows more of them. */
function Foot({ children }: { children: ReactNode }) {
  return (
    <div className="fr:flex fr:min-h-7 fr:items-center">
      {children}
      <span className="fr:shrink-0 fr:px-2 fr:text-small fr:text-text-faint">
        {ASK_COPY.name}
      </span>
    </div>
  );
}
