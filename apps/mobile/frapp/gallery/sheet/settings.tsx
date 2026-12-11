import { useRouter } from "expo-router";
import { StyleSheet, View } from "react-native";
import { color, space } from "../../theme";
import { Face } from "../../ui/face";
import { Header } from "../../ui/header";
import { Group, Row } from "../../ui/row";
import { Screen } from "../../ui/screen";
import { SectionHeader } from "../../ui/section-header";
import { Symbol } from "../../ui/symbol";

/**
 * A phone screen no board draws (proposed, #7423), built in #6458's step 4.
 *
 * Arrange channels: the chapter's channels under their categories, each
 * with a handle to drag it (iOS's own reorder, as Slack's and Discord's
 * phone apps arrange a sidebar). A channel dropped under another heading
 * moves into that category. A category moves by the handle on its heading.
 * It saves as it moves, so the screen has no Save. Web's new tree has no
 * arrange yet; when it does it opens from the channel list's menu.
 */
const CATEGORIES = [
  { name: "Chapter", channels: ["announcements", "general", "exec"] },
  { name: "Committees", channels: ["intramurals", "philanthropy", "recruitment-committee"] },
] as const;

export function ArrangeChannelsSheet() {
  const router = useRouter();
  return (
    <Screen header={<Header lead="close" onLead={() => router.back()} title="Arrange channels" />}>
      <View style={styles.groups}>
        {CATEGORIES.map((category) => (
          <View key={category.name} style={styles.group}>
            <SectionHeader
              title={category.name}
              count={category.channels.length}
              action={<Symbol name="handle" tint={color.textFaint} />}
            />
            <Group>
              {category.channels.map((name) => (
                <Row
                  key={name}
                  size="base"
                  lead={<Face name={name} shape="thing" symbol="channel" size="medium" />}
                  title={name}
                  trailing={<Symbol name="handle" tint={color.textFaint} />}
                  spokenActions={[
                    { label: "Move up", onSelect: () => {} },
                    { label: "Move down", onSelect: () => {} },
                  ]}
                />
              ))}
            </Group>
          </View>
        ))}
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  groups: { gap: space[4] },
  group: { gap: space[2] },
});
