"use client";

import {
  queryOptions,
  useMutation,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import type { components } from "@repo/api-sdk";
import { formatDay } from "@repo/formatting";
import { useFrappClient, type FrappClient } from "./use-frapp-client";

/**
 * Signed-in devices (#6564; `spec/behavior/onboarding.md` § Signed-in devices),
 * for both apps' Settings page and the phone's "Signed in on this iPhone"
 * card: the devices the viewer is signed in on, and signing one out.
 */
export type SignedInDevice = components["schemas"]["MemberDeviceDto"];

/** Under the viewer's `["user", "me"]`, so signing out clears it with the rest. */
const signedInDevicesQueryKey = () => ["user", "me", "devices"] as const;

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

/** The viewer's devices as the page lists them: this one, then the rest by day. */
export type DevicesByDay = {
  here: SignedInDevice | null;
  days: { title: string; devices: SignedInDevice[] }[];
};

/**
 * This device on its own, then the others under the day each was last used:
 * "Today", "November 2", or "Signed in" when nothing says, in the viewer's
 * own time zone. They keep the list's order, the most recently used first.
 * `now` is for specs.
 */
export function devicesByDay(
  devices: readonly SignedInDevice[],
  now: Date = new Date(),
): DevicesByDay {
  const days = new Map<string, SignedInDevice[]>();
  for (const device of devices) {
    if (device.current) continue;
    const title = lastUsedDay(device, now);
    days.set(title, [...(days.get(title) ?? []), device]);
  }
  return {
    here: devices.find((device) => device.current) ?? null,
    days: [...days].map(([title, list]) => ({ title, devices: list })),
  };
}

function lastUsedDay(device: SignedInDevice, now: Date): string {
  const seen = new Date(device.last_seen_at ?? "");
  if (Number.isNaN(seen.getTime())) return DEVICES_PAGE_WORDS.dayUnknown;
  if (seen.toDateString() === now.toDateString()) {
    return DEVICES_PAGE_WORDS.today;
  }
  return formatDay(seen, now) ?? DEVICES_PAGE_WORDS.dayUnknown;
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
  /** The device in your hand, by what it is. */
  thisDevice: {
    phone: "This phone",
    desktop: "This computer",
    browser: "This browser",
  } satisfies Record<DeviceKind, string>,
  today: "Today",
  /** Over the devices nothing says a day for. */
  dayUnknown: "Signed in",
  signOut: "Sign out",
  signOutLabel: (label: string) => `Sign out ${label}`,
  signOutFailed: (label: string) => `Couldn't sign out ${label}.`,
  everywhereElse: "Sign out everywhere else",
  everywhereElseTitle: "Sign out everywhere else?",
  everywhereElseLine: "Every device but this one is signed out.",
  everywhereElseDone: (count: number) =>
    count === 0
      ? "No other devices were signed in"
      : `Signed out ${count} ${count === 1 ? "device" : "devices"}`,
  everywhereElseFailed: "Couldn't sign out your other devices.",
  loadFailed: "Couldn't load your devices",
  none: "No signed-in devices to show.",
} as const;

/** Whether "Sign out everywhere else" has anything to sign out. */
export function hasOtherDevices(
  devices: readonly Pick<SignedInDevice, "current">[] | undefined,
): boolean {
  return !!devices?.some((device) => !device.current);
}
