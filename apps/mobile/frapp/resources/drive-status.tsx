import { useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import * as WebBrowser from "expo-web-browser";
import {
  DRIVE_STATUS_WORDS,
  RESOURCES_WORDS,
  driveFolderLine,
  driveShortfallNote,
  driveSyncState,
  useConnectGoogleDrive,
  useGoogleDriveStatus,
  useSyncGoogleDrive,
  type DriveSyncState,
} from "@repo/hooks";
import { errorCopy, failureLine } from "@repo/hooks/error-copy";
import { useFieldFailure } from "@repo/hooks/use-failure-line";
import { featurePage } from "@repo/hooks/settings-feature-page";
import { settingsPageRoute } from "../shell/places";
import { useShellNav } from "../shell/use-shell-nav";
import { color, size, space, text } from "../theme";
import { Button } from "../ui/button";
import { useFailureToast } from "../ui/failure-toast";
import { Symbol } from "../ui/symbol";
import { touchReach } from "../ui/touch";
import { Dialog } from "../ui/dialog";
import { Field, TextField } from "../ui/field";
import { Sheet } from "../ui/sheet";
import { errorToast, toast } from "../ui/toast";

const STATE_TINT: Record<DriveSyncState, string> = {
  current: color.ok,
  copying: color.warn,
  lost: color.bad,
};

/**
 * The Drive symbol in Resources' header on the phone (3C11, #7303): web's
 * `resources/drive-status.tsx`, opening a sheet with the same words. For
 * whoever manages the chapter's Drive folder once one is connected.
 */
export function DriveStatusButton({ enabled }: { enabled: boolean }) {
  const status = useGoogleDriveStatus({ enabled });
  const sync = useSyncGoogleDrive();
  const [open, setOpen] = useState(false);
  const go = useShellNav();
  const connection = status.data?.connection ?? null;
  if (!enabled || !status.data?.available || !connection) return null;
  const state = driveSyncState(connection, sync.isPending);
  const shortfall = driveShortfallNote(connection);

  const ask = () =>
    sync.mutate(undefined, {
      onSuccess: () => toast({ line: DRIVE_STATUS_WORDS.asked }),
      onError: (error) =>
        errorToast({
          line: failureLine(error, DRIVE_STATUS_WORDS.cantAsk, {
            serverWritesForMembers: true,
          }),
        }),
    });

  return (
    <>
      {/* The symbol in its state's colour; the words open with it. */}
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={DRIVE_STATUS_WORDS.states[state]}
        hitSlop={touchReach(size.control, { width: size.control })}
        style={styles.symbol}
        onPress={() => setOpen(true)}
      >
        <Symbol name="drive" tint={STATE_TINT[state]} />
      </Pressable>
      <Sheet
        open={open}
        onClose={() => setOpen(false)}
        label={DRIVE_STATUS_WORDS.label}
      >
        <View style={styles.body}>
          <Text style={[styles.state, { color: STATE_TINT[state] }]}>
            {DRIVE_STATUS_WORDS.states[state]}
          </Text>
          <Text style={styles.name}>{connection.folder_name}</Text>
          <Text style={styles.line}>
            {state === "lost"
              ? DRIVE_STATUS_WORDS.lostLine(status.data.service_account_email)
              : driveFolderLine(connection)}
          </Text>
          {shortfall ? <Text style={styles.line}>{shortfall}</Text> : null}
          <View style={styles.actions}>
            {state !== "lost" ? (
              <Button
                variant="main"
                size="base"
                label={DRIVE_STATUS_WORDS.checkAgain}
                pending={sync.isPending || connection.syncing}
                onPress={ask}
              />
            ) : null}
            <Button
              size="base"
              symbol="opens"
              label={DRIVE_STATUS_WORDS.openFolder}
              onPress={() =>
                void WebBrowser.openBrowserAsync(connection.folder_url).catch(
                  () => errorToast({ line: RESOURCES_WORDS.cantOpen }),
                )
              }
            />
            {/* Drive's own settings: Settings › Chapter › Resources (3F8). */}
            <Button
              size="base"
              symbol="settings"
              label={DRIVE_STATUS_WORDS.settings}
              onPress={() => {
                setOpen(false);
                go(
                  settingsPageRoute(featurePage("resources"), {
                    tab: "documents",
                    view: "drive",
                  }),
                );
              }}
            />
          </View>
        </View>
      </Sheet>
    </>
  );
}

/** Connect on day one (R4Phones3's officer twin): web's `ConnectDriveDialog`. */
export function ConnectDriveDialog({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}) {
  if (!open) return null;
  return <ConnectForm onClose={onClose} />;
}

function ConnectForm({ onClose }: { onClose: () => void }) {
  const status = useGoogleDriveStatus();
  const connect = useConnectGoogleDrive();
  const [link, setLink] = useState("");
  const { error, failure, say, clear } = useFieldFailure();
  const trimmed = link.trim();

  const submit = () => {
    if (!trimmed || connect.isPending) return;
    clear();
    connect.mutate(
      { folderLink: trimmed },
      {
        onSuccess: () => {
          toast({ line: DRIVE_STATUS_WORDS.connected });
          onClose();
        },
        onError: (caught) =>
          say(
            caught,
            errorCopy(caught, DRIVE_STATUS_WORDS.cantConnect, {
              serverWritesForMembers: true,
            }),
            DRIVE_STATUS_WORDS.cantConnect,
          ),
      },
    );
  };
  useFailureToast(failure, {
    track: "drive-status: connect failed",
    retry: submit,
  });

  return (
    <Dialog
      open
      title={DRIVE_STATUS_WORDS.connectTitle}
      line={DRIVE_STATUS_WORDS.connectLine(
        status.data?.service_account_email ?? null,
      )}
      onClose={onClose}
      actions={
        <>
          <Button
            variant="quiet"
            size="base"
            label={RESOURCES_WORDS.cancel}
            onPress={onClose}
          />
          <Button
            variant="main"
            size="base"
            label={DRIVE_STATUS_WORDS.connect}
            pending={connect.isPending}
            unmet={trimmed ? null : DRIVE_STATUS_WORDS.folderLink}
            onPress={submit}
          />
        </>
      }
    >
      <Field label={DRIVE_STATUS_WORDS.folderLink} error={error}>
        <TextField
          size="base"
          autoFocus
          value={link}
          placeholder={DRIVE_STATUS_WORDS.folderLinkPlaceholder}
          autoCapitalize="none"
          autoCorrect={false}
          onChangeText={(next) => {
            setLink(next);
            clear();
          }}
          onSubmitEditing={submit}
          returnKeyType="done"
        />
      </Field>
    </Dialog>
  );
}

const styles = StyleSheet.create({
  symbol: {
    width: size.control,
    height: size.control,
    alignItems: "center",
    justifyContent: "center",
  },
  body: { gap: space[1.5] },
  state: { ...text("label") },
  name: { ...text("body"), color: color.text },
  line: { ...text("meta"), color: color.textMuted },
  actions: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: space[2],
    paddingTop: space[2],
  },
});
