"use client";

import {
  queryOptions,
  useMutation,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import type { components } from "@repo/api-sdk";
import { useFrappClient, type FrappClient } from "./use-frapp-client";

/**
 * Signed-in devices (#6564; `spec/behavior/onboarding.md` § Signed-in devices),
 * for both apps' Settings page and the phone's "Signed in on this iPhone"
 * card: the devices the viewer is signed in on, and signing one out.
 */
export type SignedInDevice = components["schemas"]["MemberDeviceDto"];

/** Under the viewer's `["user", "me"]`, so signing out clears it with the rest. */
export const signedInDevicesQueryKey = () => ["user", "me", "devices"] as const;

/** The read `useSignedInDevices` makes. */
export function signedInDevicesQuery(client: FrappClient) {
  return queryOptions({
    queryKey: signedInDevicesQueryKey(),
    queryFn: async ({ signal }) => {
      const { data, error } = await client.GET("/v1/users/me/devices", {
        signal,
      });
      if (error) throw error;
      return data.devices;
    },
    staleTime: 30_000,
  });
}

/** The viewer's devices: this one first, then the most recently used. */
export function useSignedInDevices(options?: { enabled?: boolean }) {
  const client = useFrappClient();
  return useQuery({
    ...signedInDevicesQuery(client),
    enabled: options?.enabled ?? true,
  });
}

/**
 * Signs one of the viewer's other devices out. Its row leaves the list at
 * once, and comes back if the call fails. A device that had already signed
 * out (404) counts as done.
 */
export function useSignOutDevice() {
  const client = useFrappClient();
  const queryClient = useQueryClient();
  const key = signedInDevicesQueryKey();
  return useMutation({
    mutationKey: ["user", "sign-out-device"],
    mutationFn: async (sessionId: string) => {
      const { error, response } = await client.DELETE(
        "/v1/users/me/devices/{sessionId}",
        { params: { path: { sessionId } } },
      );
      if (error && response.status !== 404) throw error;
    },
    onMutate: async (sessionId) => {
      await queryClient.cancelQueries({ queryKey: key });
      const before = queryClient.getQueryData<SignedInDevice[]>(key);
      queryClient.setQueryData<SignedInDevice[]>(key, (list) =>
        list?.filter((device) => device.session_id !== sessionId),
      );
      return { before };
    },
    onError: (_error, _sessionId, context) => {
      if (context?.before) queryClient.setQueryData(key, context.before);
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: key }),
  });
}

/** Signs out every device but this one. Resolves to how many. */
export function useSignOutOtherDevices() {
  const client = useFrappClient();
  const queryClient = useQueryClient();
  const key = signedInDevicesQueryKey();
  return useMutation({
    mutationKey: ["user", "sign-out-other-devices"],
    mutationFn: async () => {
      const { data, error } = await client.POST(
        "/v1/users/me/devices/sign-out-others",
      );
      if (error) throw error;
      return data.signed_out;
    },
    onSuccess: () => {
      queryClient.setQueryData<SignedInDevice[]>(key, (list) =>
        list?.filter((device) => device.current),
      );
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: key }),
  });
}

/**
 * "Last used November 2", "Used today", or "Signed in" when nothing says,
 * in the viewer's own time zone. `now` is for specs.
 */
export function lastUsedLine(
  device: Pick<SignedInDevice, "last_seen_at">,
  now: Date = new Date(),
): string {
  if (!device.last_seen_at) return "Signed in";
  const seen = new Date(device.last_seen_at);
  if (Number.isNaN(seen.getTime())) return "Signed in";
  if (seen.toDateString() === now.toDateString()) return "Used today";
  const sameYear = seen.getFullYear() === now.getFullYear();
  return `Last used ${seen.toLocaleDateString("en-US", {
    month: "long",
    day: "numeric",
    ...(sameYear ? {} : { year: "numeric" }),
  })}`;
}

/** What kind of thing a device is, for its symbol: a phone, a computer, a browser. */
export type DeviceKind = "phone" | "desktop" | "browser";

/**
 * A device's kind, by its app, else by its platform: the phone app is a
 * phone, the desktop app a computer, the web a browser (`N-PhoneStates`'
 * Signed-in devices draws a phone, a laptop and a globe). A session from
 * before signed-in devices began has no app, so its platform decides, and
 * with neither it is drawn as a browser.
 */
export function deviceKind(
  device: Pick<SignedInDevice, "app" | "platform">,
): DeviceKind {
  if (device.app === "mobile") return "phone";
  if (device.app === "desktop") return "desktop";
  if (device.app === "web") return "browser";
  if (device.platform === "ios" || device.platform === "android") {
    return "phone";
  }
  if (
    device.platform === "mac" ||
    device.platform === "windows" ||
    device.platform === "linux"
  ) {
    return "desktop";
  }
  return "browser";
}

/**
 * Settings › Signed-in devices (#6564; `N-PhoneStates`' last frame), the
 * same words on web and the phone. No place is named: a device says when it
 * was used, not where (location is not shown until Paul says so).
 */
export const DEVICES_PAGE_WORDS = {
  /** Under your name on the room tile that heads the page. */
  openOn: (count: number) =>
    `Your room is open on ${count} ${count === 1 ? "device" : "devices"}`,
  /** The device in your hand's second line, by what it is. */
  thisDevice: {
    phone: "This phone",
    desktop: "This computer",
    browser: "This browser",
  } satisfies Record<DeviceKind, string>,
  /** On the right of the device in your hand, which can't sign itself out here. */
  here: "Here",
  signOut: "Sign out",
  signOutLabel: (label: string) => `Sign out ${label}`,
  signOutFailed: (label: string) => `Couldn't sign out ${label}. Try again.`,
  everywhereElse: "Sign out everywhere else",
  everywhereElseTitle: "Sign out everywhere else?",
  everywhereElseLine:
    "Every device but this one is signed out, and needs your sign-in again to open Frapp.",
  everywhereElseDone: (count: number) =>
    count === 0
      ? "No other devices were signed in"
      : `Signed out ${count} ${count === 1 ? "device" : "devices"}`,
  everywhereElseFailed: "Couldn't sign out your other devices. Try again.",
  loadFailed: "Couldn't load your devices",
  none: "No signed-in devices to show.",
} as const;

/** A device's second line: "This phone" for the one in your hand, else when it was last used. */
export function deviceLine(
  device: Pick<SignedInDevice, "app" | "platform" | "current" | "last_seen_at">,
  now: Date = new Date(),
): string {
  return device.current
    ? DEVICES_PAGE_WORDS.thisDevice[deviceKind(device)]
    : lastUsedLine(device, now);
}

/** Whether "Sign out everywhere else" has anything to sign out. */
export function hasOtherDevices(
  devices: readonly Pick<SignedInDevice, "current">[] | undefined,
): boolean {
  return !!devices?.some((device) => !device.current);
}
