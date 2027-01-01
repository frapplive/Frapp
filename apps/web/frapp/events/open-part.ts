"use client";

import { useCallback } from "react";
import {
  minutesTranscriptWebHref,
  WEB_ADDRESS_PARAMS,
  type MinutesPart,
} from "@repo/validation";
import { useRouter } from "@repo/ui/web/page-move";
import { useAddress } from "../shell/use-address";

/**
 * Opens a part of a meeting: in the meeting's own pane, at the size it is,
 * with an arrow back. Its transcript takes the middle instead, so the minutes
 * can be read beside what was said.
 */
export function useOpenPart(): (
  /** The minutes', `null` for a meeting with none. */
  meetingId: string | null,
  part: MinutesPart,
) => void {
  const router = useRouter();
  const { push } = useAddress();
  return useCallback(
    (meetingId, part) =>
      part === "transcript" && meetingId
        ? router.push(minutesTranscriptWebHref(meetingId))
        : push({ [WEB_ADDRESS_PARAMS.events.part]: part }),
    [router, push],
  );
}
