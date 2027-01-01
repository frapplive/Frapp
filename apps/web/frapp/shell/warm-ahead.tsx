"use client";

import { useEffect, useRef } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useFrappClient } from "@repo/hooks";
import {
  useWarmPlace,
  useWarmRecord,
  type PageWithReads,
  type WarmRecord,
} from "@repo/hooks/place-reads";
import { useReadPagesAhead } from "@repo/hooks/read-ahead";
import { useViewerUserId } from "@repo/hooks/use-user";
import { timing } from "@repo/theme/tokens";
import { WEB_ADDRESS_PARAMS } from "@repo/validation";
import {
  isCandidateChannelId,
  prefetchConversationMessages,
} from "../chat/prefetch-conversation";
import { useKeepPagesReady } from "./page-views";
import { isLevel, recordAt, type OpenRecord } from "./opens-as";
import { CHAT_PATH, PLACE_PATHS, SHELL_PAGES } from "./pages";
import { usePlacePathname } from "./use-address";
import { usePrefetchPages } from "@repo/ui/web/page-move";

/** What an address opens, as far as starting its reads goes. */
export type WarmTarget = {
  path: string;
  /** It opens over the page, whose place is then not drawn. */
  over: boolean;
  /** What the press goes to, the query included. */
  address: string;
  /** Whose reads the page opens on, `null` for one with none of its own. */
  place: PageWithReads | null;
  record: WarmRecord | null;
  channelId: string | null;
};

/** The reads of the page at a path, `null` where it has none of its own. */
function readsAt(path: string): PageWithReads | null {
  const reads = SHELL_PAGES.find((page) => page.path === path)?.reads;
  return typeof reads === "string" ? reads : null;
}

/** Whether what an address opens stands over the page, and not as a place. */
const isOver = (record: OpenRecord | null): boolean =>
  record !== null && !isLevel(record.kind);

/** Reads an address of one of the shell's places, or `null` for any other. */
export function warmTargetOf(address: string): WarmTarget | null {
  // A link in a message can be anything, one no browser can read included.
  if (!URL.canParse(address, window.location.origin)) return null;
  const url = new URL(address, window.location.origin);
  if (url.origin !== window.location.origin) return null;
  const place = readsAt(url.pathname);
  const chats = [CHAT_PATH, PLACE_PATHS.messages].includes(url.pathname);
  if (!place && !chats) return null;
  const id = (param: string) => url.searchParams.get(param);
  const { events, photos, chat, documents } = WEB_ADDRESS_PARAMS;
  let record: WarmTarget["record"] = null;
  if (place === "calendar") {
    const event = id(events.event);
    const task = id(events.task);
    if (event) record = { kind: "event", id: event };
    else if (task) record = { kind: "task", id: task };
  } else if (place === "photos") {
    const album = id(photos.album);
    if (album) record = { kind: "album", id: album };
  } else if (place === "resources") {
    const folder = id(documents.folder);
    if (folder) record = { kind: "folder", id: folder };
  }
  const channelId = chats ? id(chat.channel) : null;
  // Tasks is a view of Calendar's page, with reads of its own.
  const tasks = place === "calendar" && id(events.view) === "tasks";
  return {
    path: url.pathname,
    over: isOver(recordAt(url.pathname + url.search)),
    address: url.pathname + url.search,
    place: tasks ? "tasks" : place,
    record,
    channelId,
  };
}

/**
 * Starts what a row opens before it is pressed (#7607), wherever the row is:
 * the sidebar, a Calendar line, the bell, a link in a message. A link says
 * where it goes, and a button that opens an address carries it
 * (`warmsAddress`, or a menu row's `opens`), so one listener here covers every list and no row wires
 * its own. The pointer or the focus resting on it for `timing.warmRest`
 * starts the reads, so a sweep across a list starts nothing; a press starts
 * them at once, ahead of the click.
 *
 * Every page's list is also read before anyone points at it, once the first
 * screen has settled (`useReadPagesAhead`), so this mostly finds it there.
 *
 * On the place already open only the row's own record is read: the place's
 * lists keep themselves current. Settings' rows warm in their own window
 * (`useWarmSettingsPages`), which has no address per row to read.
 */
export function WarmAhead() {
  const pathname = usePlacePathname();
  const queryClient = useQueryClient();
  const client = useFrappClient();
  const viewerId = useViewerUserId();
  const warmPlace = useWarmPlace();
  const warmRecord = useWarmRecord();
  const prefetch = usePrefetchPages();
  useKeepPagesReady();
  useReadPagesAhead(pathname);

  const warm = useRef<(address: string) => void>(() => {});
  useEffect(() => {
    warm.current = (address) => {
      const target = warmTargetOf(address);
      if (!target) return;
      if (target.path !== pathname) {
        prefetch([target.address]);
        if (target.place && !target.over) warmPlace(target.place);
      }
      if (target.record) warmRecord(target.record);
      if (viewerId && isCandidateChannelId(target.channelId)) {
        prefetchConversationMessages(
          queryClient,
          client,
          target.channelId,
          viewerId,
        );
      }
    };
  });

  // Chat opens from any page by a channel's row, which is a button.
  useEffect(() => {
    if (pathname !== CHAT_PATH) prefetch([CHAT_PATH]);
  }, [pathname, prefetch]);

  useEffect(() => {
    let timer: number | undefined;
    let resting: string | null = null;
    const addressAt = (event: Event) => {
      const at = (event.target as Element | null)?.closest?.(
        "a[href], [data-warm]",
      );
      return at?.getAttribute("data-warm") ?? at?.getAttribute("href") ?? null;
    };
    const rest = (event: Event) => {
      const address = addressAt(event);
      if (address === resting) return;
      resting = address;
      window.clearTimeout(timer);
      if (address) {
        timer = window.setTimeout(() => warm.current(address), timing.warmRest);
      }
    };
    const press = (event: Event) => {
      const address = addressAt(event);
      window.clearTimeout(timer);
      if (address) warm.current(address);
    };
    const options = { passive: true, capture: true };
    document.addEventListener("pointerover", rest, options);
    document.addEventListener("focusin", rest, options);
    document.addEventListener("pointerdown", press, options);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener("pointerover", rest, options);
      document.removeEventListener("focusin", rest, options);
      document.removeEventListener("pointerdown", press, options);
    };
  }, []);

  return null;
}
