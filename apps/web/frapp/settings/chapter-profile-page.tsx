"use client";

import { useState, type ReactNode } from "react";
import {
  CHAPTER_PROFILE_VIEW_TITLES,
  CHAPTER_PROFILE_WORDS as WORDS,
  accentColorName,
  chapterProfileView,
  chatBackgroundValue,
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
  chapterMarkValue,
  type ChapterProfileFields,
} from "@repo/hooks/chapter-tab";
import {
  CHAPTER_NAME_MAX_LENGTH,
  CHAPTER_UNIVERSITY_MAX_LENGTH,
  COUNCIL_NAME_MAX,
  COUNCIL_SETTINGS_COPY,
} from "@repo/validation";
import { useNetwork } from "@/lib/providers/network-provider";
import { ChapterMark } from "../shell/chapter-mark";
import { Group, Row } from "../ui/row";
import { LinkButton, SectionHeader } from "../ui/section-header";
import { ErrorCard, Skeleton, SkeletonLine } from "../ui/states";
import { S } from "../ui/symbol";
import {
  IdentityView,
  TypeView,
  VocabularyView,
} from "./chapter-profile-about";
import { CouncilMatches } from "./council-matches";
import { ConfigGate, Opens, ReadOnlyLine } from "./chapter-profile-field";
import { SavedField } from "./saved-field";
import {
  AccentView,
  BackgroundView,
  LogoRow,
  MarkView,
} from "./chapter-profile-look";
import { RowValue } from "./notifications-page";

/**
 * Settings › Chapter › Chapter profile in the new Frapp (3F4, #7446;
 * R15Settings): Name, University and Donation link on top, each saving
 * when it is left with a quiet check and no Save button (#6033), then
 * Look (Chapter mark, Accent color, Chat background) and About the chapter
 * (Identity and founding, School and council, Vocabulary), each a row with
 * what it is set to that opens its own page inside the window, as
 * Discord's server settings and iOS Settings open theirs.
 *
 * Birthday posts, which the board draws under these, lives on Chapter ›
 * Chat (its search entry's home), not here.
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

function ChapterProfile({ view: opened }: { view?: SettingsPageView }) {
  // A search result or a link lands on one of the pages (`?view=`); a new
  // one while the page is open opens it too.
  const [view, setView] = useState<ChapterProfileView | null>(
    chapterProfileView(opened) ?? null,
  );
  const [landed, setLanded] = useState(opened);
  if (landed !== opened) {
    setLanded(opened);
    setView(chapterProfileView(opened) ?? null);
  }
  const settings = useChapterProfileSettings();

  if (view) {
    return (
      <Subpage view={view} onBack={() => setView(null)}>
        <ViewBody view={view} settings={settings} />
      </Subpage>
    );
  }
  return <Overview settings={settings} onOpen={setView} />;
}

/**
 * A council's profile (3H step 3, #7695): today's Council settings' Council
 * row in the new look. Its name, saving on leaving the field; its type,
 * school and whether Frapp has verified it, read only (a council's type and
 * school are set when it starts); then Logo and Accent color, the two Look
 * pages a council's routes serve. No config read: the route refuses a
 * council, so the short name, letters, chat background and About the
 * chapter aren't drawn.
 */
function CouncilProfile({ view: opened }: { view?: SettingsPageView }) {
  const [accentOpen, setAccentOpen] = useState(opened === "accent");
  const settings = useChapterProfileSettings({ council: true });
  const { chapterQuery, profile } = settings;
  const chapter = chapterQuery.data as
    | { id?: string; council_type?: unknown; university?: string | null }
    | undefined;
  const { data: council } = useCouncil(chapter?.id);
  const update = useUpdateChapter();
  const { isOffline } = useNetwork();

  if (accentOpen) {
    return (
      <Subpage
        view="accent"
        backTo={COUNCIL_SETTINGS_COPY.profile}
        onBack={() => setAccentOpen(false)}
      >
        <AccentView settings={settings} />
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
        <div className="fr:flex fr:flex-col fr:gap-6">
          <SkeletonLine width="long" />
          <SkeletonLine width="long" />
        </div>
      </Skeleton>
    );
  }
  const { typeName, school } = councilIdentity(council, chapter);
  const save = chapterProfileFieldSave(profile, update);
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
    <div className="fr:flex fr:flex-col fr:gap-6">
      {settings.canEditProfile ? null : <ReadOnlyLine />}
      <SavedField
        label={COUNCIL_SETTINGS_COPY.name}
        value={profile.name}
        maxLength={COUNCIL_NAME_MAX}
        disabled={isOffline}
        locked={!settings.canEditProfile}
        onSave={save("name")}
      />
      {facts.length > 0 ? (
        <Group>
          {facts.map((fact) => (
            <Row
              key={fact.title}
              size="compact"
              title={fact.title}
              trailingGives
              trailing={<RowValue>{fact.value}</RowValue>}
            />
          ))}
        </Group>
      ) : null}
      <section className="fr:flex fr:flex-col fr:gap-1">
        <SectionHeader title={WORDS.look} />
        <LogoRow settings={settings} branding={settings.branding} />
        <Group>
          <AccentRow settings={settings} onOpen={() => setAccentOpen(true)} />
        </Group>
      </section>
    </div>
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
    case "accent":
      return <AccentView settings={settings} />;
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
          track="chapter-profile-page: back to"
          onClick={onBack}
          className="fr:inline-flex fr:items-center"
        >
          <S.back aria-hidden="true" className="fr:size-icon-small" />
          {backTo}
        </LinkButton>
      </div>
      <SectionHeader title={CHAPTER_PROFILE_VIEW_TITLES[view]} />
      <div className="fr:flex fr:flex-col fr:gap-6">{children}</div>
    </section>
  );
}

function Overview({
  settings,
  onOpen,
}: {
  settings: ChapterProfileSettings;
  onOpen: (view: ChapterProfileView) => void;
}) {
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
        <div className="fr:flex fr:flex-col fr:gap-6">
          <SkeletonLine width="long" />
          <SkeletonLine width="long" />
          <SkeletonLine width="long" />
        </div>
      </Skeleton>
    );
  }
  return (
    <div className="fr:flex fr:flex-col fr:gap-6">
      {settings.canEditProfile ? null : <ReadOnlyLine />}
      <ProfileFields settings={settings} profile={profile} />
      <section className="fr:flex fr:flex-col fr:gap-1">
        <SectionHeader title={WORDS.look} />
        <LookRows settings={settings} onOpen={onOpen} />
      </section>
      <section className="fr:flex fr:flex-col fr:gap-1">
        <SectionHeader title={WORDS.about} />
        <ConfigGate settings={settings}>
          <AboutRows settings={settings} onOpen={onOpen} />
        </ConfigGate>
      </section>
    </div>
  );
}

/** Name, University and Donation link, each saved on its own (`chapterProfileFieldSave`). */
function ProfileFields({
  settings,
  profile,
}: {
  settings: ChapterProfileSettings;
  profile: ChapterProfileFields;
}) {
  const update = useUpdateChapter();
  const { isOffline } = useNetwork();
  const disabled = isOffline;
  const locked = !settings.canEditProfile;
  const save = chapterProfileFieldSave(profile, update);
  return (
    <div className="fr:flex fr:flex-col fr:gap-3">
      <div {...settingMark("chapter-name")}>
        <SavedField
          label={WORDS.name}
          value={profile.name}
          maxLength={CHAPTER_NAME_MAX_LENGTH}
          disabled={disabled}
          locked={locked}
          onSave={save("name")}
        />
      </div>
      <div {...settingMark("university")}>
        <SavedField
          label={WORDS.university}
          value={profile.university}
          maxLength={CHAPTER_UNIVERSITY_MAX_LENGTH}
          disabled={disabled}
          locked={locked}
          onSave={save("university")}
        />
      </div>
      <div {...settingMark("donation-link")}>
        <SavedField
          label={WORDS.donationLink}
          value={profile.donation_url}
          type="url"
          inputMode="url"
          placeholder={WORDS.donationPlaceholder}
          disabled={disabled}
          locked={locked}
          onSave={save("donation_url")}
        />
      </div>
    </div>
  );
}

function LookRows({
  settings,
  onOpen,
}: {
  settings: ChapterProfileSettings;
  onOpen: (view: ChapterProfileView) => void;
}) {
  const background = useChapterChatBackground();
  const config = settings.configQuery.data;
  // The mark draws through `chapterMarkFor`, which keeps an organization's
  // hidden letters out (FIJI).
  const branding = settings.branding;
  const backgroundValue = chatBackgroundValue(background.data?.background);
  return (
    <Group>
      <Row
        size="compact"
        title={WORDS.mark}
        onOpen={() => onOpen("mark")}
        trailing={
          <>
            {config ? (
              <>
                <ChapterMark
                  name={settings.name}
                  logoUrl={settings.logoUrl}
                  branding={branding}
                />
                <span className="fr:sr-only">
                  {chapterMarkValue({
                    logoUrl: settings.logoUrl,
                    branding: settings.branding,
                    name: settings.name,
                  })}
                </span>
              </>
            ) : null}
            <Opens />
          </>
        }
      />
      <AccentRow settings={settings} onOpen={() => onOpen("accent")} />
      <Row
        size="compact"
        title={WORDS.background}
        onOpen={() => onOpen("background")}
        trailing={
          <>
            {backgroundValue ? <RowValue>{backgroundValue}</RowValue> : null}
            <Opens />
          </>
        }
      />
    </Group>
  );
}

/** Accent color's row: the color as stored, its name, and the page it opens. */
function AccentRow({
  settings,
  onOpen,
}: {
  settings: ChapterProfileSettings;
  onOpen: () => void;
}) {
  return (
    <Row
      size="compact"
      title={WORDS.accent}
      onOpen={onOpen}
      trailing={
        <>
          <span
            aria-hidden="true"
            className="fr:size-icon-small fr:shrink-0 fr:rounded-mark"
            // The one place a chapter's own color paints as stored: it
            // shows the color the row names.
            style={{ backgroundColor: settings.accent }}
          />
          <RowValue>
            {accentColorName(settings.accent, settings.orgName)}
          </RowValue>
          <Opens />
        </>
      }
    />
  );
}

function AboutRows({
  settings,
  onOpen,
}: {
  settings: ChapterProfileSettings;
  onOpen: (view: ChapterProfileView) => void;
}) {
  const rows = chapterAboutRows(settings);
  return (
    <Group>
      {rows.map((row) => (
        <Row
          key={row.view}
          size="compact"
          title={CHAPTER_PROFILE_VIEW_TITLES[row.view]}
          trailingGives
          onOpen={() => onOpen(row.view)}
          trailing={
            <>
              <RowValue>{row.value}</RowValue>
              <Opens />
            </>
          }
        />
      ))}
    </Group>
  );
}
