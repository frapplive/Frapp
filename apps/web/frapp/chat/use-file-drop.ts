"use client";

import { useEffect, useRef, type RefObject } from "react";

/**
 * Files dragged over a conversation: it says where they go, and a drop adds
 * them. Listened for on the zone itself, which is the conversation's whole
 * pane, not just the message box.
 */
export function useFileDrop({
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
}): void {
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
}
