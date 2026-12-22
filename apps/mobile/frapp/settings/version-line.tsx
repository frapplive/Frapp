import Constants from "expo-constants";
import { StyleSheet, Text, View } from "react-native";
import { SETTINGS_WINDOW_WORDS, useMyReleaseRing } from "@repo/hooks";
import { color, space, text } from "../theme";
import { Chip } from "../ui/chip";

/**
 * The last line of Settings, as web's (`version-line.tsx` in
 * `apps/web/frapp/settings`): the version this phone runs, and Beta for a
 * member on that ring (#7339). The version is `extra.releaseVersion`
 * (`app.config.js`), which only a release has.
 */
export function VersionLine() {
  const version = (
    Constants.expoConfig?.extra as { releaseVersion?: string } | undefined
  )?.releaseVersion;
  const beta = useMyReleaseRing().data === "beta";
  if (!version && !beta) return null;
  return (
    <View style={styles.line}>
      <Text style={styles.version}>
        {SETTINGS_WINDOW_WORDS.version(version)}
      </Text>
      {beta ? <Chip label={SETTINGS_WINDOW_WORDS.beta} /> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  line: {
    flexDirection: "row",
    // Large text puts the chip on its own line instead of off the screen.
    flexWrap: "wrap",
    alignItems: "center",
    justifyContent: "center",
    gap: space[2],
  },
  version: {
    ...text("meta"),
    color: color.textFaint,
    fontVariant: ["tabular-nums"],
  },
});
