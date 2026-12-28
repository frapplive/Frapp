import { StyleSheet, View } from "react-native";
import {
  CHAPTER_PROFILE_VIEW_TITLES,
  CHAPTER_PROFILE_WORDS as WORDS,
  chapterProfileView,
  chatBackgroundValue,
  opensColor,
  useChapterChatBackground,
  useChapterProfileSettings,
  type ChapterProfileSettings,
  type ChapterProfileView,
  type SettingsPageView,
} from "@repo/hooks";
import { chapterAboutRows } from "@repo/hooks/chapter-profile-model";
import { settingsPageRoute } from "../shell/places";
import { useShellNav } from "../shell/use-shell-nav";
import { space } from "@repo/theme/phone";
import { Header } from "../ui/header";
import { Group } from "@repo/ui/phone/group";
import { Row } from "@repo/ui/phone/row";
import { Screen } from "../ui/screen";
import { ErrorCard } from "@repo/ui/phone/error-card";
import { Skeleton, SkeletonTicket } from "@repo/ui/phone/skeleton";
import {
  IdentityScreen,
  TypeScreen,
  VocabularyScreen,
} from "./chapter-profile-about";
import { CouncilMatches } from "./council-matches";
import { ConfigGate } from "./chapter-profile-field";
import { BackgroundScreen, MarkScreen } from "./chapter-profile-look";
import { ProfilePlate } from "./profile-plate";
import { SETTINGS_LIST_TITLES } from "./settings-list";

/**
 * Settings › Chapter › Chapter profile on the phone: the chapter's own card
 * (`./profile-plate`), then a row for each thing with a page of its own,
 * pushed with `settingsPageRoute(…, { view })`. The same rows, words and
 * order as web's (`apps/web/frapp/settings/chapter-profile-page.tsx`).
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
        bar={{ backTo: WORDS.title }}
        header={<Header title={CHAPTER_PROFILE_VIEW_TITLES[opened]} />}
      >
        <View style={styles.groups}>
          <ViewBody view={opened} settings={settings} />
        </View>
      </Screen>
    );
  }
  return (
    <Screen
      bar={{ backTo: straight ? undefined : SETTINGS_LIST_TITLES.chapter }}
      header={<Header title={WORDS.title} />}
    >
      <Overview settings={settings} colorOpen={opensColor(view)} />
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
    case "background":
      return <BackgroundScreen settings={settings} />;
    case "identity":
      return <IdentityScreen settings={settings} />;
    case "type":
      return <TypeScreen settings={settings} />;
    case "vocabulary":
      return <VocabularyScreen settings={settings} />;
    case "council-officers":
      return (
        <ConfigGate settings={settings}>
          <CouncilMatches alone />
        </ConfigGate>
      );
  }
}

function Overview({
  settings,
  colorOpen,
}: {
  settings: ChapterProfileSettings;
  colorOpen: boolean;
}) {
  const { chapterQuery, configQuery, profile } = settings;
  const open = useShellNav();
  const background = useChapterChatBackground();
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
        <SkeletonTicket next />
      </Skeleton>
    );
  }
  const openView = (view: ChapterProfileView) =>
    open(settingsPageRoute({ id: "chapter-profile" }, { view }));
  const row = (view: ChapterProfileView, value: string | null) => (
    <Row
      key={view}
      size="base"
      // Its name wraps before a long value takes its room.
      wrap
      title={CHAPTER_PROFILE_VIEW_TITLES[view]}
      value={value ?? ""}
      onOpen={() => openView(view)}
    />
  );
  return (
    <View style={styles.groups}>
      <ProfilePlate
        settings={settings}
        profile={profile}
        colorOpen={colorOpen}
        onMark={() => openView("mark")}
      />
      <Group>
        {row("background", chatBackgroundValue(background.data?.background))}
        {configQuery.data
          ? chapterAboutRows(settings).map(({ view, value }) =>
              row(view, value),
            )
          : null}
      </Group>
      {configQuery.data ? null : (
        <ConfigGate settings={settings}>{null}</ConfigGate>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  groups: { gap: space[4] },
});
