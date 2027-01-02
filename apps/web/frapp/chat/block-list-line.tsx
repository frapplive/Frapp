"use client";

import {
  BLOCK_LIST_WAITING_FOR_NETWORK,
  blockListNotice,
} from "@repo/chat-core/block-copy";
import { CONTROL_WORDS, type BlockListStatus } from "@repo/validation";
import { Button } from "@repo/ui/web/button";
import { MessageNotice } from "@repo/ui/web/message-notice";
import { cn } from "../ui/cn";
import { usePaneEdge } from "../ui/pane";

/**
 * What the conversation says while it can't confirm the member's block list
 * (#7870; `spec/behavior/chat/README.md` § The masking contract): new
 * messages that arrived by a path the server couldn't mask are held off the
 * timeline meanwhile, and this is the only place that says why, as today's
 * chat does (#2313). A gap with no reason would read as lost messages.
 *
 * It sits in the conversation's flow above the messages, not over them: it
 * stays until the list loads. Retry says when it can't help: while the read
 * waits for the network, the button gives way to the line saying so. The
 * live region is always there, so the line appearing is announced.
 */
export function BlockListLine({
  status,
  heldCount,
  onRetry,
  isRetrying,
  isPaused,
}: {
  status: BlockListStatus;
  heldCount: number;
  onRetry: () => void;
  isRetrying: boolean;
  isPaused: boolean;
}) {
  const notice = blockListNotice(status, heldCount);
  const edgeClass = usePaneEdge();
  return (
    <div
      aria-live="polite"
      className={cn("fr:flex fr:shrink-0 fr:justify-center", edgeClass)}
    >
      {notice ? (
        <div className="fr:flex fr:min-w-0 fr:pt-2">
          <MessageNotice
            kind="warning"
            title={`${notice.title}.`}
            says={
              notice.canRetry && isPaused
                ? `${notice.body} ${BLOCK_LIST_WAITING_FOR_NETWORK}`
                : notice.body
            }
            end={
              notice.canRetry && !isPaused ? (
                <Button
                  label={CONTROL_WORDS.retry}
                  size="small"
                  variant="quiet"
                  onClick={onRetry}
                  pending={isRetrying}
                />
              ) : null
            }
          />
        </div>
      ) : null}
    </div>
  );
}
