"use client";

import { useState, type ReactNode } from "react";
import {
  CHAPTER_PROFILE_VIEW_TITLES,
  CHAPTER_PROFILE_WORDS as WORDS,
  chapterProfileView,
  chatBackgroundValue,
  opensColor,
  councilIdentity,
  useChapterChatBackground,
  useChapterProfileSettings,
  useCouncil,
  useUpdateChapter,
  type ChapterProfileSettings,
  type ChapterProfileView,
  type SettingsPagesContext,
  type SettingsPageView,
} from "@repo/hooks";
import { settingMark } from "@repo/hooks/settings-search";
import {
  chapterAboutRows,
  chapterProfileFieldSave,
} from "@repo/hooks/chapter-profile-model";
import {
  CHAPTER_NAME_MAX_LENGTH,
  CHAPTER_UNIVERSITY_MAX_LENGTH,
  COUNCIL_NAME_MAX,
  COUNCIL_SETTINGS_COPY,
} from "@repo/validation";
import { useNetwork } from "@/lib/providers/network-provider";
import { PlateRow } from "@repo/ui/web/plate";
import { Group } from "@repo/ui/web/group";
import { Row } from "@repo/ui/web/row";
import { SectionHeader } from "@repo/ui/web/section-header";
import { LinkButton } from "@repo/ui/web/link-button";
import { ErrorCard } from "@repo/ui/web/error-card";
import { Skeleton, SkeletonTicket } from "@repo/ui/web/skeleton";
import {
  IdentityView,
  TypeView,
  VocabularyView,
} from "./chapter-profile-about";
import { CouncilMatches } from "./council-matches";
import { ConfigGate } from "./chapter-profile-field";
import { SavedOnPlate } from "./saved-field";
import { BackgroundView, MarkView } from "./chapter-profile-look";
import { ProfilePlate } from "./profile-plate";
import { TwoColumns } from "../ui/two-columns";
import { SkeletonSection } from "./skeleton-section";

/**
 * Settings › Chapter › Chapter profile: the chapter's own card
 * (`./profile-plate`), each field of it saving when it is left with a quiet
 * check and no Save button (#6033), and beside it a row for each thing with a
 * page of its own, which opens inside the window.
 *
 * Every write goes through today's routes with today's guards, sending
 * what today's Chapter tab sends (`@repo/hooks/chapter-tab`). The phone's
 * page is `apps/mobile/frapp/settings/chapter-profile-screen.tsx`: the same
 * rows, words and order.
 */
export function ChapterProfilePage({
  context,
  view,
}: {
  context?: SettingsPagesContext;
  view?: SettingsPageView;
  item?: string;
}) {
  return context?.council ? (
    <CouncilProfile view={view} />
  ) : (
    <ChapterProfile view={view} />
  );
}

/**
 * Where a search result or a link lands (`?view=`): one of the pages, or the
 * card with its colors open. A new one while the page is open lands too, and
 * a page opened from the card is done with it: Back shows the card alone.
 */
function useLanding(opened: SettingsPageView | undefined) {
  const [at, setAt] = useState({
    view: chapterProfileView(opened) ?? null,
    color: opensColor(opened),
    opened,
  });
  if (at.opened !== opened) {
    setAt({
      view: chapterProfileView(opened) ?? null,
      color: opensColor(opened),
      opened,
    });
  }
  return {
    ...at,
    go: (view: ChapterProfileView | null) =>
      setAt({ view, color: false, opened }),
  };
}

function ChapterProfile({ view: opened }: { view?: SettingsPageView }) {
  const { view, color, go } = useLanding(opened);
  const settings = useChapterProfileSettings();

  if (view) {
    return (
      <Subpage view={view} onBack={() => go(null)}>
        <ViewBody view={view} settings={settings} />
      </Subpage>
    );
  }
  return (
    <Overview
      // Another search for the color opens its colors again.
      key={String(opened)}
      settings={settings}
      colorOpen={color}
      onOpen={go}
    />
  );
}

/**
 * A council's profile (#7695), on the same card: its name; its type, school
 * and whether Frapp has verified it, which are set when it starts; its color;
 * and its logo, behind the mark. No config read: the route refuses a
 * council, so it has no short name, letters, chat background or vocabulary.
 */
function CouncilProfile({ view: opened }: { view?: SettingsPageView }) {
  const { view, color, go } = useLanding(opened);
  const settings = useChapterProfileSettings({ council: true });
  const { chapterQuery, profile } = settings;
  const chapter = chapterQuery.data as
    | { id?: string; council_type?: unknown; university?: string | null }
    | undefined;
  const { data: council } = useCouncil(chapter?.id);

  if (view === "mark") {
    return (
      <Subpage
        view="mark"
        backTo={COUNCIL_SETTINGS_COPY.profile}
        onBack={() => go(null)}
      >
        <MarkView settings={settings} council />
      </Subpage>
    );
  }
  if (!profile) {
    return chapterQuery.isError ? (
      <ErrorCard
        title={WORDS.loadFailed}
        error={chapterQuery.error}
        onRetry={() => void chapterQuery.refetch()}
        retrying={chapterQuery.isFetching}
      />
    ) : (
      <Skeleton label={COUNCIL_SETTINGS_COPY.profile}>
        <SkeletonTicket next />
      </Skeleton>
    );
  }
  const { typeName, school } = councilIdentity(council, chapter);
  const facts = [
    typeName ? { title: COUNCIL_SETTINGS_COPY.type, value: typeName } : null,
    school ? { title: COUNCIL_SETTINGS_COPY.school, value: school } : null,
    council
      ? {
          title: COUNCIL_SETTINGS_COPY.status,
          value: council.verified
            ? COUNCIL_SETTINGS_COPY.verified
            : COUNCIL_SETTINGS_COPY.unverified,
        }
      : null,
  ].filter((fact) => fact !== null);
  return (
    <ProfilePlate
      key={String(opened)}
      settings={settings}
      profile={profile}
      name={{ label: COUNCIL_SETTINGS_COPY.name, max: COUNCIL_NAME_MAX }}
      colorOpen={color}
      onMark={() => go("mark")}
    >
      {facts.map((fact) => (
        <PlateRow key={fact.title} label={fact.title} value={fact.value} />
      ))}
    </ProfilePlate>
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
      return <MarkView settings={settings} />;
    case "background":
      return <BackgroundView settings={settings} />;
    case "identity":
      return <IdentityView settings={settings} />;
    case "type":
      return <TypeView settings={settings} />;
    case "vocabulary":
      return <VocabularyView settings={settings} />;
    case "council-officers":
      return (
        <ConfigGate settings={settings}>
          <CouncilMatches alone />
        </ConfigGate>
      );
  }
}

/** One of the page's pages, inside the window, with the way back above it. */
function Subpage({
  view,
  backTo = WORDS.title,
  onBack,
  children,
}: {
  view: ChapterProfileView;
  /** The page the way back names. */
  backTo?: string;
  onBack: () => void;
  children: ReactNode;
}) {
  return (
    <section className="fr:flex fr:flex-col fr:gap-1">
      <div className="fr:mb-2">
        <LinkButton
          label={backTo}
          symbol="back"
          track="chapter-profile-page: back to"
          onClick={onBack}
        />
      </div>
      <SectionHeader title={CHAPTER_PROFILE_VIEW_TITLES[view]} />
      <div className="fr:flex fr:flex-col fr:gap-6">{children}</div>
    </section>
  );
}

function Overview({
  settings,
  colorOpen,
  onOpen,
}: {
  settings: ChapterProfileSettings;
  colorOpen: boolean;
  onOpen: (view: ChapterProfileView) => void;
}) {
  const { chapterQuery, configQuery, profile } = settings;
  const update = useUpdateChapter();
  const { isOffline } = useNetwork();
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
        <TwoColumns
          coming
          first={<SkeletonTicket next />}
          side={<SkeletonSection headed={false} rows={4} />}
        />
      </Skeleton>
    );
  }
  const locked = !settings.canEditProfile;
  const save = chapterProfileFieldSave(profile, update);
  const row = (view: ChapterProfileView, value: string | null) => (
    <Row
      key={view}
      size="compact"
      title={CHAPTER_PROFILE_VIEW_TITLES[view]}
      onOpen={() => onOpen(view)}
      value={value}
    />
  );
  return (
    <TwoColumns
      first={
        <ProfilePlate
          settings={settings}
          profile={profile}
          name={{ label: WORDS.name, max: CHAPTER_NAME_MAX_LENGTH }}
          colorOpen={colorOpen}
          onMark={() => onOpen("mark")}
        >
          <PlateRow
            label={WORDS.university}
            value={(atClass) => (
              <span {...settingMark("university")} className={FILLS_CLASS}>
                <SavedOnPlate
                  at={atClass}
                  label={WORDS.university}
                  value={profile.university}
                  maxLength={CHAPTER_UNIVERSITY_MAX_LENGTH}
                  disabled={isOffline}
                  locked={locked}
                  onSave={save("university")}
                />
              </span>
            )}
          />
          <PlateRow
            label={WORDS.donationLink}
            value={(atClass) => (
              <span {...settingMark("donation-link")} className={FILLS_CLASS}>
                <SavedOnPlate
                  at={atClass}
                  label={WORDS.donationLink}
                  placeholder={WORDS.addDonationLink}
                  // Nothing can clear a link yet: blank puts it back.
                  required
                  value={profile.donation_url}
                  inputMode="url"
                  disabled={isOffline}
                  locked={locked}
                  onSave={save("donation_url")}
                />
              </span>
            )}
          />
        </ProfilePlate>
      }
      side={
        <>
          {configQuery.data || configQuery.isError ? (
            <Group>
              {row(
                "background",
                chatBackgroundValue(background.data?.background),
              )}
              {configQuery.data
                ? chapterAboutRows(settings).map(({ view, value }) =>
                    row(view, value),
                  )
                : null}
            </Group>
          ) : null}
          <ConfigGate
            settings={settings}
            bars={<SkeletonSection headed={false} rows={4} />}
          >
            {null}
          </ConfigGate>
        </>
      }
    />
  );
}

const FILLS_CLASS = "fr:flex fr:min-w-0 fr:flex-1";
