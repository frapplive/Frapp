import { StyleSheet, Text, View } from "react-native";
import type { MovedIn } from "@repo/hooks";
import { JOIN_WORDS } from "@repo/validation";
import { color, elevation, radius, size, space, text } from "@repo/theme/phone";
import { Face } from "@repo/ui/phone/face";

/**
 * "Jordan Reyes moved in" (`M-Join` 5, Cutover 4.2 #6560), on the phone:
 * web's `moved-in-tile.tsx`. A member who joined lately, in the chapter's
 * default channel, drawn as a room of the house: their face in a lit room
 * and the line beside it. Drawn from the member's `joined_at`
 * (`movedInArrivals`), never stored as a message, so nobody can reply to
 * it, react to it or report it.
 */
export function MovedInTile({ arrival }: { arrival: MovedIn }) {
  return (
    <View style={styles.tile} testID={`moved-in-${arrival.id}`}>
      <View style={styles.room}>
        <Face name={arrival.name} src={arrival.photo} size="small" />
      </View>
      <Text style={styles.words}>{JOIN_WORDS.movedIn(arrival.name)}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  tile: {
    alignSelf: "flex-start",
    flexDirection: "row",
    alignItems: "center",
    gap: space[3],
    marginVertical: space[2],
    marginHorizontal: size.screenInset,
    paddingVertical: space[2],
    paddingLeft: space[2],
    paddingRight: space[4],
    borderRadius: radius.group,
    borderWidth: 1,
    borderColor: color.line,
    backgroundColor: color.raised,
  },
  room: {
    width: size.faceLarge,
    height: size.faceLarge,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: radius.tile,
    borderWidth: 1,
    borderColor: color.houseLitEdge,
    backgroundColor: color.houseLit,
    ...elevation("roomGlow"),
  },
  words: { ...text("label", "semibold"), color: color.text, flexShrink: 1 },
});
