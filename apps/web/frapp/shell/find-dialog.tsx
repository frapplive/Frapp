"use client";

import * as RadixDialog from "@radix-ui/react-dialog";
import { Command } from "cmdk";
import { useMemo } from "react";
import { timing } from "@repo/theme/tokens";
import {
  RESOURCES_WORDS,
  parseRecentChannels,
  recentChannelsStorageKey,
  settingEntryById,
  settingNewWebPath,
  useActiveChapterId,
  useCurrentChapter,
  useCurrentUser,
  useFind,
  type FindKind,
  type FindResult,
} from "@repo/hooks";
import {
  SEARCH_WORDS,
  askAboutLabel,
  documentWebHref,
  eventWebHref,
  newCountLabel,
  nothingMatchesLine,
  searchPlaceholder,
} from "@repo/validation";
import { Chip } from "@repo/ui/web/chip";
import { cn } from "../ui/cn";
import { EmojiText } from "@repo/ui/web/emoji";
import { useLayerHost } from "@repo/ui/web/layer";
import { OPTION_ROW_CLASS } from "../ui/picker";
import { FLOAT_ENTER_CLASS } from "@repo/ui/web/float";
import { pressAttributes } from "@repo/ui/web/press-name";
import { ErrorCard } from "@repo/ui/web/error-card";
import { useAskHost } from "../ask/ask-host";
import { WithMark } from "../ask/wordmark";
import { Symbol, type SymbolName } from "@repo/ui/web/symbol";
import { PLACE_PATHS, memberAddress } from "./pages";
import { useShellPanel } from "./shell-panel";
import { useShellAccess } from "./use-shell-access";

/** Each kind's icon, on its rows. */
const KIND_ICONS: Record<FindKind["group"], SymbolName> = {
  Channels: "channel",
  Settings: "settings",
  Messages: "chat",
  Members: "profile",
  Events: "calendar",
  Documents: "document",
};

/**
 * The dialog's surface: a solid floating layer, above the scrim, near the
 * top of the window so the results grow down without the field moving.
 */
const FIND_SURFACE_CLASS =
  "fr:fixed fr:top-16 fr:left-1/2 fr:z-dialog fr:w-search fr:max-w-full fr:-translate-x-1/2 fr:overflow-hidden fr:rounded-pane fr:border fr:border-lift-on-dim-edge fr:bg-lift-on-dim fr:font-sans fr:text-label fr:text-text fr:shadow-lift-on-dim fr:outline-none";

const HEADING_CLASS =
  "fr:px-2.5 fr:pt-3 fr:pb-1 fr:text-meta fr:font-semibold fr:text-text-muted";

const LEAD_TILE_CLASS =
  "fr:grid fr:size-control-small fr:shrink-0 fr:place-items-center fr:rounded-tile fr:bg-fill-active fr:text-text-muted fr:[&>svg]:size-icon-small";

function ResultRow({
  value,
  icon,
  label,
  hint,
  trailing,
  onSelect,
}: {
  value: string;
  icon: SymbolName;
  label: string;
  hint?: string;
  trailing?: string;
  onSelect: () => void;
}) {
  return (
    <Command.Item
      value={value}
      onSelect={onSelect}
      className={cn(OPTION_ROW_CLASS, "fr:min-h-row-compact")}
    >
      <span aria-hidden="true" className={LEAD_TILE_CLASS}>
        <Symbol name={icon} />
      </span>
      <span className="fr:min-w-0 fr:flex-1">
        <span className="fr:block fr:truncate fr:font-semibold">
          <EmojiText text={label} />
        </span>
        {hint ? (
          <span className="fr:block fr:truncate fr:text-meta fr:font-regular fr:text-text-muted">
            <EmojiText text={hint} />
          </span>
        ) : null}
      </span>
      {trailing ? (
        <span className="fr:shrink-0 fr:text-meta fr:font-regular fr:text-text-muted">
          {trailing}
        </span>
      ) : null}
    </Command.Item>
  );
}

/**
 * Search (R10Find, R10FindTyped; R15Shell for nothing found): a dialog in
 * the middle of the window, opened from the sidebar's Search or with
 * Control or Command and K. It is never empty: before anything is typed it
 * lists the channels with something new and the ones opened last. A letter
 * or two narrows the channels; from three letters the chapter is searched,
 * and the chips narrow the results to one kind. The shell mounts it only
 * while it is open, so each opening starts clean.
 *
 * What it finds, and when it is looking, empty or failed, is `useFind`, the
 * same as the phone's Search. A result opens the message, channel, member,
 * event, setting or file itself (falling back to its page when an id is
 * absent).
 *
 * A miss repeats the word and says what was looked through, with no
 * advice. Someone who may use Frapp Intelligence is offered the question
 * as the last row, so a search always leads somewhere.
 */
export function FindDialog({
  open,
  onOpenChange,
  onNavigate,
  onOpenChannel,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onNavigate: (path: string) => void;
  onOpenChannel: (channelId: string, messageId?: string) => void;
}) {
  const host = useLayerHost();
  const chapterId = useActiveChapterId();
  const chapter = useCurrentChapter().data as { name?: string } | undefined;
  const { access } = useShellAccess();
  const userId = (useCurrentUser().data as { id?: string } | undefined)?.id;
  const recentIds = useMemo(() => {
    if (!open || !userId || !chapterId) return [];
    try {
      return parseRecentChannels(
        window.localStorage.getItem(
          recentChannelsStorageKey(userId, chapterId),
        ),
      );
    } catch {
      return [];
    }
  }, [open, userId, chapterId]);
  const find = useFind({
    app: "web",
    access,
    recentIds,
    debounceMs: timing.searchDebounce,
  });

  const close = () => onOpenChange(false);
  const openChannel = (channelId: string | null, messageId?: string | null) => {
    close();
    if (!channelId) return;
    if (messageId) onOpenChannel(channelId, messageId);
    else onOpenChannel(channelId);
  };
  const openResult = (result: FindResult) => {
    const target = result.target;
    if (target.type === "channel") {
      openChannel(target.channelId);
      return;
    }
    if (target.type === "message") {
      openChannel(target.channelId, target.messageId);
      return;
    }
    close();
    if (target.type === "setting") {
      // Its page in Settings once built, else today's page lit at it (#6456).
      const entry = settingEntryById(target.settingId);
      const path = entry ? settingNewWebPath(entry) : null;
      if (path) onNavigate(path);
    } else if (target.type === "member") {
      // The member's page, beside the Directory (3D3, #7435).
      onNavigate(
        target.userId ? memberAddress(target.userId) : PLACE_PATHS.directory,
      );
    } else if (target.type === "event") {
      onNavigate(
        target.eventId ? eventWebHref(target.eventId) : PLACE_PATHS.calendar,
      );
    } else if (target.type === "document") {
      onNavigate(documentWebHref(target.documentId));
    }
  };

  // Frapp Intelligence's own gate (#7427): the server has AI, the chapter has
  // it on, the role may use it, and this is no role preview.
  const panel = useShellPanel();
  const mayAsk = useAskHost()?.access === "yes" && access.kind !== "council";

  return (
    <RadixDialog.Root open={open} onOpenChange={onOpenChange}>
      <RadixDialog.Portal container={host}>
        <RadixDialog.Overlay className="fr:fixed fr:inset-0 fr:z-scrim fr:bg-scrim fr:backdrop-blur-scrim" />
        <RadixDialog.Content
          aria-describedby={undefined}
          className={cn(FIND_SURFACE_CLASS, FLOAT_ENTER_CLASS)}
        >
          <RadixDialog.Title className="fr:sr-only">
            {searchPlaceholder(chapter?.name)}
          </RadixDialog.Title>
          <Command shouldFilter={false} loop label={SEARCH_WORDS.all}>
            <div className="fr:flex fr:h-row fr:items-center fr:gap-3 fr:border-b fr:border-line fr:px-5">
              <Symbol
                name="search"
                size="regular"
                className="fr:text-text-muted"
              />
              <Command.Input
                autoFocus
                value={find.typed}
                onValueChange={find.setTyped}
                placeholder={searchPlaceholder(chapter?.name)}
                className="fr:h-full fr:min-w-0 fr:flex-1 fr:border-0 fr:bg-transparent fr:p-0 fr:font-sans fr:text-title fr:font-regular fr:text-text fr:outline-none fr:placeholder:text-text-faint"
              />
              <kbd className="fr:rounded-mark fr:border fr:border-line-strong fr:px-1.5 fr:font-sans fr:text-caption fr:text-text-muted">
                esc
              </kbd>
            </div>
            {find.kinds.length > 1 ? (
              <div className="fr:flex fr:flex-wrap fr:gap-2 fr:pointer-coarse:gap-y-4.5 fr:px-4 fr:pt-3">
                <Chip
                  label={SEARCH_WORDS.all}
                  pressed={find.filter === "All"}
                  onPress={find.showAll}
                />
                {find.kinds.map((kind) => (
                  <Chip
                    label={kind.label}
                    key={kind.group}
                    pressed={find.filter === kind.group}
                    onPress={() => find.toggle(kind.group)}
                  />
                ))}
              </div>
            ) : null}
            <Command.List className="fr:max-h-search-list fr:overflow-y-auto fr:p-1.5 fr:outline-none">
              {find.recent.length > 0 ? (
                <Command.Group
                  heading={
                    <span className={HEADING_CLASS}>{SEARCH_WORDS.recent}</span>
                  }
                >
                  {find.recent.map((channel) => (
                    <ResultRow
                      key={channel.id}
                      value={`recent-${channel.id}`}
                      icon={"channel"}
                      label={channel.name ?? ""}
                      hint={find.categoryOf(channel)}
                      onSelect={() => openChannel(channel.id)}
                    />
                  ))}
                </Command.Group>
              ) : null}
              {find.unread.length > 0 ? (
                <Command.Group
                  heading={
                    <span className={HEADING_CLASS}>{SEARCH_WORDS.unread}</span>
                  }
                >
                  {find.unread.map((channel) => {
                    const count = find.newIn(channel.id);
                    return (
                      <ResultRow
                        key={channel.id}
                        value={`unread-${channel.id}`}
                        icon={"channel"}
                        label={channel.name ?? ""}
                        trailing={count > 0 ? newCountLabel(count) : undefined}
                        onSelect={() => openChannel(channel.id)}
                      />
                    );
                  })}
                </Command.Group>
              ) : null}
              {/* Over what was found, so a long list can't hide it. */}
              {find.failure ? (
                <div className="fr:m-2">
                  <ErrorCard
                    title={SEARCH_WORDS.failed}
                    error={find.failure.error}
                    body={find.failure.line}
                    retrying={find.failure.retrying}
                    onRetry={find.failure.retry}
                  />
                </div>
              ) : null}
              {find.filesFailure ? (
                <div className="fr:m-2">
                  <ErrorCard
                    title={RESOURCES_WORDS.cantLoad}
                    error={find.filesFailure.error}
                    retrying={find.filesFailure.retrying}
                    onRetry={find.filesFailure.retry}
                  />
                </div>
              ) : null}
              {find.lettersMatches.map((channel) => (
                <ResultRow
                  key={channel.id}
                  value={`letters-${channel.id}`}
                  icon={"channel"}
                  label={channel.name ?? ""}
                  hint={channel.category}
                  onSelect={() => openChannel(channel.id)}
                />
              ))}
              {find.kinds.map((kind) =>
                kind.rows.length === 0 ? null : (
                  <Command.Group
                    key={kind.group}
                    heading={
                      <span className={HEADING_CLASS}>{kind.label}</span>
                    }
                  >
                    {kind.rows.map((result) => (
                      <ResultRow
                        key={result.id}
                        value={result.id}
                        icon={KIND_ICONS[kind.group]}
                        label={result.label}
                        hint={result.hint}
                        onSelect={() => openResult(result)}
                      />
                    ))}
                  </Command.Group>
                ),
              )}
              {find.waiting ? (
                <p
                  role="status"
                  className="fr:m-0 fr:px-2.5 fr:py-6 fr:text-center fr:text-label fr:text-text-muted"
                >
                  {SEARCH_WORDS.searching}
                </p>
              ) : null}
              {find.lookedIn !== null ? (
                <div className="fr:grid fr:justify-items-center fr:gap-1 fr:px-4 fr:py-8 fr:text-center">
                  <p className="fr:m-0 fr:text-body fr:font-semibold">
                    {nothingMatchesLine(find.letters)}
                  </p>
                  <p className="fr:m-0 fr:text-meta fr:text-text-muted">
                    {find.lookedIn}
                  </p>
                </div>
              ) : null}
              {mayAsk && !find.idle ? (
                <Command.Item
                  value="ask-frapp-intelligence"
                  {...pressAttributes("Ask about a search")}
                  onSelect={() => {
                    close();
                    // The words go with the row: a new thread beside the
                    // page, with them in its field and not sent (#7427).
                    panel?.startThread({ words: find.letters });
                  }}
                  className={cn(
                    OPTION_ROW_CLASS,
                    "fr:mt-1 fr:min-h-row-compact fr:border-t fr:border-line",
                  )}
                >
                  <span className="fr:min-w-0 fr:flex-1 fr:truncate fr:font-semibold">
                    <WithMark
                      words={askAboutLabel(find.letters)}
                      size="label"
                    />
                  </span>
                  <Symbol
                    name="open"
                    size="small"
                    className="fr:text-text-muted"
                  />
                </Command.Item>
              ) : null}
            </Command.List>
          </Command>
        </RadixDialog.Content>
      </RadixDialog.Portal>
    </RadixDialog.Root>
  );
}
