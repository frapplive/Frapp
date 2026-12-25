import { StyleSheet, View } from "react-native";
import { useNowOrNext, useNowOrNextState } from "@repo/hooks";
import type { VisitCouncil } from "@repo/hooks/council-visits";
import { useWarmRecord } from "@repo/hooks/place-reads";
import { CHANNELS_HOME_WORDS } from "@repo/validation";
import { color, radius, size, space } from "@repo/theme/phone";
import { Group, Row } from "../ui/row";
import { SectionHeader } from "../ui/section-header";
import { Symbol } from "../ui/symbol";
import { ChapterMark } from "../shell/chapter-mark";
import { councilVisitPath, eventPath } from "../shell/places";
import { HomePlace } from "./home-place";
import { useHomeReads } from "./use-home-reads";

/**
 * Now, or Up next while nothing is on, at the top of chat home (#8304;
 * `useNowOrNext`, one rule with web): a row for each event under way, till
 * when in green and then the member's own mark or the place; else what is
 * ahead, the chapter's and its council's. A row opens its event. With neither it draws nothing: it is
 * a glance above the channels, never an empty card.
 */
export function NowOrNext({
  onOpenPath,
}: {
  onOpenPath: (path: string) => void;
}) {
  const warm = useWarmRecord();
  const { events, known } = useHomeReads();
  const shown = useNowOrNext({ enabled: events });
  const reads = useNowOrNextState({ enabled: events });
  const state = known ? reads : "coming";
  const opens = (row: { eventId: string; council: VisitCouncil | null }) =>
    row.council
      ? { onOpen: () => onOpenPath(councilVisitPath(row.eventId)) }
      : {
          onOpen: () => onOpenPath(eventPath(row.eventId)),
          onPressIn: () => warm({ kind: "event" as const, id: row.eventId }),
        };
  if (!shown) {
    return (
      <HomePlace part="now" state={state}>
        {null}
      </HomePlace>
    );
  }
  const on = shown.kind === "now";
  return (
    <HomePlace part="now" state={state}>
      <SectionHeader
        title={on ? CHANNELS_HOME_WORDS.now : CHANNELS_HOME_WORDS.upNext}
      />
      <Group>
        {shown.kind === "now"
          ? shown.rows.map((row) => (
              <Row
                key={row.eventId}
                size="compact"
                track="Now event"
                lead={
                  <View>
                    <Lead council={row.council} />
                    <View style={styles.live} />
                  </View>
                }
                title={row.title}
                metaLive={row.until}
                meta={row.rest ?? undefined}
                {...opens(row)}
              />
            ))
          : shown.rows.map((row) => (
              <Row
                key={row.eventId}
                size="compact"
                track="Up next event"
                lead={<Lead council={row.council} />}
                title={row.title}
                meta={row.meta}
                {...opens(row)}
              />
            ))}
      </Group>
    </HomePlace>
  );
}

/** The council's mark on its event (board hp-1), the calendar's on the chapter's. */
function Lead({ council }: { council: VisitCouncil | null }) {
  return council ? (
    <ChapterMark name={council.name} text={council.mark_text} tone="neutral" />
  ) : (
    <Symbol name="event" size="small" tint={color.textMuted} />
  );
}

const styles = StyleSheet.create({
  // On, as the green of its line says: a dot at the symbol's corner, cut
  // out of the pane it sits on.
  live: {
    position: "absolute",
    top: -space[1],
    right: -space[1],
    width: size.liveDot,
    height: size.liveDot,
    borderRadius: radius.full,
    borderWidth: space[0.5],
    borderColor: color.pane,
    backgroundColor: color.ok,
  },
});
