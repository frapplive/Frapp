import { Tabs } from "expo-router";
import { frappTabScreenLayout } from "@/frapp/root/frapp-error";
import { color } from "@/frapp/theme";
import { TAB_KEYS } from "@/frapp/shell/places";
import { ShellTabBar } from "@/frapp/shell/tab-bar";

/**
 * The new Frapp's four tabs (R10Phones): Chat first, then Calendar,
 * Messages and Profile. One tab navigator under the new stack, so each tab
 * keeps its place while another is in front, and the bar is the shell's
 * own glass one (`ShellTabBar`), which decides which tabs this member sees.
 * The screens draw their own headers.
 */
export default function NewFrappTabs() {
  return (
    <Tabs
      initialRouteName="chat"
      backBehavior="initialRoute"
      // Each tab in its own boundary, in the new look (3H, #7693).
      screenLayout={frappTabScreenLayout}
      screenOptions={{
        headerShown: false,
        sceneStyle: { backgroundColor: color.ground },
      }}
      tabBar={({ state, navigation }) => (
        <ShellTabBar
          current={state.routes[state.index]?.name ?? ""}
          onTab={(key) => navigation.navigate(key)}
        />
      )}
    >
      {TAB_KEYS.map((key) => (
        <Tabs.Screen key={key} name={key} />
      ))}
    </Tabs>
  );
}
