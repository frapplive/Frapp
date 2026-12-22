"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Suspense } from "react";
import { useAskOpenedRecord } from "@repo/hooks";
import { WEB_ADDRESS_PARAMS, type AskAttachedShown } from "@repo/validation";
import { useOpenChannel } from "../shell/open-channel";
import { PAGE_PATHS, PLACE_PATHS, shellPageFor } from "../shell/pages";
import { useAskHost } from "./ask-host";
import { AskConversationPane } from "./ask-page";

const EVENTS = WEB_ADDRESS_PARAMS.events;

/**
 * The record the page beside the panel has open, if it is one Ask can read
 * as the member (`AskFromService`): an event or a task in Calendar, or a
 * channel in chat, named by `useAskOpenedRecord` as the phone names its
 * screen's record.
 */
export function useAskPageOpened(): AskAttachedShown | null {
  const path = usePathname();
  const search = useSearchParams();
  const { channelId } = useOpenChannel();
  const onCalendar = path === PLACE_PATHS.calendar;
  const eventId = onCalendar ? (search.get(EVENTS.event) ?? "") : "";
  const taskId = onCalendar && !eventId ? (search.get(EVENTS.task) ?? "") : "";
  return useAskOpenedRecord(
    eventId
      ? { kind: "event", id: eventId }
      : taskId
        ? { kind: "task", id: taskId }
        : channelId
          ? { kind: "channel", id: channelId }
          : null,
  );
}

/**
 * Frapp Intelligence docked beside the page (#7997; Paul, 2026-12-15:
 * "ask FRAP in a sidebar instead of going full screen"). The shell's one
 * conversation (`AskHost`), so a thread started here is the one `/ask`
 * shows: Full page opens it there, as Notion's and Slack's AI panes expand.
 * It sits beside the page and never over it (Paul's standing rule); in a
 * window too narrow for both it takes the page's room, with a back arrow
 * to the page (`over`).
 */
export function AskPanel({ over }: { over: boolean }) {
  return (
    // The chip reads the address; the shell mounts only in the browser,
    // so this never waits on anything.
    <Suspense fallback={null}>
      <AskPanelBody over={over} />
    </Suspense>
  );
}

function AskPanelBody({ over }: { over: boolean }) {
  const router = useRouter();
  const host = useAskHost();
  const path = usePathname();
  const opened = useAskPageOpened();
  const close = () => host?.setPanel(false);
  return (
    <AskConversationPane
      panel={{
        opened,
        onFullPage: () => {
          host?.setPanel(false);
          router.push(PAGE_PATHS.ask);
        },
        back: over
          ? { to: shellPageFor(path)?.title ?? "", onBack: close }
          : null,
      }}
      onClose={over ? undefined : close}
    />
  );
}
