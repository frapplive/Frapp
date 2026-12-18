"use client";

import { useState, type FormEvent } from "react";
import {
  useCurrentUser,
  useHouse,
  useUpdateOnboarding,
  useUpdateUser,
} from "@repo/hooks";
import {
  isDisplayNameLocked,
  JOIN_WORDS,
  NAME_LOCK_COPY,
  REAL_NAME_COPY,
  DISPLAY_NAME_MAX_LENGTH,
  realNamePartLine,
  realNamePartProblem,
  realNameReady,
  realNameStart,
  tidyNamePart,
  type NameParts,
} from "@repo/validation";
import { usePhotoChange } from "../../profile/photo-change";
import { Button } from "../../ui/button";
import { Face } from "../../ui/face";
import { Field, TextField } from "../../ui/field";
import { ErrorCard } from "../../ui/states";
import { S } from "../../ui/symbol";

type Me = {
  id?: string;
  email?: string | null;
  display_name?: string | null;
  first_name?: string | null;
  last_name?: string | null;
  name_confirmed_at?: string | null;
  avatar_url?: string | null;
};

/**
 * Your room (`M-Join` 2; on the web, `N-WebDesktop`'s "Web first run": one
 * wide dialog with the room on the left and name, class and Continue on the
 * right). It asks the member's real first and last name (#8209), filled in
 * from the Apple or Google account when sign-in carried one
 * (`realNameStart`), and Continue stays greyed until both boxes hold a name
 * (`realNameReady`). Continue confirms the name (`PATCH /v1/users/me` with
 * both parts), after which only an officer changes it; a member back here
 * with a confirmed, locked name sees it read-only. The photo is optional and
 * saves on its own, as on Profile: pressing the room adds it.
 *
 * The class is shown, not typed: an invite carries none and a member can't
 * set their own, so an officer sets it (the board's note 2 on
 * `N-WebDesktop`). Until then the room is on the ground floor by the door.
 *
 * Continue, being the web's last question, marks onboarding done when
 * `finishes` says so (`finishesOnboarding`; #5815).
 */
export function YourRoom({
  prefill = null,
  finishes,
  onDone,
}: {
  /**
   * A name from elsewhere, offered when sign-in carried none (a bid's rush
   * sign-up, #6561; `offeredName`); the account's own name wins.
   */
  prefill?: NameParts | null;
  /** Whether leaving this step marks onboarding done. */
  finishes: boolean;
  onDone: () => void;
}) {
  const userQuery = useCurrentUser();
  const house = useHouse();
  const updateUser = useUpdateUser();
  const updateOnboarding = useUpdateOnboarding();
  const photo = usePhotoChange();
  const [draft, setDraft] = useState<NameParts | null>(null);
  const [left, setLeft] = useState<Record<keyof NameParts, boolean>>({
    first: false,
    last: false,
  });
  const [saveError, setSaveError] = useState<string | null>(null);
  const [leaving, setLeaving] = useState(false);
  const me = userQuery.data as Me | undefined;

  if (!me) {
    return userQuery.isError ? (
      <ErrorCard
        error={userQuery.error}
        retrying={userQuery.isFetching}
        onRetry={() => void userQuery.refetch()}
      />
    ) : null;
  }

  const locked = isDisplayNameLocked(me);
  const start = realNameStart(me, prefill);
  const name = locked ? start : (draft ?? start);
  const ready = locked || realNameReady(name);
  const shown = [name.first, name.last].map(tidyNamePart).join(" ").trim();

  function type(part: keyof NameParts, value: string) {
    setDraft({ ...name, [part]: value });
    setSaveError(null);
  }

  const mine = house.data?.viewer_member_id
    ? house.data.members.find(
        (member) => member.id === house.data?.viewer_member_id,
      )
    : undefined;
  const className =
    house.data?.classes.find((klass) => klass.id === mine?.pledge_class_id)
      ?.name ?? null;

  async function leave(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (leaving || !ready) return;
    setLeaving(true);
    if (!locked) {
      try {
        // Sent every time, changed or not: it is what confirms the name.
        await updateUser.mutateAsync({
          first_name: tidyNamePart(name.first),
          last_name: tidyNamePart(name.last),
        });
      } catch {
        setSaveError(REAL_NAME_COPY.saveFailed);
        setLeaving(false);
        return;
      }
    }
    if (finishes) {
      try {
        await updateOnboarding.mutateAsync({ has_completed_onboarding: true });
      } catch {
        // Non-fatal: the member is in; the Directory says pending a while.
      }
    }
    onDone();
  }

  return (
    <div className="fr:flex fr:w-full fr:flex-wrap fr:items-stretch fr:gap-8">
      <div className="fr:flex fr:min-w-0 fr:flex-1 fr:flex-col fr:items-center fr:justify-center fr:gap-4">
        <button
          type="button"
          onClick={photo.pick}
          disabled={photo.busy || leaving}
          aria-label={
            me.avatar_url ? JOIN_WORDS.changePhoto : JOIN_WORDS.addPhoto
          }
          className="fr:grid fr:size-qr-code fr:cursor-pointer fr:place-items-center fr:rounded-sheet fr:border fr:border-accent-primary fr:bg-radial fr:from-house-lit-core fr:to-house-lit fr:shadow-room-glow fr:disabled:cursor-default"
        >
          {me.avatar_url ? (
            <Face name={shown || null} src={me.avatar_url} size="large" />
          ) : (
            <span className="fr:grid fr:size-photo fr:place-items-center fr:rounded-full fr:border-2 fr:border-dashed fr:border-text-muted fr:text-text-muted">
              <S.camera aria-hidden="true" className="fr:size-icon-large" />
            </span>
          )}
        </button>
        {photo.input}
        <p className="fr:m-0 fr:text-meta fr:text-text-muted">
          {JOIN_WORDS.roomPlace(className)}
        </p>
      </div>
      <form
        noValidate
        onSubmit={(event) => void leave(event)}
        className="fr:flex fr:min-w-0 fr:flex-1 fr:flex-col fr:gap-4"
      >
        <div className="fr:flex fr:flex-col fr:gap-1">
          <h1 className="fr:m-0 fr:text-display-small fr:text-text">
            {JOIN_WORDS.roomTitle}
          </h1>
          <p className="fr:m-0 fr:text-meta fr:text-text-muted">
            {JOIN_WORDS.roomLine}
          </p>
        </div>
        <div className="fr:flex fr:gap-3">
          <NamePart
            label={REAL_NAME_COPY.firstLabel}
            value={name.first}
            locked={locked}
            disabled={leaving}
            autoComplete="given-name"
            shown={left.first}
            onType={(value) => type("first", value)}
            onLeave={() => setLeft((was) => ({ ...was, first: true }))}
          />
          <NamePart
            label={REAL_NAME_COPY.lastLabel}
            value={name.last}
            locked={locked}
            disabled={leaving}
            autoComplete="family-name"
            shown={left.last}
            onType={(value) => type("last", value)}
            onLeave={() => setLeft((was) => ({ ...was, last: true }))}
          />
        </div>
        {locked || saveError ? (
          <p
            role={saveError ? "alert" : undefined}
            className={
              saveError
                ? "fr:-mt-2 fr:mb-0 fr:text-meta fr:text-bad"
                : "fr:-mt-2 fr:mb-0 fr:text-meta fr:text-text-muted"
            }
          >
            {saveError ?? NAME_LOCK_COPY.lockedLine}
          </p>
        ) : null}
        <Field label={JOIN_WORDS.classLabel}>
          <TextField
            value={className ?? JOIN_WORDS.noClass}
            readOnly
            disabled
          />
        </Field>
        <p className="fr:-mt-2 fr:mb-0 fr:text-meta fr:text-text-muted">
          {JOIN_WORDS.classSetBy}
        </p>
        <Button
          type="submit"
          variant="main"
          className="fr:w-full"
          pending={leaving}
          unmet={ready ? null : REAL_NAME_COPY.unmetWord}
        >
          {JOIN_WORDS.continue}
        </Button>
      </form>
    </div>
  );
}

/**
 * One of the two name boxes. Once the member has left it (`shown`), its
 * line says what's wrong with the part (`realNamePartLine`); an empty box
 * says nothing, since Continue's grey already does.
 */
function NamePart({
  label,
  value,
  locked,
  disabled,
  shown,
  autoComplete,
  onType,
  onLeave,
}: {
  label: string;
  value: string;
  locked: boolean;
  disabled: boolean;
  shown: boolean;
  autoComplete: "given-name" | "family-name";
  onType: (value: string) => void;
  onLeave: () => void;
}) {
  return (
    <Field
      label={label}
      error={
        locked || !shown
          ? null
          : realNamePartLine(realNamePartProblem(value))
      }
      className="fr:flex-1"
    >
      <TextField
        value={value}
        readOnly={locked}
        disabled={disabled}
        maxLength={DISPLAY_NAME_MAX_LENGTH}
        autoComplete={autoComplete}
        autoCapitalize="words"
        spellCheck={false}
        onChange={(event) => onType(event.target.value)}
        onBlur={onLeave}
      />
    </Field>
  );
}
