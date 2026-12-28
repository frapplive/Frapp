import type { CSSProperties, ReactNode } from "react";
import { cn } from "./cn";
import { HoverWords } from "@repo/ui/web/hover-word";
import { LayerHost } from "@repo/ui/web/layer";
import { Toaster } from "@repo/ui/web/toast";
import { Wash } from "@repo/ui/web/wash";

/**
 * The window: the near-black ground with Frapp's wash at the top, and the
 * floating layout on it. Everything in it (the glass sidebar, each pane)
 * keeps the window's inset from the edge and a gap from its neighbour, which
 * is what separates them; no two panes share a line.
 *
 * It is also where the chapter's colour is set: `accent` takes the palette's
 * variables (`chapterAccentVars`), and every floating layer portals into the
 * layer host inside this element, so a menu or a dialog draws in the
 * chapter's colour too. The one toaster and the hover words' timing live
 * here as well.
 *
 * It clips rather than hides what runs past it: the wash is taller than a
 * short window, and a hidden overflow still lets `scrollIntoView` or focus
 * scroll the whole window up, sidebar and all (`document-fit.spec.ts`, as
 * the old shell's #4000).
 */
export function Window({
  accent,
  onHouse = false,
  children,
  className,
}: {
  /** The chapter's palette as CSS variables; the house default without it. */
  accent?: CSSProperties;
  /**
   * The house is behind this page (`frapp/house/house.tsx`), and is its
   * ground: no wash, no pane, and nothing kept from the window's edge.
   */
  onHouse?: boolean;
  children: ReactNode;
  className?: string;
}) {
  return (
    <div
      style={accent}
      className={cn(
        "fr:fixed fr:inset-0 fr:isolate fr:flex fr:gap-pane-gap fr:overflow-clip fr:font-sans fr:text-body fr:text-text fr:antialiased",
        !onHouse && "fr:bg-ground fr:p-window-inset",
        className,
      )}
    >
      {onHouse ? null : <Wash />}
      <LayerHost>
        <HoverWords>
          {children}
          <Toaster />
        </HoverWords>
      </LayerHost>
    </div>
  );
}
