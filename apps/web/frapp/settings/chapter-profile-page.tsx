"use client";

import { ChevronLeft } from "lucide-react";
import { useState, type ReactNode } from "react";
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
  type SettingsPagesContext,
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
import { useNetwork } from "@/lib/providers/network-provider";
import { ChapterMark } from "../shell/chapter-mark";
import { Group, Row } from "../ui/row";
import { LinkButton, SectionHeader } from "../ui/section-header";
import { ErrorCard, Skeleton, SkeletonLine } from "../ui/states";
import {
  IdentityView,
  TypeView,
  VocabularyView,
} from "./chapter-profile-about";
import {
  ConfigGate,
  Opens,
  ReadOnlyLine,
} from "./chapter-profile-field";
import { SavedField, savedOrSaid } from "./saved-field";
import { AccentView, BackgroundView, MarkView } from "./chapter-profile-look";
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
  view: opened,
}: {
  context?: SettingsPagesContext;
  view?: SettingsPageView;
  item?: string;
}) {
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
  }
}

/** One of the page's pages, inside the window, with the way back above it. */
function Subpage({
  view,
  onBack,
  children,
}: {
  view: ChapterProfileView;
  onBack: () => void;
  children: ReactNode;
}) {
  return (
    <section className="fr:flex fr:flex-col fr:gap-1">
      <div className="fr:mb-2">
        <LinkButton onClick={onBack} className="fr:inline-flex fr:items-center">
          <ChevronLeft aria-hidden="true" className="fr:size-icon-small" />
          {WORDS.title}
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

/**
 * Name, University and Donation link, each saved on its own with only what
 * changed (`chapterProfileFieldBody`), so a name stored before the API's
 * rule never refuses an edit of the link. A cleared link puts the saved one
 * back: the API has no way to clear one.
 */
function ProfileFields({
  settings,
  profile,
}: {
  settings: ChapterProfileSettings;
  profile: ChapterProfileFields;
}) {
  const update = useUpdateChapter();
  const { isOffline } = useNetwork();
  const disabled = !settings.canEditProfile || isOffline;
  const save = (field: keyof ChapterProfileFields) => (next: string) =>
    savedOrSaid(async () => {
      const body = chapterProfileFieldBody(profile, field, next);
      if (Object.keys(body).length > 0) await update.mutateAsync(body);
    });
  return (
    <div className="fr:flex fr:flex-col fr:gap-3">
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
        type="url"
        inputMode="url"
        placeholder={WORDS.donationPlaceholder}
        disabled={disabled}
        onSave={save("donation_url")}
      />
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
  const branding = {
    ...settings.branding,
    show_greek_letters:
      settings.branding.show_greek_letters !== false && !settings.lettersHidden,
  };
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
      <Row
        size="compact"
        title={WORDS.accent}
        onOpen={() => onOpen("accent")}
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

function AboutRows({
  settings,
  onOpen,
}: {
  settings: ChapterProfileSettings;
  onOpen: (view: ChapterProfileView) => void;
}) {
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
