import { Pressable, StyleSheet, Text, View } from "react-native";
import { useRouter } from "expo-router";
import { useCurrentUser, useMemberDisplayNames } from "@repo/hooks";
import { canTryAgain } from "@repo/hooks/error-copy";
import {
  BIRTHDAY_MONTH_OPTIONS,
  OWN_PROFILE_WORDS as WORDS,
  ownProfileOf,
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
import { color, radius, size, space, text } from "@repo/theme/phone";
import { ProblemLine, SwitchRow, TypeRow } from "../calendar/form-rows";
import { AtInset } from "@repo/ui/phone/edge";
import { Face } from "@repo/ui/phone/face";
import { Header } from "../ui/header";
import { LockMark } from "@repo/ui/phone/word-mark";
import { Menu, useMenu } from "@repo/ui/phone/menu";
import { NumberField } from "@repo/ui/phone/number-field";
import { PaperField } from "@repo/ui/phone/paper-field";
import { Picker } from "@repo/ui/phone/picker";
import { pressTag } from "@repo/ui/phone/press-name";
import { useAccent } from "@repo/ui/phone/around";
import { Group } from "@repo/ui/phone/group";
import { Screen } from "../ui/screen";
import { Skeleton, SkeletonRow, SkeletonTicket } from "@repo/ui/phone/skeleton";
import { Symbol } from "@repo/ui/phone/symbol";
import { clearFailure, errorToast, toast } from "@repo/ui/phone/toast";
import { DraftRestored, useUnsavedGuard } from "@repo/ui/phone/unsaved-guard";
import { usePhotoChange } from "./photo-change";

/** The name its error toast goes by: a new save takes the last one down. */
const SAVE_FAILED = "edit-profile-screen: not saved";

/**
 * Edit profile on the phone (R9bPhones, "Editing" and "Closing with changes
 * not saved"): web's `frapp/profile/edit-profile.tsx` as a pushed screen,
 * with Cancel and Save in the bar and the same fields in the same order:
 * your photo, name and bio on one card, then a row for each of the rest. What is typed, what Save sends and refuses, and the kept draft are
 * `useOwnProfileForm`'s, shared with web.
 *
 * The X with a change asks "Discard your changes?" and names what changed.
 * The swipe back and Android's back keep the draft without asking (the
 * kit's unsaved guard), and opening Edit profile again brings it back with
 * "Draft restored · Discard", rebased over a profile that changed meanwhile.
 */
export function EditProfileScreen({ focus }: { focus: string | null }) {
  const router = useRouter();
  const me = useCurrentUser();
  const profile = ownProfileOf(me.data);
  if (!profile) {
    return (
      <Screen
        bar={{ onCancel: () => router.back() }}
        header={<Header title={WORDS.editTitle} />}
      >
        <Skeleton label={WORDS.loading}>
          <SkeletonTicket />
          <SkeletonRow lead="none" />
          <SkeletonRow lead="none" />
        </Skeleton>
      </Screen>
    );
  }
  return <EditProfileForm profile={profile} focus={focus} />;
}

function EditProfileForm({
  profile,
  focus,
}: {
  profile: OwnProfile;
  focus: string | null;
}) {
  const router = useRouter();
  const form = useOwnProfileForm(profile, { toast });
  const { draft, set, problemOn, unsaved } = form;
  const guard = useUnsavedGuard({
    changed: unsaved !== undefined,
    line: unsaved,
  });
  const leave = () => {
    if (router.canGoBack()) router.back();
  };

  const close = () =>
    guard.attempt(() => {
      form.abandon();
      leave();
    });

  const submit = () =>
    form.submit({
      unchanged: leave,
      send: (patch) => {
        const send = () => {
          clearFailure(SAVE_FAILED);
          form.save(patch, {
            failed: (error, line) =>
              errorToast({
                line,
                track: SAVE_FAILED,
                retry: canTryAgain(error) ? send : undefined,
              }),
          });
        };
        send();
        // Back at once: a failure keeps the draft for when it opens again.
        leave();
      },
    });

  const focusOn = (field: ProfileDraftField) => focus === field;
  /** What is wrong in a group, said under it: Save stops at the first. */
  const wrong = (...fields: ProfileDraftField[]) =>
    fields.map(problemOn).find(Boolean) ?? null;

  return (
    <Screen
      bar={{
        onCancel: close,
        main: { label: WORDS.save, pending: form.saving, onPress: submit },
      }}
      header={<Header title={WORDS.editTitle} />}
    >
      <View style={styles.page}>
        {form.restored ? (
          <AtInset>
            <DraftRestored onDiscard={form.startOver} />
          </AtInset>
        ) : null}

        <Group>
          <View style={styles.you}>
            <OwnPhoto profile={profile} />
            <View style={styles.names}>
              {profile.nameLocked ? (
                // A name the chapter set is a fact, not a field (#7898 row
                // 11): plain, with a lock whose word says why.
                <View style={styles.locked}>
                  <Text style={[styles.name, styles.shrinks]}>
                    {profile.displayName ?? ""}
                  </Text>
                  <LockMark why={WORDS.nameLocked} />
                </View>
              ) : (
                <>
                  <NameField
                    label={WORDS.firstName}
                    value={draft.firstName}
                    autoComplete="given-name"
                    onChange={(value) => set("firstName", value)}
                  />
                  <View style={styles.rule} />
                  <NameField
                    label={WORDS.lastName}
                    value={draft.lastName}
                    autoComplete="family-name"
                    onChange={(value) => set("lastName", value)}
                  />
                </>
              )}
            </View>
          </View>
          <View style={styles.bio}>
            <PaperField
              at={{ testID: "bio", style: styles.words }}
              on="page"
              role="bodyLarge"
              breaks
              label={WORDS.bio}
              value={draft.bio}
              maxLength={USER_BIO_MAX_LENGTH}
              autoFocus={focusOn("bio")}
              onChange={(value) => set("bio", value)}
            />
          </View>
        </Group>
        <ProblemLine problem={wrong("firstName", "lastName", "bio")} />

        <Group>
          <TypeRow
            title={WORDS.pronouns}
            placeholder={WORDS.add}
            value={draft.pronouns}
            maxLength={PRONOUNS_MAX_LENGTH}
            onChange={(value) => set("pronouns", value)}
          />
          <TypeRow
            title={WORDS.phone}
            placeholder={WORDS.add}
            value={draft.phone}
            keyboardType="phone-pad"
            autoComplete="tel"
            autoFocus={focusOn("phone")}
            onChange={form.typePhone}
            onBlur={form.tidyPhone}
          />
          <View style={styles.birthday}>
            <Text style={styles.label}>{WORDS.birthday}</Text>
            <View style={styles.when}>
              <Picker
                size="small"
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
                    max={31}
                    onChange={(value) => set("birthdayDay", value)}
                  />
                  <NumberField
                    label={`${WORDS.birthdayYear}, optional`}
                    placeholder={WORDS.birthdayYear}
                    value={draft.birthdayYear}
                    max={9999}
                    onChange={(value) => set("birthdayYear", value)}
                  />
                </>
              ) : null}
            </View>
          </View>
          {draft.birthdayMonth ? (
            <SwitchRow
              title={WORDS.shareBirthday}
              checked={draft.birthdayVisibility === "chapter"}
              onChange={(on) =>
                set("birthdayVisibility", on ? "chapter" : "nobody")
              }
            />
          ) : null}
        </Group>
        <ProblemLine
          problem={wrong("pronouns", "phone") ?? form.birthdayProblem}
        />

        <Group>
          <TypeRow
            title={WORDS.major}
            placeholder={WORDS.add}
            value={draft.major}
            maxLength={MAJOR_MAX_LENGTH}
            autoFocus={focusOn("major")}
            onChange={(value) => set("major", value)}
          />
          <TypeRow
            title={WORDS.graduating}
            placeholder={WORDS.add}
            value={draft.graduationYear}
            numeric
            maxLength={4}
            autoFocus={focusOn("graduationYear")}
            onChange={(value) => set("graduationYear", value)}
          />
          {form.afterGraduation ? (
            <TypeRow
              title={WORDS.city}
              placeholder={WORDS.add}
              value={draft.city}
              maxLength={USER_CITY_MAX_LENGTH}
              autoFocus={focusOn("city")}
              onChange={(value) => set("city", value)}
            />
          ) : null}
          {form.afterGraduation ? (
            <TypeRow
              title={WORDS.company}
              placeholder={WORDS.add}
              value={draft.company}
              maxLength={USER_COMPANY_MAX_LENGTH}
              autoFocus={focusOn("company")}
              onChange={(value) => set("company", value)}
            />
          ) : null}
        </Group>
        <ProblemLine
          problem={wrong("major", "graduationYear", "city", "company")}
        />
      </View>
      {guard.dialog}
    </Screen>
  );
}

/** Your photo, with the pencil that says a press changes it. */
function OwnPhoto({ profile }: { profile: OwnProfile }) {
  const faces = useMemberDisplayNames();
  const photo = usePhotoChange();
  const menu = useMenu();
  const accent = useAccent();
  return (
    <>
      <Pressable
        {...pressTag(WORDS.changePhoto)}
        accessibilityRole="button"
        accessibilityLabel={WORDS.changePhoto}
        onPress={menu.openAt}
      >
        <Face
          size="card"
          name={profile.displayName ?? ""}
          src={profile.photoUrl ?? faces.avatarFor(profile.id)}
          tint={faces.avatarTintFor(profile.id)}
        />
        <View style={[styles.pencil, { backgroundColor: accent.primary }]}>
          <Symbol name="edit" size="small" tint={accent.onPrimary} />
        </View>
      </Pressable>
      <Menu
        at={menu.at}
        entries={photo.entries(Boolean(profile.photoUrl))}
        onClose={menu.close}
      />
    </>
  );
}

/** Half of your name, typed where it stands. */
function NameField({
  label,
  value,
  autoComplete,
  onChange,
}: {
  label: string;
  value: string;
  autoComplete: "given-name" | "family-name";
  onChange: (value: string) => void;
}) {
  return (
    <PaperField
      at={{ testID: autoComplete, style: styles.name }}
      on="page"
      role="title"
      label={label}
      value={value}
      maxLength={DISPLAY_NAME_MAX_LENGTH}
      autoCapitalize="words"
      autoComplete={autoComplete}
      onChange={onChange}
    />
  );
}

const styles = StyleSheet.create({
  page: { gap: space[5], paddingBottom: space[4] },
  you: {
    flexDirection: "row",
    alignItems: "center",
    gap: space[4],
    paddingHorizontal: size.controlInset,
    paddingVertical: space[4],
  },
  names: { flex: 1 },
  name: {
    ...text("title", "bold"),
    color: color.text,
    minHeight: size.touch,
    textAlignVertical: "center",
  },
  shrinks: { flexShrink: 1 },
  rule: { height: StyleSheet.hairlineWidth, backgroundColor: color.line },
  locked: {
    flexDirection: "row",
    alignItems: "center",
    gap: space[1],
    minHeight: size.touch,
  },
  pencil: {
    position: "absolute",
    right: 0,
    bottom: 0,
    width: size.mark,
    height: size.mark,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: radius.full,
  },
  bio: {
    minHeight: size.row,
    justifyContent: "center",
    paddingHorizontal: size.controlInset,
    paddingVertical: space[3],
  },
  words: { ...text("bodyLarge"), color: color.text },
  birthday: {
    minHeight: size.row,
    flexDirection: "row",
    alignItems: "center",
    gap: space[3],
    paddingHorizontal: size.controlInset,
    paddingVertical: space[1.5],
  },
  label: { ...text("bodyLarge", "semibold"), color: color.text },
  when: {
    flex: 1,
    flexDirection: "row",
    flexWrap: "wrap",
    justifyContent: "flex-end",
    gap: space[2],
  },
});
