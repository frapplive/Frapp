"use client";

import type { ReactNode } from "react";
import { OWN_PROFILE_WORDS as WORDS } from "@repo/hooks/own-profile";
import { Button } from "@repo/ui/web/button";
import { Pane, PaneBody } from "../ui/pane";

/**
 * The form something on your Profile is changed in, in the Profile's own pane:
 * Cancel and Save in the header, then its rows. Cancel is the one way out, as
 * it asks before it drops a change.
 */
export function EditFrame({
  title,
  saving,
  savable = true,
  onCancel,
  onSave,
  children,
  after,
}: {
  title: string;
  saving: boolean;
  savable?: boolean;
  onCancel: () => void;
  onSave: () => void;
  children: ReactNode;
  /** What the form opens over itself: its question, a file picker. */
  after?: ReactNode;
}) {
  return (
    <Pane aria-label={title}>
      <header className="fr:flex fr:h-pane-header-compact fr:shrink-0 fr:items-center fr:gap-2.5 fr:px-4">
        <h1 className="fr:m-0 fr:min-w-0 fr:flex-1 fr:truncate fr:text-title">
          {title}
        </h1>
        <Button
          label={WORDS.cancel}
          size="small"
          disabled={saving}
          onClick={onCancel}
        />
        <Button
          label={WORDS.save}
          size="small"
          variant="main"
          pending={saving}
          onClick={onSave}
          disabled={!savable}
        />
      </header>
      <PaneBody>
        <form
          noValidate
          className="fr:flex fr:flex-col fr:gap-5"
          onSubmit={(event) => {
            event.preventDefault();
            onSave();
          }}
        >
          {children}
        </form>
      </PaneBody>
      {after}
    </Pane>
  );
}
