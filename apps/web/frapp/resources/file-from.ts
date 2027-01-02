"use client";

import { useEffect, useState } from "react";
import type { FileFrom } from "@repo/hooks/file-opened";
import { useKeptMemory } from "@repo/hooks/kept-view";
import { BACKWORK_VIEW, WEB_ADDRESS_PARAMS } from "@repo/validation";
import { meetingAt, partsOf } from "../shell/opens-as";
import { CHAT_PATH, PLACE_PATHS } from "../shell/pages";
import { useOpenedOver } from "../shell/use-address";

/** The file Search has just opened, kept until its viewer says so. */
const FOUND_FILE_KEY = "found-file";

/** Says that Search is opening this file, for the record of how that went. */
export function useNoteFoundFile(): (fileId: string) => void {
  const { write } = useKeptMemory();
  return (fileId) => write(FOUND_FILE_KEY, fileId);
}

/** Which of the places files are opened from an address is. */
function fromAddress(address: string): FileFrom {
  const { pathname, query } = partsOf(address);
  if (pathname === CHAT_PATH || pathname === PLACE_PATHS.messages) {
    return "chat";
  }
  if (pathname === PLACE_PATHS.calendar || meetingAt(pathname)) return "event";
  if (pathname !== PLACE_PATHS.resources) return "link";
  return query.get(WEB_ADDRESS_PARAMS.documents.view) === BACKWORK_VIEW
    ? "backwork"
    : "documents";
}

/** Where the open file was opened from, for the record of how that went. */
export function useFileFrom(fileId: string): FileFrom {
  const over = useOpenedOver();
  const { read, write } = useKeptMemory();
  const [found] = useState(() => read(FOUND_FILE_KEY) === fileId);
  useEffect(() => write(FOUND_FILE_KEY, null), [write]);
  if (found) return "find";
  return over === null ? "link" : fromAddress(over);
}
