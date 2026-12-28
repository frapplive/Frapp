import { space } from "@repo/theme/phone";
import { ASK_COPY } from "@repo/validation";
import { StyleSheet, Text, View } from "react-native";
import { Crest } from "../crest/crest.phone";
import { IconButton } from "../icon-button/icon-button.phone";
import { IntelligenceMark } from "../intelligence-mark/intelligence-mark.phone";
import { colorsOf, phoneLook } from "../look/phone";
import { Symbol } from "../symbol/symbol.phone";
import { channelTurnLook } from "./channel-turn.look";
import {
  CHANNEL_TURN_LABEL,
  type ChannelTurnProps,
} from "./channel-turn.model";

const ui = phoneLook(channelTurnLook);
const only = ui("only");

/** What Frapp answered in a channel, to the one who asked. */
export function ChannelTurn({ children, onDismiss }: ChannelTurnProps) {
  return (
    <View {...ui("frame")}>
      <View {...ui("head", { by: "touch" })}>
        <View
          {...ui("names")}
          accessible
          accessibilityRole="header"
          accessibilityLabel={CHANNEL_TURN_LABEL}
        >
          <View {...ui("name")}>
            <Crest />
            <IntelligenceMark />
          </View>
          <View {...only}>
            <Symbol name="lock" size="small" tint={colorsOf(only).color} />
            <Text {...ui("onlyWords")}>{ASK_COPY.only_you}</Text>
          </View>
        </View>
        {onDismiss ? (
          <View style={styles.dismiss}>
            <IconButton
              symbol="close"
              label={ASK_COPY.dismiss}
              onPress={onDismiss}
            />
          </View>
        ) : null}
      </View>
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  // Its picture stands on the name's line and the card's edge.
  dismiss: { marginTop: -space[2.5], marginRight: -space[2.5] },
});
