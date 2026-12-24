"use client";

import { useEffect, useRef, type ClipboardEvent, type RefObject } from "react";
import { filesFromClipboard } from "@/lib/chat/clipboard-files";

/**
 * Files dropped on a conversation or pasted in its box. Dragged over, it says
 * where they go, and a drop adds them: listened for on the zone itself, which
 * is the conversation's whole pane, not just the message box. A paste is the
 * field's.
 */
export function useIncomingFiles({
  zone: zoneRef,
  box,
  takes,
  onDragging,
  onFiles,
}: {
  /** Where a file can be dropped; the box itself if unset. */
  zone: RefObject<HTMLElement | null> | undefined;
  box: RefObject<HTMLElement | null>;
  /** The box takes files now. */
  takes: boolean;
  /** Files are over the zone, or no longer are. A state's setter: it never changes. */
  onDragging: (over: boolean) => void;
  onFiles: (files: readonly File[]) => void;
}): { onPaste: (event: ClipboardEvent) => void } {
  const addRef = useRef(onFiles);
  useEffect(() => {
    addRef.current = onFiles;
  });
  useEffect(() => {
    const zone = zoneRef?.current ?? box.current;
    if (!zone || !takes) return;
    let depth = 0;
    const carriesFiles = (event: DragEvent) =>
      Array.from(event.dataTransfer?.types ?? []).includes("Files");
    const enter = (event: DragEvent) => {
      if (!carriesFiles(event)) return;
      event.preventDefault();
      depth += 1;
      onDragging(true);
    };
    const over = (event: DragEvent) => {
      if (!carriesFiles(event)) return;
      event.preventDefault();
      if (event.dataTransfer) event.dataTransfer.dropEffect = "copy";
    };
    const leave = (event: DragEvent) => {
      if (!carriesFiles(event)) return;
      depth = Math.max(0, depth - 1);
      if (depth === 0) onDragging(false);
    };
    const drop = (event: DragEvent) => {
      if (!carriesFiles(event)) return;
      event.preventDefault();
      depth = 0;
      onDragging(false);
      addRef.current(Array.from(event.dataTransfer?.files ?? []));
    };
    zone.addEventListener("dragenter", enter);
    zone.addEventListener("dragover", over);
    zone.addEventListener("dragleave", leave);
    zone.addEventListener("drop", drop);
    return () => {
      zone.removeEventListener("dragenter", enter);
      zone.removeEventListener("dragover", over);
      zone.removeEventListener("dragleave", leave);
      zone.removeEventListener("drop", drop);
      onDragging(false);
    };
  }, [box, zoneRef, takes, onDragging]);

  // A paste that carries files and no words of its own (a screenshot, a
  // copied image) adds them as a pick would; any other paste is words.
  const onPaste = (event: ClipboardEvent) => {
    if (!takes) return;
    const pasted = filesFromClipboard(event.clipboardData);
    if (pasted.length === 0) return;
    event.preventDefault();
    onFiles(pasted);
  };
  return { onPaste };
}
