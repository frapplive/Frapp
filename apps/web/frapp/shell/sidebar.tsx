"use client";

import Link from "next/link";
import type { ComponentProps, ReactNode } from "react";
import { useNowOrNext } from "@repo/hooks/now-or-next";
import { useChatTabCounts, useDueTaskCount } from "@repo/hooks/tab-counts";
import {
  CHANNEL_LIST_WORDS,
  CHANNELS_HOME_WORDS,
  channelsHomeReads,
  COUNCIL_CHAPTERS_COPY,
  SHELL_PLACE_NAMES,
  SHELL_WORDS,
  TAB_COUNT_WORDS,
  hasCouncilChapters,
  type ShellPlace,
} from "@repo/validation";
import { Button } from "../ui/button";
import { cn } from "../ui/cn";
import { FOCUS_CLASS } from "../ui/focus";
import { Glass } from "../ui/glass";
import { HoverWord } from "../ui/hover-word";
import { IconButton } from "../ui/icon-button";
import { Menu } from "../ui/menu";
import { Popover } from "../ui/popover";
import { pressAttributes } from "../ui/press-name";
import { S, type SymbolIcon } from "../ui/symbol";
import { AccountMenu } from "./account-menu";
import { ChannelList } from "./channel-list";
import { ChapterButton } from "./chapter-button";
import { ConnectionMark } from "./connection-mark";
import { Count } from "./count";
import { OnDot } from "./home-sections";
import { RestartToUpdate } from "./restart-to-update";
import { useShellAccess } from "./use-shell-access";
import { PAGE_PATHS, PLACE_PATHS, type ShellRowId } from "./pages";
import { useGoToPlace, usePlaceLink } from "./place-address";

/** A place's symbol and address. Its name is `SHELL_PLACE_NAMES`. */
const PLACES: Record<
  Exclude<ShellPlace, "chapterSettings">,
  { href: string; icon: SymbolIcon; row: ShellRowId }
> = {
  messages: { href: PLACE_PATHS.messages, icon: S.messages, row: "messages" },
  calendar: { href: PLACE_PATHS.calendar, icon: S.calendar, row: "calendar" },
  resources: { href: PLACE_PATHS.resources, icon: S.folder, row: "resources" },
  directory: { href: PLACE_PATHS.directory, icon: S.people, row: "more" },
  recruitment: {
    href: PLACE_PATHS.recruitment,
    icon: S.recruitment,
    row: "more",
  },
  photos: { href: PLACE_PATHS.photos, icon: S.photos, row: "more" },
};

/**
 * The sidebar's own rows; More holds the rest (Paul, 2026-11-30, 1:54 PM),
 * with Photos last (Paul, 2026-12-11, the 3H sheet; #7694).
 */
const ROW_PLACES = ["messages", "calendar", "resources"] as const;

/** A row the sidebar draws: one of the places, or a council's Chapters. */
type NavRow = {
  key: string;
  href: string;
  icon: SymbolIcon;
  row: ShellRowId;
  name: string;
};

/**
 * A council's Chapters, its home (3H step 3, #7695): first after Messages,
 * as today's council sidebar has it (`hasCouncilChapters`; the phone's
 * council page leads with it, #8307).
 */
const CHAPTERS_ROW: NavRow = {
  key: "chapters",
  href: PAGE_PATHS.chapters,
  icon: S.council,
  row: "chapters",
  name: COUNCIL_CHAPTERS_COPY.title,
};
const MORE_PLACES = ["directory", "recruitment", "photos"] as const;

const NAV_ROW_BASE_CLASS =
  "fr:flex fr:h-nav-row fr:w-full fr:shrink-0 fr:cursor-pointer fr:items-center fr:gap-3 fr:rounded-control fr:border-0 fr:px-3 fr:text-left fr:text-body fr:font-semibold";

/**
 * A whole list per state: `cn` joins and never merges. The current place is
 * on a neutral lens with its symbol and word in the chapter's colour, as the
 * phone's tab bar marks its tab (Paul's pick, 2026-12-03, #6707). The lens is
 * the solid held grey, so the chapter's colour on it keeps AA over any wash
 * (the engine measures accent text on `--popover`, the held grey's twin),
 * and it never matches an open menu's `fill-active`.
 */
const NAV_ROW_CLASSES = {
  current: "fr:bg-held fr:text-accent-text",
  rest: "fr:bg-transparent fr:text-text-muted fr:hover:bg-fill-hover fr:hover:text-text fr:data-[state=open]:bg-fill-active",
} as const;

const RAIL_ROW_BASE_CLASS =
  "fr:relative fr:grid fr:size-control fr:shrink-0 fr:cursor-pointer fr:place-items-center fr:rounded-control fr:border-0";

/**
 * A row's link to its place, as the member left it (`usePlaceLink`). A
 * component of its own because each row reads its own place's address.
 */
function PlaceLink({
  href,
  current,
  ...props
}: Omit<ComponentProps<typeof Link>, "href" | "onClick"> & {
  href: string;
  /** The place is the one open: the row is lit, and leads to its top. */
  current: boolean;
}) {
  return (
    <Link
      {...props}
      {...usePlaceLink(href, current)}
      aria-current={current ? "page" : undefined}
    />
  );
}

/**
 * The new Frapp's sidebar (R10ChapterWeb, R10MenuB, R6Side, R15Shell):
 * glass, floating at the window's inset. From the top: the chapter's name
 * with the chapter's menu behind it, and the bell; New and Search; the
 * places (Messages, Calendar, Resources, and More holding the Directory
 * and Recruitment); the channel list; and you at the foot, with your menu.
 *
 * A place the member doesn't have is not drawn (`shellPlaces` in
 * `@repo/validation`, the rule the phone's chapter page reads too), and
 * More is not drawn when it would hold nothing. A row opens its place as it
 * was left, its folder, record or tab with it (#8644).
 *
 * In a window too narrow for it the sidebar folds to a rail of symbols
 * (`form="rail"`): the same controls in the same order, each named on
 * hover, and the channel list one press away under Messages.
 */
export function Sidebar({
  form,
  currentRow,
  newOpen,
  onNew,
  openChannelId,
  onOpenChannel,
  onNavigate,
  onSearch,
  bell,
}: {
  form: "full" | "rail";
  /** The row the open page lights. */
  currentRow: ShellRowId | null;
  /** New's own page, or Frapp Intelligence beside the page, is open: its button is held. */
  newOpen: boolean;
  /** New: Frapp Intelligence beside the page, or New's own page. */
  onNew: () => void;
  openChannelId: string | null;
  onOpenChannel: (channelId: string) => void;
  /** Opens a page by its address. */
  onNavigate: (path: string) => void;
  onSearch: () => void;
  /** The bell, with its panel. */
  bell: ReactNode;
}) {
  // Direct conversations with something new, and the member's own tasks
  // overdue or due today: the phone's Messages and Calendar tabs' counts
  // (#8300).
  const { access, places } = useShellAccess();
  const messagesCount = useChatTabCounts().conversations;
  const dueCount = useDueTaskCount({ enabled: places.has("calendar") });
  const rows: NavRow[] = ROW_PLACES.filter((place) => places.has(place)).map(
    (place) => ({
      key: place,
      ...PLACES[place],
      name: SHELL_PLACE_NAMES[place],
    }),
  );
  if (hasCouncilChapters(access)) {
    const after = rows.findIndex((entry) => entry.key === "messages") + 1;
    rows.splice(after, 0, CHAPTERS_ROW);
  }
  const more = MORE_PLACES.filter((place) => places.has(place));
  const rail = form === "rail";
  // The rail keeps the list behind its #, so that wears Now's green dot.
  const eventOn =
    useNowOrNext({ enabled: rail && channelsHomeReads(access).events })
      ?.kind === "now";
  const moreState = currentRow === "more" ? "current" : "rest";

  const goToPlace = useGoToPlace();
  const moreEntries = more.map((place) => {
    const Icon = PLACES[place].icon;
    return {
      label: SHELL_PLACE_NAMES[place],
      icon: <Icon aria-hidden="true" />,
      onSelect: () => onNavigate(goToPlace(PLACES[place].href)),
    };
  });

  return (
    <Glass
      as="nav"
      aria-label="Frapp"
      className={cn(
        "fr:flex fr:shrink-0 fr:flex-col fr:rounded-pane fr:p-2.5",
        rail ? "fr:w-sidebar-rail fr:items-center fr:gap-1" : "fr:w-sidebar",
      )}
    >
      {rail ? (
        <>
          <div className="fr:grid fr:size-control fr:place-items-center">
            <ChapterButton
              form="rail"
              onOpenSettings={() => onNavigate(PLACE_PATHS.chapterSettings)}
            />
          </div>
          <ConnectionMark />
          {bell}
          <IconButton
            label={SHELL_WORDS.new}
            aria-pressed={newOpen}
            onClick={onNew}
          >
            <S.plus aria-hidden="true" />
          </IconButton>
          <IconButton label={SHELL_WORDS.search} onClick={onSearch}>
            <S.search aria-hidden="true" />
          </IconButton>
          <span
            aria-hidden="true"
            className="fr:my-1.5 fr:h-px fr:w-6 fr:bg-line"
          />
        </>
      ) : (
        <>
          <div className="fr:flex fr:h-12 fr:shrink-0 fr:items-center fr:gap-2.5 fr:px-2">
            <ChapterButton
              form="full"
              onOpenSettings={() => onNavigate(PLACE_PATHS.chapterSettings)}
            />
            <span className="fr:flex-1" />
            <ConnectionMark />
            {bell}
          </div>
          <div className="fr:flex fr:shrink-0 fr:items-center fr:gap-2 fr:px-1 fr:pt-2 fr:pb-2.5">
            <Button
              variant={newOpen ? "quietOn" : "quiet"}
              className="fr:flex-1"
              onClick={onNew}
            >
              <S.plus aria-hidden="true" className="fr:size-icon-small" />
              {SHELL_WORDS.new}
            </Button>
            <IconButton
              label={SHELL_WORDS.search}
              onClick={onSearch}
              edge="outlined"
            >
              <S.search aria-hidden="true" />
            </IconButton>
          </div>
        </>
      )}

      {rows.map(({ key, href, icon: Icon, row, name }) => {
        const current = currentRow === row;
        const state = current ? "current" : "rest";
        const count =
          key === "messages"
            ? messagesCount
            : key === "calendar"
              ? dueCount
              : 0;
        const spoken =
          key === "messages"
            ? TAB_COUNT_WORDS.new(count)
            : TAB_COUNT_WORDS.due(count);
        return rail ? (
          <HoverWord key={key} word={name} side="right" verbatim>
            <PlaceLink
              href={href}
              current={current}
              aria-label={count > 0 ? `${name}, ${spoken}` : name}
              {...pressAttributes(`${key} row`)}
              className={cn(
                RAIL_ROW_BASE_CLASS,
                NAV_ROW_CLASSES[state],
                FOCUS_CLASS,
              )}
            >
              <Icon aria-hidden="true" className="fr:size-icon" />
              {count > 0 ? (
                <Count
                  count={count}
                  size="small"
                  className="fr:absolute fr:-top-1 fr:-right-1"
                />
              ) : null}
            </PlaceLink>
          </HoverWord>
        ) : (
          <PlaceLink
            key={key}
            href={href}
            current={current}
            {...pressAttributes(`${key} row`)}
            className={cn(
              NAV_ROW_BASE_CLASS,
              NAV_ROW_CLASSES[state],
              FOCUS_CLASS,
            )}
          >
            <Icon aria-hidden="true" className="fr:size-icon fr:shrink-0" />
            <span className="fr:min-w-0 fr:flex-1 fr:truncate">{name}</span>
            {count > 0 ? (
              <>
                <Count count={count} />
                <span className="fr:sr-only">{`, ${spoken}`}</span>
              </>
            ) : null}
          </PlaceLink>
        );
      })}

      {more.length > 0 ? (
        <Menu
          label={SHELL_WORDS.more}
          align="start"
          entries={moreEntries}
          trigger={
            rail ? (
              <button
                type="button"
                aria-label={SHELL_WORDS.more}
                className={cn(
                  RAIL_ROW_BASE_CLASS,
                  NAV_ROW_CLASSES[moreState],
                  FOCUS_CLASS,
                )}
              >
                <S.grid aria-hidden="true" className="fr:size-icon" />
              </button>
            ) : (
              <button
                type="button"
                className={cn(
                  NAV_ROW_BASE_CLASS,
                  NAV_ROW_CLASSES[moreState],
                  FOCUS_CLASS,
                )}
              >
                <S.grid
                  aria-hidden="true"
                  className="fr:size-icon fr:shrink-0"
                />
                <span className="fr:min-w-0 fr:flex-1 fr:truncate">
                  {SHELL_WORDS.more}
                </span>
                <S.expand
                  aria-hidden="true"
                  className="fr:size-icon-small fr:shrink-0"
                />
              </button>
            )
          }
        />
      ) : null}

      {rail ? (
        <>
          {/* The channel list, one press away (R15Shell, "Narrower still"):
              a list under its button, never a card over the page. */}
          <Popover
            side="right"
            align="start"
            width="content"
            padded={false}
            // While you were away starts with its close mark.
            focusPanel
            label={CHANNEL_LIST_WORDS.list}
            className="fr:flex fr:max-h-dvh fr:w-sidebar fr:flex-col fr:overflow-hidden"
            trigger={
              <IconButton
                label={
                  eventOn
                    ? `${CHANNEL_LIST_WORDS.list}, ${CHANNELS_HOME_WORDS.eventOn}`
                    : CHANNEL_LIST_WORDS.list
                }
                word={CHANNEL_LIST_WORDS.list}
                className="fr:relative"
              >
                <S.channel aria-hidden="true" />
                {eventOn ? (
                  <OnDot className="fr:absolute fr:top-1 fr:right-1" />
                ) : null}
              </IconButton>
            }
          >
            <div className="fr:flex fr:max-h-notifications-tall fr:min-h-0 fr:flex-col fr:p-2">
              <ChannelList
                openChannelId={openChannelId}
                onOpen={onOpenChannel}
              />
            </div>
          </Popover>
          <span className="fr:flex-1" />
        </>
      ) : (
        <div className="fr:flex fr:min-h-0 fr:flex-1 fr:flex-col fr:pt-1">
          <ChannelList openChannelId={openChannelId} onOpen={onOpenChannel} />
        </div>
      )}

      <RestartToUpdate form={form} />
      <div className={rail ? "fr:pb-0.5" : "fr:shrink-0 fr:pt-1"}>
        <AccountMenu form={form} onOpen={onNavigate} />
      </div>
    </Glass>
  );
}
