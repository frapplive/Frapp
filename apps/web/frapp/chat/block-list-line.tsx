"use client";

import {
  BLOCK_LIST_WAITING_FOR_NETWORK,
  blockListNotice,
} from "@repo/chat-core/block-copy";
import { CONTROL_WORDS, type BlockListStatus } from "@repo/validation";
import { Button } from "../ui/button";
import { S } from "../ui/symbol";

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
  return (
    <div aria-live="polite" className="fr:shrink-0">
      {notice ? (
        <div
          data-slot="block-list-line"
          className="fr:flex fr:items-center fr:gap-2.5 fr:border-b fr:border-line fr:px-pane-pad fr:py-1.5 fr:text-meta"
        >
          <S.problem
            aria-hidden="true"
            className="fr:size-icon-small fr:shrink-0 fr:text-warn"
          />
          <p className="fr:m-0 fr:min-w-0 fr:flex-1">
            <span className="fr:font-semibold fr:text-text">
              {notice.title}.{" "}
            </span>
            <span className="fr:text-text-muted">{notice.body}</span>
          </p>
          {notice.canRetry ? (
            isPaused ? (
              <span className="fr:shrink-0 fr:text-text-muted">
                {BLOCK_LIST_WAITING_FOR_NETWORK}
              </span>
            ) : (
              <Button
                size="small"
                variant="quiet"
                onClick={onRetry}
                disabled={isRetrying}
                aria-busy={isRetrying}
              >
                {CONTROL_WORDS.retry}
              </Button>
            )
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
