import { StyleSheet, View } from "react-native";
import {
  councilNextTicket,
  type CouncilNext,
} from "@repo/hooks/council-calendar";
import { useNowDate } from "@repo/hooks/use-now";
import { size } from "@repo/theme/phone";
import { CardPress } from "@repo/ui/phone/card-press";
import { Ticket } from "@repo/ui/phone/ticket";
import { councilEventPath } from "../shell/places";
import { useShellNav } from "../shell/use-shell-nav";

/** The council's event that is on, or its next one, atop its own page (#9148). */
export function CouncilNextTicket({ row, here }: CouncilNext) {
  const now = useNowDate();
  const open = useShellNav();
  if (!row) return null;
  const { ticket, label } = councilNextTicket(row, here, now);
  return (
    <View style={styles.place}>
      <CardPress
        track={row.on ? "Now event" : "Up next event"}
        label={label}
        corners="control"
        onPress={() => open(councilEventPath(row.event.id))}
      >
        <Ticket {...ticket} />
      </CardPress>
    </View>
  );
}

const styles = StyleSheet.create({
  place: { marginHorizontal: size.screenInset },
});
