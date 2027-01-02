"use client";

import { useEffect, useId, useRef, useState } from "react";
import { useMemberDisplayNames } from "@repo/hooks";
import {
  BIRTHDAY_MONTH_OPTIONS,
  OWN_PROFILE_WORDS as WORDS,
  type OwnProfile,
} from "@repo/hooks/own-profile";
import type { ProfileDraftField } from "@repo/hooks/profile-draft";
import { useOwnProfileForm } from "@repo/hooks/use-own-profile-form";
import {
  DISPLAY_NAME_MAX_LENGTH,
  MAJOR_MAX_LENGTH,
  PRONOUNS_MAX_LENGTH,
  USER_BIO_MAX_LENGTH,
  USER_CITY_MAX_LENGTH,
  USER_COMPANY_MAX_LENGTH,
} from "@repo/validation";
import { cn } from "../ui/cn";
import { EditBadge } from "@repo/ui/web/edit-badge";
import { Face } from "@repo/ui/web/face";
import { FOCUS_CLASS } from "@repo/ui/web/focus";
import { LockMark } from "@repo/ui/web/word-mark";
import { Menu } from "@repo/ui/web/menu";
import { NumberField } from "@repo/ui/web/number-field";
import { PaperField } from "@repo/ui/web/paper-field";
import { Picker } from "@repo/ui/web/picker";
import { pressAttributes } from "@repo/ui/web/press-name";
import { Group } from "@repo/ui/web/group";
import { Row } from "@repo/ui/web/row";
import { Switch } from "@repo/ui/web/switch";
import { actionFailure, type ActionFailure } from "@repo/ui/web/failure-toast";
import { errorToast, toast } from "@repo/ui/web/toast";
import { useLeaveWarning, useUnsavedGuard } from "@repo/ui/web/unsaved-guard";
import { FormRow, RowProblem, TypeRow } from "@repo/ui/web/form-row";
import { EditFrame, type ProfileLevel } from "./edit-frame";
import type { PhotoChange } from "./photo-change";

const TRACK = "edit-profile: save";

/**
 * Edit profile, in the same pane as your Profile (R9bEdit): Save in the
 * header, then your photo, name (or while the chapter sets it a plain
 * fact with a lock) and bio on one card, and a row for each of the rest: how
 * you are reached and your birthday, then your major and graduating year, and
 * from that year on your city and company (the shared
 * `showsAfterGraduation`). Your roles are the name card's.
 *
 * What is typed, what Save sends and refuses, and the kept draft are
 * `useOwnProfileForm`'s, which the phone's Edit runs too.
 *
 * Never lose work (R9bLeave, R9bDraft):
 * - The X with a change asks "Discard your changes?" and names what changed:
 *   Keep editing, or Discard.
 * - Leaving any other way (its arrow, Escape, Back, another page) keeps the
 *   draft, and it opens on it with "Draft restored · Discard", as Profile
 *   itself does when it is opened with one waiting. The draft is
 *   rebased over a profile that changed meanwhile, field by field.
 * - Closing the tab with a change asks the browser's own question, because
 *   a kept draft lives only as long as the tab.
 */
export function EditProfile({
  profile,
  focus,
  photo,
  level,
}: {
  profile: OwnProfile;
  /** The field an Add opened it on. */
  focus: string | null;
  photo: PhotoChange;
  level: ProfileLevel;
}) {
  const form = useOwnProfileForm(profile, { toast });
  const { draft, set, problemOn, unsaved } = form;
  const birthdayId = useId();
  const birthdayWrongId = form.birthdayProblem ? birthdayId : undefined;
  const guard = useUnsavedGuard({
    changed: unsaved !== undefined,
    line: unsaved,
  });

  // Closing the tab drops a kept draft with it.
  useLeaveWarning(unsaved !== undefined);

  const [failure, setFailure] = useState<ActionFailure | null>(null);
  // Left while it saves, its answer moves nothing and is said all the same.
  const open = useRef(true);
  useEffect(() => {
    open.current = true;
    return () => {
      open.current = false;
    };
  }, []);
  // The pane stays, waiting, until the save lands.
  const submit = () =>
    form.submit({
      unchanged: level.done,
      send: (patch) => {
        setFailure(null);
        form.save(patch, {
          saved: () => {
            if (open.current) level.done();
          },
          failed: (error, line) => {
            if (open.current) setFailure(actionFailure(error, line));
            else errorToast({ line, track: `${TRACK}: failed` });
          },
        });
      },
    });

  const faces = useMemberDisplayNames();
  const name = profile.displayName ?? "";
  const focusOn = (field: ProfileDraftField) => focus === field;

  return (
    <EditFrame
      title={WORDS.editTitle}
      track={TRACK}
      saving={form.saving}
      unmet={form.savable ? null : WORDS.nothingChanged}
      back={level.back}
      guard={guard}
      restored={form.restored}
      onDiscard={form.startOver}
      failure={failure}
      onSave={submit}
      after={photo.input}
    >
      <Group role="group" aria-label={WORDS.name}>
        <div className="fr:flex fr:items-center fr:gap-4 fr:px-control-inset fr:py-4">
          <Menu
            label={WORDS.changePhoto}
            align="start"
            entries={photo.entries(Boolean(profile.photoUrl))}
            trigger={
              <button
                type="button"
                {...pressAttributes(WORDS.changePhoto)}
                aria-label={WORDS.changePhoto}
                className={cn(
                  "fr:relative fr:shrink-0 fr:cursor-pointer fr:rounded-full fr:border-0 fr:bg-transparent fr:p-0",
                  FOCUS_CLASS,
                )}
              >
                <Face
                  size="card"
                  name={name}
                  src={profile.photoUrl ?? faces.avatarFor(profile.id)}
                  tint={faces.avatarTintFor(profile.id)}
                />
                <EditBadge as="accent" />
              </button>
            }
          />
          <div className="fr:min-w-0 fr:flex-1">
            {profile.nameLocked ? (
              // Set by the chapter (#5801, #7898 row 11): a plain fact
              // with a lock whose word says why, never a greyed field.
              <div className="fr:flex fr:items-center fr:gap-1">
                <span className={NAME_CLASS}>{name}</span>
                <LockMark why={WORDS.nameLocked} />
              </div>
            ) : (
              <>
                <NameField
                  label={WORDS.firstName}
                  value={draft.firstName}
                  error={problemOn("firstName")}
                  autoComplete="given-name"
                  onChange={(value) => set("firstName", value)}
                />
                <div className="fr:border-t fr:border-line" />
                <NameField
                  label={WORDS.lastName}
                  value={draft.lastName}
                  error={problemOn("lastName")}
                  autoComplete="family-name"
                  onChange={(value) => set("lastName", value)}
                />
              </>
            )}
          </div>
        </div>
        <RowProblem error={problemOn("firstName") ?? problemOn("lastName")} />
        <FormRow error={problemOn("bio")}>
          <PaperField
            at="fr:text-body fr:text-text"
            on="page"
            breaks
            label={WORDS.bio}
            value={draft.bio}
            maxLength={USER_BIO_MAX_LENGTH}
            autoFocus={focusOn("bio")}
            aria-invalid={problemOn("bio") ? true : undefined}
            onChange={(value) => set("bio", value)}
          />
        </FormRow>
      </Group>

      <Group>
        <TypeRow
          title={WORDS.pronouns}
          error={problemOn("pronouns")}
          placeholder={WORDS.add}
          value={draft.pronouns}
          maxLength={PRONOUNS_MAX_LENGTH}
          onChange={(value) => set("pronouns", value)}
        />
        <TypeRow
          title={WORDS.phone}
          error={problemOn("phone")}
          placeholder={WORDS.add}
          value={draft.phone}
          kind="phone"
          autoFocus={focusOn("phone")}
          onChange={form.typePhone}
          onBlur={form.tidyPhone}
        />
        <FormRow
          title={WORDS.birthday}
          error={form.birthdayProblem}
          errorId={birthdayId}
        >
          <Picker
            label={WORDS.birthdayMonth}
            placeholder={WORDS.add}
            value={draft.birthdayMonth || null}
            options={BIRTHDAY_MONTH_OPTIONS}
            onChange={form.setMonth}
          />
          {draft.birthdayMonth ? (
            <>
              <NumberField
                label={WORDS.birthdayDay}
                placeholder={WORDS.birthdayDay}
                value={draft.birthdayDay}
                min={1}
                max={31}
                invalid={Boolean(problemOn("birthdayDay"))}
                aria-describedby={birthdayWrongId}
                onChange={(value) => set("birthdayDay", value)}
              />
              <NumberField
                label={`${WORDS.birthdayYear}, optional`}
                placeholder={WORDS.birthdayYear}
                value={draft.birthdayYear}
                max={9999}
                invalid={Boolean(problemOn("birthdayYear"))}
                aria-describedby={birthdayWrongId}
                onChange={(value) => set("birthdayYear", value)}
              />
            </>
          ) : null}
        </FormRow>
        {draft.birthdayMonth ? (
          <Row
            title={WORDS.shareBirthday}
            wrap
            trailing={
              <Switch
                label={WORDS.shareBirthday}
                checked={draft.birthdayVisibility === "chapter"}
                onCheckedChange={(on) =>
                  set("birthdayVisibility", on ? "chapter" : "nobody")
                }
              />
            }
          />
        ) : null}
      </Group>

      <Group>
        <TypeRow
          title={WORDS.major}
          error={problemOn("major")}
          placeholder={WORDS.add}
          value={draft.major}
          maxLength={MAJOR_MAX_LENGTH}
          autoFocus={focusOn("major")}
          onChange={(value) => set("major", value)}
        />
        <TypeRow
          title={WORDS.graduating}
          error={problemOn("graduationYear")}
          placeholder={WORDS.add}
          value={draft.graduationYear}
          kind="number"
          maxLength={4}
          autoFocus={focusOn("graduationYear")}
          onChange={(value) => set("graduationYear", value)}
        />
        {form.afterGraduation ? (
          <>
            <TypeRow
              title={WORDS.city}
              error={problemOn("city")}
              placeholder={WORDS.add}
              value={draft.city}
              maxLength={USER_CITY_MAX_LENGTH}
              autoFocus={focusOn("city")}
              onChange={(value) => set("city", value)}
            />
            <TypeRow
              title={WORDS.company}
              error={problemOn("company")}
              placeholder={WORDS.add}
              value={draft.company}
              maxLength={USER_COMPANY_MAX_LENGTH}
              autoFocus={focusOn("company")}
              onChange={(value) => set("company", value)}
            />
          </>
        ) : null}
      </Group>
    </EditFrame>
  );
}

const NAME_CLASS = "fr:text-title fr:font-bold fr:text-text";

/** Half of your name, typed where it stands. */
function NameField({
  label,
  value,
  error,
  autoComplete,
  onChange,
}: {
  label: string;
  value: string;
  error: string | null;
  autoComplete: string;
  onChange: (value: string) => void;
}) {
  return (
    <div className="fr:flex fr:min-h-control-large fr:items-center">
      <PaperField
        at={NAME_CLASS}
        on="page"
        label={label}
        value={value}
        maxLength={DISPLAY_NAME_MAX_LENGTH}
        autoComplete={autoComplete}
        aria-invalid={error ? true : undefined}
        onChange={onChange}
      />
    </div>
  );
}
