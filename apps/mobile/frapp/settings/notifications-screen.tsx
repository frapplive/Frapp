import { useEffect, useRef, useState } from "react";
import { Linking, Platform, StyleSheet, Text, View } from "react-native";
import {
  NOTIFICATION_PAGE_WORDS,
  conversationsChangedSummary,
  notificationCategoryRows,
  quietHoursValue,
  useActivityNudgeSettings,
  useChangedConversations,
  useChapterChatLevel,
  useCurrentChapter,
  useNotificationLevel,
  usePermissionList,
  useSetActivityNudgesEnabled,
  useSetChapterChatLevel,
  type ChangedConversation,
} from "@repo/hooks";
import { settingTestId } from "@repo/hooks/settings-search";
import { usePointWords } from "@repo/hooks/use-point-words";
import {
  CHAT_CHAPTER_LEVEL_OPTIONS,
  chapterAlertsFootnote,
  chatChapterLevelLabel,
  timeZoneCity,
  type NotificationCategoryKey,
} from "@repo/validation";
import { acceptPrimer } from "@/lib/notifications/primer";
import {
  PUSH_PROMPT_ANSWERED_EVENT,
  pushPromptAnsweredProperties,
} from "@/lib/notifications/push-analytics";
import { pushUnavailableReason } from "@/lib/notifications/push";
import {
  pushIsOn,
  pushTapAsks,
  readPushState,
} from "@/lib/notifications/push-state";
import { usePushState } from "@/lib/notifications/use-push-state";
import {
  COUNCIL_NOTIFICATION_CATEGORIES,
  useIsCouncil,
  useServesChapterFeatures,
} from "@/lib/tenant-kind";
import { useLatestTrack } from "@/lib/use-latest-track";
import {
  deviceTimeZone,
  useNotificationPreferencesSync,
  type QuietHoursWindow,
} from "@/lib/use-notification-preferences-sync";
import { settingsPageRoute } from "../shell/places";
import { useShellNav } from "../shell/use-shell-nav";
import { color, space, text, timing } from "../theme";
import { TimeField } from "../ui/date-field";
import { Header } from "../ui/header";
import { MenuSheet, type MenuEntry } from "../ui/menu";
import { Group, Row } from "../ui/row";
import { Screen } from "../ui/screen";
import { SectionHeader } from "../ui/section-header";
import { EmptyLine, ErrorCard } from "../ui/states";
import { Switch } from "../ui/switch";
import { Symbol } from "../ui/symbol";
import { toast } from "../ui/toast";
import { SETTINGS_LIST_TITLES } from "./settings-list";
import { appAlert } from "@/lib/ask";

/**
 * Settings › Notifications on the phone (3F2, #7444; R12Phones): the same
 * rows in the same order and words as web's page
 * (`apps/web/frapp/settings/notifications-page.tsx`), with the phone's own
 * Push switch on top, as iOS puts an app's allow switch on top of its
 * notification page. Every row shows what it is set to and saves at once.
 *
 * Quiet hours and the category switches go through the phone's sync
 * (`useNotificationPreferencesSync`), which keeps a copy on the device so
 * the switches read right offline, as today's page does.
 */

const opens = <Symbol name="open" size="small" tint={color.textFaint} />;

export function NotificationsScreen() {
  const open = useShellNav();
  const council = useIsCouncil();
  const chapterFeatures = useServesChapterFeatures();
  const permissions = usePermissionList();
  const words = usePointWords();
  const chapterName = useCurrentChapter().data?.name ?? "";
  const sync = useNotificationPreferencesSync();
  const level = useChapterChatLevel();
  const setLevel = useSetChapterChatLevel();
  const [levelSheet, setLevelSheet] = useState(false);
  const conversations = useChangedConversations();
  // A council has no Activity card and only the "someone joins" alert.
  const nudges = useActivityNudgeSettings({ enabled: chapterFeatures });
  const setNudges = useSetActivityNudgesEnabled();

  const rows = notificationCategoryRows(permissions, {
    only: council
      ? (COUNCIL_NOTIFICATION_CATEGORIES as ReadonlySet<NotificationCategoryKey>)
      : undefined,
    words,
  });
  // While a pick is in flight it shows as picked; a failure drops back.
  const shownLevel = setLevel.isPending ? setLevel.variables : level.data;
  const levelEntries: MenuEntry[] = CHAT_CHAPTER_LEVEL_OPTIONS.map(
    (option) => ({
      label: option.label,
      detail: option.description,
      icon: "notifications" as const,
      checked: option.level === shownLevel,
      disabled: setLevel.isPending,
      onSelect: () => {
        if (option.level === shownLevel || setLevel.isPending) return;
        setLevel
          .mutateAsync(option.level)
          .catch(() =>
            toast({ line: NOTIFICATION_PAGE_WORDS.chatLevelFailed }),
          );
      },
    }),
  );
  // Until the saved preferences are read, the switches would show the
  // defaults as the member's own, and a tap could write a default over a
  // stored window: so they wait, and the line says why.
  const loading =
    !sync.isHydrated ||
    sync.quietHoursSync === "loading" ||
    sync.categorySync === "loading";
  // Today's page's lines, each only when it has something to say.
  const note = !sync.isHydrated
    ? "Loading your saved preferences…"
    : sync.hydrationRecovered
      ? "Saved preferences were unreadable and have been reset to defaults."
      : !sync.isAuthenticated
        ? "Saved on this phone only. Sign in to change the settings on your account."
        : sync.categorySync === "retry" || sync.quietHoursSync === "retry"
          ? "Couldn't reach the server. Change a setting again to retry."
          : sync.categorySync === "pending" || sync.quietHoursSync === "pending"
            ? "Saving…"
            : loading
              ? "Loading your preferences…"
              : sync.persistenceFailed
                ? "This phone couldn't keep a copy, so these may not show while you're offline."
                : null;
  const noteIsBad =
    sync.hydrationRecovered ||
    sync.persistenceFailed ||
    sync.categorySync === "retry" ||
    sync.quietHoursSync === "retry";

  return (
    <Screen
      header={
        <Header
          lead="back"
          backTo={SETTINGS_LIST_TITLES.personal}
          title={NOTIFICATION_PAGE_WORDS.back}
        />
      }
    >
      <View style={styles.groups}>
        <Group setting="push">
          <PushRow />
        </Group>

        <View>
          <Group>
            <Row
              size="compact"
              setting="quiet-hours"
              title={NOTIFICATION_PAGE_WORDS.quietHours}
              meta={
                loading
                  ? undefined
                  : sync.quietHoursEnabled
                    ? quietHoursValue(
                        sync.quietHoursWindow.start,
                        sync.quietHoursWindow.end,
                      )
                    : NOTIFICATION_PAGE_WORDS.quietHoursOff
              }
              trailing={
                <Switch
                  label={NOTIFICATION_PAGE_WORDS.quietHours}
                  checked={sync.quietHoursEnabled}
                  disabled={loading}
                  onCheckedChange={sync.setQuietHoursEnabled}
                />
              }
            />
            {sync.quietHoursEnabled ? (
              <QuietWindowRows
                window={sync.quietHoursWindow}
                onChange={sync.setQuietHoursWindow}
                editable={!loading}
                zoneMissing={sync.storedZoneMissing}
              />
            ) : null}
          </Group>
          <Text style={styles.footnote}>
            {NOTIFICATION_PAGE_WORDS.quietHoursLine}
          </Text>
        </View>

        <View testID={settingTestId("chapter-alerts")}>
          <SectionHeader title={chapterName} />
          {!sync.chapterId ? (
            <EmptyLine line={NOTIFICATION_PAGE_WORDS.pickChapter} />
          ) : (
            <Group>
              <Row
                size="compact"
                setting="chat-notifications"
                title={NOTIFICATION_PAGE_WORDS.chatMessages}
                meta={
                  shownLevel
                    ? chatChapterLevelLabel(shownLevel)
                    : level.isError
                      ? NOTIFICATION_PAGE_WORDS.chatLevelLoadFailed
                      : undefined
                }
                trailing={opens}
                onOpen={
                  level.data
                    ? () => setLevelSheet(true)
                    : level.isError
                      ? () => void level.refetch()
                      : undefined
                }
              />
              <Row
                size="compact"
                title={NOTIFICATION_PAGE_WORDS.conversations}
                meta={
                  conversations.known
                    ? conversationsChangedSummary(conversations.changed)
                    : undefined
                }
                trailing={opens}
                onOpen={() =>
                  open(
                    settingsPageRoute(
                      { id: "notifications" },
                      { view: "conversations" },
                    ),
                  )
                }
              />
              {rows.map((row) => (
                <Row
                  key={row.key}
                  size="compact"
                  title={row.label}
                  trailing={
                    <Switch
                      label={row.label}
                      checked={sync.categories[row.key]}
                      disabled={loading || !sync.categoriesEditable}
                      onCheckedChange={(on) => sync.setCategory(row.key, on)}
                    />
                  }
                />
              ))}
            </Group>
          )}
          <Text style={styles.footnote}>{chapterAlertsFootnote()}</Text>
          {note ? (
            <Text style={noteIsBad ? styles.footnoteBad : styles.footnote}>
              {note}
            </Text>
          ) : null}
        </View>

        {nudges.data ? (
          <Group>
            <Row
              setting="nudges"
              title={NOTIFICATION_PAGE_WORDS.nudges}
              meta={NOTIFICATION_PAGE_WORDS.nudgesLine}
              trailing={
                <Switch
                  label={NOTIFICATION_PAGE_WORDS.nudges}
                  checked={nudges.data.enabled}
                  // One save at a time, so two taps can't land out of order.
                  disabled={setNudges.isPending}
                  onCheckedChange={(on) =>
                    setNudges.mutate(on, {
                      onError: () =>
                        toast({ line: NOTIFICATION_PAGE_WORDS.nudgesFailed }),
                    })
                  }
                />
              }
            />
          </Group>
        ) : null}
      </View>
      <MenuSheet
        open={levelSheet}
        onClose={() => setLevelSheet(false)}
        title={NOTIFICATION_PAGE_WORDS.chatMessages}
        label={NOTIFICATION_PAGE_WORDS.chatMessages}
        entries={levelEntries}
      />
    </Screen>
  );
}

/**
 * The phone's own switch: on only when the OS will show a push. A tap asks
 * the OS while a prompt can still help, and otherwise opens the phone's
 * settings, since an app can't revoke its own permission. A build that
 * can't push says why. The same rules as today's row.
 */
function PushRow() {
  const [push, setPush] = usePushState();
  const reason = pushUnavailableReason();
  const track = useLatestTrack();
  const busy = useRef(false);

  const tap = async () => {
    if (busy.current) return;
    busy.current = true;
    try {
      const current = await readPushState().catch(() => null);
      if (current && pushTapAsks(current)) {
        const granted = await acceptPrimer();
        track(
          PUSH_PROMPT_ANSWERED_EVENT,
          pushPromptAnsweredProperties(
            granted ? "allowed" : "denied",
            "settings",
          ),
        );
        setPush(await readPushState().catch(() => null));
        return;
      }
      if (current) setPush(current);
      await Linking.openSettings().catch(() => undefined);
    } finally {
      busy.current = false;
    }
  };

  if (reason) {
    return <Row title={NOTIFICATION_PAGE_WORDS.push} meta={reason} />;
  }
  if (!push) {
    return (
      <Row
        size="compact"
        title={NOTIFICATION_PAGE_WORDS.push}
        trailing={opens}
        onOpen={() => void tap()}
      />
    );
  }
  const on = pushIsOn(push);
  const handOff = on
    ? "Turn off in your phone's settings."
    : pushTapAsks(push)
      ? undefined
      : "Turn on in your phone's settings.";
  return (
    <Row
      size={handOff ? "base" : "compact"}
      title={NOTIFICATION_PAGE_WORDS.push}
      meta={handOff}
      trailing={
        <Switch
          label={NOTIFICATION_PAGE_WORDS.push}
          checked={on}
          onCheckedChange={() => void tap()}
        />
      }
    />
  );
}

/**
 * From and To while quiet hours are on, and the zone when it isn't this
 * phone's. The iPhone's wheels report every time they pass, so a time is
 * shown at once and saved once the wheels rest; Android's clock saves on
 * OK. The stored zone is never replaced without a tap: this phone's tzdata
 * can be older than the server's.
 */
function QuietWindowRows({
  window,
  onChange,
  editable,
  zoneMissing,
}: {
  window: QuietHoursWindow;
  onChange: (next: QuietHoursWindow) => void;
  editable: boolean;
  zoneMissing: boolean;
}) {
  const [draft, setDraft] = useState<QuietHoursWindow | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const latest = useRef({ window, onChange });
  useEffect(() => {
    latest.current = { window, onChange };
  }, [window, onChange]);
  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
    },
    [],
  );
  // A server answer replaces the draft once nothing waits to save.
  useEffect(() => {
    if (!timer.current) setDraft(null);
  }, [window]);

  const shown = draft ?? window;
  const change = (next: QuietHoursWindow) => {
    if (Platform.OS !== "ios") {
      onChange(next);
      return;
    }
    setDraft(next);
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      timer.current = null;
      const now = latest.current.window;
      if (next.start !== now.start || next.end !== now.end) {
        latest.current.onChange(next);
      } else {
        setDraft(null);
      }
    }, timing.wheelRest);
  };

  const zoneInForce = zoneMissing ? "UTC" : window.tz;
  const phoneCity = timeZoneCity(deviceTimeZone());
  return (
    <>
      <Row
        size="compact"
        title={NOTIFICATION_PAGE_WORDS.from}
        trailing={
          <TimeField
            size="chip"
            label={NOTIFICATION_PAGE_WORDS.from}
            anchor="22:00"
            value={shown.start}
            disabled={!editable}
            onChange={(start) => change({ ...shown, start })}
          />
        }
      />
      <Row
        size="compact"
        title={NOTIFICATION_PAGE_WORDS.to}
        trailing={
          <TimeField
            size="chip"
            label={NOTIFICATION_PAGE_WORDS.to}
            anchor="08:00"
            value={shown.end}
            disabled={!editable}
            onChange={(end) => change({ ...shown, end })}
          />
        }
      />
      {zoneInForce !== deviceTimeZone() ? (
        <Row
          title={NOTIFICATION_PAGE_WORDS.timeZone}
          meta={`${timeZoneCity(zoneInForce)}. This phone is on ${phoneCity} time.`}
          trailing={opens}
          onOpen={
            editable
              ? () =>
                  appAlert(
                    "Use this phone's time zone?",
                    `Quiet hours will follow ${phoneCity} time on every device.`,
                    [
                      { text: "Cancel", style: "cancel" },
                      {
                        text: `Use ${phoneCity}`,
                        onPress: () =>
                          onChange({ ...window, tz: deviceTimeZone() }),
                      },
                    ],
                  )
              : undefined
          }
        />
      ) : null}
    </>
  );
}

/**
 * Conversations you changed, as its own screen: each one's level, from the
 * same menu as its details (`useNotificationLevel`). "Follow my setting"
 * takes one off the list.
 */
export function ConversationsYouChangedScreen() {
  const { known, failed, retry, changed } = useChangedConversations();
  return (
    <Screen
      header={
        <Header
          lead="back"
          backTo={NOTIFICATION_PAGE_WORDS.back}
          title={NOTIFICATION_PAGE_WORDS.conversations}
        />
      }
    >
      {failed ? (
        <ErrorCard
          title={NOTIFICATION_PAGE_WORDS.conversationsLoadFailed}
          onRetry={retry}
        />
      ) : !known ? null : changed.length === 0 ? (
        <EmptyLine line={NOTIFICATION_PAGE_WORDS.conversationsEmpty} />
      ) : (
        <Group>
          {changed.map((row) => (
            <ConversationLevelRow key={row.channelId} row={row} />
          ))}
        </Group>
      )}
    </Screen>
  );
}

function ConversationLevelRow({ row }: { row: ChangedConversation }) {
  const [open, setOpen] = useState(false);
  const notify = useNotificationLevel(row.channelId, () =>
    toast({ line: NOTIFICATION_PAGE_WORDS.conversationFailed }),
  );
  return (
    <>
      <Row
        size="compact"
        title={row.title}
        // A mute for a while says when it ends (#7833); a pick ends it.
        meta={notify.mutedLabel ?? notify.nowLabel ?? undefined}
        trailing={opens}
        onOpen={notify.known ? () => setOpen(true) : undefined}
      />
      <MenuSheet
        open={open}
        onClose={() => setOpen(false)}
        title={row.title}
        label={row.title}
        entries={notify.levels.map((option) => ({
          label: option.label,
          detail: option.detail,
          icon: "notifications" as const,
          checked: option.value === notify.picked,
          onSelect: () => {
            if (option.value !== notify.picked) notify.pick(option.value);
          },
        }))}
      />
    </>
  );
}

const styles = StyleSheet.create({
  groups: { gap: space[4] },
  footnote: {
    ...text("meta"),
    color: color.textMuted,
    paddingHorizontal: space[1],
    marginTop: space[1],
  },
  footnoteBad: {
    ...text("meta"),
    color: color.bad,
    paddingHorizontal: space[1],
    marginTop: space[1],
  },
});
