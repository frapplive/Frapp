"use client";

import type { ReactNode } from "react";
import { CONTROL_WORDS } from "@repo/validation";
import { IconButton } from "@repo/ui/web/icon-button";
import { Viewer, ViewerClose } from "@repo/ui/web/viewer";

/**
 * A file opened large over the whole window, in the frame photos open in: its
 * name, what can be done with it, and Close over the pages. WhatsApp and
 * Slack open one over the conversation the same way.
 */
export function FileViewer({
  name,
  actions,
  onClose,
  children,
}: {
  /** What it is called, or null while the viewer is closed. */
  name: string | null;
  actions?: ReactNode;
  onClose: () => void;
  children: ReactNode;
}) {
  return (
    <Viewer open={name !== null} onClose={onClose} label={name ?? ""}>
      {name === null ? null : (
        <>
          <header
            data-viewer-chrome
            className="fr:flex fr:h-pane-header fr:shrink-0 fr:items-center fr:gap-3 fr:pr-3.5 fr:pl-5"
          >
            <span className="fr:min-w-0 fr:flex-1 fr:truncate fr:text-body fr:font-semibold fr:text-text">
              {name}
            </span>
            {actions}
            <ViewerClose asChild>
              <IconButton symbol="close" label={CONTROL_WORDS.close} />
            </ViewerClose>
          </header>
          {/* A press beside a page is part of reading it, never a close. */}
          <div
            data-viewer-hold
            className="fr:flex fr:min-h-0 fr:flex-1 fr:flex-col"
          >
            {children}
          </div>
        </>
      )}
    </Viewer>
  );
}
