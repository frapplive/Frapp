import { text } from "@repo/theme/phone";
import { Image } from "expo-image";
import { StyleSheet, Text, View } from "react-native";
import { phoneLook } from "../look/phone";
import { inviteCardLook } from "./invite-card.look";
import type { InviteCardProps } from "./invite-card.model";

const ui = phoneLook(inviteCardLook);
const frame = ui("picture");

/** The invite link as it will look where it is sent. */
export function InviteCard({ house, invited, site }: InviteCardProps) {
  const { width, height, picture, paint, letters } = house;
  return (
    <View {...ui("frame")}>
      <View
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
        testID={frame.testID}
        style={[frame.style, styles.picture]}
      >
        {paint.map(({ box, colour }) => (
          <View
            key={box.top}
            style={[styles.part, box, { backgroundColor: colour }]}
          />
        ))}
        <Image
          source={picture}
          style={[styles.part, styles.corner, { width, height }]}
        />
        {letters.map(({ box, colour, text: words }) => (
          <Text
            key={box.top}
            allowFontScaling={false}
            numberOfLines={1}
            style={[
              styles.part,
              styles.letters,
              box,
              { color: colour, fontSize: box.height, lineHeight: box.height },
            ]}
          >
            {words}
          </Text>
        ))}
      </View>
      <View {...ui("words")}>
        <Text {...ui("invited")}>{invited}</Text>
        <Text {...ui("site")}>{site}</Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  picture: { overflow: "hidden" },
  part: { position: "absolute" },
  corner: { left: 0, top: 0 },
  letters: { ...text("small", "bold"), textAlign: "center" },
});
