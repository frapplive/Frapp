"use client";

import { classChannelId, useChannels } from "@repo/hooks";
import { CHAT_PATH } from "../../shell/pages";
import { WelcomeSteps } from "../join/welcome-page";

/**
 * Where a yes to a bid ends (`M-Bid` 6): the class's own channel
 * (`# spring-2027`) by the id the yes answered, else found by its name or
 * the chapter's default channel (`classChannelId`), else Chat.
 */
export function classChannelPath(
  channels: unknown,
  className: string | null,
  known: string | null = null,
): string {
  const id = classChannelId(channels, className, known);
  return id ? `${CHAT_PATH}?channel=${encodeURIComponent(id)}` : CHAT_PATH;
}

/**
 * After the yes (Cutover 4.3, #6561; `M-Bid` 4 to 6): 4.2's steps, Your room
 * filled from the rush sign-up, then the front door once per member, then
 * the class's own channel. Drawn once the chapter is the active one.
 */
export function BidWelcome({
  className,
  channelId,
  prefill,
}: {
  className: string | null;
  /** The class's channel, as the yes answered it (`class_channel_id`). */
  channelId: string | null;
  prefill: { first_name?: string | null; last_name?: string | null } | null;
}) {
  // The list is read only when the yes named no channel.
  const channels = useChannels({ enabled: !channelId });
  const prefillName =
    [prefill?.first_name, prefill?.last_name]
      .map((part) => part?.trim())
      .filter(Boolean)
      .join(" ") || null;
  return (
    <WelcomeSteps
      finishPath={classChannelPath(channels.data, className, channelId)}
      prefillName={prefillName}
    />
  );
}
