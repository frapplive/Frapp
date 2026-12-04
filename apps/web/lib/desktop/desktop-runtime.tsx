"use client";

import { useSyncExternalStore } from "react";
import {
  useDesktopRuntime,
  type NotificationLink,
} from "@/lib/desktop/use-desktop-runtime";
import { desktopBridge } from "@/lib/desktop/bridge";

// The bridge is set by the shell's preload before the page runs and never
// changes, so there is nothing to subscribe to.
const never = () => () => {};
const inDesktopApp = () => desktopBridge() !== null;
const onServer = () => false;

function Runtime({ linkFor }: { linkFor?: NotificationLink }): null {
  useDesktopRuntime(linkFor);
  return null;
}

/**
 * The desktop app's icon count and system notifications (#4842), mounted
 * once in each look beside its gates: by today's `dashboard-shell.tsx`, and
 * by the new look's layout (`app/(frapp)/x/layout.tsx`, #6723). Renders
 * nothing, and in a browser runs nothing: the reads `useDesktopRuntime`
 * subscribes to stay out of every web member's shell. `linkFor` is where a
 * notification's click goes in that look (`useDesktopRuntime`).
 */
export function DesktopRuntime({ linkFor }: { linkFor?: NotificationLink }) {
  const desktop = useSyncExternalStore(never, inDesktopApp, onServer);
  return desktop ? <Runtime linkFor={linkFor} /> : null;
}
