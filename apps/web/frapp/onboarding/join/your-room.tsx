"use client";

import { useState, type FormEvent } from "react";
import {
  useCurrentUser,
  useHouse,
  useOwnNickname,
  useSetOwnNickname,
  useUpdateOnboarding,
  useUpdateUser,
  useYourRoomName,
  yourRoomClassLine,
  type YourRoomAccount,
} from "@repo/hooks";
import {
  JOIN_WORDS,
  NAME_LOCK_COPY,
  REAL_NAME_COPY,
  DISPLAY_NAME_MAX_LENGTH,
  type NameParts,
} from "@repo/validation";
import { usePhotoChange } from "../../profile/photo-change";
import { Button } from "../../ui/button";
import { Checkbox } from "../../ui/checkbox";
import { cn } from "../../ui/cn";
import { Face } from "../../ui/face";
import { Field, TextField } from "../../ui/field";
import { ErrorCard } from "../../ui/states";
import { S } from "../../ui/symbol";

/**
 * Your room (`M-Join` 2; on the web, `N-WebDesktop`'s "Web first run": one
 * wide dialog with the room on the left and the name and Continue on the
 * right). It asks the member's real first and last name (#8209), filled in
 * from the Apple or Google account when sign-in carried one
 * (`realNameStart`), and Continue stays greyed until both boxes hold a name
 * (`realNameReady`). Continue confirms the name (`PATCH /v1/users/me` with
 * both parts), after which only an officer changes it; a member back here
 * with a confirmed, locked name sees it read-only. The photo is optional and
 * saves on its own, as on Profile: pressing the circle in the room adds it.
 *
 * The room is plainly the member's own (Paul, 2026-12-18: "why is my
 * profile so small and how do I know this is my room?"): the photo fills it
 * at portrait size, the same circle as the dashed Add a photo, with a camera
 * badge saying it changes it, and the name as typed and the class are
 * written under it, outside the photo's button so a screen reader reads
 * them (`yourRoomClassLine`). The class is shown there, not in a box: an invite
 * carries none and a member can't set their own, so an officer sets it
 * (the board's note 2 on `N-WebDesktop`), and until then the room says so.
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
  const updateOnboarding = useUpdateOnboarding();
  const photo = usePhotoChange();
  const [leaving, setLeaving] = useState(false);
  const me = userQuery.data as YourRoomAccount | undefined;
  const nicknames = useOwnNickname({ enabled: !!me }).data;
  const keepNickname = useSetOwnNickname();
  const room = useYourRoomName(me, prefill, nicknames);
  const house = useHouse();
  const updateUser = useUpdateUser();
  const classLine = yourRoomClassLine(house.data);

  if (!me) {
    return userQuery.isError ? (
      <ErrorCard
        error={userQuery.error}
        retrying={userQuery.isFetching}
        onRetry={() => void userQuery.refetch()}
      />
    ) : null;
  }

  const { locked, name, ready, shown, saveError, type } = room;

  async function leave(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (leaving || !ready) return;
    setLeaving(true);
    if (!(await room.save(updateUser.mutateAsync, keepNickname.mutateAsync))) {
      setLeaving(false);
      return;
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
      <div className="fr:flex fr:min-w-0 fr:flex-1 fr:flex-col fr:items-center fr:justify-center">
        <div className="fr:flex fr:min-h-qr-code fr:w-qr-code fr:flex-none fr:flex-col fr:items-center fr:justify-center fr:gap-3 fr:rounded-sheet fr:border fr:border-accent-primary fr:bg-radial fr:from-house-lit-core fr:to-house-lit fr:px-4 fr:py-6 fr:shadow-room-glow">
          <button
            type="button"
            onClick={photo.pick}
            disabled={photo.busy || leaving}
            aria-busy={photo.busy || undefined}
            aria-label={
              me.avatar_url ? JOIN_WORDS.changePhoto : JOIN_WORDS.addPhoto
            }
            className={cn(
              "fr:relative fr:flex-none fr:cursor-pointer fr:rounded-full fr:disabled:cursor-default",
              photo.busy && "fr:opacity-in-flight",
            )}
          >
            {me.avatar_url ? (
              <>
                <Face
                  name={shown || null}
                  src={me.avatar_url}
                  size="portrait"
                />
                <span
                  aria-hidden="true"
                  className="fr:absolute fr:right-0 fr:bottom-0 fr:grid fr:size-control-small fr:place-items-center fr:rounded-full fr:border-2 fr:border-house-lit fr:bg-main-button fr:text-on-main-button"
                >
                  <S.camera className="fr:size-icon-small" />
                </span>
              </>
            ) : (
              <span
                aria-hidden="true"
                className="fr:flex fr:size-face-portrait fr:flex-col fr:items-center fr:justify-center fr:gap-1 fr:rounded-full fr:border-2 fr:border-dashed fr:border-text-muted fr:text-text-muted"
              >
                <S.camera className="fr:size-icon-large" />
                <span className="fr:text-meta fr:font-semibold">
                  {JOIN_WORDS.addPhoto}
                </span>
              </span>
            )}
          </button>
          {photo.input}
          <p
            data-room-plate=""
            className="fr:m-0 fr:flex fr:max-w-full fr:flex-col fr:items-center fr:text-center"
          >
            {shown ? (
              <span className="fr:max-w-full fr:truncate fr:text-title fr:text-text">
                {shown}
              </span>
            ) : null}
            {classLine ? (
              <span className="fr:text-meta fr:text-text-muted">
                {classLine}
              </span>
            ) : null}
          </p>
        </div>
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
            line={room.lineFor("first")}
            onType={(value) => type("first", value)}
            onLeave={() => room.leaveBox("first")}
          />
          <NamePart
            label={REAL_NAME_COPY.lastLabel}
            value={name.last}
            locked={locked}
            disabled={leaving}
            autoComplete="family-name"
            line={room.lineFor("last")}
            onType={(value) => type("last", value)}
            onLeave={() => room.leaveBox("last")}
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
        {room.keepOld ? (
          <Checkbox
            track="your-room: keep old label"
            checked={room.keepOld.checked}
            onCheckedChange={room.keepOld.set}
            disabled={leaving}
          >
            {room.keepOld.label}
          </Checkbox>
        ) : null}
        <div className="fr:flex-1" />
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
 * One of the two name boxes, with its line (`useYourRoomName`'s
 * `lineFor`): what's wrong with the part once the member has left it.
 */
function NamePart({
  label,
  value,
  locked,
  disabled,
  line,
  autoComplete,
  onType,
  onLeave,
}: {
  label: string;
  value: string;
  locked: boolean;
  disabled: boolean;
  line: string | null;
  autoComplete: "given-name" | "family-name";
  onType: (value: string) => void;
  onLeave: () => void;
}) {
  return (
    <Field label={label} error={line} className="fr:flex-1">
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
