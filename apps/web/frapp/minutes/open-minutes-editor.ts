"use client";

import { useCallback } from "react";
import { minutesEditorWebHref } from "@repo/validation";
import { useRouter } from "@repo/ui/web/page-move";

/** Opens minutes where they are written, over the page the press was on. */
export function useOpenMinutesEditor(): (meetingId: string) => void {
  const router = useRouter();
  return useCallback(
    (meetingId) => router.push(minutesEditorWebHref(meetingId)),
    [router],
  );
}
