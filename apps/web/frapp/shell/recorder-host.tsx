"use client";

import { lazy, Suspense } from "react";
import { useRecorderOffered } from "@/frapp/recorder/use-recorder-offered";

const RecorderRunner = lazy(() => import("./recorder-runner"));

/**
 * The browser's meeting recorder, above every page (#8011), so a recording
 * goes on while the officer reads chat. Loaded only where it may be used
 * (`useRecorderOffered`): most members never record.
 */
export function RecorderHost() {
  return useRecorderOffered() ? (
    <Suspense fallback={null}>
      <RecorderRunner />
    </Suspense>
  ) : null;
}
