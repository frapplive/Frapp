import { useState } from "react";
import { StyleSheet, View } from "react-native";
import { router } from "expo-router";
import * as WebBrowser from "expo-web-browser";
import { featurePage } from "@repo/hooks/settings-feature-page";
import {
  DRIVE_SETTINGS_WORDS as WORDS,
  RESOURCES_WORDS,
  useDriveSettings,
  type FeatureTab,
} from "@repo/hooks";
import { CONTROL_WORDS } from "@repo/validation";
import { useConnection } from "@/lib/connection/use-connection";
import { ConnectDriveDialog } from "../resources/drive-status";
import { settingsPageRoute } from "../shell/places";
import { useShellNav } from "../shell/use-shell-nav";
import { color, space } from "../theme";
import { Button } from "../ui/button";
import { Dialog } from "../ui/dialog";
import { Header } from "../ui/header";
import { Group, Row } from "../ui/row";
import { Screen } from "../ui/screen";
import { ErrorCard } from "../ui/states";
import { Symbol } from "../ui/symbol";
import { toast } from "../ui/toast";
import {
  FeaturePageScreen,
  Footnote,
  type FeatureTabParts,
} from "./feature-page-screen";

/**
 * Settings › Chapter › Resources on the phone (3F8, #7450; R12Phones): the
 * same tabs, sections, words and order as web's
 * `apps/web/frapp/settings/resources-page.tsx`. Documents' Tools hold the
 * chapter's Google Drive folder, its own screen (`&view=drive`).
 */
export function ResourcesScreen({
  tab,
  can,
  straight,
}: {
  tab?: string;
  can?: string;
  straight?: boolean;
}) {
  return (
    <FeaturePageScreen
      id="resources"
      tab={tab}
      can={can}
      straight={straight}
      parts={resourcesParts}
    />
  );
}

const RESOURCES_TITLE = featurePage("resources").title;

function tell(line: string) {
  toast({ line });
}

function resourcesParts(tab: FeatureTab): FeatureTabParts {
  if (tab.id !== "documents") return {};
  return { tools: <DriveRow /> };
}

function DriveRow() {
  const open = useShellNav();
  const drive = useDriveSettings({ tell });
  if (!drive.manages) return null;
  return (
    <Group>
      <Row
        size="base"
        title={WORDS.title}
        meta={drive.value ?? undefined}
        trailing={<Symbol name="open" size="small" tint={color.textFaint} />}
        onOpen={() =>
          open(settingsPageRoute({ id: "resources" }, { view: "drive" }))
        }
      />
    </Group>
  );
}

/** The folder, its state, and Connect or Disconnect. */
export function DriveScreen() {
  const { isOffline } = useConnection();
  const drive = useDriveSettings({ tell });
  const [connecting, setConnecting] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const connection = drive.connection;

  let body = null;
  if (drive.status.isError) {
    body = (
      <ErrorCard
        title={WORDS.failed}
        error={drive.status.error}
        onRetry={() => void drive.status.refetch()}
      />
    );
  } else if (drive.status.data && !drive.available) {
    body = <Footnote>{WORDS.unavailable}</Footnote>;
  } else if (drive.status.data && !connection) {
    body = (
      <View style={styles.stack}>
        <Footnote>{WORDS.line}</Footnote>
        <Button
          variant="main"
          label={WORDS.connect}
          unmet={isOffline ? WORDS.offline : null}
          onPress={() => setConnecting(true)}
        />
      </View>
    );
  } else if (connection) {
    body = (
      <View style={styles.stack}>
        <Footnote>{WORDS.line}</Footnote>
        <Group>
          <Row
            size="base"
            title={connection.folder_name}
            meta={drive.stateLine ?? undefined}
          />
          <Row
            size="base"
            title={WORDS.access}
            meta={WORDS.accessLine}
            trailing={
              <Symbol name="open" size="small" tint={color.textFaint} />
            }
            onOpen={() => router.push({ pathname: "/documents" })}
          />
        </Group>
        <Button
          size="base"
          symbol="opens"
          label={WORDS.openFolder}
          onPress={() =>
            void WebBrowser.openBrowserAsync(connection.folder_url).catch(() =>
              toast({ line: RESOURCES_WORDS.cantOpen }),
            )
          }
        />
        <Button
          variant="quietDanger"
          label={WORDS.disconnect}
          unmet={isOffline ? WORDS.offline : null}
          onPress={() => setConfirming(true)}
        />
      </View>
    );
  }

  return (
    <Screen
      header={
        <Header lead="back" backTo={RESOURCES_TITLE} title={WORDS.title} />
      }
    >
      {body}
      <ConnectDriveDialog
        open={connecting}
        onClose={() => setConnecting(false)}
      />
      {confirming && connection ? (
        <Dialog
          open
          title={WORDS.disconnectTitle(connection.folder_name)}
          line={WORDS.disconnectLine}
          onClose={() => setConfirming(false)}
          actions={
            <>
              <Button
                variant="quiet"
                size="base"
                label={CONTROL_WORDS.cancel}
                onPress={() => setConfirming(false)}
              />
              <Button
                variant="danger"
                size="base"
                label={WORDS.disconnect}
                pending={drive.disconnecting}
                onPress={() =>
                  void drive.disconnect().then(() => setConfirming(false))
                }
              />
            </>
          }
        />
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  stack: { gap: space[4] },
});
