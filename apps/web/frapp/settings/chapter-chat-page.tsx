"use client";

import { failureLine } from "@repo/hooks/error-copy";
import { BIRTHDAY_POSTS_COPY } from "@repo/hooks/chapter-tab";
import {
  BIRTHDAY_POSTS_OFF,
  announcementsChannelOf,
  birthdayPostsPatch,
  birthdayPostsView,
  chatToolAccess,
} from "@repo/hooks/chapter-chat-model";
import {
  CHAPTER_CHAT_WORDS,
  CHAT_REPORTS_NOTIFICATION_SCREEN,
  useChannelTree,
  useChannels,
  useChatReports,
  useOrgConfig,
  usePatchOrgConfig,
  usePendingConfigKeys,
  usePermissionList,
  type FeatureTab,
  type SettingsPageView,
} from "@repo/hooks";
import { settingMark } from "@repo/hooks/settings-search";
import {
  ANNOUNCEMENTS_CHANNEL_COPY,
  SIDE_PANE_WORDS,
  can,
} from "@repo/validation";
import { useNetwork } from "@/lib/providers/network-provider";
import { Picker } from "@repo/ui/web/picker";
import { LockedValue, ViewOnly } from "@repo/ui/web/locked";
import { Group } from "@repo/ui/web/group";
import { useSearchParams } from "@repo/ui/web/page-move";
import { Row } from "@repo/ui/web/row";
import { SectionHeader } from "@repo/ui/web/section-header";
import { ErrorCard } from "@repo/ui/web/error-card";
import { SkeletonRow } from "@repo/ui/web/skeleton";
import { errorToast } from "@repo/ui/web/toast";
import { ReadNotices } from "../shell/read-notices";
import {
  FeaturePage,
  type FeatureTabParts,
  type FeatureView,
} from "./feature-page";
import { ChannelsView } from "./chapter-channels";
import { ChannelView } from "./chapter-channel";
import { Footnote } from "./footnote";
import { ReportQueue } from "./report-queue";
import { useLevels, type OpenLevel } from "./use-levels";

/**
 * Settings › Chapter › Chat (3F7, #7449; R12Chapter, R12Map): three tabs,
 * Chat, Announcements and Polls. Chat admin moves here: the Chat tab's Tools
 * are the chapter's channels and the report queue (Paul, 2026-11-11: reports
 * stay "on the DL", behind a row that counts them), each a view, and a
 * channel's settings are one under them. Birthday posts sits under Tools.
 * Announcements holds the announcements channel, where who can post is set;
 * Polls holds its switch and Permissions.
 *
 * The phone's page is `apps/mobile/frapp/settings/chapter-chat-screen.tsx`:
 * the same tabs, sections, words and order.
 */
export function ChapterChatPage({
  view,
  item,
}: {
  view?: SettingsPageView;
  /** The channel whose settings, or whose reports alone, the view is of. */
  item?: string;
}) {
  return (
    <FeaturePage
      id="chapter-chat"
      parts={chatParts}
      opened={useChatView(view, item)}
    />
  );
}

const CHANNELS = {
  title: CHAPTER_CHAT_WORDS.channels,
  level: { view: "channels" },
} as const;

/**
 * What the address opens inside the window, for who its row is shown to: a
 * new report's notification opens the queue (`?view=reports`), and today's
 * Chat admin link the channels (`?view=channels`, `old-links.ts`). Anyone
 * else gets the page without it, and the queue asks nothing.
 */
function useChatView(
  view: SettingsPageView | undefined,
  item?: string,
): FeatureView | undefined {
  const { manages, reviews } = useChatToolAccess();
  const { channels, loaded } = useChannelTree();
  const params = useSearchParams();
  const levels = useLevels();
  const channel = channels.find(({ id }) => id === item);
  const name = channel && `# ${channel.name}`;
  if (view === "reports" && reviews) {
    return {
      title: CHAPTER_CHAT_WORDS.reports,
      under:
        item && name && manages
          ? { title: name, level: { view: "channel", item } }
          : undefined,
      body: (
        <>
          <ReadNotices screen={CHAT_REPORTS_NOTIFICATION_SCREEN} />
          <ReportQueue channelId={item} />
        </>
      ),
    };
  }
  // One that is gone is missing from the list it was in.
  const gone = view === "channel" && loaded && !channel;
  if ((view === "channels" || gone) && manages) {
    return {
      title: CHAPTER_CHAT_WORDS.channels,
      body: <ChannelsView onOpenChannel={(id) => levels.open("channel", id)} />,
    };
  }
  if (view === "channel" && item && manages) {
    return {
      title: name ?? SIDE_PANE_WORDS.details,
      // The announcements channel opens from its own tab.
      under: params.get("tab") === "announcements" ? undefined : CHANNELS,
      body: (
        <ChannelView
          channelId={item}
          onReports={() => levels.open("reports", item)}
        />
      ),
    };
  }
  return undefined;
}

/** Who sees the Chat tab's tools: Channels, and the report queue. */
function useChatToolAccess() {
  return chatToolAccess(usePermissionList());
}

function chatParts(tab: FeatureTab, open: OpenLevel): FeatureTabParts {
  if (tab.id === "chat") {
    return {
      tools: <ChatTools open={open} />,
      more: <BirthdayPosts />,
    };
  }
  if (tab.id === "announcements")
    return { tools: <AnnouncementsChannel open={open} /> };
  return {};
}

/** Channels and the report queue, each for who holds it. */
function ChatTools({ open }: { open: OpenLevel }) {
  const { manages, reviews } = useChatToolAccess();
  if (!manages && !reviews) return null;
  return (
    <Group>
      {manages ? <ChannelsRow onOpen={() => open("channels")} /> : null}
      {reviews ? <ReportsRow onOpen={() => open("reports")} /> : null}
    </Group>
  );
}

function ChannelsRow({ onOpen }: { onOpen: () => void }) {
  const tree = useChannelTree();
  return (
    <Row
      setting="channels"
      title={CHAPTER_CHAT_WORDS.channels}
      onOpen={onOpen}
      value={
        tree.loaded
          ? CHAPTER_CHAT_WORDS.channelCount(tree.channels.length)
          : null
      }
    />
  );
}

function ReportsRow({ onOpen }: { onOpen: () => void }) {
  const query = useChatReports("open");
  return (
    <Row
      title={CHAPTER_CHAT_WORDS.reports}
      onOpen={onOpen}
      value={
        query.data !== undefined
          ? CHAPTER_CHAT_WORDS.openReports(query.data?.length ?? 0)
          : null
      }
    />
  );
}

/**
 * Birthday posts (#5960): which channel Frapp wishes members a happy
 * birthday in, or Off. It reads the chapter's config (`chapter-config:view`);
 * a viewer without `chapter-config:manage` sees the pick as a fact, with
 * "View only" (#2571).
 */
function BirthdayPosts() {
  const permissions = usePermissionList();
  const manages = can("chapter-config:manage", permissions);
  const sees = manages || can("chapter-config:view", permissions);
  const config = useOrgConfig({ enabled: sees });
  const channelsQuery = useChannels();
  const patch = usePatchOrgConfig();
  const pending = usePendingConfigKeys().has("birthday_channel_id");
  const { isOffline } = useNetwork();
  if (!sees) return null;
  const { channelId, loaded, channels, paused, value, line } =
    birthdayPostsView(config.data, channelsQuery, manages);
  const options = [
    { value: BIRTHDAY_POSTS_OFF, label: BIRTHDAY_POSTS_COPY.off },
    ...channels.map((channel) => ({
      value: channel.id,
      label: `#${channel.name}`,
    })),
    ...(paused && channelId
      ? [
          {
            value: channelId,
            label: `${value ?? ""} ${BIRTHDAY_POSTS_COPY.pausedSuffix}`,
          },
        ]
      : []),
  ];
  return (
    <section
      id="settings-birthday-posts"
      {...settingMark("birthday-posts")}
      className="fr:flex fr:flex-col fr:gap-1"
    >
      <SectionHeader
        title={BIRTHDAY_POSTS_COPY.title}
        action={manages ? undefined : <ViewOnly />}
      />
      <Group>
        {config.data === undefined ? (
          config.isError ? (
            <ErrorCard
              error={config.error}
              onRetry={() => void config.refetch()}
            />
          ) : (
            <SkeletonRow lead="none" size="compact" />
          )
        ) : (
          <Row
            size="compact"
            title={BIRTHDAY_POSTS_COPY.label}
            meta={BIRTHDAY_POSTS_COPY.hint}
            wrap="whole"
            trailing={
              !manages ? (
                // Null while the channel's name isn't known: no guess.
                value === null ? undefined : (
                  <LockedValue>{value}</LockedValue>
                )
              ) : (
                <Picker<string>
                  size="chip"
                  align="end"
                  label={BIRTHDAY_POSTS_COPY.title}
                  value={channelId ?? BIRTHDAY_POSTS_OFF}
                  options={options}
                  disabled={!loaded || pending || isOffline}
                  onChange={(next) =>
                    patch
                      .mutateAsync(birthdayPostsPatch(next))
                      .catch((error: unknown) =>
                        errorToast({
                          line: failureLine(
                            error,
                            BIRTHDAY_POSTS_COPY.saveFailed,
                          ),
                          track: "chapter-chat-page: save failed",
                        }),
                      )
                  }
                />
              )
            }
          />
        )}
      </Group>
      {line ? <Footnote>{line}</Footnote> : null}
    </section>
  );
}

/**
 * The chapter's announcements channel (#6030), found the way `/announce`
 * and the push worker find it, opening that channel's settings, where who
 * can post in it is shown and set (#3722), so no line under the row says so.
 * Only for a viewer who manages channels; a chapter with no such channel
 * gets no row.
 */
function AnnouncementsChannel({ open }: { open: OpenLevel }) {
  const { manages } = useChatToolAccess();
  const { channels } = useChannelTree();
  const channel = manages && announcementsChannelOf(channels);
  if (!channel) return null;
  return (
    <Group>
      <Row
        title={ANNOUNCEMENTS_CHANNEL_COPY.label}
        onOpen={() => open("channel", channel.id)}
        value={`#${channel.name}`}
      />
    </Group>
  );
}
