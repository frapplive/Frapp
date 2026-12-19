import { useEffect, useRef, useState } from "react";
import {
  Pressable,
  StyleSheet,
  Text,
  View,
  type TextInput,
} from "react-native";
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
  ONBOARDING_PROFILE_ANSWERED_EVENT,
  onboardingProfileAnsweredProperties,
  REAL_NAME_COPY,
  DISPLAY_NAME_MAX_LENGTH,
  tidyNamePart,
  type NameParts,
} from "@repo/validation";
import { useLatestTrack } from "@/lib/use-latest-track";
import { usePhotoChange } from "../../profile/photo-change";
import {
  color,
  elevation,
  opacity,
  radius,
  size,
  space,
  text,
} from "../../theme";
import { Button } from "../../ui/button";
import { Checkbox } from "../../ui/checkbox";
import { Face } from "../../ui/face";
import { Field, TextField } from "../../ui/field";
import { ErrorCard, Skeleton } from "../../ui/states";
import { Symbol } from "../../ui/symbol";
import { StepFrame } from "./step-frame";

/**
 * Your room (`M-Join` 2; the "Jordan joining" lane of `O-Paths`, 3): the
 * room, lit, with a dashed circle to add a photo, and the member's real
 * first and last name (#8209), filled in from the
 * Apple or Google account when sign-in carried one (`realNameStart`). Web's
 * `your-room.tsx`, on the phone's own screen. Continue stays greyed until
 * both boxes hold a name (`realNameReady`) and confirms it (`PATCH
 * /v1/users/me` with both parts); after that only an officer changes it, so
 * a member back here with a locked name sees it read-only. The photo is
 * optional and saves on its own, as on Profile.
 *
 * The room is plainly the member's own (Paul, 2026-12-18: "why is my
 * profile so small and how do I know this is my room?"): the photo fills it
 * at portrait size, the same circle as the dashed Add a photo, with a camera
 * badge saying it changes it, and the name as typed and the class are
 * written under it, outside the photo's button so a screen reader reads
 * them, as on the web (`yourRoomClassLine`). The class is shown, not typed: an invite
 * carries none and an officer sets it, and until then the room says so.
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
  const updateOnboarding = useUpdateOnboarding();
  const photo = usePhotoChange();
  const lastBox = useRef<TextInput>(null);
  const [leaving, setLeaving] = useState(false);
  const me = userQuery.data as YourRoomAccount | undefined;
  const nicknames = useOwnNickname({ enabled: !!me }).data;
  const keepNickname = useSetOwnNickname();
  const room = useYourRoomName(me, prefill, nicknames);
  const house = useHouse();
  const updateUser = useUpdateUser();
  const classLine = yourRoomClassLine(house.data);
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
            </View>
          </Skeleton>
        )}
      </StepFrame>
    );
  }

  const { locked, start, name, ready, shown, saveError, type, lineFor } = room;

  async function leave() {
    if (leaving || !ready) return;
    setLeaving(true);
    if (!(await room.save(updateUser.mutateAsync, keepNickname.mutateAsync))) {
      setLeaving(false);
      return;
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
      <View style={styles.room}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={
            me.avatar_url ? JOIN_WORDS.changePhoto : JOIN_WORDS.addPhoto
          }
          accessibilityState={{
            disabled: photo.busy || leaving,
            busy: photo.busy,
          }}
          disabled={photo.busy || leaving}
          onPress={() => photo.pick("library")}
          style={photo.busy ? styles.inFlight : undefined}
        >
          {me.avatar_url ? (
            <View>
              <Face name={shown || null} src={me.avatar_url} size="portrait" />
              <View
                style={styles.badge}
                accessibilityElementsHidden
                importantForAccessibility="no-hide-descendants"
              >
                <Symbol name="camera" size="small" tint={color.onMainButton} />
              </View>
            </View>
          ) : (
            <View style={styles.empty}>
              <Symbol name="camera" size="large" tint={color.textMuted} />
              <Text style={styles.addPhoto}>{JOIN_WORDS.addPhoto}</Text>
            </View>
          )}
        </Pressable>
        <View style={styles.plate}>
          {shown ? (
            <Text numberOfLines={1} style={styles.name}>
              {shown}
            </Text>
          ) : null}
          {classLine ? <Text style={styles.placeLine}>{classLine}</Text> : null}
        </View>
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
          onBlur={() => room.leaveBox("first")}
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
          onBlur={() => room.leaveBox("last")}
          onSubmitEditing={() => void leave()}
        />
      </Field>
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
  room: {
    alignSelf: "center",
    width: size.qrCode,
    minHeight: size.qrCode,
    alignItems: "center",
    justifyContent: "center",
    gap: space[3],
    paddingHorizontal: space[4],
    paddingVertical: space[6],
    borderRadius: radius.sheet,
    borderWidth: 1,
    borderColor: color.houseLitEdge,
    backgroundColor: color.houseLit,
    ...elevation("roomGlow"),
  },
  empty: {
    width: size.facePortrait,
    height: size.facePortrait,
    alignItems: "center",
    justifyContent: "center",
    gap: space[1],
    borderRadius: radius.full,
    borderWidth: 2,
    borderStyle: "dashed",
    borderColor: color.textMuted,
  },
  addPhoto: { ...text("meta", "semibold"), color: color.textMuted },
  inFlight: { opacity: opacity.inFlight },
  badge: {
    position: "absolute",
    right: 0,
    bottom: 0,
    width: size.controlSmall,
    height: size.controlSmall,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: radius.full,
    borderWidth: 2,
    borderColor: color.houseLit,
    backgroundColor: color.mainButton,
  },
  plate: { alignItems: "center", maxWidth: "100%" },
  name: { ...text("title"), color: color.text },
  placeLine: { ...text("meta"), color: color.textMuted, textAlign: "center" },
  under: { ...text("meta"), color: color.textMuted },
  failed: { ...text("meta"), color: color.bad },
});
