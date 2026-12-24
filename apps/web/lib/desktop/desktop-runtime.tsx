"use client";

import { useSyncExternalStore } from "react";
import {
  useDesktopRuntime,
  type OpenNotification,
} from "@/lib/desktop/use-desktop-runtime";
import { desktopBridge } from "@/lib/desktop/bridge";

// The bridge is set by the shell's preload before the page runs and never
// changes, so there is nothing to subscribe to.
const never = () => () => {};
const inDesktopApp = () => desktopBridge() !== null;
const onServer = () => false;

function Runtime({ openRow }: { openRow: OpenNotification }): null {
  useDesktopRuntime(openRow);
  return null;
}

/**
 * The desktop app's icon count and system notifications (#4842), mounted
 * once, by the app's layout beside its gate (`app/(frapp)/(shell)/layout.tsx`,
 * #6723). Renders nothing, and in a browser runs nothing: the reads
 * `useDesktopRuntime` subscribes to stay out of every web member's shell.
 * `openRow` is what a notification's click opens (`useDesktopRuntime`).
 */
export function DesktopRuntime({ openRow }: { openRow: OpenNotification }) {
  const desktop = useSyncExternalStore(never, inDesktopApp, onServer);
  return desktop ? <Runtime openRow={openRow} /> : null;
}
