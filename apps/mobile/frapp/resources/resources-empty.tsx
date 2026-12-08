import { StyleSheet, Text, View } from "react-native";
import { router } from "expo-router";
import {
  RESOURCES_WORDS,
  offersDayOne,
  resourcesDayOne,
  type ResourceViewer,
} from "@repo/hooks";
import { color, size, space, text } from "../theme";
import { Button } from "../ui/button";
import { Face } from "../ui/face";
import { Group, Row } from "../ui/row";

/**
 * Resources on day one (R4Phones3 for a member, R4Empty for an officer):
 * web's `resources/resources-empty.tsx`. A member is offered nothing; an
 * officer the ways files arrive, each opening today's Documents screen until
 * 3C6 and 3C11 build them in the new look.
 */
export function ResourcesEmpty({ viewer }: { viewer: ResourceViewer }) {
  const dayOne = resourcesDayOne(viewer);
  const officer = offersDayOne(dayOne);
  const go = () => router.push({ pathname: "/documents" });

  return (
    <View style={[styles.wrap, !officer && styles.member]}>
      <View style={[styles.words, !officer && styles.centred]}>
        <Text accessibilityRole="header" style={[styles.title, !officer && styles.centredText]}>
          {RESOURCES_WORDS.noDocuments}
        </Text>
        <Text style={[styles.line, !officer && styles.centredText]}>
          {officer ? RESOURCES_WORDS.dayOneOfficer : RESOURCES_WORDS.dayOneMember}
        </Text>
      </View>
      {officer ? (
        <>
          <Group>
            {dayOne.drive ? (
              <Row
                lead={<Face name={null} shape="thing" size="medium" symbol="drive" />}
                title={RESOURCES_WORDS.drive}
                meta={RESOURCES_WORDS.driveLine}
                trailing={
                  <Button size="base" label={RESOURCES_WORDS.connect} onPress={go} />
                }
              />
            ) : null}
            {dayOne.upload ? (
              <Row
                lead={<Face name={null} shape="thing" size="medium" symbol="upload" />}
                title={RESOURCES_WORDS.computer}
                meta={RESOURCES_WORDS.computerLine}
                trailing={
                  <Button size="base" label={RESOURCES_WORDS.upload} onPress={go} />
                }
              />
            ) : null}
            {dayOne.folder ? (
              <Row
                lead={<Face name={null} shape="thing" size="medium" symbol="folder" />}
                title={RESOURCES_WORDS.frappFolder}
                trailing={
                  <Button size="base" label={RESOURCES_WORDS.newFolder} onPress={go} />
                }
              />
            ) : null}
          </Group>
          <View style={styles.minutes}>
            <Face name={null} shape="thing" size="medium" symbol="minutes" />
            <Text style={[styles.line, styles.fill]}>
              {RESOURCES_WORDS.minutesLine}
            </Text>
          </View>
        </>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: space[5], paddingTop: space[4] },
  member: { paddingTop: space[16] },
  words: { gap: space[1.5], paddingHorizontal: size.screenInset },
  centred: { alignItems: "center" },
  centredText: { textAlign: "center" },
  title: { ...text("heading"), color: color.text },
  line: { ...text("label"), color: color.textMuted },
  minutes: {
    flexDirection: "row",
    alignItems: "center",
    gap: space[3],
    paddingHorizontal: size.screenInset,
  },
  fill: { flex: 1 },
});
