import type { ComponentPropsWithRef, ElementType } from "react";
import { cn } from "./cn";

/**
 * Glass, for chrome only: the sidebar, a bar, a header, the tab bar. Anything
 * that is read sits on a solid pane, and a menu, a popover or a dialog is a
 * solid floating layer (Paul, 2026-11-28 and 2026-12-01).
 *
 * This is the only file that may name the `chrome-glass` classes; lint holds
 * that (`glassOnly` in `@repo/eslint-config/ui-rules`). The recipe is the
 * tokens': a dark fill thin enough to show the wash through, a blur under it,
 * a light edge and a sheen fading down from the top. Where nothing can blur,
 * or the person asked their device for less transparency, the fill is near
 * solid so a label never sits on raw content.
 */
const GLASS_CLASS =
  "fr:border fr:border-chrome-glass-edge fr:bg-chrome-glass-solid fr:bg-chrome-glass-sheen fr:supports-backdrop-filter:bg-chrome-glass fr:supports-backdrop-filter:backdrop-blur-chrome-glass fr:[@media(prefers-reduced-transparency:reduce)]:bg-chrome-glass-solid fr:[@media(prefers-reduced-transparency:reduce)]:backdrop-blur-none";

type GlassProps<T extends ElementType> = {
  /** The element to draw as: `nav` for the sidebar, `header` for a bar. */
  as?: T;
} & Omit<ComponentPropsWithRef<T>, "as">;

export function Glass<T extends ElementType = "div">({
  as,
  className,
  ...props
}: GlassProps<T>) {
  const Element: ElementType = as ?? "div";
  return <Element className={cn(GLASS_CLASS, className)} {...props} />;
}
