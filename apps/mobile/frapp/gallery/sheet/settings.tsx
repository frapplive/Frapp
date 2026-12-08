import { useRouter } from "expo-router";
import { useState } from "react";
import { StyleSheet, View } from "react-native";
import { color, space } from "../../theme";
import { Face } from "../../ui/face";
import { Header } from "../../ui/header";
import { Picker } from "../../ui/picker";
import { Group, Row } from "../../ui/row";
import { Screen } from "../../ui/screen";
import { SectionHeader } from "../../ui/section-header";
import { Switch } from "../../ui/switch";
import { Symbol } from "../../ui/symbol";
import { TimeField } from "../../ui/date-field";

/**
 * Two phone screens no board draws (proposed, #7423).
 *
 * Arrange channels: the chapter's channels under their categories, each
 * with a handle to drag it (iOS's own reorder, as Slack's and Discord's
 * phone apps arrange a sidebar). A channel dropped under another heading
 * moves into that category. A category moves by the handle on its heading.
 * It saves as it moves, so the screen has no Save. Web's new tree has no
 * arrange yet; when it does it opens from the channel list's menu.
 *
 * Notifications, under Settings' User group: what reaches this phone, then
 * what the chapter sends, one switch a row and the chat level as a pick.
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

const CHAT_LEVELS = [
  { value: "all", label: "Every message" },
  { value: "default", label: "Each channel's default" },
  { value: "mentions", label: "Mentions and DMs only" },
] as const;

const KINDS = [
  "Events",
  "Tasks",
  "Points",
  "Service hours",
  "Someone joins the chapter",
  "Weekly recap",
  "Nudges on Activity",
];

export function NotificationSettingsSheet() {
  const router = useRouter();
  const [push, setPush] = useState(true);
  const [quiet, setQuiet] = useState(true);
  const [from, setFrom] = useState("22:00");
  const [until, setUntil] = useState("07:00");
  const [level, setLevel] = useState<string>("default");
  const [kinds, setKinds] = useState<Record<string, boolean>>({ "Weekly recap": false });
  return (
    <Screen header={<Header lead="back" backTo="Settings" onLead={() => router.back()} title="Notifications" />}>
      <View style={styles.groups}>
        <Group>
          <Row size="base" title="Push notifications" trailing={<Switch label="Push notifications" checked={push} onCheckedChange={setPush} />} />
        </Group>
        <Group>
          <Row size="base" title="Quiet hours" trailing={<Switch label="Quiet hours" checked={quiet} onCheckedChange={setQuiet} />} />
          {/* Two rows, not a fragment: `Group` rules apart only its direct rows. */}
          {quiet ? (
            <Row key="from" size="base" title="From" trailing={<TimeField label="Quiet hours from" value={from} onChange={setFrom} />} />
          ) : null}
          {quiet ? (
            <Row key="until" size="base" title="Until" trailing={<TimeField label="Quiet hours until" value={until} onChange={setUntil} />} />
          ) : null}
        </Group>
        <View style={styles.group}>
          <SectionHeader title="Northfield" />
          <Group>
            <Row
              size="base"
              title="Chat messages"
              trailing={<Picker label="Chat messages" value={level} onChange={setLevel} options={CHAT_LEVELS} />}
            />
            {KINDS.map((kind) => (
              <Row
                key={kind}
                size="base"
                title={kind}
                trailing={
                  <Switch
                    label={kind}
                    checked={kinds[kind] ?? true}
                    onCheckedChange={(on) => setKinds((before) => ({ ...before, [kind]: on }))}
                  />
                }
              />
            ))}
          </Group>
        </View>
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  groups: { gap: space[4] },
  group: { gap: space[2] },
});
