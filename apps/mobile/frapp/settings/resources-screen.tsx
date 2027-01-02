import { useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import * as WebBrowser from "expo-web-browser";
import { featurePage } from "@repo/hooks/settings-feature-page";
import {
  DOCUMENT_TYPES_WORDS,
  DRIVE_SETTINGS_WORDS as WORDS,
  DRIVE_STATUS_WORDS,
  RESOURCES_WORDS,
  useDocumentTypesSettings,
  useDriveSettings,
  type FeatureTab,
} from "@repo/hooks";
import { DRIVE_ACCESS_WORDS } from "@repo/hooks/drive-access";
import { useDriveAccessSwitch } from "@repo/hooks/use-drive-access";
import { CONTROL_WORDS, OFFLINE_WORD } from "@repo/validation";
import { useConnection } from "@/lib/connection/use-connection";
import { ConnectDriveDialog } from "../resources/drive-status";
import { resourceAccessPath, settingsPageRoute } from "../shell/places";
import { useInFront } from "../shell/use-back-to";
import { useShellNav } from "../shell/use-shell-nav";
import { color, space, text } from "@repo/theme/phone";
import { Button } from "@repo/ui/phone/button";
import { CopyButton } from "@repo/ui/phone/copy-button";
import { Dialog } from "@repo/ui/phone/dialog";
import { AtInset } from "@repo/ui/phone/edge";
import { Header } from "../ui/header";
import { Group, GroupNote } from "@repo/ui/phone/group";
import { LockedHere } from "@repo/ui/phone/locked";
import { Row, RowArrow } from "@repo/ui/phone/row";
import { Screen } from "../ui/screen";
import { ErrorCard } from "@repo/ui/phone/error-card";
import { Switch } from "@repo/ui/phone/switch";
import { errorToast, tellAs } from "@repo/ui/phone/toast";
import { DocumentTypesScreen } from "./document-types";
import { FeaturePageScreen, type FeatureTabParts } from "./feature-page-screen";

/**
 * Settings › Chapter › Resources on the phone (3F8, #7450; R12Phones): the
 * same tabs, sections, words and order as web's
 * `apps/web/frapp/settings/resources-page.tsx`. Documents' Tools hold the
 * chapter's document types (`&view=document-types`, #7900) and its Google
 * Drive folder, its own screen (`&view=drive`), whose
 * Permissions row opens the connected folder's own (3C9's
 * `/resource-access`; 3C13, #7505) and whose switch makes access in Drive
 * follow Frapp, after its review (`&view=drive-access`, #6598). The phone
 * connects by link: Google's picker is a web page's
 * (`apps/web/lib/google-drive-picker.ts`).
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

const tell = tellAs("resources-screen: line");

function resourcesParts(tab: FeatureTab): FeatureTabParts {
  if (tab.id !== "documents") return {};
  return { tools: <DocumentsTools /> };
}

/** Document types for everyone the page shows to; Drive for who manages it. */
function DocumentsTools() {
  const drive = useDriveSettings({ tell });
  return (
    <Group>
      <DocumentTypesRow />
      {drive.manages ? <DriveRow value={drive.value} /> : null}
    </Group>
  );
}

function DocumentTypesRow() {
  const open = useShellNav();
  const { query, types } = useDocumentTypesSettings();
  return (
    <Row
      size="base"
      setting="document-types"
      title={DOCUMENT_TYPES_WORDS.title}
      value={
        query.data !== undefined
          ? DOCUMENT_TYPES_WORDS.count(types.length)
          : null
      }
      onOpen={() =>
        open(settingsPageRoute({ id: "resources" }, { view: "document-types" }))
      }
    />
  );
}

/** The chapter's document types, as their own screen (`&view=document-types`). */
export function ResourcesDocumentTypesScreen() {
  return <DocumentTypesScreen backTo={RESOURCES_TITLE} />;
}

function DriveRow({ value }: { value: string | null | undefined }) {
  const open = useShellNav();
  return (
    <Row
      size="base"
      setting="drive-folder"
      title={WORDS.title}
      value={value ?? null}
      onOpen={() =>
        open(settingsPageRoute({ id: "resources" }, { view: "drive" }))
      }
    />
  );
}

/**
 * The folder, its state, and Connect or Disconnect: web's
 * `resources/drive-settings.tsx` `DriveSettingsView`. The folder's "..."
 * (and a long press on it) holds Open in Google Drive and, last and rare,
 * Disconnect, which asks first (#7900).
 */
export function DriveScreen() {
  const { isOffline } = useConnection();
  const drive = useDriveSettings({ tell, withRootFolder: true });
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
    body = <GroupNote>{WORDS.unavailable}</GroupNote>;
  } else if (drive.status.data && !connection && !drive.canConnect) {
    body = <GroupNote>{WORDS.notConnected}</GroupNote>;
  } else if (drive.status.data && !connection) {
    body = (
      <AtInset>
        <Button
          variant="main"
          label={WORDS.connect}
          unmet={isOffline ? OFFLINE_WORD : null}
          onPress={() => setConnecting(true)}
        />
      </AtInset>
    );
  } else if (connection) {
    body = (
      <ConnectedFolder
        drive={drive}
        connection={connection}
        isOffline={isOffline}
        onDisconnect={() => setConfirming(true)}
      />
    );
  }

  return (
    <Screen
      bar={{ backTo: RESOURCES_TITLE }}

      header={<Header title={WORDS.title} />}
    >
      {body}
      <ConnectDriveDialog
        open={connecting}
        onClose={() => setConnecting(false)}
      />
      {confirming && connection ? (
        <Dialog
          track="resources-screen: disconnect title"
          open
          title={WORDS.disconnectTitle(connection.folder_name)}
          line={WORDS.disconnectLine}
          onClose={() => setConfirming(false)}
          actions={
            <>
              <Button
                variant="quiet"
                label={CONTROL_WORDS.cancel}
                onPress={() => setConfirming(false)}
              />
              <Button
                variant="danger"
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

/** The folder itself: its menu, its Permissions and who can open it in Drive. */
function ConnectedFolder({
  drive,
  connection,
  isOffline,
  onDisconnect,
}: {
  drive: ReturnType<typeof useDriveSettings>;
  connection: NonNullable<ReturnType<typeof useDriveSettings>["connection"]>;
  isOffline: boolean;
  onDisconnect: () => void;
}) {
  const open = useShellNav();
  const inFront = useInFront();
  const access = useDriveAccessSwitch({
    tell,
    onReview: () => {
      if (!inFront()) return;
      open(settingsPageRoute({ id: "resources" }, { view: "drive-access" }));
    },
  });
  const root = drive.rootFolder;
  const address = drive.status.data?.service_account_email;
  const openFolder = () =>
    void WebBrowser.openBrowserAsync(connection.folder_url).catch(() =>
      errorToast({ line: RESOURCES_WORDS.cantOpen }),
    );
  return (
    <AtInset style={styles.stack}>
      <Group>
        <Row
          size="base"
          title={connection.folder_name}
          meta={drive.stateLine ?? undefined}
          menu={[
            {
              label: WORDS.openFolder,
              icon: "drive",
              opens: true,
              onSelect: openFolder,
            },
            "separator",
            {
              label: WORDS.disconnect,
              icon: "disconnect",
              danger: true,
              disabled: isOffline,
              detail: isOffline ? WORDS.offline : undefined,
              onSelect: onDisconnect,
            },
          ]}
          more
        />
        {/* Until the first pass has made the folder, there is nothing to set. */}
        {root ? (
          <Row
            size="base"
            title={WORDS.access}
            trailing={<RowArrow />}
            onOpen={() => open(resourceAccessPath(root.id))}
          />
        ) : null}
        {access.shown ? (
          <Row
            size="base"
            title={DRIVE_ACCESS_WORDS.follow}
            meta={access.line ?? undefined}
            metaTone={access.warns ? "warn" : "muted"}
            wrap="whole"
            trailing={
              // A chat only chapter can't change this page, but it can still
              // turn this off.
              <LockedHere value={null}>
                <Switch
                  track="resources-screen: drive access"
                  label={DRIVE_ACCESS_WORDS.follow}
                  checked={access.on}
                  disabled={access.busy || isOffline}
                  onCheckedChange={access.flip}
                />
              </LockedHere>
            }
          />
        ) : null}
      </Group>
      <Button symbol="opens" label={WORDS.openFolder} onPress={openFolder} />
      <Dialog
        open={access.askingForEditor}
        title={DRIVE_ACCESS_WORDS.editorTitle}
        line={DRIVE_ACCESS_WORDS.editorLine}
        onClose={access.stopAsking}
        actions={
          <>
            <Button
              symbol="opens"
              label={WORDS.openFolder}
              onPress={openFolder}
            />
            <Button
              variant="main"
              label={DRIVE_ACCESS_WORDS.checkAgain}
              pending={access.busy}
              onPress={access.checkAgain}
            />
          </>
        }
      >
        {address ? (
          <View style={styles.address}>
            <Text style={styles.addressWords} selectable>
              {address}
            </Text>
            <CopyButton
              value={address}
              label={DRIVE_ACCESS_WORDS.copyAddress}
              failed={DRIVE_STATUS_WORDS.copyFailed}
            />
          </View>
        ) : null}
      </Dialog>
    </AtInset>
  );
}

const styles = StyleSheet.create({
  stack: { gap: space[4] },
  address: { flexDirection: "row", alignItems: "center", gap: space[2] },
  addressWords: { ...text("body"), color: color.text, flex: 1 },
});
