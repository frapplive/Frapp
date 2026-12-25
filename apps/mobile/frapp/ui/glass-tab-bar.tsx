import type { ReactNode } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { color, radius, size, space, text } from "@repo/theme/phone";
import { IconButton } from "./button";
import { Glass } from "./glass";
import { pressTag } from "./press-name";
import { useAccent } from "./provider";
import { Symbol, type SymbolName } from "./symbol";
import { UnreadCount } from "./unread-marks";
import { PHONE_WORDS } from "./words";

/** How far the tab words grow with the phone's text size. */
const TAB_WORD_MAX_SCALE = 1.3;

export type Tab<Key extends string = string> = {
  key: Key;
  label: string;
  symbol: SymbolName;
  /** Drawn in the symbol's place: Profile shows the member's own face. */
  glyph?: ReactNode;
  /**
   * The count it wears on its symbol's corner (#8300), drawn only above 0,
   * and what a screen reader says for it after the tab's name ("3 pings").
   */
  count?: { value: number; spoken: string };
};

type GlassTabBarProps<Key extends string> = {
  /** The four tabs, in order. */
  tabs: readonly Tab<Key>[];
  /** The tab the screen belongs to, or `null` on a screen under none. */
  current: Key | null;
  onTab: (key: Key) => void;
  /** A finger has landed on a tab (`Row`'s `onPressIn`). */
  onTabPressIn?: (key: Key) => void;
  /**
   * Opens the plus sheet: the things a member starts most. With none, no
   * plus is drawn: a control that does nothing is never shown.
   */
  onPlus?: () => void;
};

/**
 * The phone's floating tab bar: four tabs on one glass pill and the plus on
 * a glass circle beside it (R10Phones). The tab you are on sits on a grey
 * lens that fills its slot, an even `space[1]` inside the bar all round, and
 * its symbol and word wear the chapter's colour, which marks only what is
 * selected. The lens is the held grey, never a coloured fill
 * (Paul's pick, 2026-12-03, #6707; Slack, WhatsApp and Telegram on iOS 26
 * draw it so). It is solid on purpose: the chapter engine holds accent text
 * to AA on `--popover`, the held grey's twin, so the word stays readable
 * whatever the glass is over. A see-through lens over the wash fell to about
 * 3.8:1 for most chapter colours.
 */
export function GlassTabBar<Key extends string>({
  tabs,
  current,
  onTab,
  onTabPressIn,
  onPlus,
}: GlassTabBarProps<Key>) {
  const bottom = useFloatingBarBottom();
  const accent = useAccent();
  return (
    <View pointerEvents="box-none" style={[styles.bar, { bottom }]}>
      <Glass style={styles.pill}>
        <View style={styles.tabs} accessibilityRole="tablist">
          {tabs.map((tab) => {
            const on = tab.key === current;
            const tint = on ? accent.text : color.textMuted;
            const count = tab.count && tab.count.value > 0 ? tab.count : null;
            return (
              <Pressable
                key={tab.key}
                accessibilityRole="tab"
                accessibilityLabel={
                  count ? `${tab.label}, ${count.spoken}` : tab.label
                }
                accessibilityState={{ selected: on }}
                {...pressTag(`${tab.key} tab`)}
                onPress={() => onTab(tab.key)}
                onPressIn={() => onTabPressIn?.(tab.key)}
                style={({ pressed }) => [
                  styles.tab,
                  on && styles.tabOn,
                  pressed && !on && styles.tabPressed,
                ]}
              >
                <View style={styles.glyph}>
                  {tab.glyph ?? (
                    <Symbol name={tab.symbol} size="large" tint={tint} />
                  )}
                  {count ? (
                    <View style={styles.count}>
                      <UnreadCount count={count.value} />
                    </View>
                  ) : null}
                </View>
                {/* The bar is a fixed 62pt pill, so its words stop growing at
                    1.3x, as iOS's own tab bar keeps its words one size;
                    past that they would push the symbol and its count out
                    of the pill, which clips them. */}
                <Text
                  style={[styles.label, { color: tint }]}
                  numberOfLines={1}
                  maxFontSizeMultiplier={TAB_WORD_MAX_SCALE}
                >
                  {tab.label}
                </Text>
              </Pressable>
            );
          })}
        </View>
      </Glass>
      {onPlus ? (
        <IconButton
          surface="glass"
          size="bar"
          symbol="plus"
          label={PHONE_WORDS.plus}
          onPress={onPlus}
        />
      ) : null}
    </View>
  );
}

/**
 * How far a floating bar (the tab bar, a screen's action bar) sits above the
 * foot of the screen: clear of the home indicator, and never closer to the
 * edge than the boards draw it.
 */
export function useFloatingBarBottom(): number {
  const insets = useSafeAreaInsets();
  return Math.max(insets.bottom, size.floatingBarFoot);
}

/** The room a screen leaves at its foot so its last row clears the bar. */
export function useFloatingBarRoom(): number {
  return useFloatingBarBottom() + size.floatingBar + space[4];
}

const styles = StyleSheet.create({
  bar: {
    position: "absolute",
    left: size.screenInset,
    right: size.screenInset,
    flexDirection: "row",
    alignItems: "center",
    gap: space[2.5],
  },
  pill: { flex: 1, height: size.floatingBar, borderRadius: radius.full },
  tabs: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: space[1],
  },
  tab: {
    flex: 1,
    height: size.tab,
    alignItems: "center",
    justifyContent: "center",
    gap: space[0.5],
    borderRadius: radius.full,
  },
  tabOn: { backgroundColor: color.held },
  tabPressed: { backgroundColor: color.fillHover },
  label: { ...text("caption") },
  // A fixed box the size of the symbol (and of the Profile face), so the
  // count's place is measured from the symbol itself. A percentage here
  // put Calendar's count past its own tab, under the Messages tab beside it
  // (Paul's iPhone, 2026-12-19).
  glyph: {
    width: size.iconLarge,
    height: size.iconLarge,
    alignItems: "center",
    justifyContent: "center",
  },
  // On the symbol's top corner, ringed in the bar's own grey so it reads as
  // laid over the symbol rather than touching it (WhatsApp, Riot Mobile).
  count: {
    position: "absolute",
    top: -space[1.5],
    left: size.iconLarge - space[2.5],
    borderRadius: radius.full,
    borderWidth: 2,
    borderColor: color.float,
  },
});
