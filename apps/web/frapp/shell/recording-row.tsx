"use client";

import { lazy, Suspense } from "react";
import { useRecorderOffered } from "@/frapp/recorder/use-recorder-offered";

const RecordingMark = lazy(() => import("./recording-mark"));

/**
 * The recording under way, at the sidebar's foot over the account
 * (`recording-mark.tsx`), for whoever's window records (#8011).
 */
export function RecordingRow({
  form,
  onOpen,
}: {
  form: "full" | "rail";
  onOpen: (href: string) => void;
}) {
  return useRecorderOffered() ? (
    <Suspense fallback={null}>
      <RecordingMark form={form} onOpen={onOpen} />
    </Suspense>
  ) : null;
}
