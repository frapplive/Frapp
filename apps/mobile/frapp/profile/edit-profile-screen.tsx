import { StyleSheet, Text, View } from "react-native";
import { useRouter } from "expo-router";
import { useCurrentUser } from "@repo/hooks";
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
  PROFILE_FIELD_COPY,
  PRONOUNS_MAX_LENGTH,
  USER_BIO_MAX_LENGTH,
  USER_CITY_MAX_LENGTH,
  USER_COMPANY_MAX_LENGTH,
} from "@repo/validation";
import { color, size, space, text } from "@repo/theme/phone";
import { Button } from "../ui/button";
import { Field, TextArea, TextField } from "../ui/field";
import { Header } from "../ui/header";
import { AboutMark } from "../ui/about-mark";
import { Picker } from "../ui/picker";
import { Screen } from "../ui/screen";
import { Skeleton, SkeletonRow } from "../ui/states";
import { Switch } from "../ui/switch";
import { clearFailure, errorToast, toast } from "../ui/toast";
import { DraftRestored, useUnsavedGuard } from "../ui/unsaved-guard";

/** The name its error toast goes by: a new save takes the last one down. */
const SAVE_FAILED = "edit-profile-screen: not saved";

/**
 * Edit profile on the phone (R9bPhones, "Editing" and "Closing with changes
 * not saved"): web's `frapp/profile/edit-profile.tsx` as a pushed screen,
 * with the close and Save in the header and the same fields in the same
 * order. What is typed, what Save sends and refuses, and the kept draft are
 * `useOwnProfileForm`'s, shared with web.
 *
 * The X with a change asks "Discard your changes?" and names what changed.
 * The swipe back and Android's back keep the draft without asking (the
 * kit's unsaved guard), and opening Edit profile again brings it back with
 * "Draft restored · Discard", rebased over a profile that changed meanwhile.
 */
export function EditProfileScreen({ focus }: { focus: string | null }) {
  const me = useCurrentUser();
  const profile = ownProfileOf(me.data);
  if (!profile) {
    return (
      <Screen header={<Header lead="close" title={WORDS.editTitle} />}>
        <Skeleton label={WORDS.loading}>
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

  return (
    <Screen
      header={
        <Header
          lead="close"
          onLead={close}
          title={WORDS.editTitle}
          action={
            <Button
              variant="main"
              label={WORDS.save}
              pending={form.saving}
              onPress={submit}
            />
          }
        />
      }
    >
      <View style={styles.fields}>
        {form.restored ? <DraftRestored onDiscard={form.startOver} /> : null}

        {profile.nameLocked ? (
          // A name the chapter set is a fact, not a field (#7898 row 11):
          // plain, with a lock whose word says why.
          <View style={styles.locked}>
            <Text style={styles.lockedLabel}>{WORDS.name}</Text>
            <Text style={styles.lockedValue} numberOfLines={2}>
              {profile.displayName ?? ""}
            </Text>
            <AboutMark mark="lock" word={WORDS.nameLocked} />
          </View>
        ) : (
          <>
            <Field label={WORDS.firstName} error={problemOn("firstName")}>
              <TextField
                value={draft.firstName}
                maxLength={DISPLAY_NAME_MAX_LENGTH}
                autoComplete="given-name"
                onChangeText={(value) => set("firstName", value)}
              />
            </Field>
            <Field label={WORDS.lastName} error={problemOn("lastName")}>
              <TextField
                value={draft.lastName}
                maxLength={DISPLAY_NAME_MAX_LENGTH}
                autoComplete="family-name"
                onChangeText={(value) => set("lastName", value)}
              />
            </Field>
          </>
        )}

        <Field label={WORDS.phone} error={problemOn("phone")}>
          <TextField
            value={draft.phone}
            keyboardType="phone-pad"
            autoComplete="tel"
            placeholder={PROFILE_FIELD_COPY.phone.placeholder}
            autoFocus={focusOn("phone")}
            onChangeText={form.typePhone}
            onBlur={form.tidyPhone}
          />
        </Field>

        <Field label={WORDS.major} error={problemOn("major")}>
          <TextField
            value={draft.major}
            maxLength={MAJOR_MAX_LENGTH}
            placeholder={PROFILE_FIELD_COPY.major.placeholder}
            autoFocus={focusOn("major")}
            onChangeText={(value) => set("major", value)}
          />
        </Field>

        <View style={styles.row}>
          <View style={styles.year}>
            <Field label={WORDS.graduating} error={problemOn("graduationYear")}>
              <TextField
                value={draft.graduationYear}
                keyboardType="number-pad"
                maxLength={4}
                placeholder={PROFILE_FIELD_COPY.graduationYear.placeholder}
                autoFocus={focusOn("graduationYear")}
                onChangeText={(value) => set("graduationYear", value)}
              />
            </Field>
          </View>
          <View style={styles.birthday}>
            <Field label={WORDS.birthday} error={form.birthdayProblem}>
              <View style={styles.birthdayParts}>
                <Picker
                  label={WORDS.birthdayMonth}
                  placeholder={WORDS.birthdayMonth}
                  value={draft.birthdayMonth || null}
                  options={BIRTHDAY_MONTH_OPTIONS}
                  onChange={form.setMonth}
                />
                <View style={styles.part}>
                  <TextField
                    accessibilityLabel={WORDS.birthdayDay}
                    placeholder={WORDS.birthdayDay}
                    value={draft.birthdayDay}
                    keyboardType="number-pad"
                    maxLength={2}
                    onChangeText={(value) => set("birthdayDay", value)}
                  />
                </View>
              </View>
            </Field>
          </View>
        </View>
        <Field label={`${WORDS.birthdayYear}, optional`} error={null}>
          <TextField
            value={draft.birthdayYear}
            keyboardType="number-pad"
            maxLength={4}
            onChangeText={(value) => set("birthdayYear", value)}
          />
        </Field>
        <View style={styles.switchRow}>
          <Switch
            label={WORDS.shareBirthday}
            checked={draft.birthdayVisibility === "chapter"}
            onCheckedChange={(on) =>
              set("birthdayVisibility", on ? "chapter" : "nobody")
            }
          />
          <Text style={styles.switchLabel}>{WORDS.shareBirthday}</Text>
        </View>

        <Field label={WORDS.bio} error={problemOn("bio")}>
          <TextArea
            value={draft.bio}
            maxLength={USER_BIO_MAX_LENGTH}
            placeholder={PROFILE_FIELD_COPY.bio.placeholder}
            autoFocus={focusOn("bio")}
            onChangeText={(value) => set("bio", value)}
          />
        </Field>

        <Field label={WORDS.pronouns} error={problemOn("pronouns")}>
          <TextField
            value={draft.pronouns}
            maxLength={PRONOUNS_MAX_LENGTH}
            placeholder={PROFILE_FIELD_COPY.pronouns.placeholder}
            onChangeText={(value) => set("pronouns", value)}
          />
        </Field>

        {form.afterGraduation ? (
          <>
            <Field label={WORDS.city} error={problemOn("city")}>
              <TextField
                value={draft.city}
                maxLength={USER_CITY_MAX_LENGTH}
                placeholder={PROFILE_FIELD_COPY.city.placeholder}
                autoFocus={focusOn("city")}
                onChangeText={(value) => set("city", value)}
              />
            </Field>
            <Field label={WORDS.company} error={problemOn("company")}>
              <TextField
                value={draft.company}
                maxLength={USER_COMPANY_MAX_LENGTH}
                placeholder={PROFILE_FIELD_COPY.company.placeholder}
                autoFocus={focusOn("company")}
                onChangeText={(value) => set("company", value)}
              />
            </Field>
          </>
        ) : null}
      </View>
      {guard.dialog}
    </Screen>
  );
}

const styles = StyleSheet.create({
  fields: {
    gap: space[4],
    paddingHorizontal: size.screenInset,
    paddingBottom: space[4],
  },
  locked: {
    flexDirection: "row",
    alignItems: "center",
    gap: space[3],
    minHeight: size.row,
  },
  lockedLabel: { ...text("label"), width: "33%", color: color.textMuted },
  lockedValue: { ...text("label"), flexShrink: 1, color: color.text },
  row: { flexDirection: "row", gap: space[3] },
  year: { flex: 1 },
  birthday: { flex: 2 },
  birthdayParts: { flexDirection: "row", alignItems: "center", gap: space[2] },
  part: { flex: 1 },
  switchRow: { flexDirection: "row", alignItems: "center", gap: space[3] },
  switchLabel: { ...text("label"), flex: 1, color: color.text },
});
