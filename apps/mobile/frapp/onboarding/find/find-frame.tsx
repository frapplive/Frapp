import type { ReactNode } from "react";
import { Image, ScrollView, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { SIGN_IN_WORDS } from "@repo/hooks/sign-in";
import { FIND_CHAPTER_WORDS } from "@repo/validation";
import { KeyboardAvoidingArea } from "@/lib/keyboard";
import { systemAvatar } from "../../chat/system-avatar";
import { color, radius, size, space, text } from "../../theme";
import { IconButton } from "../../ui/button";
import { MoreMenu, type MenuEntry } from "../../ui/menu";
import { Wash } from "../../ui/wash";

/**
 * The frame of Find your chapter and Add your chapter (#8311): a bar (Frapp's
 * mark and name, or the way back, with the account's menu at its end), the
 * title, whatever the screen pins under it (the search), then the content
 * scrolling beneath, and a button riding the keyboard at the foot.
 *
 * Everything above the content keeps its place: nothing here is measured or
 * fitted to what is left over, so an answer arriving, a keystroke or the
 * keyboard opening moves only what is under the search (Paul, 2026-12-19:
 * "Typing moves the search card around as results change", "Pages jump all
 * over the place with typing and keyboard input"). The frame it replaced
 * sized a house from the leftover height and set the search under it.
 */
export function FindFrame({
  label,
  title,
  onBack,
  more,
  pinned,
  foot,
  children,
}: {
  /** What this screen is, for a screen reader. */
  label: string;
  title: string;
  /** A step inside the screen: the bar leads with the way back. */
  onBack?: () => void;
  /** The account's menu, at the bar's end. */
  more?: readonly MenuEntry[];
  /** Under the title and never scrolled: the search. */
  pinned?: ReactNode;
  /** The one button, at the foot and over the keyboard. */
  foot?: ReactNode;
  children: ReactNode;
}) {
  const insets = useSafeAreaInsets();
  return (
    <View style={styles.frame} accessibilityLabel={label}>
      <Wash />
      <KeyboardAvoidingArea atScreenBottom style={styles.fill}>
        <View style={[styles.head, { paddingTop: insets.top + space[2] }]}>
          <View style={styles.bar}>
            {onBack ? (
              <IconButton
                symbol="back"
                label={FIND_CHAPTER_WORDS.back}
                onPress={onBack}
              />
            ) : (
              <View
                accessible
                accessibilityLabel={SIGN_IN_WORDS.eyebrow}
                style={styles.lockup}
              >
                <Image source={systemAvatar()} style={styles.mark} />
                <Text style={styles.name}>{SIGN_IN_WORDS.eyebrow}</Text>
              </View>
            )}
            {more ? (
              <MoreMenu label={FIND_CHAPTER_WORDS.account} entries={more} />
            ) : null}
          </View>
          <Text accessibilityRole="header" style={styles.title}>
            {title}
          </Text>
          {pinned}
        </View>
        <ScrollView
          style={styles.fill}
          contentContainerStyle={[
            styles.content,
            { paddingBottom: (foot ? 0 : insets.bottom) + space[4] },
          ]}
          keyboardShouldPersistTaps="handled"
        >
          {children}
        </ScrollView>
        {foot ? (
          <View
            style={[styles.foot, { paddingBottom: insets.bottom + space[3] }]}
          >
            {foot}
          </View>
        ) : null}
      </KeyboardAvoidingArea>
    </View>
  );
}

const styles = StyleSheet.create({
  frame: { flex: 1, backgroundColor: color.ground },
  fill: { flex: 1 },
  head: { gap: space[3], paddingHorizontal: size.screenInset },
  bar: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    minHeight: size.controlLarge,
  },
  lockup: { flexDirection: "row", alignItems: "center", gap: space[2] },
  mark: {
    width: size.controlSmall,
    height: size.controlSmall,
    borderRadius: radius.control,
  },
  name: { ...text("title", "bold"), color: color.text },
  title: { ...text("display", "bold"), color: color.text },
  content: { gap: space[5], paddingTop: space[4] },
  foot: { paddingTop: space[3], paddingHorizontal: size.screenInset },
});
