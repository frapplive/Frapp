import type { ComponentProps, ReactNode } from "react";
import { Platform, Pressable, StyleSheet, Text, View } from "react-native";
import { BlurView } from "expo-blur";
import { Feather } from "@expo/vector-icons";
import { type Href, usePathname, useRouter } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { accent, color, glass, size, space, text } from "../theme";

type Tab = {
  label: string;
  href: Href;
  /** The new tree's own route, or null while the tab still opens the current screen. */
  path: string | null;
  icon: ComponentProps<typeof Feather>["name"];
};

/**
 * The phone's four tabs, as the picked boards draw them (`spec/ui/reference/`,
 * Phone tabs: Chat, Calendar, Messages, Profile). Only Messages is built in
 * Stage 0; the others go to today's screens until their stage lands
 * (`spec/ui/cutover.md` § What the switch shows).
 */
const TABS: readonly Tab[] = [
  { label: "Chat", href: "/", path: null, icon: "hash" },
  { label: "Calendar", href: "/events", path: null, icon: "calendar" },
  {
    label: "Messages",
    href: "/x/messages",
    path: "/x/messages",
    icon: "message-circle",
  },
  { label: "Profile", href: "/you", path: null, icon: "user" },
];

/**
 * The new Frapp's phone shell (cutover Stage 0, #6443): the screen on the
 * ground colour, and the tab bar on glass at the foot. Glass only on chrome,
 * read things on solid panes (principles 23 to 25).
 */
export function FrappShell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const insets = useSafeAreaInsets();

  return (
    <View style={styles.root}>
      <View
        style={[
          styles.body,
          {
            paddingTop: insets.top,
            paddingBottom: size.floatingBar + insets.bottom,
          },
        ]}
      >
        {children}
      </View>
      <View
        style={[styles.tabBar, { paddingBottom: insets.bottom }]}
        accessibilityRole="tablist"
      >
        {Platform.OS === "android" ? null : (
          <BlurView
            intensity={glass.blur}
            tint="dark"
            style={StyleSheet.absoluteFill}
          />
        )}
        <View style={styles.tabRow}>
          {TABS.map((tab) => {
            const current = tab.path !== null && pathname === tab.path;
            const tint = current ? accent.text : color.textMuted;
            return (
              <Pressable
                key={tab.label}
                accessibilityRole="tab"
                accessibilityState={{ selected: current }}
                accessibilityLabel={tab.label}
                onPress={() => {
                  // Down to today's screen where it is already in the stack
                  // (the tabs are, under this shell), or else in this
                  // shell's place. `navigate` stacked a second copy of the
                  // tabs, or of Calendar, over the shell on every press
                  // (`spec/ui/mobile/navigation.md` § Going back).
                  if (!current) router.dismissTo(tab.href);
                }}
                style={styles.tab}
              >
                <Feather name={tab.icon} size={size.iconLarge} color={tint} />
                <Text style={[styles.tabLabel, { color: tint }]}>
                  {tab.label}
                </Text>
              </Pressable>
            );
          })}
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: color.ground },
  body: { flex: 1 },
  tabBar: {
    position: "absolute",
    left: 0,
    right: 0,
    bottom: 0,
    overflow: "hidden",
    // Android draws no blur without a target view (#3545), so its glass is
    // the near-solid fill, as the current app's tinted mode does.
    backgroundColor: Platform.OS === "android" ? glass.fillSolid : glass.fill,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: glass.edge,
  },
  tabRow: { flexDirection: "row", height: size.floatingBar },
  tab: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    gap: space[1],
  },
  tabLabel: { ...text("caption") },
});
