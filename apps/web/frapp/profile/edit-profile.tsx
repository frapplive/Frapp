"use client";

import { useEffect, useRef, useState } from "react";
import { useUpdateUser } from "@repo/hooks";
import {
  hasKeptDraft,
  readKeptDraft,
  useKeptDraftKeys,
  useKeptFormDraft,
} from "@repo/hooks/kept-drafts";
import { failureLine } from "@repo/hooks/error-copy";
import {
  BIRTHDAY_MONTH_OPTIONS,
  OWN_PROFILE_WORDS as WORDS,
  showsCityAndCompany,
  unsavedChangesLine,
  type OwnProfile,
} from "@repo/hooks/own-profile";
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
} from "@repo/hooks/profile-draft";
import {
  DISPLAY_NAME_MAX_LENGTH,
  MAJOR_MAX_LENGTH,
  PROFILE_FIELD_COPY,
  PRONOUNS_MAX_LENGTH,
  USER_BIO_MAX_LENGTH,
  USER_CITY_MAX_LENGTH,
  USER_COMPANY_MAX_LENGTH,
} from "@repo/validation";
import { Button } from "../ui/button";
import { Chip } from "../ui/chip";
import { Face } from "../ui/face";
import { Field, TextArea, TextField } from "../ui/field";
import { IconButton } from "../ui/icon-button";
import { AboutMark } from "../ui/about-mark";
import { Pane, PaneBody } from "../ui/pane";
import { Picker } from "../ui/picker";
import { Switch } from "../ui/switch";
import { S } from "../ui/symbol";
import {
  actionFailure,
  type ActionFailure,
  useFailureToast,
} from "../ui/failure-toast";
import { toast } from "../ui/toast";
import { DraftRestored, useUnsavedGuard } from "../ui/unsaved-guard";
import type { PhotoChange } from "./photo-change";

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
 * Edit profile, in the same pane as your Profile (R9bEdit): Cancel and Save
 * in the header, your photo with its camera, then the fields in the board's
 * order (name, or while the chapter sets it a plain fact with a lock, phone, major, graduating year and birthday, Share my birthday,
 * bio), then the ones the board leaves out but today's Profile edits, so none
 * is lost (pronouns, and from your graduation year on your city and
 * company, by the shared `showsAfterGraduation`), then your roles,
 * read-only, with Add role for someone who may give roles.
 *
 * One rule decides what Save sends and what it refuses: `profilePatch` in
 * `@repo/hooks/profile-draft`, which the phone's Edit runs too. Only changed
 * fields go, so a save can't write back what another device changed.
 *
 * Never lose work (R9bLeave, R9bDraft):
 * - Cancel or the X with a change asks "Discard your changes?" and names
 *   what changed: Keep editing, or Discard.
 * - Leaving any other way (another page, Back) keeps the draft, and
 *   Profile reopens on it with "Draft restored · Discard". The draft is
 *   rebased over a profile that changed meanwhile, field by field.
 * - Closing the tab with a change asks the browser's own question, because
 *   a kept draft lives only as long as the tab.
 */
export function EditProfile({
  profile,
  heldRoles,
  focus,
  photo,
  onAddRole,
  onClose,
  width,
}: {
  profile: OwnProfile;
  heldRoles: readonly { id: string; name: string }[];
  /** The field an Add opened it on. */
  focus: string | null;
  photo: PhotoChange;
  onAddRole?: () => void;
  onClose: () => void;
  width: "side" | "fill";
}) {
  const save = useUpdateUser();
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
  const result = profilePatch(base, draft);
  const changed = result.ok ? hasChanges(result.patch) : true;
  const line = unsavedChangesLine(base, draft) ?? undefined;
  const guard = useUnsavedGuard({ changed: line !== undefined, line });

  // Closing the tab drops a kept draft with it.
  useEffect(() => {
    if (line === undefined) return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [line]);

  const set = (field: ProfileDraftField, value: string) =>
    setEdits((current) => applyEdit(current, base, field, value));

  const problemOn = (field: ProfileDraftField) =>
    tried && !result.ok && result.field === field ? result.message : null;

  const cancel = () =>
    guard.attempt(() => {
      kept.discard();
      onClose();
    });

  const [failure, setFailure] = useState<ActionFailure | null>(null);
  const submit = () => {
    setTried(true);
    if (!result.ok) return;
    if (!hasChanges(result.patch)) {
      kept.drop();
      onClose();
      return;
    }
    kept.hold();
    setFailure(null);
    save.mutateAsync(result.patch).then(
      () => {
        kept.drop();
        toast({ line: WORDS.saved });
        onClose();
      },
      (error: unknown) => {
        kept.release();
        setFailure(actionFailure(error, failureLine(error, WORDS.saveFailed)));
      },
    );
  };

  useFailureToast(failure, {
    track: "edit-profile: not saved",
    retry: submit,
  });

  const name = profile.displayName ?? "";
  // City and Company follow the saved values and the year saved or typed, so
  // clearing one doesn't take its field away mid-edit.
  const afterGraduation = showsCityAndCompany(profile, draft.graduationYear);
  // "No birthday" clears month, day and year together.
  const setMonth = (month: string) => {
    set("birthdayMonth", month);
    if (month === "") {
      set("birthdayDay", "");
      set("birthdayYear", "");
    }
  };
  const focusOn = (field: ProfileDraftField) => focus === field;

  return (
    <Pane width={width}>
      <header className="fr:flex fr:h-pane-header-compact fr:shrink-0 fr:items-center fr:gap-2.5 fr:px-4">
        <h1 className="fr:m-0 fr:min-w-0 fr:flex-1 fr:truncate fr:text-title">
          {WORDS.editTitle}
        </h1>
        <Button size="small" onClick={cancel}>
          {WORDS.cancel}
        </Button>
        <Button
          size="small"
          variant="main"
          pending={save.isPending}
          onClick={submit}
          disabled={!changed && !opening}
        >
          {WORDS.save}
        </Button>
      </header>
      <PaneBody>
        <form
          noValidate
          className="fr:flex fr:flex-col fr:gap-5"
          onSubmit={(event) => {
            event.preventDefault();
            submit();
          }}
        >
          {kept.restored ? (
            <DraftRestored
              onDiscard={() => {
                kept.discard();
                setEdits(null);
              }}
            />
          ) : null}
          <div className="fr:flex fr:items-center fr:gap-3">
            <Face size="large" name={name} src={profile.photoUrl} />
            <IconButton
              label={WORDS.changePhoto}
              size="small"
              disabled={photo.busy}
              onClick={photo.pick}
            >
              <S.camera />
            </IconButton>
          </div>

          {profile.nameLocked ? (
            // Set by the chapter (#5801, #7898 row 11): a plain fact with a
            // lock whose word says why, never a greyed field.
            <div className="fr:flex fr:min-w-0 fr:items-center fr:gap-1">
              <div className="fr:flex fr:min-w-0 fr:flex-1 fr:flex-col">
                <span className="fr:text-meta fr:text-text-muted">
                  {WORDS.name}
                </span>
                <span className="fr:truncate fr:text-body fr:text-text">
                  {name}
                </span>
              </div>
              <AboutMark mark="lock" word={WORDS.nameLocked} />
            </div>
          ) : (
            <div className="fr:grid fr:grid-cols-2 fr:gap-3">
              <Field label={WORDS.firstName} error={problemOn("firstName")}>
                <TextField
                  value={draft.firstName}
                  maxLength={DISPLAY_NAME_MAX_LENGTH}
                  autoComplete="given-name"
                  onChange={(event) => set("firstName", event.target.value)}
                />
              </Field>
              <Field label={WORDS.lastName} error={problemOn("lastName")}>
                <TextField
                  value={draft.lastName}
                  maxLength={DISPLAY_NAME_MAX_LENGTH}
                  autoComplete="family-name"
                  onChange={(event) => set("lastName", event.target.value)}
                />
              </Field>
            </div>
          )}

          <Field label={WORDS.phone} error={problemOn("phone")}>
            <TextField
              value={draft.phone}
              type="tel"
              autoComplete="tel"
              placeholder={PROFILE_FIELD_COPY.phone.placeholder}
              autoFocus={focusOn("phone")}
              onChange={(event) =>
                set("phone", typedPhone(event.target.value, draft.phone))
              }
              onBlur={() => {
                const tidy = tidiedPhone(draft.phone);
                if (tidy !== null) set("phone", tidy);
              }}
            />
          </Field>

          <Field label={WORDS.major} error={problemOn("major")}>
            <TextField
              value={draft.major}
              maxLength={MAJOR_MAX_LENGTH}
              placeholder={PROFILE_FIELD_COPY.major.placeholder}
              autoFocus={focusOn("major")}
              onChange={(event) => set("major", event.target.value)}
            />
          </Field>

          <div className="fr:grid fr:grid-cols-3 fr:gap-3">
            <Field label={WORDS.graduating} error={problemOn("graduationYear")}>
              <TextField
                value={draft.graduationYear}
                inputMode="numeric"
                maxLength={4}
                placeholder={PROFILE_FIELD_COPY.graduationYear.placeholder}
                autoFocus={focusOn("graduationYear")}
                onChange={(event) => set("graduationYear", event.target.value)}
              />
            </Field>
          </div>
          <Field
            label={WORDS.birthday}
            error={
              problemOn("birthdayMonth") ??
              problemOn("birthdayDay") ??
              problemOn("birthdayYear")
            }
          >
            <div className="fr:flex fr:items-center fr:gap-2">
              <Picker
                size="base"
                label={WORDS.birthdayMonth}
                placeholder={WORDS.birthdayMonth}
                value={draft.birthdayMonth || null}
                options={BIRTHDAY_MONTH_OPTIONS}
                onChange={setMonth}
              />
              <TextField
                size="base"
                aria-label={WORDS.birthdayDay}
                placeholder={WORDS.birthdayDay}
                value={draft.birthdayDay}
                inputMode="numeric"
                maxLength={2}
                className="fr:min-w-0 fr:flex-1"
                onChange={(event) => set("birthdayDay", event.target.value)}
              />
              <TextField
                size="base"
                aria-label={`${WORDS.birthdayYear}, optional`}
                placeholder={WORDS.birthdayYear}
                value={draft.birthdayYear}
                inputMode="numeric"
                maxLength={4}
                className="fr:min-w-0 fr:flex-1"
                onChange={(event) => set("birthdayYear", event.target.value)}
              />
            </div>
          </Field>
          <label className="fr:-mt-2 fr:flex fr:items-center fr:gap-3 fr:text-label fr:text-text">
            <Switch
              label={WORDS.shareBirthday}
              checked={draft.birthdayVisibility === "chapter"}
              onCheckedChange={(on) =>
                set("birthdayVisibility", on ? "chapter" : "nobody")
              }
            />
            {WORDS.shareBirthday}
          </label>

          <Field label={WORDS.bio} error={problemOn("bio")}>
            <TextArea
              value={draft.bio}
              maxLength={USER_BIO_MAX_LENGTH}
              placeholder={PROFILE_FIELD_COPY.bio.placeholder}
              autoFocus={focusOn("bio")}
              onChange={(event) => set("bio", event.target.value)}
            />
          </Field>

          <Field label={WORDS.pronouns} error={problemOn("pronouns")}>
            <TextField
              value={draft.pronouns}
              maxLength={PRONOUNS_MAX_LENGTH}
              placeholder={PROFILE_FIELD_COPY.pronouns.placeholder}
              onChange={(event) => set("pronouns", event.target.value)}
            />
          </Field>

          {afterGraduation ? (
            <div className="fr:grid fr:grid-cols-2 fr:gap-3">
              <Field label={WORDS.city} error={problemOn("city")}>
                <TextField
                  value={draft.city}
                  maxLength={USER_CITY_MAX_LENGTH}
                  placeholder={PROFILE_FIELD_COPY.city.placeholder}
                  autoFocus={focusOn("city")}
                  onChange={(event) => set("city", event.target.value)}
                />
              </Field>
              <Field label={WORDS.company} error={problemOn("company")}>
                <TextField
                  value={draft.company}
                  maxLength={USER_COMPANY_MAX_LENGTH}
                  placeholder={PROFILE_FIELD_COPY.company.placeholder}
                  autoFocus={focusOn("company")}
                  onChange={(event) => set("company", event.target.value)}
                />
              </Field>
            </div>
          ) : null}

          {heldRoles.length > 0 || onAddRole ? (
            <section className="fr:flex fr:flex-col fr:gap-2">
              <h2 className="fr:m-0 fr:text-meta fr:font-regular fr:text-text-muted">
                {WORDS.roles}
              </h2>
              <div className="fr:flex fr:flex-wrap fr:items-center fr:gap-1.5 fr:pointer-coarse:gap-x-2 fr:pointer-coarse:gap-y-4.5">
                {heldRoles.map((role) => (
                  <Chip key={role.id}>{role.name}</Chip>
                ))}
                {onAddRole ? (
                  <Chip tone="on" onPress={onAddRole}>
                    {WORDS.addRole}
                  </Chip>
                ) : null}
              </div>
            </section>
          ) : null}
        </form>
      </PaneBody>
      {photo.input}
      {guard.dialog}
    </Pane>
  );
}
