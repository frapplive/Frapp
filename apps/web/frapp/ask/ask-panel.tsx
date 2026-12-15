"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Suspense } from "react";
import { useChannels, useEvent, useTask } from "@repo/hooks";
import {
  WEB_ADDRESS_PARAMS,
  isDirectChannel,
  type AskFrom,
} from "@repo/validation";
import { realPathFor } from "../preview.js";
import { useOpenChannel } from "../shell/open-channel";
import { PAGE_PATHS, PLACE_PATHS, shellPageFor } from "../shell/pages";
import { useAskHost } from "./ask-host";
import { AskConversationPane } from "./ask-page";

/** The page open beside the panel, as its chip names it and the server reads it. */
export interface AskPageFrom {
  /** Which record: a new one brings the chip back after its X. */
  key: string;
  from: AskFrom;
  /** The record's name, once read. */
  label: string;
  kind: "event" | "task" | "channel";
}

const EVENTS = WEB_ADDRESS_PARAMS.events;

/**
 * The record the page beside the panel has open, if it is one Ask can read
 * as the member (`AskFromService`): an event or a task in Calendar, or a
 * channel in chat. A direct conversation has no name to show, and the
 * server reads none, so it has no chip.
 */
export function useAskPageFrom(): AskPageFrom | null {
  const path = realPathFor(usePathname());
  const search = useSearchParams();
  const { channelId } = useOpenChannel();
  const onCalendar = path === PLACE_PATHS.calendar;
  const eventId = onCalendar ? (search.get(EVENTS.event) ?? "") : "";
  const taskId = onCalendar && !eventId ? (search.get(EVENTS.task) ?? "") : "";
  const event = useEvent(eventId);
  const task = useTask(taskId);
  const channels = useChannels({ enabled: !!channelId });
  if (eventId) {
    const name = event.data?.name;
    return name
      ? {
          key: `event:${eventId}`,
          from: { event_id: eventId },
          label: name,
          kind: "event",
        }
      : null;
  }
  if (taskId) {
    // The task read's schema is loose here, as elsewhere (`chat/task-card`).
    const title = (task.data as { title?: string } | undefined)?.title;
    return title
      ? {
          key: `task:${taskId}`,
          from: { task_id: taskId },
          label: title,
          kind: "task",
        }
      : null;
  }
  if (channelId) {
    const list = channels.data as
      { id: string; name?: string | null; type?: string }[] | undefined;
    const channel = list?.find((each) => each.id === channelId);
    // A direct conversation's stored name is its members' ids, and the
    // server reads none for one, so it has no chip (as on the phone).
    const name =
      channel && !isDirectChannel({ type: channel.type ?? "" })
        ? channel.name
        : null;
    return name
      ? {
          key: `channel:${channelId}`,
          from: { channel_id: channelId },
          label: `#${name}`,
          kind: "channel",
        }
      : null;
  }
  return null;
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
  const path = realPathFor(usePathname());
  const pageFrom = useAskPageFrom();
  const close = () => host?.setPanel(false);
  return (
    <AskConversationPane
      panel={{
        from: pageFrom,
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
