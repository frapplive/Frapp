"use client";

import { useChannels } from "@repo/hooks";
import { CHAT_PATH } from "../../shell/pages";
import { WelcomeSteps } from "../join/welcome-page";
import { classChannelName } from "./bid-house";

type ChannelRow = { id?: unknown; name?: unknown; is_default?: unknown };

/**
 * Where a yes to a bid ends (`M-Bid` 6): the class's own channel
 * (`# spring-2027`), which the API makes on the class's first yes, else the
 * chapter's default channel, else Chat. Found by the class's channel name in
 * the chapter's channel list, since the yes answers no channel id.
 */
export function classChannelPath(
  channels: unknown,
  className: string | null,
): string {
  const rows = Array.isArray(channels) ? (channels as ChannelRow[]) : [];
  const want = className ? classChannelName(className) : null;
  const found =
    (want ? rows.find((row) => row.name === want) : undefined) ??
    rows.find((row) => row.is_default === true);
  return typeof found?.id === "string"
    ? `${CHAT_PATH}?channel=${encodeURIComponent(found.id)}`
    : CHAT_PATH;
}

/**
 * After the yes (Cutover 4.3, #6561; `M-Bid` 4 to 6): 4.2's steps, Your room
 * filled from the rush sign-up, then the front door once per member, then
 * the class's own channel. Drawn once the chapter is the active one.
 */
export function BidWelcome({
  className,
  prefill,
}: {
  className: string | null;
  prefill: { first_name?: string | null; last_name?: string | null } | null;
}) {
  const channels = useChannels();
  const prefillName =
    [prefill?.first_name, prefill?.last_name]
      .map((part) => part?.trim())
      .filter(Boolean)
      .join(" ") || null;
  return (
    <WelcomeSteps
      finishPath={classChannelPath(channels.data, className)}
      prefillName={prefillName}
    />
  );
}
