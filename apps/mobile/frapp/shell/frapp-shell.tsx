import type { ReactNode } from "react";
import { StyleSheet, View } from "react-native";
import { type Href, usePathname, useRouter } from "expo-router";
import { color } from "../theme";
import { GlassTabBar, type Tab } from "../ui/glass-tab-bar";
import { Toaster } from "../ui/toast";

type ShellTab = Tab & {
  href: Href;
  /** The new tree's own route, or null while the tab still opens the current screen. */
  path: string | null;
};

/**
 * The phone's four tabs, as the picked boards draw them (`spec/ui/reference/`,
 * Phone tabs: Chat, Calendar, Messages, Profile). Only Messages is built so
 * far; the others go to today's screens until their stage lands
 * (`spec/ui/cutover.md` § What the switch shows).
 */
const TABS: readonly ShellTab[] = [
  { key: "chat", label: "Chat", href: "/", path: null, symbol: "chat" },
  {
    key: "calendar",
    label: "Calendar",
    href: "/events",
    path: null,
    symbol: "calendar",
  },
  {
    key: "messages",
    label: "Messages",
    href: "/x/messages",
    path: "/x/messages",
    symbol: "messages",
  },
  {
    key: "profile",
    label: "Profile",
    href: "/you",
    path: null,
    symbol: "profile",
  },
];

/**
 * The new Frapp's phone shell: the ground under every new screen, and the
 * floating glass tab bar on a tab's own screen. A pushed screen has no tab
 * bar; its foot is its own action bar's. It also mounts the one toast, over
 * every screen.
 *
 * The bar is the gallery's `GlassTabBar` without its plus: what the plus
 * opens is the shell brief's (#6447), and a control that does nothing is
 * never drawn (principle 17).
 */
export function FrappShell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const current = TABS.find((tab) => tab.path === pathname) ?? null;
  return (
    <View style={styles.root}>
      {children}
      {current ? (
        <GlassTabBar
          tabs={TABS}
          current={current.key}
          onTab={(key) => {
            const tab = TABS.find((each) => each.key === key);
            // Down to today's screen where it is already in the stack
            // (the tabs are, under this shell), or else in this
            // shell's place. `navigate` stacked a second copy of the
            // tabs, or of Calendar, over the shell on every press
            // (`spec/ui/mobile/navigation.md` § Going back).
            if (tab && tab.key !== current.key) router.dismissTo(tab.href);
          }}
        />
      ) : null}
      <Toaster />
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: color.ground },
});
