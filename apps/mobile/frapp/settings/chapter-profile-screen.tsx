import { StyleSheet, View } from "react-native";
import {
  CHAPTER_PROFILE_VIEW_TITLES,
  CHAPTER_PROFILE_WORDS as WORDS,
  accentColorName,
  chapterProfileView,
  chatBackgroundValue,
  useChapterChatBackground,
  useChapterProfileSettings,
  useUpdateChapter,
  type ChapterProfileSettings,
  type ChapterProfileView,
  type SettingsPageView,
} from "@repo/hooks";
import {
  chapterIdentityValue,
  chapterMarkValue,
  chapterProfileFieldBody,
  CHAPTER_VOCABULARY_KEYS,
  chapterVocabularyValue,
  type ChapterProfileFields,
} from "@repo/hooks/chapter-tab";
import {
  CHAPTER_NAME_MAX_LENGTH,
  CHAPTER_UNIVERSITY_MAX_LENGTH,
} from "@repo/validation";
import { useConnection } from "@/lib/connection/use-connection";
import { settingsPageRoute } from "../shell/places";
import { useShellNav } from "../shell/use-shell-nav";
import { ChapterMark } from "../shell/chapter-mark";
import { color, radius, size, space } from "../theme";
import { Header } from "../ui/header";
import { Group, Row } from "../ui/row";
import { Screen } from "../ui/screen";
import { SectionHeader } from "../ui/section-header";
import { ErrorCard, Skeleton, SkeletonLine } from "../ui/states";
import { Symbol } from "../ui/symbol";
import {
  IdentityScreen,
  TypeScreen,
  VocabularyScreen,
} from "./chapter-profile-about";
import { ConfigGate, ReadOnlyLine } from "./chapter-profile-field";
import { SavedField, savedOrSaid } from "./saved-field";
import {
  AccentScreen,
  BackgroundScreen,
  MarkScreen,
} from "./chapter-profile-look";
import { SETTINGS_LIST_TITLES } from "./settings-list";

/**
 * Settings › Chapter › Chapter profile on the phone (3F4, #7446;
 * R15Settings), mirroring web's page
 * (`apps/web/frapp/settings/chapter-profile-page.tsx`): the same fields,
 * rows, words and order. Name, University and Donation link save when left;
 * each Look and About the chapter row opens its own screen, pushed with
 * `settingsPageRoute(…, { view })`, as iOS Settings pushes its pages.
 * Birthday posts lives on Chapter › Chat, not here.
 */
export function ChapterProfilePageScreen({
  view,
  straight = false,
}: {
  view?: SettingsPageView;
  item?: string;
  /** Opened in its list's place: back names no list. */
  straight?: boolean;
}) {
  const opened = chapterProfileView(view);
  const settings = useChapterProfileSettings();
  if (opened) {
    return (
      <Screen
        header={
          <Header
            lead="back"
            backTo={WORDS.title}
            title={CHAPTER_PROFILE_VIEW_TITLES[opened]}
          />
        }
      >
        <View style={styles.groups}>
          <ViewBody view={opened} settings={settings} />
        </View>
      </Screen>
    );
  }
  return (
    <Screen
      header={
        <Header
          lead="back"
          backTo={straight ? undefined : SETTINGS_LIST_TITLES.chapter}
          title={WORDS.title}
        />
      }
    >
      <Overview settings={settings} />
    </Screen>
  );
}

function ViewBody({
  view,
  settings,
}: {
  view: ChapterProfileView;
  settings: ChapterProfileSettings;
}) {
  switch (view) {
    case "mark":
      return <MarkScreen settings={settings} />;
    case "accent":
      return <AccentScreen settings={settings} />;
    case "background":
      return <BackgroundScreen settings={settings} />;
    case "identity":
      return <IdentityScreen settings={settings} />;
    case "type":
      return <TypeScreen settings={settings} />;
    case "vocabulary":
      return <VocabularyScreen settings={settings} />;
  }
}

const opens = <Symbol name="open" size="small" tint={color.textFaint} />;

function Overview({ settings }: { settings: ChapterProfileSettings }) {
  const { chapterQuery, profile } = settings;
  if (!profile) {
    return chapterQuery.isError ? (
      <ErrorCard
        title={WORDS.loadFailed}
        error={chapterQuery.error}
        onRetry={() => void chapterQuery.refetch()}
        retrying={chapterQuery.isFetching}
      />
    ) : (
      <Skeleton label={WORDS.title}>
        <View style={styles.groups}>
          <SkeletonLine width="long" />
          <SkeletonLine width="long" />
          <SkeletonLine width="long" />
        </View>
      </Skeleton>
    );
  }
  return (
    <View style={styles.groups}>
      {settings.canEditProfile ? null : <ReadOnlyLine />}
      <ProfileFields settings={settings} profile={profile} />
      <View>
        <SectionHeader title={WORDS.look} />
        <LookRows settings={settings} />
      </View>
      <View>
        <SectionHeader title={WORDS.about} />
        <ConfigGate settings={settings}>
          <AboutRows settings={settings} />
        </ConfigGate>
      </View>
    </View>
  );
}

/** Web's `ProfileFields`: each saved on its own with only what changed. */
function ProfileFields({
  settings,
  profile,
}: {
  settings: ChapterProfileSettings;
  profile: ChapterProfileFields;
}) {
  const update = useUpdateChapter();
  const { isOffline } = useConnection();
  const disabled = !settings.canEditProfile || isOffline;
  const save = (field: keyof ChapterProfileFields) => (next: string) =>
    savedOrSaid(async () => {
      const body = chapterProfileFieldBody(profile, field, next);
      if (Object.keys(body).length > 0) await update.mutateAsync(body);
    });
  return (
    <View style={styles.fields}>
      <SavedField
        label={WORDS.name}
        value={profile.name}
        maxLength={CHAPTER_NAME_MAX_LENGTH}
        disabled={disabled}
        onSave={save("name")}
      />
      <SavedField
        label={WORDS.university}
        value={profile.university}
        maxLength={CHAPTER_UNIVERSITY_MAX_LENGTH}
        disabled={disabled}
        onSave={save("university")}
      />
      <SavedField
        label={WORDS.donationLink}
        value={profile.donation_url}
        keyboardType="url"
        placeholder={WORDS.donationPlaceholder}
        disabled={disabled}
        onSave={save("donation_url")}
      />
    </View>
  );
}

function useOpenView(): (view: ChapterProfileView) => void {
  const open = useShellNav();
  return (view) => open(settingsPageRoute({ id: "chapter-profile" }, { view }));
}

function LookRows({ settings }: { settings: ChapterProfileSettings }) {
  const openView = useOpenView();
  const background = useChapterChatBackground();
  const config = settings.configQuery.data;
  const branding = {
    ...settings.branding,
    show_greek_letters:
      settings.branding.show_greek_letters !== false && !settings.lettersHidden,
  };
  return (
    <Group>
      <Row
        size="compact"
        title={WORDS.mark}
        label={
          config
            ? `${WORDS.mark}, ${chapterMarkValue({
                logoUrl: settings.logoUrl,
                branding: settings.branding,
                name: settings.name,
              })}`
            : undefined
        }
        trailing={
          <View style={styles.trailing}>
            {config ? (
              <ChapterMark
                name={settings.name}
                logoUrl={settings.logoUrl}
                branding={branding}
              />
            ) : null}
            {opens}
          </View>
        }
        onOpen={() => openView("mark")}
      />
      <Row
        size="compact"
        title={WORDS.accent}
        meta={accentColorName(settings.accent, settings.orgName)}
        trailing={
          <View style={styles.trailing}>
            <View
              style={[styles.swatch, { backgroundColor: settings.accent }]}
            />
            {opens}
          </View>
        }
        onOpen={() => openView("accent")}
      />
      <Row
        size="compact"
        title={WORDS.background}
        meta={chatBackgroundValue(background.data?.background) ?? undefined}
        trailing={opens}
        onOpen={() => openView("background")}
      />
    </Group>
  );
}

function AboutRows({ settings }: { settings: ChapterProfileSettings }) {
  const openView = useOpenView();
  const rows: { view: ChapterProfileView; value: string }[] = [
    {
      view: "identity",
      value: chapterIdentityValue(settings.branding, settings.name),
    },
    { view: "type", value: settings.archetype.council },
    {
      view: "vocabulary",
      value: chapterVocabularyValue(
        settings.vocabulary,
        settings.archetype.key,
        CHAPTER_VOCABULARY_KEYS,
      ),
    },
  ];
  return (
    <Group>
      {rows.map((row) => (
        <Row
          key={row.view}
          size="compact"
          title={CHAPTER_PROFILE_VIEW_TITLES[row.view]}
          meta={row.value}
          trailing={opens}
          onOpen={() => openView(row.view)}
        />
      ))}
    </Group>
  );
}

const styles = StyleSheet.create({
  groups: { gap: space[4] },
  fields: { gap: space[3] },
  trailing: { flexDirection: "row", alignItems: "center", gap: space[2] },
  swatch: {
    width: size.iconSmall,
    height: size.iconSmall,
    borderRadius: radius.mark,
  },
});
