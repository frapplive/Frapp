import { failureLine } from "@repo/hooks/error-copy";
import { NothingToCopy } from "@repo/hooks/use-copy-state";
import { useState, type ReactNode } from "react";
import { Linking, StyleSheet, View } from "react-native";
import {
  CALENDAR_LINK_COPY,
  GOOGLE_CALENDAR_CONNECT_COPY,
  GOOGLE_CALENDAR_WEB,
  LINKED_STATUS_SYMBOL,
  LINKED_APPS_WORDS,
  calendarAppLinks,
  discordLinkedState,
  googleCalendarLinkedState,
  linkedStatusLabel,
  settingsPageById,
  useCalendarFeedLink,
  useCurrentChapter,
  useResetCalendarFeedLink,
  type LinkedAppState,
  type LinkedAppTone,
} from "@repo/hooks";
import { CLAUDE_WORDS, useClaudeLink } from "@repo/hooks/ai-connections";
import { CONTROL_WORDS, ERROR_CARD_WORDS } from "@repo/validation";
import { useGoogleCalendarConnection } from "@/lib/events/google-calendar-connect";
import { useDiscordLinkConnection } from "@/lib/settings/discord-link-connect";
import { settingsPageRoute } from "../shell/places";
import { useShellNav } from "../shell/use-shell-nav";
import { color, space } from "@repo/theme/phone";
import { BrandMark } from "@repo/ui/phone/brand-mark";
import { Button } from "@repo/ui/phone/button";
import { Dialog } from "@repo/ui/phone/dialog";
import { Header } from "../ui/header";
import { MoreMenu, type MenuEntry } from "@repo/ui/phone/menu";
import { Group } from "@repo/ui/phone/group";
import { Row, RowArrow } from "@repo/ui/phone/row";
import { Screen } from "../ui/screen";
import { SectionHeader } from "@repo/ui/phone/section-header";
import { StatusSymbol } from "@repo/ui/phone/word-mark";
import { Symbol } from "@repo/ui/phone/symbol";
import { errorToast, toast } from "@repo/ui/phone/toast";
import { SETTINGS_LIST_TITLES } from "./settings-list";
import { useCopying } from "@repo/ui/phone/copy";
import { CopyWordsButton } from "@repo/ui/phone/copy-button";

/**
 * Where Google's sign-in comes back to: this page, so a return the system
 * hands the app as a link (Android) opens it again. Without the leading
 * slash, as `Linking.createURL` takes a path.
 */
const GOOGLE_RETURN_PATH = settingsPageRoute({ id: "linked-apps" }).replace(
  /^\/+/,
  "",
);
/**
 * Discord's comes back to this page too, as Google's does (#7555): the API
 * takes it as one of `AUTHOR_LINK_APP_ROUTES`. On Android the return opens
 * as a link, so a return to today's Preferences left the member there.
 */
const DISCORD_RETURN_PATH = GOOGLE_RETURN_PATH;

/** A linked app's state as the status symbol draws it: green, red, grey. */
function LinkedMark({ tone }: { tone: LinkedAppTone }) {
  return (
    <StatusSymbol
      status={LINKED_STATUS_SYMBOL[tone]}
      word={linkedStatusLabel(tone)}
    />
  );
}

/**
 * Settings › Linked apps on the phone (3F3, #7445; R15Settings, "A linked
 * app on the phone"): the same rows in the same order and words as web's
 * page, under the chapter's name, since each link is the chapter's.
 *
 * - Google Calendar: Connect when it isn't; red with Reconnect once its
 *   sign-in ended; a green check and the account once connected, where a
 *   press on the row opens Open Google Calendar and Disconnect beside it.
 * - Calendar apps: Copy link, and a "..." with the apps it adds to and
 *   Make a new link, which asks first.
 * - Discord: Connect, or once linked Unlink, which asks first (#7900).
 * - Claude: its state, opening its own screen (`claude-screen.tsx`), for
 *   whoever may connect one.
 *
 * Disconnect and Unlink ask first (`useGoogleCalendarConnection`,
 * `useDiscordLinkConnection`).
 */
export function LinkedAppsScreen() {
  const chapterName = useCurrentChapter().data?.name;
  const google = useGoogleCalendarConnection({
    returnPath: GOOGLE_RETURN_PATH,
  });
  const discord = useDiscordLinkConnection({ returnPath: DISCORD_RETURN_PATH });
  const claude = useClaudeLink();

  const googleState = googleCalendarLinkedState(google.status.data);
  const discordState: LinkedAppState | null = discord.linking
    ? { tone: "off", detail: LINKED_APPS_WORDS.linking }
    : discordLinkedState(discord.link.data);

  const googleEntries: MenuEntry[] =
    googleState && googleState.tone !== "off"
      ? [
          googleState.tone === "expired"
            ? {
                label: LINKED_APPS_WORDS.reconnect,
                icon: "retry",
                onSelect: () => void google.connect(),
              }
            : {
                label: LINKED_APPS_WORDS.openGoogleCalendar,
                icon: "opens",
                opens: true,
                onSelect: () =>
                  void Linking.openURL(GOOGLE_CALENDAR_WEB).catch(() =>
                    errorToast({
                      line: GOOGLE_CALENDAR_CONNECT_COPY.openFailed,
                    }),
                  ),
              },
          {
            label: LINKED_APPS_WORDS.disconnect,
            icon: "disconnect",
            danger: true,
            onSelect: google.confirmDisconnect,
          },
        ]
      : [];

  return (
    <Screen
      bar={{ backTo: SETTINGS_LIST_TITLES.personal }}

      header={<Header title={settingsPageById("linked-apps").title} />}
    >
      <View>
        {chapterName ? <SectionHeader title={chapterName} /> : null}
        <Group setting="linked-apps">
          {google.status.isError && !google.status.data ? (
            <FailedRow
              lead={<Symbol name="calendar" tint={color.textMuted} />}
              title={LINKED_APPS_WORDS.googleCalendar}
              line={LINKED_APPS_WORDS.googleLoadFailed}
              retrying={google.status.isFetching}
              onRetry={() => void google.status.refetch()}
            />
          ) : googleState ? (
            <AppRow
              lead={<Symbol name="calendar" tint={color.textMuted} />}
              title={LINKED_APPS_WORDS.googleCalendar}
              state={googleState}
              expiredLine={LINKED_APPS_WORDS.ended}
              action={
                googleState.tone === "connected"
                  ? null
                  : {
                      label:
                        googleState.tone === "expired"
                          ? LINKED_APPS_WORDS.reconnect
                          : LINKED_APPS_WORDS.connect,
                      pending: google.connecting || google.disconnecting,
                      onPress: () => void google.connect(),
                    }
              }
              menu={googleEntries}
            />
          ) : null}
          <CalendarAppsRow />
          {discord.link.isError && !discord.link.data ? (
            <FailedRow
              lead={<BrandMark name="discord" />}
              title={LINKED_APPS_WORDS.discord}
              line={LINKED_APPS_WORDS.discordLoadFailed}
              retrying={discord.link.isFetching}
              onRetry={() => void discord.link.refetch()}
            />
          ) : discordState ? (
            <AppRow
              lead={<BrandMark name="discord" />}
              title={LINKED_APPS_WORDS.discord}
              state={discordState}
              offLine={discord.linking ? LINKED_APPS_WORDS.linking : undefined}
              // Unlink is its one action once linked: the row's button,
              // which asks first, not a one-item sheet (#7900), as web's.
              action={
                discordState.tone === "connected"
                  ? {
                      label: LINKED_APPS_WORDS.unlink,
                      pending: discord.busy,
                      onPress: () => void discord.confirmUnlink(),
                    }
                  : {
                      label: LINKED_APPS_WORDS.connect,
                      pending: discord.busy,
                      onPress: () => void discord.connect(),
                    }
              }
            />
          ) : null}
          {claude.allowed ? <ClaudeRow claude={claude} /> : null}
        </Group>
      </View>
    </Screen>
  );
}

/**
 * One linked app: its state drawn at the end (a green check, a red mark,
 * a grey circle), with the one action its state needs beside it. The
 * account it is connected as is its meta line; an expired one says its
 * sign-in ended.
 */
function AppRow({
  lead,
  title,
  state,
  expiredLine,
  offLine,
  action,
  menu,
}: {
  lead: ReactNode;
  title: string;
  state: LinkedAppState;
  expiredLine?: string;
  /** The line while it isn't linked: only while something is happening. */
  offLine?: string;
  action: { label: string; pending: boolean; onPress: () => void } | null;
  /** What a tap offers, where there is more than its one action. */
  menu?: readonly MenuEntry[];
}) {
  const meta =
    state.tone === "connected"
      ? state.detail
      : state.tone === "expired"
        ? (expiredLine ?? state.detail)
        : offLine;
  return (
    <Row
      size={meta ? "large" : "base"}
      lead={lead}
      title={title}
      meta={meta}
      label={`${title}, ${linkedStatusLabel(state.tone)}${meta ? `, ${meta}` : ""}`}
      menu={menu}
      tapsMenu
      trailing={
        <View style={styles.trailing}>
          <LinkedMark tone={state.tone} />
          {action ? (
            <Button
              track="linked-apps-screen: action label"
              size="small"
              label={action.label}
              says={`${action.label} ${title}`}
              pending={action.pending}
              onPress={action.onPress}
            />
          ) : null}
        </View>
      }
    />
  );
}

/** Its state, and the way to its own screen. */
function ClaudeRow({
  claude: { apps, connected },
}: {
  claude: ReturnType<typeof useClaudeLink>;
}) {
  const open = useShellNav();
  const lead = <BrandMark name="claude" />;
  if (connected === undefined) {
    // Offline, the first read waits rather than fails.
    return apps.isError || apps.isPaused ? (
      <FailedRow
        lead={lead}
        title={CLAUDE_WORDS.name}
        line={CLAUDE_WORDS.loadFailed}
        retrying={apps.isFetching}
        onRetry={() => void apps.refetch()}
      />
    ) : null;
  }
  const tone = connected ? "connected" : "off";
  return (
    <Row
      size="base"
      setting="claude"
      lead={lead}
      title={CLAUDE_WORDS.name}
      label={`${CLAUDE_WORDS.name}, ${linkedStatusLabel(tone)}`}
      onOpen={() =>
        open(settingsPageRoute({ id: "linked-apps" }, { view: "claude" }))
      }
      trailing={
        <View style={styles.trailing}>
          <LinkedMark tone={tone} />
          <RowArrow />
        </View>
      }
    />
  );
}

/** A row whose state couldn't be read: said, never drawn as not offered. */
function FailedRow({
  lead,
  title,
  line,
  retrying,
  onRetry,
}: {
  lead: ReactNode;
  title: string;
  line: string;
  retrying: boolean;
  onRetry: () => void;
}) {
  return (
    <Row
      lead={lead}
      title={title}
      meta={line}
      trailing={
        <Button
          size="small"
          label={ERROR_CARD_WORDS.retry}
          says={`${ERROR_CARD_WORDS.retry}: ${line}`}
          pending={retrying}
          onPress={onRetry}
        />
      }
    />
  );
}

/**
 * Calendar apps: the private calendar link (`spec/behavior/events.md`
 * § Calendar subscription). The link is made on the first press, so a
 * member who never wants it never has one made.
 */
function CalendarAppsRow() {
  const [wanted, setWanted] = useState(false);
  const link = useCalendarFeedLink({ enabled: wanted });
  const reset = useResetCalendarFeedLink();
  const [asking, setAsking] = useState(false);

  async function url(): Promise<{
    url: string;
    apps: ReturnType<typeof calendarAppLinks>;
  } | null> {
    setWanted(true);
    const data = link.data ?? (await link.refetch()).data;
    if (!data) {
      errorToast({ line: CALENDAR_LINK_COPY.loadFailed });
      return null;
    }
    return { url: data.url, apps: calendarAppLinks(data) };
  }

  const copying = useCopying();
  const copy = () =>
    void copying.copy(
      "link",
      async () => {
        const got = await url();
        if (!got) throw new NothingToCopy();
        return got.url;
      },
      "Copy calendar link",
    );

  async function add(app: "apple" | "outlook" | "outlookWork") {
    const got = await url();
    if (!got) return;
    // A phone with no app for the address says nothing from the system;
    // the link is still one Copy link away on this row.
    void Linking.openURL(got.apps[app]).catch(() => undefined);
  }

  async function makeNew() {
    setAsking(false);
    try {
      await reset.mutateAsync();
      toast({ line: CALENDAR_LINK_COPY.resetDone });
    } catch (error) {
      errorToast({
        line: failureLine(error, CALENDAR_LINK_COPY.resetFailed),
        track: "linked-apps-screen: reset failed",
      });
    }
  }

  return (
    <>
      <Row
        setting="calendar"
        lead={<Symbol name="link" tint={color.textMuted} />}
        title={LINKED_APPS_WORDS.calendarApps}
        meta={LINKED_APPS_WORDS.calendarAppsLine}
        trailing={
          <View style={styles.trailing}>
            <CopyWordsButton
              label={LINKED_APPS_WORDS.copyLink}
              shown={copying.shownFor("link")}
              pending={link.isFetching}
              onCopy={copy}
            />
            <MoreMenu
              size="small"
              label={LINKED_APPS_WORDS.more(LINKED_APPS_WORDS.calendarApps)}
              entries={[
                {
                  label: LINKED_APPS_WORDS.addApple,
                  icon: "calendar",
                  opens: true,
                  onSelect: () => void add("apple"),
                },
                {
                  label: LINKED_APPS_WORDS.addOutlook,
                  icon: "opens",
                  opens: true,
                  onSelect: () => void add("outlook"),
                },
                {
                  label: LINKED_APPS_WORDS.addOutlookWork,
                  icon: "opens",
                  opens: true,
                  onSelect: () => void add("outlookWork"),
                },
                "separator",
                {
                  label: LINKED_APPS_WORDS.newLink,
                  icon: "retry",
                  disabled: reset.isPending,
                  onSelect: () => setAsking(true),
                },
              ]}
            />
          </View>
        }
      />
      <Dialog
        open={asking}
        title={CALENDAR_LINK_COPY.resetTitle}
        line={CALENDAR_LINK_COPY.resetLine}
        onClose={() => setAsking(false)}
        actions={
          <>
            <Button
              label={CONTROL_WORDS.cancel}
              onPress={() => setAsking(false)}
            />
            <Button
              variant="danger"
              label={CALENDAR_LINK_COPY.resetConfirm}
              pending={reset.isPending}
              onPress={() => void makeNew()}
            />
          </>
        }
      />
    </>
  );
}

const styles = StyleSheet.create({
  trailing: { flexDirection: "row", alignItems: "center", gap: space[2] },
});
