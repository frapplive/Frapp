import { useEffect, useRef, useState } from "react";
import { failureLine } from "./error-copy";
import {
  hasKeptDraft,
  readKeptDraft,
  useKeptDraftKeys,
  useKeptFormDraft,
} from "./kept-drafts";
import {
  OWN_PROFILE_WORDS as WORDS,
  showsCityAndCompany,
  unsavedChangesLine,
  type OwnProfile,
} from "./own-profile";
import {
  applyEdit,
  draftFromProfile,
  hasChanges,
  profilePatch,
  rebaseEdits,
  tidiedPhone,
  typedPhone,
  type ProfileDraft,
  type ProfileDraftField,
  type ProfileEdits,
  type ProfilePatch,
} from "./profile-draft";
import type { SaysToasts } from "./use-failure-line";
import { useUpdateUser } from "./use-user";

/** The kept draft's form name (`useKeptFormDraft`): one per account and chapter. */
const FORM = "own-profile";

/** What is kept: the edits, and the profile they were typed against. */
type Kept = { base: ProfileDraft; edits: ProfileEdits };

/** Whether Edit profile was left holding a draft, so Profile reopens on it. */
export function useHasOwnProfileDraft(): boolean {
  const keys = useKeptDraftKeys();
  return hasKeptDraft(keys.draft(FORM));
}

/**
 * Edit profile, on web (`edit-profile.tsx`) and the phone
 * (`edit-profile-screen.tsx`): what is typed, what is wrong with it, what
 * Save sends (`profilePatch`: only changed fields, so a save can't write
 * back what another device changed), and the draft kept when the form is
 * left without saving. A kept draft is rebased over a profile that changed
 * meanwhile, field by field.
 *
 * When the form leaves is each app's own: web waits for the save, the phone
 * goes back at once. So `submit` checks and `save` sends.
 */
export function useOwnProfileForm(
  profile: OwnProfile,
  { toast }: { toast: SaysToasts["toast"] },
) {
  const update = useUpdateUser();
  const keys = useKeptDraftKeys();
  const base = draftFromProfile(profile);
  const [opening] = useState(() => readKeptDraft<Kept>(keys.draft(FORM)));
  const [edits, setEdits] = useState<ProfileEdits | null>(() =>
    opening ? rebaseEdits(opening.edits, opening.base, base) : null,
  );
  // The profile can be read again while the form is open (a window-focus
  // refetch, a photo change): typed fields that held no change follow it.
  const lastBase = useRef(base);
  const baseKey = JSON.stringify(base);
  useEffect(() => {
    const previous = lastBase.current;
    lastBase.current = base;
    setEdits((current) => rebaseEdits(current, previous, base));
    // `baseKey` stands for `base`, which is rebuilt every render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [baseKey]);

  const draft: ProfileDraft = { ...base, ...edits };
  const kept = useKeptFormDraft<Kept>(
    FORM,
    true,
    { base, edits: edits ?? {} },
    {
      signature: JSON.stringify(edits ?? {}),
      restoredAtMount: opening !== undefined,
    },
  );
  const [tried, setTried] = useState(false);
  // Claimed in the press: a second press landing before the next draw would
  // save again, and on the phone go back twice.
  const savingNow = useRef(false);
  const result = profilePatch(base, draft);

  const set = (field: ProfileDraftField, value: string) =>
    setEdits((current) => applyEdit(current, base, field, value));
  const problemOn = (field: ProfileDraftField) =>
    tried && !result.ok && result.field === field ? result.message : null;

  return {
    draft,
    set,
    /** "No birthday" clears month, day and year together. */
    setMonth: (month: string) => {
      set("birthdayMonth", month);
      if (month === "") {
        set("birthdayDay", "");
        set("birthdayYear", "");
      }
    },
    typePhone: (value: string) => set("phone", typedPhone(value, draft.phone)),
    /** Leaving Phone writes a full number the way it reads. */
    tidyPhone: () => {
      const tidy = tidiedPhone(draft.phone);
      if (tidy !== null) set("phone", tidy);
    },
    /** What is wrong with a field, once Save was pressed. */
    problemOn,
    birthdayProblem:
      problemOn("birthdayMonth") ??
      problemOn("birthdayDay") ??
      problemOn("birthdayYear"),
    /**
     * City and Company follow the saved values and the year saved or typed,
     * so clearing one doesn't take its field away mid-edit.
     */
    afterGraduation: showsCityAndCompany(profile, draft.graduationYear),
    /** What would be lost, named for the question; `undefined` when nothing. */
    unsaved: unsavedChangesLine(base, draft) ?? undefined,
    /** Save has something to do: a change, a problem to say, a kept draft. */
    savable: !result.ok || hasChanges(result.patch) || opening !== undefined,
    /** It opened on a kept draft, which hasn't been discarded. */
    restored: kept.restored,
    /** Lets the restored draft go, and stays open on the saved profile. */
    startOver: () => {
      kept.discard();
      setEdits(null);
    },
    /** Lets the draft go as the form closes. */
    abandon: () => kept.discard(),
    saving: update.isPending,
    /**
     * Save was pressed: says a problem on its field, just leaves when
     * nothing changed, or hands over what to `save`.
     */
    submit: (then: {
      unchanged: () => void;
      send: (patch: ProfilePatch) => void;
    }) => {
      if (savingNow.current) return;
      setTried(true);
      if (!result.ok) return;
      if (!hasChanges(result.patch)) {
        kept.drop();
        then.unchanged();
        return;
      }
      then.send(result.patch);
    },
    /** Sends it. The draft is held meanwhile, and kept again if it fails. */
    save: (
      patch: ProfilePatch,
      then: {
        saved?: () => void;
        failed: (error: unknown, line: string) => void;
      },
    ) => {
      savingNow.current = true;
      kept.hold();
      update.mutateAsync(patch).then(
        () => {
          savingNow.current = false;
          kept.drop();
          toast({ line: WORDS.saved });
          then.saved?.();
        },
        (error: unknown) => {
          savingNow.current = false;
          kept.release();
          then.failed(error, failureLine(error, WORDS.saveFailed));
        },
      );
    },
  };
}
