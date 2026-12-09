"use client";

import { ChevronLeft, ChevronRight } from "lucide-react";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import {
  NOTIFICATION_PAGE_WORDS,
  conversationTitle,
  conversationsChangedSummary,
  conversationsYouChanged,
  notificationCategoryRows,
  quietHoursValue,
  useActiveChapterId,
  useChannelNotificationPreferences,
  useChannels,
  useChapterChatLevel,
  useCurrentChapter,
  useMemberDisplayNames,
  useNotificationLevel,
  useNotificationPreferences,
  usePermissionList,
  useSetChapterChatLevel,
  useUpdateNotificationPreference,
  useUpdateUserSettings,
  useUserSettings,
  useViewerUserId,
  type ChangedConversation,
  type UserSettings,
} from "@repo/hooks";
import {
  CHAT_CHAPTER_LEVEL_OPTIONS,
  chapterAlertsFootnote,
  localTimeZone,
  rowsToNotificationCategoryState,
  timeZoneCity,
  type ChatChapterLevel,
  type NotificationCategoryKey,
} from "@repo/validation";
import { useNetwork } from "@/lib/providers/network-provider";
import { Button } from "../ui/button";
import { Picker, PickerPill } from "../ui/picker";
import { Popover } from "../ui/popover";
import { Group, Row } from "../ui/row";
import { LinkButton, SectionHeader } from "../ui/section-header";
import { EmptyLine, ErrorCard, Skeleton, SkeletonRow } from "../ui/states";
import { Switch } from "../ui/switch";
import { TimeField } from "../ui/time-field";
import { toast } from "../ui/toast";

/**
 * Settings › Notifications in the new Frapp (3F2, #7444; R12You): every
 * row shows what it is set to and saves at once, with no Save (rulebook
 * § 9; Paul, 2026-11-20). Quiet hours first, then the chapter's group
 * under its name: Chat messages, Conversations you changed, and a switch
 * per kind of notification in the board's words. Slack keeps the level and
 * the schedule on one Notifications page the same way.
 *
 * The phone's page is `apps/mobile/frapp/settings/notifications-screen.tsx`:
 * the same rows in the same order and words, with its own Push switch on
 * top. The words and the rows are `settings-notifications.ts` in
 * `@repo/hooks`.
 */
export function NotificationsPage() {
  const [view, setView] = useState<"page" | "conversations">("page");
  return view === "conversations" ? (
    <ConversationsYouChanged onBack={() => setView("page")} />
  ) : (
    <div className="fr:flex fr:flex-col fr:gap-6">
      <QuietHours />
      <ChapterGroup onOpenConversations={() => setView("conversations")} />
    </div>
  );
}

/** What a row is set to, quiet beside its name. */
export function RowValue({ children }: { children: ReactNode }) {
  return (
    <span className="fr:truncate fr:text-label fr:text-text-muted">
      {children}
    </span>
  );
}

const opens = (
  <ChevronRight
    aria-hidden="true"
    className="fr:size-icon-small fr:text-text-faint"
  />
);

/** Says a change can't be made offline, and is true when it can't. */
function useRefuseOffline(): () => boolean {
  const { isOffline } = useNetwork();
  return () => {
    if (isOffline) toast({ line: NOTIFICATION_PAGE_WORDS.offline });
    return isOffline;
  };
}

type QuietWindow = { start: string; end: string; tz: string | null };

/**
 * Quiet hours: one row that reads the window ("11:00 PM to 8:00 AM") or
 * Off, opening a small popover with the switch and From and To. A pick
 * saves at once. Off clears the stored window, so the last one is kept
 * here and comes back when quiet hours go on again; a member with none
 * gets 10 PM to 8 AM in this browser's zone. The zone is a fact, not a
 * field: its row shows only when the zone in force is another one
 * (`spec/behavior/notifications.md` § Quiet Hours).
 */
function QuietHours() {
  const settings = useUserSettings();
  const update = useUpdateUserSettings();
  const refuseOffline = useRefuseOffline();
  const stored = settings.data as Partial<UserSettings> | undefined;
  const start = stored?.quiet_hours_start ?? null;
  const end = stored?.quiet_hours_end ?? null;
  const on = Boolean(start && end);
  const browserZone = localTimeZone();
  const storedZone = stored?.quiet_hours_tz?.trim() || null;
  // A window stored with no zone is evaluated in UTC by the server.
  const zoneInForce = storedZone ?? "UTC";

  const last = useRef<QuietWindow | null>(null);
  useEffect(() => {
    if (start && end) last.current = { start, end, tz: storedZone };
  }, [start, end, storedZone]);

  const save = (patch: Partial<UserSettings>) => {
    if (refuseOffline()) return;
    update
      .mutateAsync(patch)
      .catch(() => toast({ line: NOTIFICATION_PAGE_WORDS.quietHoursFailed }));
  };

  const turn = (next: boolean) => {
    if (!next) {
      save({
        quiet_hours_start: null,
        quiet_hours_end: null,
        quiet_hours_tz: null,
      });
      return;
    }
    // A remembered zone is never re-judged here (this browser's tzdata can
    // be older than the server's); only a member with none gets this one's.
    save({
      quiet_hours_start: last.current?.start ?? "22:00",
      quiet_hours_end: last.current?.end ?? "08:00",
      quiet_hours_tz: last.current?.tz ?? browserZone,
    });
  };

  if (!settings.data) {
    return (
      <Group>
        {settings.isError ? (
          <ErrorCard
            title={NOTIFICATION_PAGE_WORDS.quietHoursLoadFailed}
            error={settings.error}
            onRetry={() => void settings.refetch()}
          />
        ) : (
          <Skeleton label={NOTIFICATION_PAGE_WORDS.quietHours}>
            <SkeletonRow lead="none" size="compact" />
          </Skeleton>
        )}
      </Group>
    );
  }

  const value = quietHoursValue(start, end);
  return (
    <section id="quiet-hours" className="fr:flex fr:flex-col fr:gap-1">
      <Group>
        <Row
          size="compact"
          title={NOTIFICATION_PAGE_WORDS.quietHours}
          trailing={
            <Popover
              align="end"
              label={NOTIFICATION_PAGE_WORDS.quietHours}
              trigger={
                <PickerPill
                  size="chip"
                  shown={value}
                  label={NOTIFICATION_PAGE_WORDS.quietHours}
                />
              }
            >
              <div className="fr:flex fr:flex-col fr:gap-3">
                <div className="fr:flex fr:items-center fr:justify-between fr:gap-4">
                  <span className="fr:font-semibold">
                    {NOTIFICATION_PAGE_WORDS.quietHours}
                  </span>
                  <Switch
                    label={NOTIFICATION_PAGE_WORDS.quietHours}
                    checked={on}
                    disabled={update.isPending}
                    onCheckedChange={turn}
                  />
                </div>
                {on ? (
                  <>
                    <TimeLine label={NOTIFICATION_PAGE_WORDS.from}>
                      <TimeField
                        size="chip"
                        label={NOTIFICATION_PAGE_WORDS.from}
                        anchor="22:00"
                        value={start!.slice(0, 5)}
                        onChange={(next) => save({ quiet_hours_start: next })}
                      />
                    </TimeLine>
                    <TimeLine label={NOTIFICATION_PAGE_WORDS.to}>
                      <TimeField
                        size="chip"
                        label={NOTIFICATION_PAGE_WORDS.to}
                        anchor="08:00"
                        value={end!.slice(0, 5)}
                        onChange={(next) => save({ quiet_hours_end: next })}
                      />
                    </TimeLine>
                    {zoneInForce !== browserZone ? (
                      <div className="fr:flex fr:flex-col fr:gap-2">
                        <p className="fr:m-0 fr:text-meta fr:text-text-muted">
                          {`Times are in ${timeZoneCity(zoneInForce)} time. This browser is on ${timeZoneCity(browserZone)} time.`}
                        </p>
                        <Button
                          size="small"
                          disabled={update.isPending}
                          onClick={() => save({ quiet_hours_tz: browserZone })}
                        >
                          {`Use ${timeZoneCity(browserZone)} time`}
                        </Button>
                      </div>
                    ) : null}
                  </>
                ) : null}
              </div>
            </Popover>
          }
        />
      </Group>
      <p className="fr:m-0 fr:px-1 fr:text-meta fr:text-text-muted">
        {NOTIFICATION_PAGE_WORDS.quietHoursLine}
      </p>
    </section>
  );
}

function TimeLine({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="fr:flex fr:items-center fr:justify-between fr:gap-4">
      <span className="fr:text-text-muted">{label}</span>
      {children}
    </div>
  );
}

/** The chapter's level choices, each with its line inside the picker. */
const LEVEL_OPTIONS = CHAT_CHAPTER_LEVEL_OPTIONS.map((option) => ({
  value: option.level,
  label: option.label,
  detail: option.description,
}));

/** The conversations this member set a level on, named as Messages names them. */
function useChangedConversations(): {
  known: boolean;
  changed: ChangedConversation[];
} {
  const preferences = useChannelNotificationPreferences();
  const channels = useChannels();
  const viewerId = useViewerUserId();
  const { byId } = useMemberDisplayNames();
  const changed = useMemo(
    () =>
      conversationsYouChanged(
        preferences.data,
        channels.data as Parameters<typeof conversationsYouChanged>[1],
        (channel) => conversationTitle(channel, viewerId, byId),
      ),
    [preferences.data, channels.data, viewerId, byId],
  );
  return { known: Boolean(preferences.data && channels.data), changed };
}

/**
 * The chapter's group, under its name: preferences are kept per chapter,
 * so it follows the chapter switcher. The chat level has its own read, so
 * it stays usable while the switches load or fail.
 */
function ChapterGroup({
  onOpenConversations,
}: {
  onOpenConversations: () => void;
}) {
  const chapterId = useActiveChapterId();
  const chapterName = useCurrentChapter().data?.name ?? "";
  const permissions = usePermissionList();
  const preferences = useNotificationPreferences(chapterId ?? "");
  const updatePreference = useUpdateNotificationPreference();
  const level = useChapterChatLevel();
  const setLevel = useSetChapterChatLevel();
  const conversations = useChangedConversations();
  const refuseOffline = useRefuseOffline();

  if (!chapterId) {
    return <EmptyLine>{NOTIFICATION_PAGE_WORDS.pickChapter}</EmptyLine>;
  }

  const categories = rowsToNotificationCategoryState(preferences.data);
  const rows = notificationCategoryRows(permissions);
  // While a pick is in flight it shows as picked; a failure drops back.
  const shownLevel: ChatChapterLevel | null =
    (setLevel.isPending ? setLevel.variables : level.data) ?? null;

  const pickLevel = (next: ChatChapterLevel) => {
    if (next === shownLevel || refuseOffline()) return;
    setLevel
      .mutateAsync(next)
      .catch(() => toast({ line: NOTIFICATION_PAGE_WORDS.chatLevelFailed }));
  };

  const turn = (key: NotificationCategoryKey, label: string, on: boolean) => {
    if (refuseOffline()) return;
    // The cache moves at once and puts this one switch back on a failure
    // (`useUpdateNotificationPreference`); `mutateAsync` so a later flip
    // can't swallow an earlier one's failure.
    updatePreference
      .mutateAsync({ chapter_id: chapterId, category: key, is_enabled: on })
      .catch(() =>
        toast({ line: NOTIFICATION_PAGE_WORDS.categoryFailed(label, on) }),
      );
  };

  return (
    <section id="chapter-alerts" className="fr:flex fr:flex-col fr:gap-1">
      <SectionHeader title={chapterName} />
      <Group>
        <Row
          size="compact"
          title={NOTIFICATION_PAGE_WORDS.chatMessages}
          trailing={
            <Picker
              size="chip"
              align="end"
              label={NOTIFICATION_PAGE_WORDS.chatMessages}
              disabled={level.data === undefined}
              value={shownLevel}
              placeholder={NOTIFICATION_PAGE_WORDS.chatMessages}
              options={LEVEL_OPTIONS}
              onChange={pickLevel}
            />
          }
        />
        <Row
          size="compact"
          title={NOTIFICATION_PAGE_WORDS.conversations}
          onOpen={onOpenConversations}
          trailing={
            <>
              {conversations.known ? (
                <RowValue>
                  {conversationsChangedSummary(conversations.changed)}
                </RowValue>
              ) : null}
              {opens}
            </>
          }
        />
        {preferences.data
          ? rows.map((row) => (
              <Row
                key={row.key}
                size="compact"
                title={row.label}
                trailing={
                  <Switch
                    label={row.label}
                    checked={categories[row.key]}
                    onCheckedChange={(on) => turn(row.key, row.label, on)}
                  />
                }
              />
            ))
          : null}
      </Group>
      {preferences.data ? null : preferences.isError ? (
        <ErrorCard
          title={NOTIFICATION_PAGE_WORDS.loadFailed}
          error={preferences.error}
          onRetry={() => void preferences.refetch()}
        />
      ) : (
        <Skeleton label={NOTIFICATION_PAGE_WORDS.loadFailed}>
          <Group>
            <SkeletonRow lead="none" size="compact" />
            <SkeletonRow lead="none" size="compact" />
            <SkeletonRow lead="none" size="compact" />
          </Group>
        </Skeleton>
      )}
      <p className="fr:m-0 fr:px-1 fr:text-meta fr:text-text-muted">
        {chapterAlertsFootnote()}
      </p>
    </section>
  );
}

/**
 * Conversations you changed, opened inside the window: each one's level,
 * from the same menu as its details (`useNotificationLevel`). "Follow my
 * setting" takes one off the list.
 */
function ConversationsYouChanged({ onBack }: { onBack: () => void }) {
  const { known, changed } = useChangedConversations();
  return (
    <section className="fr:flex fr:flex-col fr:gap-1">
      <div className="fr:mb-2">
        <LinkButton onClick={onBack} className="fr:inline-flex fr:items-center">
          <ChevronLeft aria-hidden="true" className="fr:size-icon-small" />
          {NOTIFICATION_PAGE_WORDS.back}
        </LinkButton>
      </div>
      <SectionHeader title={NOTIFICATION_PAGE_WORDS.conversations} />
      {!known ? (
        <Skeleton label={NOTIFICATION_PAGE_WORDS.conversations}>
          <Group>
            <SkeletonRow lead="none" size="compact" />
            <SkeletonRow lead="none" size="compact" />
          </Group>
        </Skeleton>
      ) : changed.length === 0 ? (
        <EmptyLine>{NOTIFICATION_PAGE_WORDS.conversationsEmpty}</EmptyLine>
      ) : (
        <Group>
          {changed.map((row) => (
            <ConversationLevelRow key={row.channelId} row={row} />
          ))}
        </Group>
      )}
    </section>
  );
}

function ConversationLevelRow({ row }: { row: ChangedConversation }) {
  const notify = useNotificationLevel(row.channelId, () =>
    toast({ line: NOTIFICATION_PAGE_WORDS.conversationFailed }),
  );
  return (
    <Row
      size="compact"
      title={row.title}
      trailing={
        <Picker
          size="chip"
          align="end"
          label={row.title}
          disabled={!notify.known}
          value={notify.picked}
          options={notify.levels}
          onChange={notify.pick}
        />
      }
    />
  );
}
