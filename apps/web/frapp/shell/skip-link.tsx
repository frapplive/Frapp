"use client";

import type { RefObject } from "react";
import { SHELL_WORDS } from "@repo/validation";
import { Button } from "../ui/button";

/** The page beside the sidebar, for the skip link and an address's fragment. */
export const MAIN_ID = "main-content";

/**
 * The first thing Tab reaches: past the sidebar to the page (WCAG 2.4.1),
 * drawn only while it has the focus, as GitHub's and Slack's are (#8630).
 *
 * It moves the focus itself rather than follow its address: a fragment is a
 * move of its own to the browser, one more Back press for nothing.
 */
export function SkipLink({ to }: { to: RefObject<HTMLElement | null> }) {
  return (
    <span className="fr:fixed fr:top-window-inset fr:left-window-inset fr:z-dialog fr:not-focus-within:sr-only">
      <Button asChild variant="main">
        <a
          href={`#${MAIN_ID}`}
          onClick={(event) => {
            const main = to.current;
            if (!main) return;
            event.preventDefault();
            // Only while it holds the focus, so a press on the page's own
            // ground still leaves the focus with no one.
            main.setAttribute("tabindex", "-1");
            main.addEventListener(
              "blur",
              () => main.removeAttribute("tabindex"),
              { once: true },
            );
            main.focus();
          }}
        >
          {SHELL_WORDS.skipToContent}
        </a>
      </Button>
    </span>
  );
}
