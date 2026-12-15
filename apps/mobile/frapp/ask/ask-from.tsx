import { useRouter } from "expo-router";
import { useChannels, useEvent, useTask } from "@repo/hooks";
import { ASK_COPY, type AskFrom } from "@repo/validation";
import { asRoute } from "@/lib/href";
import { askAboutPath, type AskFromKind } from "../shell/places";
import type { MenuEntry } from "../ui/menu";
import type { SymbolName } from "../ui/symbol";
import { useAskAccess } from "./ask-access";

/** The record Ask opened with, as its chip names it and the server reads it. */
export interface AskOpenedFrom {
  /** Which record: the chip's X drops this one. */
  key: string;
  from: AskFrom;
  /** The record's name, once read. */
  label: string;
  kind: AskFromKind;
}

/** The chip's symbol for each kind, as the ⋯ rows and web's panel draw them. */
export const ASK_FROM_SYMBOL: Record<AskFromKind, SymbolName> = {
  event: "event",
  task: "task",
  channel: "channel",
};

/**
 * The record a screen's ⋯ opened Ask with (#7997; Paul, 2026-12-15: "Page,
 * screen attached"), named once it is read as the member: the server reads it
 * the same way (`AskFromService`) and tells the model what is open. Web's
 * `useAskPageFrom` reads the page beside its panel instead.
 */
export function useAskOpenedFrom(
  opened: { kind: AskFromKind; id: string } | null,
): AskOpenedFrom | null {
  const eventId = opened?.kind === "event" ? opened.id : "";
  const taskId = opened?.kind === "task" ? opened.id : "";
  const channelId = opened?.kind === "channel" ? opened.id : "";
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
      { id: string; name?: string | null }[] | undefined;
    const name = list?.find((channel) => channel.id === channelId)?.name;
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
 * The ⋯ row that opens Ask with this screen's record attached (#7997), for a
 * member who may ask. The + is on the tabs only, so a pushed screen's own ⋯
 * is where its Ask starts; back returns to the screen.
 */
export function useAskAboutRow(
  kind: AskFromKind,
  id: string | null,
): MenuEntry | null {
  const router = useRouter();
  const access = useAskAccess();
  if (!id || access !== "yes") return null;
  return {
    label: ASK_COPY.ask_here,
    icon: "ask",
    onSelect: () => router.push(asRoute(askAboutPath(kind, id))),
  };
}
