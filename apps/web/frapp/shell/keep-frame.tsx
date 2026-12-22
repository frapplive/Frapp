"use client";

import { useEffect } from "react";
import { keepFrameCopy } from "@/lib/shell-cache/frame-copy";
import { useShape } from "../shape";
import { frameCopyCss } from "./frame-copy-css";
import { useSidebarRows } from "./use-sidebar-rows";

/**
 * Keeps how this member's shell looks for the next load's empty frame
 * (`app-frame.tsx`). Mounted by the shell, which opens only once the
 * chapter and the member's permissions are read, so what it keeps is
 * settled. Draws nothing.
 */
export function KeepFrame({
  accent,
}: {
  accent: Readonly<Record<string, string>> | null;
}) {
  const [shape] = useShape();
  const { rows, more } = useSidebarRows();
  const css = frameCopyCss({
    accent,
    shape,
    rows: new Set([
      ...rows.map(({ key }) => key),
      ...(more.length > 0 ? ["more"] : []),
    ]),
  });
  useEffect(() => keepFrameCopy(css), [css]);
  return null;
}
