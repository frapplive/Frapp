"use client";

import * as RadixDialog from "@radix-ui/react-dialog";
import { Command } from "cmdk";
import { useMemo, useState } from "react";
import { timing } from "@repo/theme/tokens";
import {
  JUMP_RECENT_LIMIT,
  JUMP_UNREAD_LIMIT,
  SEARCH_MIN_QUERY_LENGTH,
  buildFindResults,
  jumpModeOf,
  parseRecentChannels,
  rankChannelMatches,
  recentChannelsStorageKey,
  searchSettings,
  settingEntryById,
  settingNewWebPath,
  useActiveChapterId,
  useChannelJump,
  useCurrentChapter,
  useCurrentUser,
  useDebouncedValue,
  useMyPermissions,
  RESOURCES_WORDS,
  useFindDocuments,
  useSearch,
  useSettingsPages,
  withHomeHints,
  type FindFilter,
  type FindGroup,
  type FindResult,
} from "@repo/hooks";
import {
  SEARCH_WORDS,
  askAboutLabel,
  can,
  documentWebHref,
  eventWebHref,
  hasShellPlace,
  isTenantKind,
  lookedInLine,
  newCountLabel,
  nothingForLine,
  searchPlaceholder,
} from "@repo/validation";
import { Chip } from "../ui/chip";
import { cn } from "../ui/cn";
import { EmojiText } from "../ui/emoji";
import { useLayerHost } from "../ui/layer-host";
import { OPTION_ROW_CLASS } from "../ui/picker";
import { FLOAT_ENTER_CLASS } from "../ui/popover";
import { pressAttributes } from "../ui/press-name";
import { ErrorCard } from "../ui/states";
import { useAskHost } from "../ask/ask-host";
import { WithMark } from "../ask/wordmark";
import { S, type SymbolIcon } from "../ui/symbol";
import { PLACE_PATHS, memberAddress } from "./pages";
import { useShellPanel } from "./shell-panel";

/** The kinds search finds, in the order its chips and its results show. */
const KINDS: readonly { group: FindGroup; label: string; icon: SymbolIcon }[] =
  [
    { group: "Channels", label: SEARCH_WORDS.channels, icon: S.channel },
    {
      group: "Settings",
      label: SEARCH_WORDS.settings,
      icon: S.settings,
    },
    { group: "Messages", label: SEARCH_WORDS.messages, icon: S.chat },
    { group: "Members", label: SEARCH_WORDS.people, icon: S.profile },
    { group: "Events", label: SEARCH_WORDS.events, icon: S.calendar },
    { group: "Documents", label: SEARCH_WORDS.documents, icon: S.document },
  ];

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
  icon: Icon,
  label,
  hint,
  trailing,
  onSelect,
}: {
  value: string;
  icon: SymbolIcon;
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
        <Icon />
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
 * What it finds and how it ranks them is `@repo/hooks` (`useChannelJump`,
 * `useSearch`, `buildFindResults`), the same as the current app's Find. A
 * result opens the message, channel, member, event, setting or file itself
 * (falling back to its page when an id is absent).
 *
 * A miss repeats the word and says what was looked through, with no
 * advice. Someone who may use Frapp Intelligence is offered the question
 * as the last row, so a search always leads somewhere.
 *
 * Documents (3C4, #7296) are matched here, over the library Resources
 * reads (`searchResources`), not by the search endpoint, which doesn't
 * return files: the library is read once Find has three letters to look
 * for, and a result opens the file in Resources' viewer (3C7, #7299). Named in the PR as not
 * built: counts on the chips.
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
  const [typed, setTyped] = useState("");
  const [filter, setFilter] = useState<FindFilter>("All");
  const chapterId = useActiveChapterId();
  const chapter = useCurrentChapter().data as
    | {
        name?: string;
        enabled_modules?: Record<string, boolean>;
        kind?: unknown;
      }
    | undefined;
  const userId = (useCurrentUser().data as { id?: string } | undefined)?.id;
  const permissions = useMyPermissions().data?.permissions as
    string[] | undefined;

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
  const jump = useChannelJump(recentIds);

  const { mode, letters } = jumpModeOf(typed, SEARCH_MIN_QUERY_LENGTH);
  const query = useDebouncedValue(letters, timing.searchDebounce);
  const access = {
    permissions,
    enabledModules: chapter?.enabled_modules,
    kind: isTenantKind(chapter?.kind) ? chapter.kind : undefined,
  };
  const council = access.kind === "council";
  // The search endpoint is a chapter route that reads the roster: without
  // the grant, or in a council's space, only channels are found.
  const searches = !council && can("members:view", permissions);
  const running =
    searches && mode === null && query.length >= SEARCH_MIN_QUERY_LENGTH;
  const search = useSearch(running ? query : "");

  const hiddenGroups = useMemo(() => {
    const hidden = new Set<FindGroup>(["Backwork"]);
    // Find's settings search reads every Chapter setting, most of which a
    // council's routes refuse; its own are found in the Settings window's
    // search (#5933, #7695).
    if (council) hidden.add("Settings");
    if (!searches) {
      hidden.add("Members");
      hidden.add("Messages");
      hidden.add("Events");
    } else if (!hasShellPlace("calendar", access)) {
      hidden.add("Events");
    }
    if (!hasShellPlace("resources", access)) hidden.add("Documents");
    return hidden;
    // `access` is rebuilt each render from these three.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searches, permissions, chapter?.enabled_modules, chapter?.kind]);
  const kinds = KINDS.filter((kind) => !hiddenGroups.has(kind.group));

  // The library is read only once there is something to look for in it.
  const looksInFiles =
    !hiddenGroups.has("Documents") &&
    mode === null &&
    query.length >= SEARCH_MIN_QUERY_LENGTH;
  const files = useFindDocuments(query, looksInFiles);
  const documents = files.documents;
  // Settings are found here with no wait for the server, by the window's
  // own index and rule (3F, #6456), named by where they live in it.
  const settingsContext = useSettingsPages("web").context;
  const settings = useMemo(
    () =>
      mode === null && !hiddenGroups.has("Settings")
        ? withHomeHints(searchSettings(letters, settingsContext))
        : [],
    [mode, letters, settingsContext, hiddenGroups],
  );

  const results = useMemo<FindResult[]>(
    () =>
      mode === null
        ? buildFindResults({
            query: letters,
            filter,
            channels: jump.channels,
            payload: running ? search.data?.payload : undefined,
            settings,
            hiddenGroups,
            documents,
          })
        : [],
    [
      mode,
      letters,
      filter,
      jump.channels,
      running,
      search.data,
      settings,
      hiddenGroups,
      documents,
    ],
  );
  const lettersMatches = useMemo(
    () =>
      mode === "letters"
        ? rankChannelMatches(jump.findChannels, letters, JUMP_UNREAD_LIMIT)
        : [],
    [mode, letters, jump.findChannels],
  );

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
  const mayAsk = useAskHost()?.access === "yes" && !council;
  // The typed words have reached the search but the debounce hasn't let
  // them go yet: still on the way, never a miss.
  const settling = searches && mode === null && query !== letters;
  const waiting =
    (settling || (running && search.isFetching) || files.loading) &&
    results.length === 0;
  const missed =
    mode !== "lists" &&
    !waiting &&
    results.length === 0 &&
    lettersMatches.length === 0 &&
    !(running && search.isError) &&
    !files.failed;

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
              <S.search
                aria-hidden="true"
                className="fr:size-icon fr:shrink-0 fr:text-text-muted"
              />
              <Command.Input
                autoFocus
                value={typed}
                onValueChange={setTyped}
                placeholder={searchPlaceholder(chapter?.name)}
                className="fr:h-full fr:min-w-0 fr:flex-1 fr:border-0 fr:bg-transparent fr:p-0 fr:font-sans fr:text-title fr:font-regular fr:text-text fr:outline-none fr:placeholder:text-text-faint"
              />
              <kbd className="fr:rounded-mark fr:border fr:border-line-strong fr:px-1.5 fr:font-sans fr:text-caption fr:text-text-muted">
                esc
              </kbd>
            </div>
            {kinds.length > 1 ? (
              <div className="fr:flex fr:flex-wrap fr:gap-2 fr:pointer-coarse:gap-y-4.5 fr:px-4 fr:pt-3">
                <Chip
                  pressed={filter === "All"}
                  onPress={() => setFilter("All")}
                >
                  {SEARCH_WORDS.all}
                </Chip>
                {kinds.map((kind) => (
                  <Chip
                    key={kind.group}
                    pressed={filter === kind.group}
                    onPress={() =>
                      setFilter(filter === kind.group ? "All" : kind.group)
                    }
                  >
                    {kind.label}
                  </Chip>
                ))}
              </div>
            ) : null}
            <Command.List className="fr:max-h-search-list fr:overflow-y-auto fr:p-1.5 fr:outline-none">
              {mode === "lists" ? (
                <>
                  {jump.recent.length > 0 ? (
                    <Command.Group
                      heading={
                        <span className={HEADING_CLASS}>
                          {SEARCH_WORDS.recent}
                        </span>
                      }
                    >
                      {jump.recent
                        .slice(0, JUMP_RECENT_LIMIT)
                        .map((channel) => (
                          <ResultRow
                            key={channel.id}
                            value={`recent-${channel.id}`}
                            icon={S.channel}
                            label={channel.name ?? ""}
                            hint={jump.categoryOf(channel)}
                            onSelect={() => openChannel(channel.id)}
                          />
                        ))}
                    </Command.Group>
                  ) : null}
                  {jump.unread.length > 0 ? (
                    <Command.Group
                      heading={
                        <span className={HEADING_CLASS}>
                          {SEARCH_WORDS.unread}
                        </span>
                      }
                    >
                      {jump.unread
                        .slice(0, JUMP_UNREAD_LIMIT)
                        .map((channel) => {
                          const counts = jump.countsFor(channel.id);
                          const count = counts
                            ? counts.mentionCount || counts.unreadCount
                            : 0;
                          return (
                            <ResultRow
                              key={channel.id}
                              value={`unread-${channel.id}`}
                              icon={S.channel}
                              label={channel.name ?? ""}
                              trailing={
                                count > 0 ? newCountLabel(count) : undefined
                              }
                              onSelect={() => openChannel(channel.id)}
                            />
                          );
                        })}
                    </Command.Group>
                  ) : null}
                </>
              ) : null}
              {lettersMatches.map((channel) => (
                <ResultRow
                  key={channel.id}
                  value={`letters-${channel.id}`}
                  icon={S.channel}
                  label={channel.name ?? ""}
                  hint={channel.category}
                  onSelect={() => openChannel(channel.id)}
                />
              ))}
              {kinds.map((kind) => {
                const rows = results.filter(
                  (result) => result.group === kind.group,
                );
                return rows.length === 0 ? null : (
                  <Command.Group
                    key={kind.group}
                    heading={
                      <span className={HEADING_CLASS}>{kind.label}</span>
                    }
                  >
                    {rows.map((result) => (
                      <ResultRow
                        key={result.id}
                        value={result.id}
                        icon={kind.icon}
                        label={result.label}
                        hint={result.hint}
                        onSelect={() => openResult(result)}
                      />
                    ))}
                  </Command.Group>
                );
              })}
              {waiting ? (
                <p
                  role="status"
                  className="fr:m-0 fr:px-2.5 fr:py-6 fr:text-center fr:text-label fr:text-text-muted"
                >
                  {SEARCH_WORDS.searching}
                </p>
              ) : null}
              {running && search.isError && results.length === 0 ? (
                <ErrorCard
                  title={SEARCH_WORDS.failed}
                  error={search.error}
                  retrying={search.isFetching}
                  onRetry={() => void search.refetch()}
                  className="fr:m-2"
                />
              ) : null}
              {files.failed && results.length === 0 ? (
                <ErrorCard
                  title={RESOURCES_WORDS.cantLoad}
                  error={files.error}
                  retrying={files.retrying}
                  onRetry={files.retry}
                  className="fr:m-2"
                />
              ) : null}
              {missed ? (
                <div className="fr:grid fr:justify-items-center fr:gap-1 fr:px-4 fr:py-8 fr:text-center">
                  <p className="fr:m-0 fr:text-body fr:font-semibold">
                    {nothingForLine(letters)}
                  </p>
                  <p className="fr:m-0 fr:text-meta fr:text-text-muted">
                    {lookedInLine(
                      // Under three letters only channel names are looked
                      // through; the search itself waits for the third.
                      (mode === "letters"
                        ? kinds.filter((kind) => kind.group === "Channels")
                        : kinds
                      )
                        .filter(
                          (kind) => filter === "All" || kind.group === filter,
                        )
                        .map((kind) => kind.label),
                    )}
                  </p>
                </div>
              ) : null}
              {mayAsk && mode !== "lists" ? (
                <Command.Item
                  value="ask-frapp-intelligence"
                  {...pressAttributes("Ask about a search")}
                  onSelect={() => {
                    close();
                    // The words go with the row: a new thread beside the
                    // page, with them in its field and not sent (#7427).
                    panel?.startThread({ words: letters });
                  }}
                  className={cn(
                    OPTION_ROW_CLASS,
                    "fr:mt-1 fr:min-h-row-compact fr:border-t fr:border-line",
                  )}
                >
                  <span className="fr:min-w-0 fr:flex-1 fr:truncate fr:font-semibold">
                    <WithMark words={askAboutLabel(letters)} size="label" />
                  </span>
                  <S.open
                    aria-hidden="true"
                    className="fr:size-icon-small fr:shrink-0 fr:text-text-muted"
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
