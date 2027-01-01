"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import {
  NOTIFICATION_PAGE_WORDS,
  conversationsChangedSummary,
  notificationCategoryRows,
  notificationGroups,
  quietHoursValue,
  restoredQuietWindow,
  useActiveChapterId,
  useChangedConversations,
  useChapterChatLevel,
  useCurrentChapter,
  useNotificationLevel,
  useNotificationPreferences,
  usePermissionList,
  useSetChapterChatLevel,
  useUpdateNotificationPreference,
  useUpdateUserSettings,
  useUserSettings,
  type ChangedConversation,
  type NotificationCategoryRow,
  type SettingsPageView,
  type UserSettings,
} from "@repo/hooks";
import { settingId, settingMark } from "@repo/hooks/settings-search";
import { useIsCouncil } from "@repo/hooks/tenant-kind";
import { usePointWords } from "@repo/hooks/use-point-words";
import {
  CHAT_CHAPTER_LEVEL_OPTIONS,
  localTimeZone,
  rowsToNotificationCategoryState,
  timeZoneCity,
  type ChatChapterLevel,
  type NotificationCategoryKey,
} from "@repo/validation";
import { useNetwork } from "@/lib/providers/network-provider";
import { Button } from "@repo/ui/web/button";
import { Picker } from "@repo/ui/web/picker";
import { PickerPill } from "@repo/ui/web/picker-pill";
import { Popover } from "@repo/ui/web/popover";
import { Group } from "@repo/ui/web/group";
import { Row, RowValue } from "@repo/ui/web/row";
import { SectionHeader } from "@repo/ui/web/section-header";
import { LinkButton } from "@repo/ui/web/link-button";
import { EmptyLine } from "@repo/ui/web/empty-line";
import { ErrorCard } from "@repo/ui/web/error-card";
import { Skeleton, SkeletonControl, SkeletonRow } from "@repo/ui/web/skeleton";
import { Switch } from "@repo/ui/web/switch";
import { TimeField } from "@repo/ui/web/time-field";
import { clearFailure, errorToast } from "@repo/ui/web/toast";
import { canTryAgain, failureLine } from "@repo/hooks/error-copy";
import { TwoColumns } from "../ui/two-columns";

/** The names their error toasts go by: a new try takes the last one down. */
const QUIET_FAILED = "notifications-page: quiet hours failed";
const LEVEL_FAILED = "notifications-page: chat level failed";
const CATEGORY_FAILED = "notifications-page: category failed";

/**
 * Settings › Notifications in the new Frapp (3F2, #7444; R12You): every
 * row shows what it is set to and saves at once, with no Save (Paul,
 * 2026-11-20). Quiet hours first, then chat's group: Messages, Conversations
 * you changed and Reactions; then the chapter's under its name, a switch per
 * kind of notification. With room for two columns the chapter's group stands
 * beside chat's, and Quiet hours goes under chat's. Slack keeps the level and
 * the schedule on one Notifications page the same way.
 *
 * The phone's page is `apps/mobile/frapp/settings/notifications-screen.tsx`:
 * the same rows in the same order and words, with its own Push row on
 * top. The words and the rows are `settings-notifications.ts` in
 * `@repo/hooks`.
 */
export function NotificationsPage({
  view: opened,
}: {
  view?: SettingsPageView;
}) {
  // A search for the list (`home.view`) opens the page on it.
  const [view, setView] = useState<"page" | "conversations">(
    opened === "conversations" ? "conversations" : "page",
  );
  return view === "conversations" ? (
    <ConversationsYouChanged onBack={() => setView("page")} />
  ) : (
    <Overview onOpenConversations={() => setView("conversations")} />
  );
}

/** Says a change can't be made offline, and is true when it can't. */
function useRefuseOffline(): () => boolean {
  const { isOffline } = useNetwork();
  return () => {
    if (isOffline) errorToast({ line: NOTIFICATION_PAGE_WORDS.offline });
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
    clearFailure(QUIET_FAILED);
    update.mutateAsync(patch).catch((error: unknown) =>
      errorToast({
        line: failureLine(error, NOTIFICATION_PAGE_WORDS.quietHoursFailed),
        track: QUIET_FAILED,
        retry: canTryAgain(error) ? () => save(patch) : undefined,
      }),
    );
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
    const window = restoredQuietWindow(last.current, browserZone);
    save({
      quiet_hours_start: window.start,
      quiet_hours_end: window.end,
      quiet_hours_tz: window.tz,
    });
  };

  if (!settings.data && settings.isError) {
    return (
      <Group>
        <ErrorCard
          title={NOTIFICATION_PAGE_WORDS.quietHoursLoadFailed}
          error={settings.error}
          onRetry={() => void settings.refetch()}
        />
      </Group>
    );
  }

  const value = quietHoursValue(start, end);
  return (
    <section id="quiet-hours" {...settingMark("quiet-hours")}>
      <Group>
        <Row
          size="compact"
          title={NOTIFICATION_PAGE_WORDS.quietHours}
          trailing={
            !settings.data ? (
              <Skeleton label={NOTIFICATION_PAGE_WORDS.quietHours}>
                <SkeletonControl size="small" width="time" />
              </Skeleton>
            ) : (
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
                            label={`Use ${timeZoneCity(browserZone)} time`}
                            track="notifications-page: Use"
                            size="small"
                            disabled={update.isPending}
                            onClick={() =>
                              save({ quiet_hours_tz: browserZone })
                            }
                          />
                        </div>
                      ) : null}
                    </>
                  ) : null}
                </div>
              </Popover>
            )
          }
        />
      </Group>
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

/**
 * The page itself. Chat's group and the chapter's, under its name, are kept per
 * chapter, so both follow the chapter switcher. The chat level has its own
 * read, so it stays usable while the switches load or fail.
 */
function Overview({
  onOpenConversations,
}: {
  onOpenConversations: () => void;
}) {
  const chapterId = useActiveChapterId();
  const chapterName = useCurrentChapter().data?.name ?? "";
  const permissions = usePermissionList();
  const words = usePointWords();
  const council = useIsCouncil();
  const preferences = useNotificationPreferences(chapterId ?? "");
  const updatePreference = useUpdateNotificationPreference();
  const level = useChapterChatLevel();
  const setLevel = useSetChapterChatLevel();
  const conversations = useChangedConversations();
  const refuseOffline = useRefuseOffline();

  const quietHours = (
    <div className="fr:order-first fr:@two-up:order-none">
      <QuietHours />
    </div>
  );
  if (!chapterId) {
    return (
      <TwoColumns
        first={quietHours}
        side={<EmptyLine line={NOTIFICATION_PAGE_WORDS.pickChapter} />}
      />
    );
  }

  const categories = rowsToNotificationCategoryState(preferences.data);
  const rows = notificationCategoryRows(permissions, { council, words });
  // While a pick is in flight it shows as picked; a failure drops back.
  const shownLevel: ChatChapterLevel | null =
    (setLevel.isPending ? setLevel.variables : level.data) ?? null;

  const pickLevel = (next: ChatChapterLevel) => {
    if (next === shownLevel || refuseOffline()) return;
    clearFailure(LEVEL_FAILED);
    setLevel.mutateAsync(next).catch((error: unknown) =>
      errorToast({
        line: failureLine(error, NOTIFICATION_PAGE_WORDS.chatLevelFailed),
        track: LEVEL_FAILED,
        retry: canTryAgain(error) ? () => pickLevel(next) : undefined,
      }),
    );
  };

  const turn = (key: NotificationCategoryKey, label: string, on: boolean) => {
    if (refuseOffline()) return;
    clearFailure(CATEGORY_FAILED);
    // The cache moves at once and puts this one switch back on a failure
    // (`useUpdateNotificationPreference`); `mutateAsync` so a later flip
    // can't swallow an earlier one's failure.
    updatePreference
      .mutateAsync({ chapter_id: chapterId, category: key, is_enabled: on })
      .catch((error: unknown) =>
        errorToast({
          line: failureLine(
            error,
            NOTIFICATION_PAGE_WORDS.categoryFailed(label, on),
          ),
          track: CATEGORY_FAILED,
          retry: canTryAgain(error) ? () => turn(key, label, on) : undefined,
        }),
      );
  };

  const groups = notificationGroups(rows);
  const switchRow = (row: NotificationCategoryRow) => (
    <Row
      key={row.key}
      // The rest are one entry, their section's.
      setting={
        row.key === "reactions"
          ? settingId("reaction-notifications")
          : undefined
      }
      size="compact"
      title={row.label}
      wrap
      trailing={
        <>
          {row.note ? <RowValue>{row.note}</RowValue> : null}
          {preferences.data ? (
            <Switch
              track="notifications-page: row label"
              label={row.label}
              checked={categories[row.key]}
              onCheckedChange={(on) => turn(row.key, row.label, on)}
            />
          ) : (
            <Skeleton label={row.label}>
              <SkeletonControl size="switch" width="mark" />
            </Skeleton>
          )}
        </>
      }
    />
  );
  const switches = preferences.data || !preferences.isError;

  return (
    <TwoColumns
      first={
        <>
          <section className="fr:flex fr:flex-col fr:gap-1">
            <SectionHeader title={NOTIFICATION_PAGE_WORDS.chat} />
            <Group>
              <Row
                size="compact"
                setting="chat-notifications"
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
                setting="conversations-you-changed"
                size="compact"
                title={NOTIFICATION_PAGE_WORDS.conversations}
                onOpen={onOpenConversations}
                value={
                  conversations.known
                    ? conversationsChangedSummary(conversations.changed)
                    : null
                }
              />
              {switches ? groups.chat.map(switchRow) : null}
            </Group>
            {level.data === undefined && level.isError ? (
              <ErrorCard
                title={NOTIFICATION_PAGE_WORDS.chatLevelLoadFailed}
                error={level.error}
                onRetry={() => void level.refetch()}
              />
            ) : null}
          </section>
          {quietHours}
        </>
      }
      side={
        // A council member who can't invite has no switch here.
        switches && groups.chapter.length === 0 ? null : (
          <section
            id="chapter-alerts"
            {...settingMark("chapter-alerts")}
            className="fr:flex fr:flex-col fr:gap-1"
          >
            <SectionHeader title={chapterName} />
            {switches ? (
              <Group>{groups.chapter.map(switchRow)}</Group>
            ) : (
              <ErrorCard
                title={NOTIFICATION_PAGE_WORDS.loadFailed}
                error={preferences.error}
                onRetry={() => void preferences.refetch()}
              />
            )}
          </section>
        )
      }
    />
  );
}

/**
 * Conversations you changed, opened inside the window: each one's level,
 * from the same menu as its details (`useNotificationLevel`). "Follow my
 * setting" takes one off the list.
 */
function ConversationsYouChanged({ onBack }: { onBack: () => void }) {
  const { known, failed, retry, changed } = useChangedConversations();
  return (
    <section className="fr:flex fr:flex-col fr:gap-1">
      <div className="fr:mb-2">
        <LinkButton
          label={NOTIFICATION_PAGE_WORDS.back}
          symbol="back"
          onClick={onBack}
        />
      </div>
      <SectionHeader title={NOTIFICATION_PAGE_WORDS.conversations} />
      {failed ? (
        <ErrorCard
          title={NOTIFICATION_PAGE_WORDS.conversationsLoadFailed}
          onRetry={retry}
        />
      ) : !known ? (
        <Skeleton label={NOTIFICATION_PAGE_WORDS.conversations}>
          <Group>
            <SkeletonRow lead="none" size="compact" />
            <SkeletonRow lead="none" size="compact" />
          </Group>
        </Skeleton>
      ) : changed.length === 0 ? (
        <EmptyLine line={NOTIFICATION_PAGE_WORDS.conversationsEmpty} />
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
  const notify = useNotificationLevel(row.channelId, (error) =>
    errorToast({
      line: failureLine(error, NOTIFICATION_PAGE_WORDS.conversationFailed),
      track: "notifications-page: conversation failed",
    }),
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
          // A mute for a while says when it ends (#7833); a pick ends it.
          placeholder={notify.mutedLabel ?? undefined}
          options={notify.levels}
          onChange={notify.pick}
        />
      }
    />
  );
}
