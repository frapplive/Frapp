import { StyleSheet, View } from "react-native";
import { useNowOrNext, useNowOrNextState } from "@repo/hooks";
import {
  type HomeEventRow,
  homeEventLabel,
  homeEventTicket,
} from "@repo/hooks/now-or-next";
import { useWarmRecord } from "@repo/hooks/place-reads";
import { Ticket } from "@repo/ui/phone/ticket";
import { size, space } from "@repo/theme/phone";
import { useGuardedBySwipe } from "@repo/ui/phone/swipe-claim";
import { councilVisitPath, eventPath } from "../shell/places";
import { useHomeReads } from "../shell/use-home-reads";
import { HomePlace } from "./home-place";
import { CardPress } from "@repo/ui/phone/card-press";

/**
 * What is on now, or what is next while nothing is, atop Chat (#8304;
 * `useNowOrNext`, one rule with web): a small ticket for each event, over the
 * tab's own name, the chapter's and its council's. A press opens the event.
 * With neither it draws nothing: it is a glance, never an empty card.
 */
export function NowOrNext({
  onOpenPath,
}: {
  onOpenPath: (path: string) => void;
}) {
  const { events, known } = useHomeReads();
  const shown = useNowOrNext({ enabled: events });
  const reads = useNowOrNextState({ enabled: events });
  return (
    <HomePlace part="now" state={known ? reads : "coming"}>
      {shown ? (
        <View style={styles.tickets}>
          {shown.rows.map((row) => (
            <HomeTicket
              key={row.eventId}
              row={row}
              on={shown.kind === "now"}
              onOpenPath={onOpenPath}
            />
          ))}
        </View>
      ) : null}
    </HomePlace>
  );
}

function HomeTicket({
  row,
  on,
  onOpenPath,
}: {
  row: HomeEventRow;
  on: boolean;
  onOpenPath: (path: string) => void;
}) {
  const warm = useWarmRecord();
  const { eventId, council } = row;
  const open =
    useGuardedBySwipe(() =>
      onOpenPath(council ? councilVisitPath(eventId) : eventPath(eventId)),
    ) ?? undefined;
  return (
    <CardPress
      track={on ? "Now event" : "Up next event"}
      label={homeEventLabel(row)}
      corners="control"
      onPress={open}
      onPressIn={
        council ? undefined : () => warm({ kind: "event", id: eventId })
      }
    >
      <Ticket {...homeEventTicket(row)} small />
    </CardPress>
  );
}

const styles = StyleSheet.create({
  tickets: {
    gap: space[2.5],
    paddingHorizontal: size.screenInset,
    paddingBottom: space[3],
  },
});
