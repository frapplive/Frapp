import { useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { router } from "expo-router";
import {
  RESOURCES_WORDS,
  offersDayOne,
  resourcesDayOne,
  useGoogleDriveStatus,
  type ResourceViewer,
} from "@repo/hooks";
import { asRoute } from "@/lib/href";
import { resourceUploadPath } from "../shell/places";
import { color, size, space, text } from "../theme";
import { Button } from "../ui/button";
import { Face } from "../ui/face";
import { Group, Row } from "../ui/row";
import { ConnectDriveDialog } from "./drive-status";
import type { useResourceMenu } from "./resource-menu";

/**
 * Resources on day one (R4Phones3 for a member, R4Empty for an officer):
 * web's `resources/resources-empty.tsx`. A member is offered nothing; an
 * officer the ways files arrive: Connect asks for the Drive folder's link
 * (3C11, #7303), Upload pushes the upload and New folder opens its dialog
 * (3C6, #7298).
 */
export function ResourcesEmpty({
  viewer,
  menu,
}: {
  viewer: ResourceViewer;
  menu: ReturnType<typeof useResourceMenu>;
}) {
  const dayOne = resourcesDayOne(viewer);
  const officer = offersDayOne(dayOne);
  const [connecting, setConnecting] = useState(false);
  // Connect only where this server offers Google Drive, as today's Drive
  // panel decides (`driveFolderShown`).
  const drive = useGoogleDriveStatus({ enabled: dayOne.drive });
  const offersDrive = dayOne.drive && drive.data?.available === true;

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
            {offersDrive ? (
              <Row
                lead={<Face name={null} shape="thing" size="medium" symbol="drive" />}
                title={RESOURCES_WORDS.drive}
                meta={RESOURCES_WORDS.driveLine}
                trailing={
                  <Button size="small" label={RESOURCES_WORDS.connect}
                    onPress={() => setConnecting(true)}
                  />
                }
              />
            ) : null}
            {dayOne.upload ? (
              <Row
                lead={<Face name={null} shape="thing" size="medium" symbol="upload" />}
                title={RESOURCES_WORDS.computer}
                meta={RESOURCES_WORDS.computerLine}
                trailing={
                  <Button size="small" label={RESOURCES_WORDS.upload}
                    onPress={() => router.push(asRoute(resourceUploadPath(null)))}
                  />
                }
              />
            ) : null}
            {dayOne.folder ? (
              <Row
                lead={<Face name={null} shape="thing" size="medium" symbol="folder" />}
                title={RESOURCES_WORDS.frappFolder}
                trailing={
                  <Button size="small" label={RESOURCES_WORDS.newFolder}
                    onPress={() => menu.newFolder(null)}
                  />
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
      <ConnectDriveDialog open={connecting} onClose={() => setConnecting(false)} />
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
