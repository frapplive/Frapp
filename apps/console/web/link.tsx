import { useQueryClient } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { Link as RouterLink } from "react-router";

import { Icon } from "./kit/icon.js";
import { prefetchRoute } from "./prefetch.js";
import { movedRoute } from "./routes.js";

/**
 * Where a link goes: a page that has moved to React (`app`, a navigation in
 * the app), a page the server still draws (`page`, a full load), or off the
 * console (`out`, a new tab).
 */
export function kindOf(to: string, origin: string = window.location.origin): "app" | "page" | "out" {
  const url = new URL(to, origin);
  if (url.origin !== origin) return "out";
  return movedRoute(url.pathname) ? "app" : "page";
}

interface LinkProps {
  to: string;
  children: ReactNode;
  className?: string;
  /** True on the link to the page being shown: it is drawn in gold, and said to a screen reader. */
  current?: boolean;
  title?: string;
  id?: string | undefined;
  "aria-label"?: string;
  /** What the app's history entry carries (a dialog's depth, web/kit/dialog-history.ts). Only on a link that navigates in the app. */
  state?: unknown;
  /** True on a link that only adds to the page being read, as "Show all" does: the page stays where it is. */
  stay?: boolean;
}

/**
 * The console's one link. A moved page navigates in the app, and loads its
 * data ahead when the pointer or the keyboard reaches the link, or a finger
 * or button first presses it (a phone has no hover): the press starts the
 * read a click's release would otherwise start. A page not
 * moved yet is a plain link, so the server answers it as before. A link that
 * leaves the console opens a new tab and carries the symbol that says so.
 */
export function Link({ to, children, current, state, stay = false, ...rest }: LinkProps) {
  const client = useQueryClient();
  const kind = kindOf(to);
  const marks = { ...rest, ...(current ? { "aria-current": "page" as const } : {}) };
  if (kind === "out") {
    return (
      <a href={to} target="_blank" rel="noopener noreferrer" {...marks}>
        {children}
        <Icon name="out" label="Opens in a new tab" />
      </a>
    );
  }
  if (kind === "page") {
    return (
      <a href={to} {...marks}>
        {children}
      </a>
    );
  }
  const ahead = () => prefetchRoute(client, to);
  return (
    <RouterLink to={to} state={state} preventScrollReset={stay} onMouseEnter={ahead} onFocus={ahead} onPointerDown={ahead} onTouchStart={ahead} {...marks}>
      {children}
    </RouterLink>
  );
}
