"use client";

import {
  CHAPTER_CHAT_WORDS,
  CHAT_REPORTS_NOTIFICATION_SCREEN,
  useChannels,
  usePermissionList,
} from "@repo/hooks";
import { asRows, type ChapterChannelRow } from "@repo/hooks/chapter-channels";
import { chatToolAccess } from "@repo/hooks/chapter-chat-model";
import { WEB_ADDRESS_PARAMS } from "@repo/validation";
import { useSearchParams } from "@repo/ui/web/page-move";
import { ReadNotices } from "../shell/read-notices";
import { Pane, PaneBody } from "../ui/pane";
import { usePaneFrame } from "../ui/pane-frame";
import { PaneHeader } from "../ui/pane-header";
import { Footnote } from "./footnote";
import { ReportQueue } from "./report-queue";

/**
 * A channel's reports, beside its conversation, from its Details (#7899).
 * They are the queue Settings › Chat keeps, this channel's alone, so what was
 * said around a reported message is in view while it is decided.
 */
export function ChannelReportsPage() {
  const channelId =
    useSearchParams().get(WEB_ADDRESS_PARAMS.channelReports.channel) ??
    undefined;
  const { reviews } = chatToolAccess(usePermissionList());
  const name = asRows<ChapterChannelRow>(useChannels().data).find(
    ({ id }) => id === channelId,
  )?.name;
  const seen = usePaneFrame()?.spot !== "hidden";
  return (
    <Pane aria-label={CHAPTER_CHAT_WORDS.reports}>
      <PaneHeader
        title={CHAPTER_CHAT_WORDS.reports}
        meta={name && `# ${name}`}
      />
      <PaneBody>
        {reviews ? (
          <>
            {seen ? (
              <ReadNotices screen={CHAT_REPORTS_NOTIFICATION_SCREEN} />
            ) : null}
            <ReportQueue channelId={channelId} />
          </>
        ) : (
          <Footnote>{CHAPTER_CHAT_WORDS.cantReview}</Footnote>
        )}
      </PaneBody>
    </Pane>
  );
}
