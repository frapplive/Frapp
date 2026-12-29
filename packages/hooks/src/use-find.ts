"use client";

import { useMemo, useState } from "react";
import {
  SEARCH_WORDS,
  SIDE_PANE_WORDS,
  can,
  hasShellPlace,
  lookedInLine,
  type ShellAccess,
} from "@repo/validation";
import {
  JUMP_RECENT_LIMIT,
  JUMP_UNREAD_LIMIT,
  jumpModeOf,
  rankChannelMatches,
} from "./channel-jump";
import {
  buildFindResults,
  settingFound,
  settingsToFind,
  type FindFilter,
  type FindGroup,
  type FindResult,
} from "./find-results";
import { useFindDocuments } from "./resources-view";
import {
  settingsFoundHere,
  withHomeHints,
  type SettingsLink,
} from "./settings-pages";
import { useSearchHeld } from "./search-pace";
import { useChannelJump } from "./use-channel-jump";
import { useDebouncedValue } from "./use-debounced-value";
import {
  SEARCH_MIN_QUERY_LENGTH,
  useSearch,
  type SearchSource,
} from "./use-search";
import { useSettingsPages } from "./use-settings-pages";

/** The kinds search finds, in the order its chips and its results show. */
const FIND_KINDS = [
  { group: "Channels", label: SEARCH_WORDS.channels },
  { group: "Settings", label: SEARCH_WORDS.settings },
  { group: "Messages", label: SEARCH_WORDS.messages },
  { group: "Members", label: SEARCH_WORDS.people },
  { group: "Events", label: SEARCH_WORDS.events },
  { group: "Documents", label: SEARCH_WORDS.documents },
] as const satisfies readonly { group: FindGroup; label: string }[];

export type FindKind = (typeof FIND_KINDS)[number];

/** What each part of the search endpoint finds. */
const SOURCE_GROUPS: Record<SearchSource, FindGroup> = {
  messages: "Messages",
  members: "Members",
  events: "Events",
  backwork: "Backwork",
};

const NO_LINKS: readonly SettingsLink[] = [];

/** The kinds this member can't find here: no grant, module or route for it. */
function hiddenKinds(
  app: "web" | "phone",
  access: ShellAccess,
  searches: boolean,
): Set<FindGroup> {
  const hidden = new Set<FindGroup>(["Backwork"]);
  // A council's settings are found in web's Settings window (#7695). The
  // phone has no such window, so this is the one search over a member's own.
  if (access.kind === "council" && app === "web") hidden.add("Settings");
  if (!searches) {
    hidden.add("Members");
    hidden.add("Messages");
    hidden.add("Events");
  } else if (!hasShellPlace("calendar", access)) {
    hidden.add("Events");
  }
  if (!hasShellPlace("resources", access)) hidden.add("Documents");
  return hidden;
}

/**
 * Search's state on web (`find-dialog.tsx`) and the phone
 * (`find-results.tsx`): what is typed, what it finds, and whether it is
 * still looking, found nothing or failed (#6964). Before anything is typed
 * it is the channels opened last and the ones with something new; a letter
 * or two narrows the channels; from three the chapter is searched.
 *
 * Documents are matched here, over the library Resources reads, since the
 * search endpoint returns none; it is read once there are three letters to
 * look for.
 */
export function useFind({
  app,
  access,
  recentIds,
  debounceMs,
  typed: held,
  links = NO_LINKS,
}: {
  app: "web" | "phone";
  /** `shellLook`'s, from the open chapter and the member's permissions. */
  access: ShellAccess;
  /** The channels opened last on this device, newest first. */
  recentIds: string[];
  /** `timing.searchDebounce`. */
  debounceMs: number;
  /** What is typed and how it changes, when whoever opened this holds it. */
  typed?: readonly [string, (typed: string) => void];
  /** The phone's own rows of settings (`SETTINGS_PHONE_LINKS`). */
  links?: readonly SettingsLink[];
}) {
  const own = useState("");
  const [typed, setTyped] = held ?? own;
  const [filter, setFilter] = useState<FindFilter>("All");
  const jump = useChannelJump(recentIds);

  const { mode, letters } = jumpModeOf(typed, SEARCH_MIN_QUERY_LENGTH);
  const query = useDebouncedValue(letters, debounceMs);
  const longEnough = mode === null && query.length >= SEARCH_MIN_QUERY_LENGTH;
  // The search endpoint is a chapter route that reads the roster: without
  // the grant, or in a council's space, only channels are found.
  const searches =
    access.kind !== "council" && can("members:view", access.permissions);
  const running = searches && longEnough;
  const search = useSearch(running ? query : "");
  const searchHeld = useSearchHeld();
  /** The failure Try again was pressed on; asking again clears `search`'s. */
  const [retried, setRetried] = useState<{
    query: string;
    error: unknown;
  } | null>(null);

  const { permissions, enabledModules, kind } = access;
  const hidden = useMemo(
    () => hiddenKinds(app, { permissions, enabledModules, kind }, searches),
    [app, permissions, enabledModules, kind, searches],
  );
  const kinds = FIND_KINDS.filter(({ group }) => !hidden.has(group));

  const files = useFindDocuments(query, longEnough && !hidden.has("Documents"));
  const documents = files.documents;

  // Settings are found with no wait for the server, by the Settings pages'
  // own index and rule (3F, #6456), named by where they live there.
  const settingsContext = useSettingsPages(app).context;
  const settings = useMemo(() => {
    if (mode !== null || hidden.has("Settings")) return [];
    return app === "web"
      ? withHomeHints(settingsFoundHere(letters, settingsContext)).map(
          settingFound,
        )
      : settingsToFind(letters, settingsContext, links);
  }, [app, mode, letters, settingsContext, hidden, links]);

  const payload = running ? search.data?.payload : undefined;
  const results = useMemo<FindResult[]>(
    () =>
      mode === null
        ? buildFindResults({
            query: letters,
            filter,
            channels: jump.channels,
            payload,
            settings,
            hiddenGroups: hidden,
            documents,
          })
        : [],
    [
      mode,
      letters,
      filter,
      jump.channels,
      payload,
      settings,
      hidden,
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

  const none = results.length === 0;
  // The typed words have reached the search but the debounce hasn't let them
  // go yet: still on the way, never a miss.
  const settling = searches && mode === null && query !== letters;
  /** Whether this member is looking for this kind, with the chips as they are. */
  const looksFor = (group: FindGroup) =>
    !hidden.has(group) && (filter === "All" || filter === group);
  // The answer on hand is to the words as typed now, not to the last ones.
  const answered = running && !settling;
  const cutShort =
    answered &&
    (search.data?.timedOutSources ?? []).some((source) =>
      looksFor(SOURCE_GROUPS[source]),
    );
  const retrying =
    search.isFetching && !search.data && retried?.query === query;
  /** Any kind looked for is the server's to find; the rest are found here. */
  const asksServer = Object.values(SOURCE_GROUPS).some((group) =>
    looksFor(group),
  );
  const failed = answered && (search.isError || retrying) && asksServer;
  // The card for either stays while its Try again runs, dimmed in place.
  const waiting =
    none &&
    !cutShort &&
    !failed &&
    (settling ||
      (running && search.isFetching && asksServer) ||
      (files.loading && looksFor("Documents")));
  // Said over what was found too: more is still to come, and not in a moment.
  const tooMany =
    searchHeld &&
    asksServer &&
    !failed &&
    (settling || (running && search.isFetching && !search.data));
  const filesFailed = files.failed && looksFor("Documents");

  return {
    typed,
    setTyped,
    /** The words looked for: what was typed, less its spaces and `#`. */
    letters,
    /** Nothing typed yet: `recent` and `unread` show. */
    idle: mode === "lists",
    recent: mode === "lists" ? jump.recent.slice(0, JUMP_RECENT_LIMIT) : [],
    unread: mode === "lists" ? jump.unread.slice(0, JUMP_UNREAD_LIMIT) : [],
    categoryOf: jump.categoryOf,
    /** What is new in a channel: its mentions, or else its messages. */
    newIn: (channelId: string): number => {
      const counts = jump.countsFor(channelId);
      return counts ? counts.mentionCount || counts.unreadCount : 0;
    },
    /** The channels one or two letters narrow to. */
    lettersMatches,
    filter,
    showAll: () => setFilter("All"),
    /** Narrows to one kind; again on the same one shows them all. */
    toggle: (group: FindGroup) => setFilter(filter === group ? "All" : group),
    /** Each kind this member can find, with what was found of it. */
    kinds: kinds.map((found) => ({
      ...found,
      rows: results.filter((result) => result.group === found.group),
    })),
    /** What it says while it looks; null once it has, or it found something. */
    waiting: tooMany
      ? SEARCH_WORDS.tooMany
      : waiting
        ? SEARCH_WORDS.searching
        : null,
    /** There are rows under that line, so it stands over them as a note. */
    overRows: !none,
    /**
     * The search failed, or stopped before it had looked everywhere, whatever
     * was found meanwhile: a miss would say nobody is there when nobody
     * finished looking (#8591). `error` is the failure, and `line` the words
     * for one that ran out of time. Null while neither is so.
     */
    failure:
      failed || cutShort
        ? {
            error: failed ? (search.error ?? retried?.error) : undefined,
            line: failed
              ? undefined
              : none
                ? SIDE_PANE_WORDS.searchTimedOut
                : SEARCH_WORDS.someMissing,
            retrying: search.isFetching,
            retry: () => {
              setRetried({ query, error: search.error });
              void search.refetch();
            },
          }
        : null,
    /** The same for the library's files. */
    filesFailure: filesFailed
      ? { error: files.error, retrying: files.retrying, retry: files.retry }
      : null,
    /**
     * Nothing found: the line saying where it looked, empty when the chosen
     * kind isn't looked through yet. Null when there is something to show.
     */
    lookedIn:
      mode !== "lists" &&
      none &&
      lettersMatches.length === 0 &&
      !waiting &&
      !failed &&
      !cutShort &&
      !filesFailed
        ? lookedInLine(
            // Under three letters only channel names are looked through; the
            // search itself waits for the third.
            kinds
              .filter(({ group }) => mode === null || group === "Channels")
              .filter(({ group }) => filter === "All" || group === filter)
              .map(({ label }) => label),
          )
        : null,
  };
}
