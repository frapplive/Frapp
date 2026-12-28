import { failureLine } from "@repo/hooks/error-copy";
import { useState } from "react";
import { StyleSheet, View } from "react-native";
import { settingsPageById, settingTestId } from "@repo/hooks";
import {
  DEVICES_PAGE_WORDS,
  deviceKind,
  devicesByDay,
  hasOtherDevices,
  useSignOutDevice,
  useSignOutOtherDevices,
  useSignedInDevices,
  type DeviceKind,
  type SignedInDevice,
} from "@repo/hooks/signed-in-devices";
import { CONTROL_WORDS } from "@repo/validation";
import type { SymbolName } from "@repo/theme/symbols";
import { space } from "@repo/theme/phone";
import { Button } from "@repo/ui/phone/button";
import { Dialog } from "@repo/ui/phone/dialog";
import { Header } from "../ui/header";
import { Group } from "@repo/ui/phone/group";
import { Row } from "@repo/ui/phone/row";
import { Screen } from "../ui/screen";
import { SectionHeader } from "@repo/ui/phone/section-header";
import { EmptyLine } from "@repo/ui/phone/empty-line";
import { ErrorCard } from "@repo/ui/phone/error-card";
import {
  Skeleton,
  SkeletonHeading,
  SkeletonRow,
} from "@repo/ui/phone/skeleton";
import { Symbol } from "@repo/ui/phone/symbol";
import { errorToast, toast } from "@repo/ui/phone/toast";
import { SETTINGS_LIST_TITLES } from "./settings-list";

/** Each kind of device's symbol: a phone, a laptop, a globe (`N-PhoneStates`). */
const KIND_SYMBOL: Readonly<Record<DeviceKind, SymbolName>> = {
  phone: "phoneApp",
  desktop: "desktopApp",
  browser: "browser",
};

/**
 * Settings › Signed-in devices on the phone (Cutover 4.6, #6564), the same
 * rows in the same order and words as web's page
 * (`apps/web/frapp/settings/devices-page.tsx`): this phone on its own, with no
 * way to sign itself out; then the others under the day each was last used,
 * each with a plain Sign out; and at the foot "Sign out everywhere else",
 * which asks first and is there only while another device is. No place is
 * shown, only when.
 *
 * It decides nothing by the viewer's grants, so it waits only on its own
 * read, holding its shape until then.
 */
export function DevicesScreen() {
  const devices = useSignedInDevices();
  const signOut = useSignOutDevice();
  const signOutOthers = useSignOutOtherDevices();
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
  const { here, days } = devicesByDay(list ?? []);
  return (
    <Screen
      bar={{ backTo: SETTINGS_LIST_TITLES.personal }}
      refreshable
      foot={
        hasOtherDevices(list) ? (
          <View
            style={styles.everywhere}
            testID={settingTestId("sign-out-everywhere")}
          >
            <Button
              label={DEVICES_PAGE_WORDS.everywhereElse}
              pending={signOutOthers.isPending}
              onPress={() => setAsking(true)}
            />
          </View>
        ) : undefined
      }
      header={<Header title={title} />}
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
                <SkeletonRow lead="none" size="compact" />
              </Group>
              <View>
                <SkeletonHeading />
                <Group>
                  <SkeletonRow lead="none" size="compact" />
                  <SkeletonRow lead="none" size="compact" />
                </Group>
              </View>
            </View>
          </Skeleton>
        )
      ) : (
        <View style={styles.groups} testID={settingTestId("signed-in-devices")}>
          {list.length === 0 ? (
            <EmptyLine line={DEVICES_PAGE_WORDS.none} />
          ) : null}
          {here ? (
            <Group>
              <DeviceRow device={here} />
            </Group>
          ) : null}
          {days.map((day) => (
            <View key={day.title}>
              <SectionHeader title={day.title} count={day.devices.length} />
              <Group>
                {day.devices.map((device) => (
                  <DeviceRow
                    key={device.session_id}
                    device={device}
                    onSignOut={() => signOutOne(device)}
                  />
                ))}
              </Group>
            </View>
          ))}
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
              label={CONTROL_WORDS.cancel}
              onPress={() => setAsking(false)}
            />
            <Button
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

/** A device, and how to sign it out unless it is the one in your hand. */
function DeviceRow({
  device,
  onSignOut,
}: {
  device: SignedInDevice;
  onSignOut?: () => void;
}) {
  const kind = deviceKind(device);
  return (
    <Row
      size="compact"
      lead={<Symbol name={KIND_SYMBOL[kind]} />}
      title={onSignOut ? device.label : DEVICES_PAGE_WORDS.thisDevice[kind]}
      value={onSignOut ? undefined : device.label}
      trailing={
        onSignOut ? (
          <Button
            size="small"
            variant="plain"
            label={DEVICES_PAGE_WORDS.signOut}
            says={DEVICES_PAGE_WORDS.signOutLabel(device.label)}
            onPress={onSignOut}
          />
        ) : undefined
      }
    />
  );
}

const styles = StyleSheet.create({
  groups: { gap: space[4] },
  everywhere: { alignItems: "center" },
});
