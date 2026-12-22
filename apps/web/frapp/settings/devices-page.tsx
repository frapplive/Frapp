"use client";

import { failureLine } from "@repo/hooks/error-copy";
import { useState } from "react";
import { settingsPageById, useCurrentUser } from "@repo/hooks";
import { settingMark } from "@repo/hooks/settings-search";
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
import { Button } from "../ui/button";
import { Dialog } from "../ui/dialog";
import { Face } from "../ui/face";
import { Group, Row } from "../ui/row";
import { EmptyLine, ErrorCard, Skeleton, SkeletonRow } from "../ui/states";
import { S } from "../ui/symbol";
import { errorToast, toast } from "../ui/toast";

type Me = { display_name?: string | null; avatar_url?: string | null };

/** Each kind of device's symbol: a phone, a laptop, a globe (`N-PhoneStates`). */
const KIND_SYMBOL = {
  phone: S.phoneApp,
  desktop: S.desktopApp,
  browser: S.browser,
} as const satisfies Record<DeviceKind, unknown>;

/**
 * Settings › Signed-in devices (Cutover 4.6, #6564; `N-PhoneStates`' last
 * frame): where a lost phone gets signed out. Your room heads the page with
 * how many devices it is open on, then one row per device, the one in your
 * hand first with "Here" and no way to sign itself out, the others each
 * with when it was last used and a plain Sign out. No red: signing a device
 * out loses nothing but a sign-in. "Sign out everywhere else" asks first,
 * and is there only while another device is.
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
            <SkeletonRow lead="person" />
          </Group>
          <Group>
            <SkeletonRow lead="thing" />
            <SkeletonRow lead="thing" />
          </Group>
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
    <div className="fr:flex fr:flex-col fr:gap-6">
      <RoomTile count={list.length} />
      {list.length === 0 ? (
        <EmptyLine>{DEVICES_PAGE_WORDS.none}</EmptyLine>
      ) : (
        <Group {...settingMark("signed-in-devices")}>
          {list.map((device) => {
            const Glyph = KIND_SYMBOL[deviceKind(device)];
            return (
              <Row
                key={device.session_id}
                lead={
                  <span className="fr:grid fr:size-face-medium fr:shrink-0 fr:place-items-center fr:rounded-tile fr:bg-fill-active fr:text-text">
                    <Glyph aria-hidden="true" className="fr:size-icon" />
                  </span>
                }
                title={device.label}
                meta={deviceLine(device)}
                trailing={
                  device.current ? (
                    <span className="fr:text-meta fr:text-accent-text">
                      {DEVICES_PAGE_WORDS.here}
                    </span>
                  ) : (
                    <Button
                      size="small"
                      aria-label={DEVICES_PAGE_WORDS.signOutLabel(device.label)}
                      onClick={() => signOutOne(device)}
                    >
                      {DEVICES_PAGE_WORDS.signOut}
                    </Button>
                  )
                }
              />
            );
          })}
        </Group>
      )}
      {hasOtherDevices(list) ? (
        <div className="fr:flex fr:justify-center">
          <Button
            {...settingMark("sign-out-everywhere")}
            pending={signOutOthers.isPending}
            onClick={() => setAsking(true)}
          >
            {DEVICES_PAGE_WORDS.everywhereElse}
          </Button>
        </div>
      ) : null}
      <Dialog
        open={asking}
        onOpenChange={setAsking}
        title={DEVICES_PAGE_WORDS.everywhereElseTitle}
        line={DEVICES_PAGE_WORDS.everywhereElseLine}
        actions={
          <>
            <Button size="small" onClick={() => setAsking(false)}>
              {CONTROL_WORDS.cancel}
            </Button>
            <Button size="small" variant="main" onClick={signOutEverywhereElse}>
              {DEVICES_PAGE_WORDS.signOut}
            </Button>
          </>
        }
      />
    </div>
  );
}

/** Your room, lit, with your face in it: whose devices these are, and how many. */
function RoomTile({ count }: { count: number }) {
  const me = useCurrentUser().data as Me | undefined;
  const name = me?.display_name ?? null;
  return (
    <div className="fr:flex fr:items-center fr:gap-3.5 fr:rounded-group fr:border fr:border-line fr:bg-raised fr:p-3.5">
      <span className="fr:grid fr:shrink-0 fr:place-items-center fr:rounded-group fr:border fr:border-accent-primary fr:bg-radial fr:from-house-lit-core fr:to-house-lit fr:p-2">
        <Face name={name} src={me?.avatar_url} size="large" />
      </span>
      <span className="fr:flex fr:min-w-0 fr:flex-col fr:gap-0.5">
        <span className="fr:truncate fr:text-body fr:font-semibold fr:text-text">
          {name}
        </span>
        <span className="fr:text-meta fr:text-text-muted">
          {DEVICES_PAGE_WORDS.openOn(count)}
        </span>
      </span>
    </div>
  );
}
