import type { ReactNode } from "react";
import { StyleSheet, Text, View } from "react-native";
import { useRouter } from "expo-router";
import { FRAPP_UI_COPY } from "@repo/validation";
import { color, size, space, text } from "../theme";
import { IconButton } from "./button";

type HeaderProps = {
  /**
   * The screen's title. A record's page (an event, a task) passes none: its
   * title is the first thing in its content, under the header's buttons.
   */
  title?: string;
  /**
   * What sits before the title. `none` on a tab's own screen, which has
   * nothing under it; `back` on a pushed screen; `close` on a form.
   */
  lead?: "none" | "back" | "close";
  /** Where back goes, when the screen knows: "Calendar" reads "Back to Calendar". */
  backTo?: string;
  /** What the lead does. Back by default, so the arrow and the swipe agree. */
  onLead?: () => void;
  /** The trailing buttons: glass icon buttons, or one small labelled button. */
  actions?: ReactNode;
  /** The page's views: one `ViewSwitch`, on its own line under the title. */
  views?: ReactNode;
};

/**
 * A phone screen's header: the way back, the title, the actions. Every
 * pushed screen draws one, so there is always a visible way back beside the
 * swipe (rulebook § 8).
 *
 * The title is the light display face, large on a tab's own screen and a
 * step down beside a back arrow or a close, as the boards draw them
 * (R10Phones, R9bPhones).
 */
export function Header({
  title,
  lead = "none",
  backTo,
  onLead,
  actions,
  views,
}: HeaderProps) {
  const router = useRouter();
  const leadLabel =
    lead === "close"
      ? FRAPP_UI_COPY.close
      : backTo
        ? FRAPP_UI_COPY.backTo(backTo)
        : FRAPP_UI_COPY.back;
  return (
    <View>
      <View style={[styles.row, lead !== "none" && styles.rowLed]}>
        {lead === "none" ? null : (
          <IconButton
            surface="glass"
            symbol={lead}
            label={leadLabel}
            onPress={onLead ?? (() => router.back())}
          />
        )}
        {title ? (
          <Text
            accessibilityRole="header"
            numberOfLines={1}
            style={[
              styles.title,
              lead === "back" && styles.titleLed,
              lead === "close" && styles.titleForm,
            ]}
          >
            {title}
          </Text>
        ) : (
          <View style={styles.fill} />
        )}
        {actions ? <View style={styles.actions}>{actions}</View> : null}
      </View>
      {views ? <View style={styles.views}>{views}</View> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: space[2.5],
    minHeight: size.paneHeaderCompact,
    paddingLeft: size.screenPad,
    paddingRight: space[4.5],
  },
  rowLed: { paddingLeft: space[4] },
  fill: { flex: 1 },
  title: { flex: 1, ...text("displayLarge"), color: color.text },
  titleLed: { ...text("display") },
  titleForm: { ...text("displaySmall") },
  actions: { flexDirection: "row", alignItems: "center", gap: space[2] },
  views: {
    flexDirection: "row",
    paddingHorizontal: size.screenInset,
    paddingTop: space[3],
  },
});
