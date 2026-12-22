import { failureLine } from "@repo/hooks/error-copy";
import { useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { settingsPageById, settingTestId, useCurrentUser } from "@repo/hooks";
import {
  DEVICES_PAGE_WORDS,
  deviceKind,
  deviceLine,
  hasOtherDevices,
  useSignOutDevice,
  useSignOutOtherDevices,
  useSignedInDevices,
  type DeviceKind,
  type SignedInDevice,
} from "@repo/hooks/signed-in-devices";
import { CONTROL_WORDS } from "@repo/validation";
import type { SymbolName } from "@repo/theme/symbols";
import { color, radius, size, space, text } from "../theme";
import { Button } from "../ui/button";
import { Dialog } from "../ui/dialog";
import { Face } from "../ui/face";
import { Header } from "../ui/header";
import { useAccent } from "../ui/provider";
import { Group, Row } from "../ui/row";
import { Screen } from "../ui/screen";
import { EmptyLine, ErrorCard, Skeleton, SkeletonRow } from "../ui/states";
import { Symbol } from "../ui/symbol";
import { errorToast, toast } from "../ui/toast";
import { SETTINGS_LIST_TITLES } from "./settings-list";

type Me = { display_name?: string | null; avatar_url?: string | null };

/** Each kind of device's symbol: a phone, a laptop, a globe (`N-PhoneStates`). */
const KIND_SYMBOL: Readonly<Record<DeviceKind, SymbolName>> = {
  phone: "phoneApp",
  desktop: "desktopApp",
  browser: "browser",
};

/**
 * Settings › Signed-in devices on the phone (Cutover 4.6, #6564;
 * `N-PhoneStates`' last frame), the same rows in the same order and words
 * as web's page (`apps/web/frapp/settings/devices-page.tsx`): your room
 * heads it with how many devices it is open on; then one row per device,
 * this phone first with "Here" and no way to sign itself out, the others
 * with when each was last used and a plain Sign out; then "Sign out
 * everywhere else", which asks first and is there only while another
 * device is. No place is shown, only when.
 *
 * It decides nothing by the viewer's grants, so it waits only on its own
 * read, holding its shape until then.
 */
export function DevicesScreen() {
  const devices = useSignedInDevices();
  const signOut = useSignOutDevice();
  const signOutOthers = useSignOutOtherDevices();
  const accent = useAccent();
  const [asking, setAsking] = useState(false);
  const title = settingsPageById("devices").title;

  const signOutOne = (device: SignedInDevice) =>
    signOut.mutate(device.session_id, {
      // The hook has put the row back; say why, plainly.
      onError: (error) =>
        errorToast({
          line: failureLine(
            error,
            DEVICES_PAGE_WORDS.signOutFailed(device.label),
          ),
          track: "devices-screen: sign out failed",
        }),
    });
  const signOutEverywhereElse = () => {
    setAsking(false);
    signOutOthers.mutate(undefined, {
      onSuccess: (count) =>
        toast({
          line: DEVICES_PAGE_WORDS.everywhereElseDone(count),
          track: "devices-screen: everywhere else done",
        }),
      onError: (error) =>
        errorToast({
          line: failureLine(error, DEVICES_PAGE_WORDS.everywhereElseFailed),
          track: "devices-screen: everywhere else failed",
        }),
    });
  };

  const list = devices.data;
  return (
    <Screen
      refreshable
      header={
        <Header
          lead="back"
          backTo={SETTINGS_LIST_TITLES.personal}
          title={title}
        />
      }
    >
      {list === undefined ? (
        devices.isError ? (
          <ErrorCard
            title={DEVICES_PAGE_WORDS.loadFailed}
            error={devices.error}
            retrying={devices.isFetching}
            onRetry={() => void devices.refetch()}
          />
        ) : (
          <Skeleton label={title}>
            <View style={styles.groups}>
              <Group>
                <SkeletonRow lead="person" />
              </Group>
              <Group>
                <SkeletonRow lead="thing" size="base" />
                <SkeletonRow lead="thing" size="base" />
              </Group>
            </View>
          </Skeleton>
        )
      ) : (
        <View style={styles.groups}>
          <RoomTile count={list.length} />
          {list.length === 0 ? (
            <EmptyLine line={DEVICES_PAGE_WORDS.none} />
          ) : (
            <Group setting="signed-in-devices">
              {list.map((device) => (
                <Row
                  key={device.session_id}
                  size="base"
                  lead={
                    <View style={styles.kind}>
                      <Symbol name={KIND_SYMBOL[deviceKind(device)]} />
                    </View>
                  }
                  title={device.label}
                  meta={deviceLine(device)}
                  trailing={
                    device.current ? (
                      <Text style={[styles.here, { color: accent.text }]}>
                        {DEVICES_PAGE_WORDS.here}
                      </Text>
                    ) : (
                      <Button
                        size="base"
                        label={DEVICES_PAGE_WORDS.signOut}
                        accessibilityLabel={DEVICES_PAGE_WORDS.signOutLabel(
                          device.label,
                        )}
                        onPress={() => signOutOne(device)}
                      />
                    )
                  }
                />
              ))}
            </Group>
          )}
          {hasOtherDevices(list) ? (
            <View
              style={styles.everywhere}
              testID={settingTestId("sign-out-everywhere")}
            >
              <Button
                size="base"
                label={DEVICES_PAGE_WORDS.everywhereElse}
                pending={signOutOthers.isPending}
                onPress={() => setAsking(true)}
              />
            </View>
          ) : null}
        </View>
      )}
      <Dialog
        open={asking}
        title={DEVICES_PAGE_WORDS.everywhereElseTitle}
        line={DEVICES_PAGE_WORDS.everywhereElseLine}
        onClose={() => setAsking(false)}
        actions={
          <>
            <Button
              size="base"
              label={CONTROL_WORDS.cancel}
              onPress={() => setAsking(false)}
            />
            <Button
              size="base"
              variant="main"
              label={DEVICES_PAGE_WORDS.signOut}
              onPress={signOutEverywhereElse}
            />
          </>
        }
      />
    </Screen>
  );
}

/** Your room, lit, with your face in it: whose devices these are, and how many. */
function RoomTile({ count }: { count: number }) {
  const me = useCurrentUser().data as Me | undefined;
  const accent = useAccent();
  const name = me?.display_name ?? null;
  return (
    <View style={styles.tile}>
      <View style={[styles.room, { borderColor: accent.primary }]}>
        <Face name={name} src={me?.avatar_url} size="large" />
      </View>
      <View style={styles.words}>
        <Text style={styles.name} numberOfLines={1}>
          {name}
        </Text>
        <Text style={styles.line}>{DEVICES_PAGE_WORDS.openOn(count)}</Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  groups: { gap: space[4] },
  tile: {
    marginHorizontal: size.screenInset,
    flexDirection: "row",
    alignItems: "center",
    gap: space[3],
    padding: space[3],
    borderRadius: radius.pane,
    borderWidth: 1,
    borderColor: color.line,
    backgroundColor: color.pane,
  },
  room: {
    padding: space[2],
    borderRadius: radius.group,
    borderWidth: 1,
    backgroundColor: color.houseLit,
  },
  words: { flex: 1, gap: space[1] },
  name: { ...text("body", "semibold"), color: color.text },
  line: { ...text("meta"), color: color.textMuted },
  kind: {
    width: size.faceMedium,
    height: size.faceMedium,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: radius.tile,
    backgroundColor: color.fillActive,
  },
  here: { ...text("meta") },
  everywhere: { alignItems: "center" },
});
