"use client";

import { useState, type FormEvent } from "react";
import {
  useCurrentUser,
  useHouse,
  useUpdateOnboarding,
  useUpdateUser,
} from "@repo/hooks";
import {
  DISPLAY_NAME_MAX_LENGTH,
  initialNameField,
  isDisplayNameLocked,
  JOIN_WORDS,
  NAME_LOCK_COPY,
  ONBOARDING_YOU_COPY,
  typedNameMissing,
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
  avatar_url?: string | null;
};

/**
 * Your room (`M-Join` 2; on the web, `N-WebDesktop`'s "Web first run": one
 * wide dialog with the room on the left and name, class and Continue on the
 * right). The name comes from the Apple or Google account when sign-in
 * carried a real one, and a typed one is required (`typedNameMissing`),
 * since every message carries it. The photo is optional and saves on its
 * own, as on Profile: pressing the room adds it.
 *
 * The class is shown, not typed: an invite carries none and a member can't
 * set their own, so an officer sets it (the board's note 2 on
 * `N-WebDesktop`). Until then the room is on the ground floor by the door.
 *
 * Continue saves a changed name and, being the web's last question, marks
 * onboarding done (`finishesOnboarding`; #5815). Replaces today's `/welcome`
 * name-and-photo screen for a previewer.
 */
export function YourRoom({
  provider,
  prefillName = null,
  finishes,
  onDone,
}: {
  /**
   * A name from elsewhere, offered when the account has none (a bid's rush
   * sign-up, #6561); the account's own name wins.
   */
  prefillName?: string | null;
  /** Where the name came from, for the line under it. */
  provider: "apple" | "google" | null;
  /** Whether leaving this step marks onboarding done. */
  finishes: boolean;
  onDone: () => void;
}) {
  const userQuery = useCurrentUser();
  const house = useHouse();
  const updateUser = useUpdateUser();
  const updateOnboarding = useUpdateOnboarding();
  const photo = usePhotoChange();
  const [draft, setDraft] = useState<string | null>(null);
  const [nameError, setNameError] = useState<string | null>(null);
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

  const stored = (me.display_name ?? "").trim();
  const locked = isDisplayNameLocked(me);
  const offered = !stored && prefillName?.trim() ? prefillName.trim() : null;
  const name = locked
    ? stored
    : (draft ?? offered ?? initialNameField(me.display_name, me.email ?? null));
  const fromLine =
    draft === null && stored ? JOIN_WORDS.nameFrom(provider) : null;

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
    if (leaving) return;
    const typed = name.trim();
    if (!locked && typedNameMissing(typed)) {
      setNameError(ONBOARDING_YOU_COPY.nameRequired);
      return;
    }
    setLeaving(true);
    if (!locked && typed !== stored) {
      try {
        await updateUser.mutateAsync({ display_name: typed });
      } catch {
        setNameError(ONBOARDING_YOU_COPY.saveFailed);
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
            <Face name={name || null} src={me.avatar_url} size="large" />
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
        <Field label={JOIN_WORDS.nameLabel} error={nameError}>
          <TextField
            value={name}
            readOnly={locked}
            disabled={leaving}
            maxLength={DISPLAY_NAME_MAX_LENGTH}
            autoComplete="name"
            autoCapitalize="words"
            spellCheck={false}
            placeholder={ONBOARDING_YOU_COPY.namePlaceholder}
            onChange={(event) => {
              setDraft(event.target.value);
              setNameError(null);
            }}
          />
        </Field>
        {locked ? (
          <p className="fr:-mt-2 fr:mb-0 fr:text-meta fr:text-text-muted">
            {NAME_LOCK_COPY.lockedLine}
          </p>
        ) : fromLine ? (
          <p className="fr:-mt-2 fr:mb-0 fr:text-meta fr:text-text-muted">
            {fromLine}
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
        >
          {JOIN_WORDS.continue}
        </Button>
      </form>
    </div>
  );
}
