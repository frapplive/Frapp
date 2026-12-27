"use client";

import { CONNECTION_SYMBOLS, connectionIndicator } from "@repo/validation";
import { useOpenChatTransport } from "@repo/hooks/open-chat-transport";
import { useNetwork } from "@/lib/providers/network-provider";
import { IconButton } from "@repo/ui/web/icon-button";
import { Popover } from "@repo/ui/web/popover";
import { Symbol } from "@repo/ui/web/symbol";
/** A whole list per tone: `cn` joins and never merges. */
const MARK_TONE_CLASSES = {
  danger: "fr:text-bad",
  warning: "fr:text-warn",
} as const;

/**
 * The one connection indicator in the new Frapp (#6447;
 * `spec/ui/resilience/connection-state.md` § One indicator): a symbol in
 * the sidebar's head, before the bell, only while something is wrong.
 * What it says is today's, `connectionIndicator` in `@repo/validation`,
 * which folds the app's connection state and the open chat's live
 * transport into one answer, so a screen never stacks two.
 *
 * A cloud struck through in the bad colour for offline; a cloud with a
 * mark in the warn colour for slow, reconnecting or paused. Its name is the
 * whole sentence, and a press opens the sentence, which is how a touch
 * screen with no hover reads it; a hover word would only repeat it. The
 * sentence is also announced once, politely, as it changes.
 *
 * No board draws a lost connection (R15Shell's list of what it leaves out
 * names it), so this is the system's own icon button and popover, in the
 * place today's app has its pill, beside the bell. The phone draws the same
 * cloud, from the same `CONNECTION_SYMBOLS`, as a round glass mark beside
 * its header's menu (`apps/mobile/frapp/shell/status-marks.tsx`).
 */
export function ConnectionMark() {
  const { state } = useNetwork();
  const transport = useOpenChatTransport();
  const indicator = connectionIndicator(state, transport);
  if (!indicator) return null;
  const toneClass = MARK_TONE_CLASSES[indicator.tone];
  return (
    <>
      <span role="alert" aria-live="polite" className="fr:sr-only">
        {indicator.description}
      </span>
      <Popover
        track="connection-mark: indicator label"
        label={indicator.label}
        align="start"
        trigger={
          <IconButton
            track="connection-mark: description"
            label={indicator.description}
            quietLabel
          >
            <Symbol
              name={CONNECTION_SYMBOLS[indicator.tone]}
              className={toneClass}
            />
          </IconButton>
        }
      >
        <p className="fr:m-0 fr:text-label fr:text-text">
          {indicator.description}
        </p>
      </Popover>
    </>
  );
}
