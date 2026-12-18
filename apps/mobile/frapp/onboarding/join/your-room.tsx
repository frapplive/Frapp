import { useEffect, useRef, useState } from "react";
import { Pressable, StyleSheet, Text, View, type TextInput } from "react-native";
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
  ONBOARDING_PROFILE_ANSWERED_EVENT,
  onboardingProfileAnsweredProperties,
  REAL_NAME_COPY,
  DISPLAY_NAME_MAX_LENGTH,
  realNamePartLine,
  realNamePartProblem,
  realNameReady,
  realNameStart,
  tidyNamePart,
  type NameParts,
} from "@repo/validation";
import { useLatestTrack } from "@/lib/use-latest-track";
import { usePhotoChange } from "../../profile/photo-change";
import { color, elevation, radius, size, space, text } from "../../theme";
import { Button } from "../../ui/button";
import { Face } from "../../ui/face";
import { Field, TextField } from "../../ui/field";
import { ErrorCard, Skeleton, SkeletonLine } from "../../ui/states";
import { Symbol } from "../../ui/symbol";
import { StepFrame } from "./step-frame";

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
 * Your room (`M-Join` 2; the "Jordan joining" lane of `O-Paths`, 3): the
 * room, lit, with a dashed circle to add a photo; where it is in the house;
 * and the member's real first and last name (#8209), filled in from the
 * Apple or Google account when sign-in carried one (`realNameStart`). Web's
 * `your-room.tsx`, on the phone's own screen. Continue stays greyed until
 * both boxes hold a name (`realNameReady`) and confirms it (`PATCH
 * /v1/users/me` with both parts); after that only an officer changes it, so
 * a member back here with a locked name sees it read-only. The photo is
 * optional and saves on its own, as on Profile.
 *
 * The class is shown in the room's place, not typed: an invite carries none
 * and an officer sets it. The phone's board draws no class field, so the
 * line under the room says it.
 *
 * Continue marks onboarding done when this is the last question
 * (`finishes`); on the phone Notifications is last, so it usually doesn't
 * (#5815).
 *
 * After a yes to a bid (Cutover 4.3, #6561) the boxes start from the rush
 * sign-up's name (`prefill`) when sign-in carried none.
 *
 * Leaving it while joining sends the member funnel's step 2,
 * `onboarding-profile-answered` (`spec/behavior/observability.md`
 * § Member Onboarding Funnel): whether a photo and a name came out of it,
 * never the name. A member back only to confirm their name sends none.
 */
export function YourRoom({
  step,
  of,
  finishes,
  onDone,
  prefill = null,
  joining = true,
}: {
  step: number;
  of: number;
  finishes: boolean;
  onDone: () => void;
  /** Part of joining, so the funnel counts it; false for a name-only visit. */
  joining?: boolean;
  /** A name from elsewhere (`offeredName`); the account's own name wins. */
  prefill?: NameParts | null;
}) {
  const userQuery = useCurrentUser();
  const house = useHouse();
  const updateUser = useUpdateUser();
  const updateOnboarding = useUpdateOnboarding();
  const photo = usePhotoChange();
  const lastBox = useRef<TextInput>(null);
  const [draft, setDraft] = useState<NameParts | null>(null);
  const [left, setLeft] = useState<Record<keyof NameParts, boolean>>({
    first: false,
    last: false,
  });
  const [saveError, setSaveError] = useState<string | null>(null);
  const [leaving, setLeaving] = useState(false);
  const me = userQuery.data as Me | undefined;
  const track = useLatestTrack();
  // Whether the member came with a photo, for the funnel's `photo`.
  const photoAtStart = useRef<boolean | null>(null);
  useEffect(() => {
    if (me && photoAtStart.current === null) {
      photoAtStart.current = Boolean(me.avatar_url);
    }
  }, [me]);

  if (!me) {
    return (
      <StepFrame step={step} of={of} title={JOIN_WORDS.roomTitle} foot={null}>
        {userQuery.isError ? (
          <ErrorCard
            error={userQuery.error}
            retrying={userQuery.isFetching}
            onRetry={() => void userQuery.refetch()}
          />
        ) : (
          <Skeleton label={JOIN_WORDS.roomTitle}>
            <View style={styles.holding}>
              <View style={styles.room} />
              <SkeletonLine width="long" />
            </View>
          </Skeleton>
        )}
      </StepFrame>
    );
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

  // A part's line shows once the member has left its box (P4.5).
  function lineFor(part: keyof NameParts): string | null {
    if (locked || !left[part]) return null;
    return realNamePartLine(realNamePartProblem(name[part]));
  }

  const mine = house.data?.viewer_member_id
    ? house.data.members.find(
        (member) => member.id === house.data?.viewer_member_id,
      )
    : undefined;
  const className =
    house.data?.classes.find((klass) => klass.id === mine?.pledge_class_id)
      ?.name ?? null;

  async function leave() {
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
    if (joining) {
      track(
        ONBOARDING_PROFILE_ANSWERED_EVENT,
        onboardingProfileAnsweredProperties({
          hadPhoto: photoAtStart.current === true,
          hasPhoto: Boolean(me?.avatar_url),
          hadName: Boolean(start.first || start.last),
          nameChanged:
            tidyNamePart(name.first) !== tidyNamePart(start.first) ||
            tidyNamePart(name.last) !== tidyNamePart(start.last),
        }),
      );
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
    <StepFrame
      step={step}
      of={of}
      title={JOIN_WORDS.roomTitle}
      foot={
        <Button
          wide
          variant="main"
          label={JOIN_WORDS.continue}
          pending={leaving}
          unmet={ready ? null : REAL_NAME_COPY.unmetWord}
          onPress={() => void leave()}
        />
      }
    >
      <View style={styles.place}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={
            me.avatar_url ? JOIN_WORDS.changePhoto : JOIN_WORDS.addPhoto
          }
          accessibilityState={{ disabled: photo.busy || leaving }}
          disabled={photo.busy || leaving}
          onPress={() => photo.pick("library")}
          style={styles.room}
        >
          {me.avatar_url ? (
            <Face name={shown || null} src={me.avatar_url} size="large" />
          ) : (
            <View style={styles.empty}>
              <Symbol name="camera" tint={color.textMuted} />
            </View>
          )}
        </Pressable>
        <Text style={styles.placeLine}>{JOIN_WORDS.roomPlace(className)}</Text>
      </View>
      <Field label={REAL_NAME_COPY.firstLabel} error={lineFor("first")}>
        <TextField
          value={name.first}
          disabled={locked || leaving}
          maxLength={DISPLAY_NAME_MAX_LENGTH}
          autoComplete="given-name"
          autoCapitalize="words"
          autoCorrect={false}
          textContentType="givenName"
          returnKeyType="next"
          submitBehavior="submit"
          onChangeText={(next) => type("first", next)}
          onBlur={() => setLeft((was) => ({ ...was, first: true }))}
          onSubmitEditing={() => lastBox.current?.focus()}
        />
      </Field>
      <Field label={REAL_NAME_COPY.lastLabel} error={lineFor("last")}>
        <TextField
          ref={lastBox}
          value={name.last}
          disabled={locked || leaving}
          maxLength={DISPLAY_NAME_MAX_LENGTH}
          autoComplete="family-name"
          autoCapitalize="words"
          autoCorrect={false}
          textContentType="familyName"
          returnKeyType="done"
          onChangeText={(next) => type("last", next)}
          onBlur={() => setLeft((was) => ({ ...was, last: true }))}
          onSubmitEditing={() => void leave()}
        />
      </Field>
      {saveError ? (
        <Text accessibilityRole="alert" style={styles.failed}>
          {saveError}
        </Text>
      ) : locked ? (
        <Text style={styles.under}>{NAME_LOCK_COPY.lockedLine}</Text>
      ) : null}
    </StepFrame>
  );
}

const styles = StyleSheet.create({
  holding: { alignItems: "center", gap: space[3] },
  place: { alignItems: "center", gap: space[3] },
  room: {
    width: size.qrCode,
    height: size.qrCode,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: radius.sheet,
    borderWidth: 1,
    borderColor: color.houseLitEdge,
    backgroundColor: color.houseLit,
    ...elevation("roomGlow"),
  },
  empty: {
    width: size.photo,
    height: size.photo,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: radius.full,
    borderWidth: 2,
    borderStyle: "dashed",
    borderColor: color.textMuted,
  },
  placeLine: { ...text("meta"), color: color.textMuted, textAlign: "center" },
  under: { ...text("meta"), color: color.textMuted },
  failed: { ...text("meta"), color: color.bad },
});
