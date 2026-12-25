import { Tabs } from "expo-router";
import { frappTabScreenLayout } from "@/frapp/root/frapp-error";
import { color } from "@repo/theme/phone";
import { HOME_TAB, TAB_KEYS } from "@/frapp/shell/places";

/**
 * The new Frapp's five tabs (#9142): Chapter, Chat, Calendar, Notifications
 * and Profile. It opens on Chat. One tab navigator under the new stack, so
 * each tab keeps its place while another is in front. The navigator draws no bar: the
 * shell's is over the whole stack (`ShellBar`), and decides which tabs this
 * member sees. The screens draw their own headers.
 */
export default function AppTabs() {
  return (
    <Tabs
      initialRouteName={HOME_TAB}
      backBehavior="initialRoute"
      // Each tab in its own boundary, in the new look (3H, #7693).
      screenLayout={frappTabScreenLayout}
      screenOptions={{
        headerShown: false,
        sceneStyle: { backgroundColor: color.ground },
      }}
      tabBar={() => null}
    >
      {TAB_KEYS.map((key) => (
        <Tabs.Screen key={key} name={key} />
      ))}
    </Tabs>
  );
}
