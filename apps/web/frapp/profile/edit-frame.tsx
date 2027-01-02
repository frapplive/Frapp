"use client";

import type { ReactNode } from "react";
import { OWN_PROFILE_WORDS as WORDS } from "@repo/hooks/own-profile";
import type { ActionFailure } from "@repo/ui/web/failure-toast";
import type { useUnsavedGuard } from "@repo/ui/web/unsaved-guard";
import { FormPane } from "../ui/form-pane";

/** The arrow of a level of the Profile, to the one it was opened from. */
export type LevelBack = { to: string; onBack: () => void };

/** A form of the Profile's, at a level of its own. */
export type ProfileLevel = {
  /** Left out where the shell's own arrow goes back to another page. */
  back: LevelBack | undefined;
  /** It is done with: the level it was opened from shows again. */
  done: () => void;
};

/**
 * The form something on your Profile is changed in, in the Profile's own pane:
 * the frame every form has (`FormPane`). Its arrow, Back and Escape go to your
 * Profile and keep what was typed. Enter saves a form of one field.
 */
export function EditFrame({
  title,
  track,
  saving,
  unmet = null,
  back,
  guard,
  restored,
  onDiscard,
  failure,
  onSave,
  children,
  after,
}: {
  title: string;
  /** What its Save is recorded as. */
  track: string;
  saving: boolean;
  /** Why it can't be saved yet, or `null`. */
  unmet?: string | null;
  back: LevelBack | undefined;
  guard: ReturnType<typeof useUnsavedGuard>;
  restored: boolean;
  onDiscard: () => void;
  failure: ActionFailure | null;
  onSave: () => void;
  children: ReactNode;
  /** What the form opens over itself: a file picker. */
  after?: ReactNode;
}) {
  return (
    <FormPane
      heading={title}
      actionLabel={WORDS.save}
      track={track}
      unmet={unmet}
      pending={saving}
      onAction={onSave}
      back={back}
      guard={guard}
      restored={restored}
      onDiscard={onDiscard}
      failure={failure}
      title={
        <form
          noValidate
          className="fr:flex fr:flex-col fr:gap-5"
          onSubmit={(event) => {
            event.preventDefault();
            if (!unmet && !saving) onSave();
          }}
        >
          {children}
        </form>
      }
      after={after}
    />
  );
}
