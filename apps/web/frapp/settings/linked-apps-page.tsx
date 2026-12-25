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
} from "@repo/hooks";
import { settingMark } from "@repo/hooks/settings-search";
import { CONTROL_WORDS, ERROR_CARD_WORDS } from "@repo/validation";
import { BrandMark } from "../ui/brand-marks";
import { Button } from "../ui/button";
import { CopyWordsButton } from "../ui/copy-button";
import { Dialog } from "../ui/dialog";
import { IconButton } from "../ui/icon-button";
import { MoreMenu, type MenuEntry } from "../ui/menu";
import { Group, Row } from "../ui/row";
import { SectionHeader } from "../ui/section-header";
import { Skeleton, SkeletonRow } from "../ui/states";
import { StatusSymbol } from "../ui/status-symbol";
import { S } from "../ui/symbol";
import {
  useCalendarLinkRow,
  useDiscordRow,
  useGoogleCalendarRow,
} from "./linked-apps-actions";
import { RowValue } from "./notifications-page";

/**
 * Settings › Linked apps in the new Frapp (3F3, #7445; R15Settings): the
 * outside accounts tied to Frapp in this chapter, one group named for it,
 * each row with its state drawn: a green check and the account, a grey
 * circle and Connect, or a red mark, "Sign-in ended" and Reconnect (Coda's
 * way with an ended sign-in). A rare act (Disconnect, a new calendar link)
 * sits behind the row's ⋯, never as a red button on its face (Wrangle's,
 * not taken).
 *
 * Google's and Discord's sign-ins come back here and finish on arrival
 * (`linked-apps-actions.ts`), so the member sees the row they pressed turn
 * green. The phone's page is `apps/mobile/frapp/settings/linked-apps-screen.tsx`.
 */
export function LinkedAppsPage() {
  const chapter = useCurrentChapter().data as
    { name?: string | null } | undefined;
  const google = useGoogleCalendarRow();
  const calendar = useCalendarLinkRow();
  const discord = useDiscordRow();
  // `isLoading`, not `isPending`: a read held off (no chapter yet) is
  // pending for good, and would hold the page in its skeleton.
  const loading = google.status.isLoading || discord.link.isLoading;
  return (
    <div className="fr:flex fr:flex-col fr:gap-1">
      {chapter?.name ? <SectionHeader title={chapter.name} /> : null}
      {loading ? (
        <Skeleton label={LINKED_APPS_WORDS.googleCalendar}>
          <Group>
            <SkeletonRow lead="none" size="compact" />
            <SkeletonRow lead="none" size="compact" />
            <SkeletonRow lead="none" size="compact" />
          </Group>
        </Skeleton>
      ) : (
        <Group {...settingMark("linked-apps")}>
          <GoogleCalendarRow google={google} />
          <CalendarAppsRow calendar={calendar} />
          <DiscordRow discord={discord} />
        </Group>
      )}
    </div>
  );
}

/**
 * One linked app: its mark, its name, then at the trailing edge the account
 * or what to do, its state as a symbol (its word on hover), and its acts.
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
    <Row
      size="compact"
      setting={settingId}
      lead={lead}
      title={name}
      trailingFolds
      trailing={
        <>
          <RowValue>{state.detail}</RowValue>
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
  );
}

const LEAD_CLASS = "fr:size-icon fr:shrink-0 fr:text-text";

/** A row whose read failed: what failed, and a way to read it again. */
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
    <Row
      size="compact"
      lead={lead}
      title={name}
      trailingFolds
      trailing={
        <>
          <RowValue>{line}</RowValue>
          <IconButton
            label={ERROR_CARD_WORDS.retry}
            size="small"
            onClick={onRetry}
          >
            <S.retry aria-hidden="true" />
          </IconButton>
        </>
      }
    />
  );
}

function GoogleCalendarRow({
  google,
}: {
  google: ReturnType<typeof useGoogleCalendarRow>;
}) {
  const [asking, setAsking] = useState(false);
  const lead = <S.calendar aria-hidden="true" className={LEAD_CLASS} />;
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
      icon: <S.opens aria-hidden="true" />,
      onSelect: () => window.open(GOOGLE_CALENDAR_WEB, "_blank", "noopener"),
    },
    {
      label: LINKED_APPS_WORDS.disconnect,
      icon: <S.disconnect aria-hidden="true" />,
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
            size="small"
            pending={google.connecting}
            onClick={() => void google.connect()}
          >
            {state.tone === "expired"
              ? LINKED_APPS_WORDS.reconnect
              : LINKED_APPS_WORDS.connect}
          </Button>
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
            <Button size="small" onClick={() => setAsking(false)}>
              {CONTROL_WORDS.cancel}
            </Button>
            <Button
              size="small"
              variant="danger"
              onClick={() => {
                setAsking(false);
                void google.disconnect();
              }}
            >
              {LINKED_APPS_WORDS.disconnect}
            </Button>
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
      icon: <S.calendar aria-hidden="true" />,
      disabled: !apps,
      // `webcal:` hands the link to the system's calendar app.
      onSelect: () => {
        if (apps) window.location.assign(apps.apple);
      },
    },
    {
      label: LINKED_APPS_WORDS.addOutlook,
      icon: <S.opens aria-hidden="true" />,
      disabled: !apps,
      onSelect: () => openApp(apps?.outlook),
    },
    {
      label: LINKED_APPS_WORDS.addOutlookWork,
      icon: <S.opens aria-hidden="true" />,
      disabled: !apps,
      onSelect: () => openApp(apps?.outlookWork),
    },
    "separator",
    {
      label: LINKED_APPS_WORDS.newLink,
      icon: <S.retry aria-hidden="true" />,
      danger: true,
      disabled: !link.data || calendar.resetting,
      onSelect: () => setAsking(true),
    },
  ];
  return (
    <>
      <LinkedRow
        lead={<S.link aria-hidden="true" className={LEAD_CLASS} />}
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
            <Button size="small" onClick={() => setAsking(false)}>
              {CONTROL_WORDS.cancel}
            </Button>
            <Button
              size="small"
              variant="danger"
              onClick={() => {
                setAsking(false);
                void calendar.reset();
              }}
            >
              {CALENDAR_LINK_COPY.resetConfirm}
            </Button>
          </>
        }
      />
    </>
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
            size="small"
            label={`${LINKED_APPS_WORDS.unlink}: ${name}`}
            word={LINKED_APPS_WORDS.unlink}
            disabled={discord.busy}
            onClick={() => setAsking(true)}
          >
            <S.unlink aria-hidden="true" />
          </IconButton>
        ) : (
          <Button
            size="small"
            pending={discord.busy}
            onClick={() => void discord.start()}
          >
            {LINKED_APPS_WORDS.connect}
          </Button>
        )}
      </LinkedRow>
      <Dialog
        open={asking}
        onOpenChange={setAsking}
        title={DISCORD_UNLINK_COPY.title}
        line={DISCORD_UNLINK_COPY.line}
        actions={
          <>
            <Button size="small" onClick={() => setAsking(false)}>
              {CONTROL_WORDS.cancel}
            </Button>
            <Button
              size="small"
              variant="danger"
              onClick={() => {
                setAsking(false);
                void discord.unlink();
              }}
            >
              {DISCORD_UNLINK_COPY.confirm}
            </Button>
          </>
        }
      />
    </>
  );
}
