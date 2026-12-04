import { type ReactNode, useRef } from "react";
import { Platform, ScrollView, StyleSheet, View } from "react-native";
import { BlurTargetView } from "expo-blur";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { KeyboardAvoidingArea } from "@/lib/keyboard";
import { color, scrollbar, size, space } from "../theme";
import { ANDROID_GLASS_BLURS, GlassBackdrop } from "./glass";
import { useFloatingBarRoom } from "./glass-tab-bar";
import { Wash } from "./wash";

type ScreenProps = {
  /** The screen's `Header`. */
  header?: ReactNode;
  /** The screen's `ActionBar`, floating at its foot. */
  bar?: ReactNode;
  /**
   * The header's buttons float over the content, which scrolls under them:
   * a record's page, whose title is its first line of content (R3Phones).
   * Otherwise the content starts under the header.
   */
  headerFloats?: boolean;
  children: ReactNode;
};

/**
 * One phone screen in the new Frapp: the ground, Frapp's wash at the top,
 * the header inside the safe area, the content scrolling, and room at the
 * foot for whichever bar floats there (the tab bar or the screen's own
 * action bar).
 *
 * It is also where Android's glass gets something to blur: with
 * `ANDROID_GLASS_BLURS` on, the content is the blur's target and every
 * `Glass` on the screen reads it from context.
 */
export function Screen({
  header,
  bar,
  headerFloats = false,
  children,
}: ScreenProps) {
  const insets = useSafeAreaInsets();
  const room = useFloatingBarRoom();
  const target = useRef<View | null>(null);
  const blursTarget = Platform.OS === "android" && ANDROID_GLASS_BLURS;
  const content = (
    <ScrollView
      style={styles.fill}
      contentContainerStyle={[
        styles.content,
        { paddingBottom: room },
        headerFloats && {
          paddingTop: insets.top + size.paneHeaderCompact,
        },
      ]}
      keyboardShouldPersistTaps="handled"
      // The iPhone draws a black indicator for a light page (#6721).
      indicatorStyle={scrollbar.indicatorOnPhone}
      // A field under the keyboard scrolls into view (P7.2): the scroll
      // view insets itself on an iPhone, and the area around it lifts on
      // Android.
      automaticallyAdjustKeyboardInsets
    >
      {children}
    </ScrollView>
  );
  const lifted = (
    <KeyboardAvoidingArea style={styles.fill} iosInsetFromScrollView>
      {content}
    </KeyboardAvoidingArea>
  );
  const head = header ? (
    <View
      style={[
        { paddingTop: insets.top },
        headerFloats && styles.floatingHeader,
      ]}
      pointerEvents="box-none"
    >
      {header}
    </View>
  ) : null;
  return (
    <GlassBackdrop value={blursTarget ? target : null}>
      <View style={styles.screen}>
        <Wash />
        {headerFloats ? null : head}
        {blursTarget ? (
          <BlurTargetView ref={target} style={styles.fill}>
            {lifted}
          </BlurTargetView>
        ) : (
          lifted
        )}
        {headerFloats ? head : null}
        {bar}
      </View>
    </GlassBackdrop>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: color.ground },
  fill: { flex: 1 },
  content: { paddingTop: space[2] },
  floatingHeader: { position: "absolute", top: 0, left: 0, right: 0 },
});
