import { useRouter } from "expo-router";
import { useChannels, useEvent, useTask } from "@repo/hooks";
import { ASK_COPY, type AskAttachedShown } from "@repo/validation";
import { asRoute } from "@/lib/href";
import { askAboutPath, type AskFromKind } from "../shell/places";
import type { MenuEntry } from "../ui/menu";
import { useMayAsk } from "./ask-access";

/**
 * The record a screen's ⋯ opened Ask with (#7997; Paul, 2026-12-15: "Page,
 * screen attached"), named once it is read as the member: the field's first
 * chip (`useAskAttachments`), which the server reads the same way
 * (`AskFromService`). Web's `useAskPageOpened` reads the page beside its
 * panel instead.
 */
export function useAskOpened(
  opened: { kind: AskFromKind; id: string } | null,
): AskAttachedShown | null {
  const eventId = opened?.kind === "event" ? opened.id : "";
  const taskId = opened?.kind === "task" ? opened.id : "";
  const channelId = opened?.kind === "channel" ? opened.id : "";
  const event = useEvent(eventId);
  const task = useTask(taskId);
  const channels = useChannels({ enabled: !!channelId });
  if (eventId) {
    const name = event.data?.name;
    return name ? { kind: "event", id: eventId, name } : null;
  }
  if (taskId) {
    // The task read's schema is loose here, as elsewhere (`chat/task-card`).
    const title = (task.data as { title?: string } | undefined)?.title;
    return title ? { kind: "task", id: taskId, name: title } : null;
  }
  if (channelId) {
    const list = channels.data as
      { id: string; name?: string | null }[] | undefined;
    const name = list?.find((channel) => channel.id === channelId)?.name;
    // The chip draws the channel's symbol, so the name goes without its #.
    return name ? { kind: "channel", id: channelId, name } : null;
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
  const access = useMayAsk();
  if (!id || access !== "yes") return null;
  return {
    label: ASK_COPY.ask_here,
    icon: "ask",
    onSelect: () => router.push(asRoute(askAboutPath(kind, id))),
  };
}
