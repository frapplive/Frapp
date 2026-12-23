"use client";

import { usePathname, useSearchParams } from "next/navigation";
import { Suspense } from "react";
import type { AskThreadFrom } from "@repo/hooks";
import { ASK_COPY, WEB_ADDRESS_PARAMS } from "@repo/validation";
import { useOpenChannel } from "../shell/open-channel";
import { PLACE_PATHS } from "../shell/pages";
import type { ShellPanel, ShellPanelView } from "../shell/shell-panel";
import { AskThreadPane } from "./ask-thread-pane";
import { AskThreadsPane } from "./ask-threads-pane";

const EVENTS = WEB_ADDRESS_PARAMS.events;

/**
 * The record the page beside the panel has open, if it is one Ask can read
 * as the member (`AskFromService`): an event or a task in Calendar, or a
 * channel in chat. The field names it as its first chip.
 */
export function useAskPageOpened(): AskThreadFrom | null {
  const path = usePathname();
  const search = useSearchParams();
  const { channelId } = useOpenChannel();
  const onCalendar = path === PLACE_PATHS.calendar;
  const eventId = onCalendar ? (search.get(EVENTS.event) ?? "") : "";
  const taskId = onCalendar && !eventId ? (search.get(EVENTS.task) ?? "") : "";
  return eventId
    ? { kind: "event", id: eventId }
    : taskId
      ? { kind: "task", id: taskId }
      : channelId
        ? { kind: "channel", id: channelId }
        : null;
}

interface AskPanelProps {
  view: Exclude<ShellPanelView, { kind: "new" }>;
  panel: ShellPanel;
  /** In a window too narrow for both: back to the page, in place of close. */
  back: { to: string; onBack: () => void } | null;
}

/**
 * Frapp Intelligence docked beside the page (#7997, #8548; Paul, 2026-12-15:
 * "ask FRAP in a sidebar instead of going full screen", and 2026-12-22: "No
 * threads view full page either"): one thread, or All threads. It sits
 * beside the page and never over it (Paul's standing rule); in a window too
 * narrow for both it takes the page's room, with a back arrow to the page.
 */
export function AskPanel(props: AskPanelProps) {
  return (
    // The chip reads the address; the shell mounts only in the browser,
    // so this never waits on anything.
    <Suspense fallback={null}>
      <AskPanelBody {...props} />
    </Suspense>
  );
}

function AskPanelBody({ view, panel, back }: AskPanelProps) {
  const beside = useAskPageOpened();
  if (view.kind === "threads") {
    return (
      <AskThreadsPane
        currentKey={view.from}
        back={{ to: ASK_COPY.name, onBack: panel.backToThread }}
        onOpen={panel.openThread}
        onDeleted={panel.threadDeleted}
        onNew={() => panel.startThread()}
        onClose={back ? undefined : panel.close}
      />
    );
  }
  return (
    <AskThreadPane
      key={view.key}
      view={view}
      beside={beside}
      back={back}
      onAllThreads={panel.openAllThreads}
      onNew={() => panel.startThread()}
      onClose={panel.close}
    />
  );
}
