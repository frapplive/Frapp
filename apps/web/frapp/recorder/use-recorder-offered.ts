"use client";

import { useSyncExternalStore } from "react";
import { useMyPermissions } from "@repo/hooks";
import { RECORDER_KEY_PREFIX } from "@repo/hooks/recorder-store";
import { can } from "@repo/validation";
import { canRecordHere } from "./can-record";

const never = () => () => {};

/** Whether this browser still remembers a recording, whoever made it. */
function remembersOne(): boolean {
  try {
    return Object.keys(localStorage).some((key) =>
      key.startsWith(RECORDER_KEY_PREFIX),
    );
  } catch {
    return false;
  }
}

/**
 * Whether this window runs the meeting recorder (#8011): for whoever may
 * record minutes, and for as long as the browser remembers a recording, so
 * one whose maker lost the permission is still sent, or deleted once its
 * days are up. Nobody else loads any of it.
 */
export function useRecorderOffered(): boolean {
  const permissions = useMyPermissions().data?.permissions as
    readonly string[] | undefined;
  const here = useSyncExternalStore(never, canRecordHere, () => false);
  const remembers = useSyncExternalStore(never, remembersOne, () => false);
  return here && (remembers || can("meetings:record", permissions));
}
