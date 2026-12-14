import { useEffect, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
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
import { getSupabaseClient } from "@/lib/supabase";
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
  avatar_url?: string | null;
};

/**
 * Which provider gave the account its name, for "From your Apple account":
 * the session's own record, read once (web's `signInProviderOf`).
 */
function useSignInProvider(): "apple" | "google" | null {
  const [provider, setProvider] = useState<"apple" | "google" | null>(null);
  useEffect(() => {
    let live = true;
    void getSupabaseClient()
      ?.auth.getSession()
      .then(({ data }) => {
        const named = data.session?.user?.app_metadata?.provider;
        if (live && (named === "apple" || named === "google")) {
          setProvider(named);
        }
      })
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, []);
  return provider;
}

/**
 * Your room (`M-Join` 2; the "Jordan joining" lane of `O-Paths`, 3): the
 * room, lit, with a dashed circle to add a photo; where it is in the house;
 * and the name, from the Apple or Google account when sign-in carried a
 * real one. Web's `your-room.tsx`, on the phone's own screen. A typed name
 * is required (`typedNameMissing`), since every message carries it; the
 * photo is optional and saves on its own, as on Profile.
 *
 * The class is shown in the room's place, not typed: an invite carries none
 * and an officer sets it. The phone's board draws no class field, so the
 * line under the room says it.
 *
 * Continue saves a changed name and, when this is the last question
 * (`finishes`), marks onboarding done; on the phone Notifications is last,
 * so it usually doesn't (#5815).
 *
 * After a yes to a bid (Cutover 4.3, #6561) the name starts from the rush
 * sign-up's (`prefillName`) when the account has none of its own.
 */
export function YourRoom({
  step,
  of,
  finishes,
  onDone,
  prefillName = null,
}: {
  step: number;
  of: number;
  finishes: boolean;
  onDone: () => void;
  prefillName?: string | null;
}) {
  const userQuery = useCurrentUser();
  const house = useHouse();
  const updateUser = useUpdateUser();
  const updateOnboarding = useUpdateOnboarding();
  const photo = usePhotoChange();
  const provider = useSignInProvider();
  const [draft, setDraft] = useState<string | null>(null);
  const [nameError, setNameError] = useState<string | null>(null);
  const [leaving, setLeaving] = useState(false);
  const me = userQuery.data as Me | undefined;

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

  const stored = (me.display_name ?? "").trim();
  const locked = isDisplayNameLocked(me);
  const name = locked
    ? stored
    : (draft ??
      (!stored && prefillName?.trim()
        ? prefillName.trim()
        : initialNameField(me.display_name, me.email ?? null)));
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

  async function leave() {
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
            <Face name={name || null} src={me.avatar_url} size="large" />
          ) : (
            <View style={styles.empty}>
              <Symbol name="camera" tint={color.textMuted} />
            </View>
          )}
        </Pressable>
        <Text style={styles.placeLine}>{JOIN_WORDS.roomPlace(className)}</Text>
      </View>
      <Field label={JOIN_WORDS.nameLabel} error={nameError}>
        <TextField
          value={name}
          disabled={locked || leaving}
          maxLength={DISPLAY_NAME_MAX_LENGTH}
          autoComplete="name"
          autoCapitalize="words"
          autoCorrect={false}
          textContentType="name"
          placeholder={ONBOARDING_YOU_COPY.namePlaceholder}
          returnKeyType="done"
          onChangeText={(next) => {
            setDraft(next);
            setNameError(null);
          }}
          onSubmitEditing={() => void leave()}
        />
      </Field>
      {locked ? (
        <Text style={styles.under}>{NAME_LOCK_COPY.lockedLine}</Text>
      ) : fromLine ? (
        <Text style={styles.under}>{fromLine}</Text>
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
});
