import { StyleSheet, View } from "react-native";
import { useNowOrNext, useNowOrNextState } from "@repo/hooks";
import { useWarmRecord } from "@repo/hooks/place-reads";
import { CHANNELS_HOME_WORDS } from "@repo/validation";
import { color, radius, size, space } from "../theme";
import { Group, Row } from "../ui/row";
import { SectionHeader } from "../ui/section-header";
import { Symbol } from "../ui/symbol";
import { eventPath } from "../shell/places";
import { HomePlace } from "./home-place";
import { useHomeReads } from "./use-home-reads";

/**
 * Now, or Up next while nothing is on, at the top of chat home (#8304;
 * `useNowOrNext`, one rule with web): a row for each event under way, till
 * when in green and then the member's own mark or the place; else the one
 * event ahead. A row opens its event. With neither it draws nothing: it is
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
  if (!shown) {
    return (
      <HomePlace part="now" state={state}>
        {null}
      </HomePlace>
    );
  }
  if (shown.kind === "next") {
    return (
      <HomePlace part="now" state={state}>
        <SectionHeader title={CHANNELS_HOME_WORDS.upNext} />
        <Group>
          <Row
            size="compact"
            track="Up next event"
            lead={<Symbol name="event" size="small" tint={color.textMuted} />}
            title={shown.title}
            meta={shown.meta}
            onOpen={() => onOpenPath(eventPath(shown.eventId))}
            onPressIn={() => warm({ kind: "event", id: shown.eventId })}
          />
        </Group>
      </HomePlace>
    );
  }
  return (
    <HomePlace part="now" state={state}>
      <SectionHeader title={CHANNELS_HOME_WORDS.now} />
      <Group>
        {shown.rows.map((row) => (
          <Row
            key={row.eventId}
            size="compact"
            track="Now event"
            lead={
              <View>
                <Symbol name="event" size="small" tint={color.textMuted} />
                <View style={styles.live} />
              </View>
            }
            title={row.title}
            metaLive={row.until}
            meta={row.rest ?? undefined}
            onOpen={() => onOpenPath(eventPath(row.eventId))}
            onPressIn={() => warm({ kind: "event", id: row.eventId })}
          />
        ))}
      </Group>
    </HomePlace>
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
