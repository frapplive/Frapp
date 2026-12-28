import {
  BLOCK_LIST_WAITING_FOR_NETWORK,
  blockListNotice,
} from "@repo/chat-core/block-copy";
import { CONTROL_WORDS, type BlockListStatus } from "@repo/validation";
import { Button } from "@repo/ui/phone/button";
import { MessageNotice } from "@repo/ui/phone/message-notice";
import { OverMessages } from "./over-messages";

/**
 * What the conversation says while it can't confirm the member's block list
 * (#7870; `spec/behavior/chat/README.md` § The masking contract): new
 * messages that arrived by a path the server couldn't mask are held off the
 * timeline meanwhile, and this is the only place that says why, as today's
 * phone chat does (#2313). A gap with no reason would read as lost messages.
 *
 * It floats at the top of the messages under the name, as the jump's
 * and the Important line do, and gives way to a jump's own line. Retry says
 * when it can't help: while the read waits for the network, the button gives
 * way to the line saying so. A screen reader hears it once when it appears.
 */
export function BlockListLine({
  status,
  heldCount,
  onRetry,
  isRetrying,
  isPaused,
  hidden,
  onHeight,
}: {
  status: BlockListStatus;
  heldCount: number;
  onRetry: () => void;
  isRetrying: boolean;
  isPaused: boolean;
  /** Another line holds the top of the messages. */
  hidden: boolean;
  /**
   * Told how much of the messages' top it takes, the gap over it included. It
   * stays until the list loads, so they start under it, as on web.
   */
  onHeight: (height: number) => void;
}) {
  const notice = hidden ? null : blockListNotice(status, heldCount);
  if (!notice) return null;
  const title = `${notice.title}.`;
  return (
    <OverMessages said={`${title} ${notice.body}`} onHeight={onHeight}>
      <MessageNotice
        kind="warning"
        title={title}
        says={
          notice.canRetry && isPaused
            ? `${notice.body} ${BLOCK_LIST_WAITING_FOR_NETWORK}`
            : notice.body
        }
        end={
          notice.canRetry && !isPaused ? (
            <Button
              size="small"
              label={CONTROL_WORDS.retry}
              pending={isRetrying}
              onPress={onRetry}
            />
          ) : null
        }
      />
    </OverMessages>
  );
}
