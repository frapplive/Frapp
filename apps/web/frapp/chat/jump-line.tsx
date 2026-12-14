"use client";

import type { JumpNotice } from "@repo/hooks/message-jump";
import { CONTROL_WORDS } from "@repo/validation";
import { IconButton } from "../ui/icon-button";
import { S } from "../ui/symbol";

/**
 * What a jump that hasn't landed says, floating over the top of the
 * messages so nothing moves (P4.2): that it is looking, or why it couldn't
 * get there. The live region is always there and only its words change,
 * because a region added with its words already in it isn't announced.
 */
export function JumpLine({
  notice,
  onDismiss,
}: {
  notice: JumpNotice | null;
  onDismiss: () => void;
}) {
  return (
    <div className="fr:relative fr:z-sticky">
      <div
        role="status"
        aria-live="polite"
        data-slot="jump-line"
        // Only the notice itself takes the pointer: the row under the rest
        // of this strip stays pressable.
        className="fr:pointer-events-none fr:absolute fr:inset-x-0 fr:top-2 fr:flex fr:justify-center fr:px-pane-pad"
      >
        {notice ? (
          <div className="fr:pointer-events-auto fr:flex fr:max-w-full fr:items-center fr:gap-2 fr:rounded-group fr:border fr:border-line fr:bg-float fr:py-1 fr:pr-1 fr:pl-3.5 fr:shadow-bar">
            <p className="fr:m-0 fr:min-w-0 fr:text-meta fr:text-text-muted">
              {notice.line}
            </p>
            <IconButton
              size="small"
              label={CONTROL_WORDS.dismiss}
              onClick={onDismiss}
            >
              <S.close aria-hidden="true" />
            </IconButton>
          </div>
        ) : null}
      </div>
    </div>
  );
}
