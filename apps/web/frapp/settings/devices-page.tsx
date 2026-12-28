"use client";

import { failureLine } from "@repo/hooks/error-copy";
import { useState } from "react";
import { settingsPageById } from "@repo/hooks";
import { settingMark } from "@repo/hooks/settings-search";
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
import { Button } from "@repo/ui/web/button";
import { Dialog } from "@repo/ui/web/dialog";
import { Group } from "@repo/ui/web/group";
import { Row, RowValue } from "@repo/ui/web/row";
import { SectionHeader } from "@repo/ui/web/section-header";
import { EmptyLine } from "@repo/ui/web/empty-line";
import { ErrorCard } from "@repo/ui/web/error-card";
import { Skeleton, SkeletonHeading, SkeletonRow } from "@repo/ui/web/skeleton";
import { errorToast, toast } from "@repo/ui/web/toast";
import { Symbol } from "@repo/ui/web/symbol";

/** Each kind of device's symbol: a phone, a laptop, a globe (`N-PhoneStates`). */
const KIND_SYMBOL = {
  phone: "phoneApp",
  desktop: "desktopApp",
  browser: "browser",
} as const satisfies Record<DeviceKind, unknown>;

/**
 * Settings › Signed-in devices (Cutover 4.6, #6564): where a lost phone gets
 * signed out. This browser on its own, with no way to sign itself out; then
 * the others under the day each was last used, each with a plain Sign out. No
 * red: signing a device out loses nothing but a sign-in. "Sign out everywhere
 * else" is at the foot of them, asks first, and is there only while
 * another device is.
 *
 * No place is shown, only when (location is Paul's call, not made yet).
 * The phone's page is `apps/mobile/frapp/settings/devices-screen.tsx`.
 */
export function DevicesPage() {
  const devices = useSignedInDevices();
  const signOut = useSignOutDevice();
  const signOutOthers = useSignOutOtherDevices();
  const [asking, setAsking] = useState(false);

  if (devices.isPending) {
    return (
      <Skeleton label={settingsPageById("devices").title}>
        <div className="fr:flex fr:flex-col fr:gap-6">
          <Group>
            <SkeletonRow lead="none" size="compact" />
          </Group>
          <div className="fr:flex fr:flex-col fr:gap-1">
            <SkeletonHeading />
            <Group>
              <SkeletonRow lead="none" size="compact" />
              <SkeletonRow lead="none" size="compact" />
            </Group>
          </div>
        </div>
      </Skeleton>
    );
  }
  if (devices.isError) {
    return (
      <ErrorCard
        title={DEVICES_PAGE_WORDS.loadFailed}
        error={devices.error}
        onRetry={() => void devices.refetch()}
        retrying={devices.isFetching}
      />
    );
  }

  const list = devices.data;
  const { here, days } = devicesByDay(list);
  const signOutOne = (device: SignedInDevice) =>
    signOut.mutate(device.session_id, {
      // The hook has put the row back; say why, plainly.
      onError: (error) =>
        errorToast({
          line: failureLine(
            error,
            DEVICES_PAGE_WORDS.signOutFailed(device.label),
          ),
          track: "devices-page: sign out failed",
        }),
    });
  const signOutEverywhereElse = () => {
    setAsking(false);
    signOutOthers.mutate(undefined, {
      onSuccess: (count) =>
        toast({
          line: DEVICES_PAGE_WORDS.everywhereElseDone(count),
          track: "devices-page: everywhere else done",
        }),
      onError: (error) =>
        errorToast({
          line: failureLine(error, DEVICES_PAGE_WORDS.everywhereElseFailed),
          track: "devices-page: everywhere else failed",
        }),
    });
  };

  return (
    <div
      {...settingMark("signed-in-devices")}
      className="fr:flex fr:flex-col fr:gap-6"
    >
      {list.length === 0 ? <EmptyLine line={DEVICES_PAGE_WORDS.none} /> : null}
      {here ? (
        <Group>
          <DeviceRow device={here} />
        </Group>
      ) : null}
      {days.map((day) => (
        <section key={day.title} className="fr:flex fr:flex-col fr:gap-1">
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
        </section>
      ))}
      {hasOtherDevices(list) ? (
        <div className="fr:flex fr:justify-center">
          <Button
            label={DEVICES_PAGE_WORDS.everywhereElse}
            {...settingMark("sign-out-everywhere")}
            pending={signOutOthers.isPending}
            onClick={() => setAsking(true)}
          />
        </div>
      ) : null}
      <Dialog
        open={asking}
        onOpenChange={setAsking}
        title={DEVICES_PAGE_WORDS.everywhereElseTitle}
        line={DEVICES_PAGE_WORDS.everywhereElseLine}
        actions={
          <>
            <Button
              label={CONTROL_WORDS.cancel}
              size="small"
              onClick={() => setAsking(false)}
            />
            <Button
              label={DEVICES_PAGE_WORDS.signOut}
              size="small"
              variant="main"
              onClick={signOutEverywhereElse}
            />
          </>
        }
      />
    </div>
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
  const glyph = KIND_SYMBOL[kind];
  return (
    <Row
      size="compact"
      lead={<Symbol name={glyph} size="regular" />}
      title={onSignOut ? device.label : DEVICES_PAGE_WORDS.thisDevice[kind]}
      trailing={
        onSignOut ? (
          <Button
            label={DEVICES_PAGE_WORDS.signOut}
            size="small"
            variant="plain"
            says={DEVICES_PAGE_WORDS.signOutLabel(device.label)}
            onClick={onSignOut}
          />
        ) : (
          <RowValue>{device.label}</RowValue>
        )
      }
    />
  );
}
