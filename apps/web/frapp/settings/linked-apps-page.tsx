"use client";

import { useState, type ReactNode } from "react";
import {
  CALENDAR_LINK_COPY,
  DISCORD_UNLINK_COPY,
  GOOGLE_CALENDAR_WEB,
  LINKED_STATUS_SYMBOL,
  LINKED_APPS_WORDS,
  discordLinkedState,
  GOOGLE_CALENDAR_DISCONNECT_COPY,
  googleCalendarLinkedState,
  linkedStatusLabel,
  useCurrentChapter,
  type LinkedAppState,
  type SettingsPageView,
} from "@repo/hooks";
import { CLAUDE_WORDS, useClaudeLink } from "@repo/hooks/ai-connections";
import { settingMark } from "@repo/hooks/settings-search";
import { CONTROL_WORDS, ERROR_CARD_WORDS } from "@repo/validation";
import { BrandMark } from "@repo/ui/web/brand-mark";
import { Button } from "@repo/ui/web/button";
import { Dialog } from "@repo/ui/web/dialog";
import { AtSignWords } from "@repo/ui/web/fact";
import { IconButton } from "@repo/ui/web/icon-button";
import { MoreMenu, type MenuEntry } from "@repo/ui/web/menu";
import { Group } from "@repo/ui/web/group";
import { Row, RowArrow } from "@repo/ui/web/row";
import { SectionHeader } from "@repo/ui/web/section-header";
import { Skeleton, SkeletonRow } from "@repo/ui/web/skeleton";
import { StatusSymbol } from "@repo/ui/web/word-mark";
import { Symbol } from "@repo/ui/web/symbol";
import {
  useCalendarLinkRow,
  useDiscordRow,
  useGoogleCalendarRow,
} from "./linked-apps-actions";
import { ClaudePage } from "./claude-page";
import { CopyWordsButton } from "@repo/ui/web/copy-button";

/**
 * Settings › Linked apps in the new Frapp (3F3, #7445; R15Settings): the
 * outside accounts tied to Frapp in this chapter, under its name, a card each
 * and two to a line with the room (incident.io's Integrations, #9424). Each
 * has its state drawn: a green check over the account, a grey circle and
 * Connect, or a red mark, "Sign-in ended" and Reconnect (Coda's way with an
 * ended sign-in). A rare act (Disconnect, a new calendar link) sits behind
 * the card's ⋯, never as a red button on its face (Wrangle's, not taken).
 *
 * Google's and Discord's sign-ins come back here and finish on arrival
 * (`linked-apps-actions.ts`), so the member sees the row they pressed turn
 * green. Claude is there for whoever may connect one, and opens its own page
 * (`claude-page.tsx`). The phone's page is `apps/mobile/frapp/settings/linked-apps-screen.tsx`.
 */
export function LinkedAppsPage({ view: opened }: { view?: SettingsPageView }) {
  // A search for Claude (`home.view`) opens the page on it.
  const [view, setView] = useState(opened);
  const chapter = useCurrentChapter().data as
    { name?: string | null } | undefined;
  const google = useGoogleCalendarRow();
  const calendar = useCalendarLinkRow();
  const discord = useDiscordRow();
  const claude = useClaudeLink();
  // `isLoading`, not `isPending`: a read held off (no chapter yet) is
  // pending for good, and would hold the page in its skeleton.
  const loading =
    google.status.isLoading || discord.link.isLoading || claude.apps.isLoading;
  if (view === "claude" && claude.allowed) {
    return <ClaudePage onBack={() => setView(undefined)} />;
  }
  return (
    <div className="fr:flex fr:flex-col fr:gap-1">
      {chapter?.name ? <SectionHeader title={chapter.name} /> : null}
      {loading ? (
        <Skeleton label={LINKED_APPS_WORDS.googleCalendar}>
          <div className={CARDS_CLASS}>
            {Array.from({ length: claude.allowed ? 4 : 3 }, (_, card) => (
              <Group key={card}>
                <SkeletonRow lead="circle" />
              </Group>
            ))}
          </div>
        </Skeleton>
      ) : (
        <div {...settingMark("linked-apps")} className={CARDS_CLASS}>
          <GoogleCalendarRow google={google} />
          <CalendarAppsRow calendar={calendar} />
          <DiscordRow discord={discord} />
          {claude.allowed ? (
            <ClaudeRow claude={claude} onOpen={() => setView("claude")} />
          ) : null}
        </div>
      )}
    </div>
  );
}

/** Cards beside each other are as tall, and each one's row fills its card. */
const CARDS_CLASS =
  "fr:grid fr:grid-cols-1 fr:gap-x-6 fr:gap-y-3 fr:@two-up:grid-cols-2 fr:*:*:grow";

/**
 * One linked app: its mark, its name over the account or what to do, then at
 * the trailing edge its state as a symbol (its word on hover), and its acts.
 */
function LinkedRow({
  lead,
  name,
  state,
  mark = true,
  settingId,
  children,
}: {
  lead: ReactNode;
  name: string;
  /** The Settings entry the row draws (`settingMark`). */
  settingId?: string;
  state: LinkedAppState;
  /** Calendar apps is a link to copy, never linked or not: no mark. */
  mark?: boolean;
  children?: ReactNode;
}) {
  return (
    <Group>
      <Row
        size="large"
        setting={settingId}
        lead={lead}
        title={name}
        meta={<AtSignWords words={state.detail} />}
        wrap="whole"
        trailing={
          <>
            {mark ? (
              <StatusSymbol
                status={LINKED_STATUS_SYMBOL[state.tone]}
                word={linkedStatusLabel(state.tone)}
              />
            ) : null}
            {children}
          </>
        }
      />
    </Group>
  );
}

/** An app whose read failed: what failed, and a way to read it again. */
function FailedRow({
  lead,
  name,
  line,
  onRetry,
}: {
  lead: ReactNode;
  name: string;
  line: string;
  onRetry: () => void;
}) {
  return (
    <Group>
      <Row
        size="large"
        lead={lead}
        title={name}
        meta={line}
        wrap="whole"
        trailing={
          <IconButton
            symbol="retry"
            label={ERROR_CARD_WORDS.retry}
            size="small"
            onClick={onRetry}
          />
        }
      />
    </Group>
  );
}

function GoogleCalendarRow({
  google,
}: {
  google: ReturnType<typeof useGoogleCalendarRow>;
}) {
  const [asking, setAsking] = useState(false);
  const lead = (
    <Symbol name="calendar" size="regular" className="fr:text-text" />
  );
  const name = LINKED_APPS_WORDS.googleCalendar;
  if (google.status.isError) {
    return (
      <FailedRow
        lead={lead}
        name={name}
        line={LINKED_APPS_WORDS.googleLoadFailed}
        onRetry={() => void google.status.refetch()}
      />
    );
  }
  const linked = googleCalendarLinkedState(google.status.data);
  // Not offered on this server: no row at all.
  if (!linked) return null;
  const state =
    linked.tone === "expired"
      ? { ...linked, detail: LINKED_APPS_WORDS.ended }
      : linked;
  const ask = GOOGLE_CALENDAR_DISCONNECT_COPY;
  const entries: MenuEntry[] = [
    {
      label: LINKED_APPS_WORDS.openGoogleCalendar,
      icon: "opens",
      onSelect: () => window.open(GOOGLE_CALENDAR_WEB, "_blank", "noopener"),
    },
    {
      label: LINKED_APPS_WORDS.disconnect,
      icon: "disconnect",
      danger: true,
      disabled: google.disconnecting,
      onSelect: () => setAsking(true),
    },
  ];
  return (
    <>
      <LinkedRow lead={lead} name={name} state={state}>
        {state.tone !== "connected" ? (
          <Button
            label={
              state.tone === "expired"
                ? LINKED_APPS_WORDS.reconnect
                : LINKED_APPS_WORDS.connect
            }
            size="small"
            pending={google.connecting}
            onClick={() => void google.connect()}
          />
        ) : null}
        {state.tone !== "off" ? (
          <MoreMenu
            size="small"
            label={LINKED_APPS_WORDS.more(name)}
            entries={entries}
          />
        ) : null}
      </LinkedRow>
      <Dialog
        track="linked-apps-page: ask title"
        open={asking}
        onOpenChange={setAsking}
        title={ask.title}
        line={ask.description}
        actions={
          <>
            <Button
              label={CONTROL_WORDS.cancel}
              size="small"
              onClick={() => setAsking(false)}
            />
            <Button
              label={LINKED_APPS_WORDS.disconnect}
              size="small"
              variant="danger"
              onClick={() => {
                setAsking(false);
                void google.disconnect();
              }}
            />
          </>
        }
      />
    </>
  );
}

function CalendarAppsRow({
  calendar,
}: {
  calendar: ReturnType<typeof useCalendarLinkRow>;
}) {
  const [asking, setAsking] = useState(false);
  const { link, apps } = calendar;
  const name = LINKED_APPS_WORDS.calendarApps;
  const openApp = (href: string | undefined) => {
    if (href) window.open(href, "_blank", "noopener");
  };
  const entries: MenuEntry[] = [
    {
      label: LINKED_APPS_WORDS.addApple,
      icon: "calendar",
      disabled: !apps,
      // `webcal:` hands the link to the system's calendar app.
      onSelect: () => {
        if (apps) window.location.assign(apps.apple);
      },
    },
    {
      label: LINKED_APPS_WORDS.addOutlook,
      icon: "opens",
      disabled: !apps,
      onSelect: () => openApp(apps?.outlook),
    },
    {
      label: LINKED_APPS_WORDS.addOutlookWork,
      icon: "opens",
      disabled: !apps,
      onSelect: () => openApp(apps?.outlookWork),
    },
    "separator",
    {
      label: LINKED_APPS_WORDS.newLink,
      icon: "retry",
      danger: true,
      disabled: !link.data || calendar.resetting,
      onSelect: () => setAsking(true),
    },
  ];
  return (
    <>
      <LinkedRow
        lead={<Symbol name="link" size="regular" className="fr:text-text" />}
        name={name}
        mark={false}
        settingId="calendar"
        state={{
          tone: link.isError ? "expired" : "connected",
          detail: link.isError
            ? CALENDAR_LINK_COPY.loadFailed
            : LINKED_APPS_WORDS.calendarAppsLine,
        }}
      >
        <CopyWordsButton
          label={LINKED_APPS_WORDS.copyLink}
          shown={calendar.copyShown}
          pending={link.isFetching && !link.data}
          onCopy={calendar.copy}
        />
        <MoreMenu
          size="small"
          label={LINKED_APPS_WORDS.more(name)}
          entries={entries}
          // The link is made the first time it's asked for, not when the
          // page opens, so glancing at Settings mints none.
          onOpenChange={(open) => open && calendar.want()}
        />
      </LinkedRow>
      <Dialog
        open={asking}
        onOpenChange={setAsking}
        title={CALENDAR_LINK_COPY.resetTitle}
        line={CALENDAR_LINK_COPY.resetLine}
        actions={
          <>
            <Button
              label={CONTROL_WORDS.cancel}
              size="small"
              onClick={() => setAsking(false)}
            />
            <Button
              label={CALENDAR_LINK_COPY.resetConfirm}
              size="small"
              variant="danger"
              onClick={() => {
                setAsking(false);
                void calendar.reset();
              }}
            />
          </>
        }
      />
    </>
  );
}

/** Its state, and the way to its own page. */
function ClaudeRow({
  claude: { apps, connected },
  onOpen,
}: {
  claude: ReturnType<typeof useClaudeLink>;
  onOpen: () => void;
}) {
  const lead = <BrandMark name="claude" />;
  if (connected === undefined && apps.isError) {
    return (
      <FailedRow
        lead={lead}
        name={CLAUDE_WORDS.name}
        line={CLAUDE_WORDS.loadFailed}
        onRetry={() => void apps.refetch()}
      />
    );
  }
  const tone = connected ? "connected" : "off";
  return (
    <Group>
      <Row
        size="large"
        setting="claude"
        lead={lead}
        title={CLAUDE_WORDS.name}
        onOpen={onOpen}
        trailing={
          <>
            <StatusSymbol
              status={LINKED_STATUS_SYMBOL[tone]}
              word={linkedStatusLabel(tone)}
            />
            <RowArrow />
          </>
        }
      />
    </Group>
  );
}

function DiscordRow({
  discord,
}: {
  discord: ReturnType<typeof useDiscordRow>;
}) {
  const [asking, setAsking] = useState(false);
  const lead = <BrandMark name="discord" />;
  const name = LINKED_APPS_WORDS.discord;
  // The link is the chapter's: no row before one is active.
  if (!discord.chapterId) return null;
  if (discord.link.isError) {
    return (
      <FailedRow
        lead={lead}
        name={name}
        line={LINKED_APPS_WORDS.discordLoadFailed}
        onRetry={() => void discord.link.refetch()}
      />
    );
  }
  const state = discord.confirming
    ? { tone: "off" as const, detail: LINKED_APPS_WORDS.linking }
    : discordLinkedState(discord.link.data);
  if (!state) return null;
  return (
    <>
      <LinkedRow lead={lead} name={name} state={state}>
        {state.tone === "connected" ? (
          // Unlink is its one action: a button, not a one-item menu
          // (#7900). Asks first, as the phone's does: it moves every
          // imported message back to the Discord name.
          <IconButton
            symbol="unlink"
            size="small"
            label={`${LINKED_APPS_WORDS.unlink}: ${name}`}
            word={LINKED_APPS_WORDS.unlink}
            disabled={discord.busy}
            onClick={() => setAsking(true)}
          />
        ) : (
          <Button
            label={LINKED_APPS_WORDS.connect}
            size="small"
            pending={discord.busy}
            onClick={() => void discord.start()}
          />
        )}
      </LinkedRow>
      <Dialog
        open={asking}
        onOpenChange={setAsking}
        title={DISCORD_UNLINK_COPY.title}
        line={DISCORD_UNLINK_COPY.line}
        actions={
          <>
            <Button
              label={CONTROL_WORDS.cancel}
              size="small"
              onClick={() => setAsking(false)}
            />
            <Button
              label={DISCORD_UNLINK_COPY.confirm}
              size="small"
              variant="danger"
              onClick={() => {
                setAsking(false);
                void discord.unlink();
              }}
            />
          </>
        }
      />
    </>
  );
}
