import { type ReactNode, useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { useRouter } from "expo-router";
import { FRAPP_UI_COPY } from "@repo/validation";
import { color, radius, size, space, text } from "../theme";
import { ActionBar } from "../ui/action-bar";
import { Button, IconButton } from "../ui/button";
import { DiscardChanges } from "../ui/dialog";
import { Glass, type GlassMode } from "../ui/glass";
import { GlassTabBar, type Tab, useFloatingBarRoom } from "../ui/glass-tab-bar";
import { Header } from "../ui/header";
import { LongPress, Menu, type MenuItem, useMenu } from "../ui/menu";
import { Screen } from "../ui/screen";
import { type QuickAction, QuickActions, Sheet } from "../ui/sheet";
import { Symbol } from "../ui/symbol";

/**
 * The gallery's own words. It is a tool for one look at the components, so
 * its sample content is made up the way the boards' is (the chapter is
 * "Northfield", the people are nobody).
 */
const GLASS_MODES: readonly {
  mode: GlassMode;
  label: string;
  where: string;
}[] = [
  { mode: "system", label: "System", where: "iPhone on iOS 26" },
  { mode: "blur", label: "Blur", where: "Older iPhone" },
  { mode: "tinted", label: "Near solid", where: "Android" },
  { mode: "solid", label: "Solid", where: "Reduce Transparency" },
];

const TABS: readonly Tab[] = [
  { key: "chat", label: "Chat", symbol: "chat" },
  { key: "calendar", label: "Calendar", symbol: "calendar" },
  { key: "messages", label: "Messages", symbol: "messages" },
  { key: "profile", label: "Profile", symbol: "profile" },
];

/**
 * The new Frapp's components on the phone, each in every state it has
 * (#6446): the one screen Paul looks at to pass Stage 1, and the screen a
 * builder opens to see what exists before drawing anything by hand.
 *
 * It is itself built from the components: a `Screen`, a `Header` with a
 * back arrow and a More menu, and an `ActionBar` whose main action is
 * greyed until its requirement is met.
 */
export function Gallery() {
  const router = useRouter();
  const more = useMenu();
  const [tab, setTab] = useState("chat");
  const [plus, setPlus] = useState(false);
  const [asking, setAsking] = useState(false);
  const [linked, setLinked] = useState(false);
  const [said, setSaid] = useState("Nothing pressed yet");
  const stage = useFloatingBarRoom();

  const rowMenu: MenuItem[] = [
    {
      key: "reply",
      label: "Reply",
      symbol: "reply",
      onPress: () => setSaid("Reply"),
    },
    {
      key: "copy",
      label: "Copy text",
      symbol: "copy",
      onPress: () => setSaid("Copy text"),
    },
    {
      key: "link",
      label: "Copy link",
      symbol: "link",
      onPress: () => setSaid("Copy link"),
    },
    {
      key: "delete",
      label: "Delete",
      symbol: "delete",
      danger: true,
      onPress: () => setSaid("Delete"),
    },
    {
      key: "remind",
      label: "Remind me",
      symbol: "remind",
      line: true,
      onPress: () => setSaid("Remind me"),
    },
  ];
  const pageMenu: MenuItem[] = [
    {
      key: "discard",
      label: "Ask to discard changes",
      symbol: "edit",
      onPress: () => setAsking(true),
    },
    {
      key: "plus",
      label: "Open the plus sheet",
      symbol: "plus",
      onPress: () => setPlus(true),
    },
  ];
  const quick: QuickAction[] = (
    [
      ["event", "New event", "event"],
      ["task", "New task", "task"],
      ["message", "New message", "message"],
      ["hours", "Log hours", "hours"],
      ["upload", "Upload", "upload"],
      ["minutes", "New minutes", "minutes"],
    ] as const
  ).map(([key, label, symbol]) => ({
    key,
    label,
    symbol,
    onPress: () => {
      setPlus(false);
      setSaid(label);
    },
  }));

  return (
    <>
      <Screen
        header={
          <Header
            title="Gallery"
            lead="back"
            backTo="Messages"
            onLead={() => router.back()}
            actions={
              <IconButton
                surface="glass"
                symbol="more"
                label={FRAPP_UI_COPY.more}
                held={more.at !== null}
                onPress={more.openAt}
              />
            }
          />
        }
        bar={
          <ActionBar
            summary={{
              title: linked ? "Link added" : "A link is needed",
              meta: said,
            }}
            main={{
              label: "Mark done",
              unmet: linked ? null : "Add the link first",
              onPress: () => setSaid("Mark done"),
            }}
          />
        }
      >
        <Section title="Glass">
          <View style={styles.glassRow}>
            {GLASS_MODES.map(({ mode, label, where }) => (
              <View key={mode} style={styles.glassCell}>
                <Glass mode={mode} style={styles.glassSample}>
                  <Symbol name="chat" />
                </Glass>
                <Text style={styles.cellTitle}>{label}</Text>
                <Text style={styles.cellMeta}>{where}</Text>
              </View>
            ))}
          </View>
        </Section>

        <Section title="Buttons">
          <View style={styles.wrapRow}>
            <Button
              kind="main"
              label="Take attendance"
              onPress={() => setSaid("Take attendance")}
            />
            <Button label="More time" onPress={() => setSaid("More time")} />
            <Button
              kind="danger"
              label="Remove"
              onPress={() => setSaid("Remove")}
            />
          </View>
          <View style={styles.wrapRow}>
            <Button
              kind="main"
              size="small"
              label="Save"
              onPress={() => setSaid("Save")}
            />
            <Button
              size="small"
              symbol="edit"
              label="Edit"
              onPress={() => setSaid("Edit")}
            />
            <Button
              kind="main"
              size="small"
              label="Saving"
              pending
              onPress={() => undefined}
            />
            <Button
              size="small"
              label={linked ? "Remove the link" : "Add the link"}
              onPress={() => setLinked((before) => !before)}
            />
          </View>
        </Section>

        <Section title="Icon buttons">
          <View style={styles.wrapRow}>
            <IconButton
              surface="glass"
              symbol="search"
              label="Search"
              onPress={() => setSaid("Search")}
            />
            <IconButton
              surface="glass"
              symbol="notifications"
              label="Notifications"
              onPress={() => setSaid("Notifications")}
            />
            <IconButton
              symbol="filter"
              label="Filter"
              onPress={() => setSaid("Filter")}
            />
            <IconButton
              symbol="compose"
              label="New message"
              held
              onPress={() => setSaid("New message")}
            />
          </View>
        </Section>

        <Section title="Headers">
          <View style={styles.pane}>
            <Header
              title="Calendar"
              actions={
                <IconButton
                  surface="glass"
                  symbol="search"
                  label="Search"
                  onPress={() => setSaid("Search")}
                />
              }
            />
            <View style={styles.rule} />
            <Header
              title="Notifications"
              lead="back"
              onLead={() => setSaid("Back")}
            />
            <View style={styles.rule} />
            <Header
              title="Edit profile"
              lead="close"
              onLead={() => setAsking(true)}
              actions={
                <Button
                  kind="main"
                  size="small"
                  label="Save"
                  onPress={() => setSaid("Save")}
                />
              }
            />
            <View style={styles.rule} />
            <Header
              lead="back"
              backTo="Calendar"
              onLead={() => setSaid("Back to Calendar")}
              actions={
                <IconButton
                  surface="glass"
                  symbol="more"
                  label={FRAPP_UI_COPY.more}
                  onPress={more.openAt}
                />
              }
            />
          </View>
        </Section>

        <Section title="Long press">
          <View style={styles.pane}>
            <LongPress
              label="Chapter is Sunday at 6:48"
              items={rowMenu}
              onPress={() => setSaid("Opened the message")}
              style={styles.row}
            >
              <Text style={styles.rowTitle}>Chapter is Sunday at 6:48</Text>
              <Text style={styles.rowMeta}>Press and hold for the menu</Text>
            </LongPress>
          </View>
        </Section>

        <Section title="Sheet and dialog">
          <View style={styles.wrapRow}>
            <Button label="Open the plus sheet" onPress={() => setPlus(true)} />
            <Button
              label="Close with changes"
              onPress={() => setAsking(true)}
            />
          </View>
        </Section>

        <Section title="Tab bar">
          <View style={[styles.stage, { height: stage }]}>
            <GlassTabBar
              tabs={TABS}
              current={tab}
              onTab={setTab}
              onPlus={() => setPlus(true)}
            />
          </View>
        </Section>
      </Screen>

      <Menu at={more.at} items={pageMenu} onClose={more.close} />
      <Sheet
        open={plus}
        onClose={() => setPlus(false)}
        label={FRAPP_UI_COPY.create}
      >
        <QuickActions actions={quick} />
      </Sheet>
      <DiscardChanges
        open={asking}
        body="You changed your major and have not saved it."
        onKeep={() => setAsking(false)}
        onDiscard={() => {
          setAsking(false);
          setSaid("Changes discarded");
        }}
      />
    </>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <View style={styles.section}>
      <Text style={styles.sectionTitle} accessibilityRole="header">
        {title}
      </Text>
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  section: { marginTop: space[5], gap: space[2.5] },
  sectionTitle: {
    ...text("label", "semibold"),
    color: color.textMuted,
    paddingHorizontal: size.screenPad,
  },
  wrapRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    gap: space[2.5],
    paddingHorizontal: size.screenInset,
  },
  glassRow: {
    flexDirection: "row",
    gap: space[2],
    paddingHorizontal: size.screenInset,
  },
  glassCell: { flex: 1, gap: space[1] },
  glassSample: {
    height: size.floatingBar,
    borderRadius: radius.full,
    alignItems: "center",
    justifyContent: "center",
  },
  cellTitle: { ...text("meta", "semibold"), color: color.text },
  cellMeta: { ...text("small"), color: color.textMuted },
  pane: {
    marginHorizontal: size.screenInset,
    borderRadius: radius.pane,
    borderWidth: 1,
    borderColor: color.line,
    backgroundColor: color.pane,
    overflow: "hidden",
  },
  rule: { height: StyleSheet.hairlineWidth, backgroundColor: color.line },
  row: {
    minHeight: size.rowLarge,
    justifyContent: "center",
    paddingHorizontal: space[3.5],
    paddingVertical: space[2.5],
  },
  rowTitle: { ...text("bodyLarge", "semibold"), color: color.text },
  rowMeta: { ...text("meta"), color: color.textMuted },
  stage: {
    marginHorizontal: size.screenInset,
    borderRadius: radius.pane,
    borderWidth: 1,
    borderColor: color.line,
    overflow: "hidden",
  },
});
