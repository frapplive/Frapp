import type { ReactNode } from "react";
import { Image, ScrollView, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { SIGN_IN_WORDS } from "@repo/hooks/sign-in";
import { FIND_CHAPTER_WORDS, JOIN_WORDS } from "@repo/validation";
import { KeyboardAvoidingArea } from "@/lib/keyboard";
import { systemAvatar } from "../chat/system-avatar";
import { color, radius, size, space, text } from "../theme";
import { IconButton } from "../ui/button";
import { MoreMenu, type MenuEntry } from "../ui/menu";
import { Wash } from "../ui/wash";

/**
 * The frame of every onboarding screen that asks one thing (#8311): sign-in's
 * email and code steps, Find your chapter and Add your chapter. A bar (Frapp's
 * mark and name, or the way back, with the account's menu at its end), the
 * title and the line under it, whatever the screen pins under them (a field,
 * the search), then the content scrolling beneath, and a button riding the
 * keyboard at the foot.
 *
 * Everything above the content keeps its place: nothing here is measured or
 * fitted to what is left over, so an answer arriving, a keystroke or the
 * keyboard opening moves only what is under the search (Paul, 2026-12-19:
 * "Typing moves the search card around as results change", "Pages jump all
 * over the place with typing and keyboard input"). The frames it replaced
 * sized a house from the leftover height and set the words under it.
 */
export function OnboardingFrame({
  label,
  title,
  line,
  onBack,
  more,
  pinned,
  foot,
  children,
}: {
  /** What this screen is, for a screen reader. */
  label: string;
  title: string;
  /** Under the title: who a code went to. */
  line?: string | null;
  /** A step inside the screen: the bar leads with the way back. */
  onBack?: () => void;
  /** The account's menu, at the bar's end. */
  more?: readonly MenuEntry[];
  /** Under the title and never scrolled: the search. */
  pinned?: ReactNode;
  /** The one button, at the foot and over the keyboard. */
  foot?: ReactNode;
  children?: ReactNode;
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
                label={JOIN_WORDS.back}
                onPress={onBack}
              />
            ) : (
              <FrappLockup />
            )}
            {more ? (
              <MoreMenu label={FIND_CHAPTER_WORDS.account} entries={more} />
            ) : null}
          </View>
          <View style={styles.words}>
            <Text accessibilityRole="header" style={styles.title}>
              {title}
            </Text>
            {line ? <Text style={styles.line}>{line}</Text> : null}
          </View>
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

/**
 * Frapp's mark and its name side by side: what the bar leads with, and, a
 * size up, what stands over the first screen. The mark keeps its own
 * colours, never the chapter's (`spec/ui/brand-identity.md` § 2).
 */
export function FrappLockup({ large = false }: { large?: boolean }) {
  return (
    <View
      accessible
      accessibilityRole="image"
      accessibilityLabel={SIGN_IN_WORDS.eyebrow}
      style={styles.lockup}
    >
      <Image
        source={systemAvatar()}
        style={large ? styles.markLarge : styles.mark}
      />
      <Text style={large ? styles.nameLarge : styles.name}>
        {SIGN_IN_WORDS.eyebrow}
      </Text>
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
  markLarge: {
    width: size.control,
    height: size.control,
    borderRadius: radius.control,
  },
  name: { ...text("title", "bold"), color: color.text },
  nameLarge: { ...text("display", "bold"), color: color.text },
  words: { gap: space[1.5] },
  title: { ...text("display", "bold"), color: color.text },
  line: { ...text("body"), color: color.textMuted },
  content: { gap: space[5], paddingTop: space[4] },
  foot: { paddingTop: space[3], paddingHorizontal: size.screenInset },
});
