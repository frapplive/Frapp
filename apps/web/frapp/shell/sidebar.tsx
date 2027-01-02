"use client";

import {
  memo,
  useState,
  type ComponentProps,
  type ReactNode,
  type Ref,
} from "react";
import { useNowOrNext } from "@repo/hooks/now-or-next";
import { useShellLook } from "@repo/hooks/shell-look";
import { useChatTabCounts, useDueTaskCount } from "@repo/hooks/tab-counts";
import {
  CHANNEL_LIST_WORDS,
  CHANNELS_HOME_WORDS,
  channelsHomeReads,
  SHELL_PLACE_NAMES,
  SHELL_WORDS,
  TAB_COUNT_WORDS,
} from "@repo/validation";
import { cn } from "../ui/cn";
import { FOCUS_CLASS } from "@repo/ui/web/focus";
import { Glass } from "@repo/ui/web/glass";
import { HoverWord } from "@repo/ui/web/hover-word";
import { IconButton } from "@repo/ui/web/icon-button";
import { Menu } from "@repo/ui/web/menu";
import { Popover } from "@repo/ui/web/popover";
import { pressAttributes } from "@repo/ui/web/press-name";
import { Symbol } from "@repo/ui/web/symbol";
import { AccountMenu } from "./account-menu";
import { ChannelList } from "./channel-list";
import { useOpenChannel } from "./open-channel";
import { ChapterButton } from "./chapter-button";
import { ConnectionMark } from "./connection-mark";
import { NewMenu } from "./new-menu";
import { UnreadCount } from "@repo/ui/web/unread";
import { RecordingRow } from "./recording-row";
import { RestartToUpdate } from "./restart-to-update";
import { useScreen } from "./screen-panes";
import { useShellPanelView } from "./shell-panel";
import { useShellAccess } from "./use-shell-access";
import { useSidebarRows } from "./use-sidebar-rows";
import {
  NAV_ROW_BASE_CLASS,
  NAV_ROW_CLASSES,
  PLACES,
  RAIL_LINE_CLASS,
  RAIL_ROW_BASE_CLASS,
  SIDEBAR_ACTIONS_CLASS,
  SIDEBAR_HEAD_CLASS,
} from "./sidebar-look";
import { PLACE_PATHS, type ShellRowId } from "./pages";
import { usePlaceLink } from "./kept-places";
import { Link, usePrefetchPages } from "@repo/ui/web/page-move";

/**
 * A row's link to its place, as the member left it (`usePlaceLink`). A
 * component of its own because each row reads its own place's address.
 */
function PlaceLink({
  href,
  current,
  ...props
}: Omit<ComponentProps<typeof Link>, "href" | "onNavigate"> & {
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
 * was left, its folder or tab with it (#8644).
 *
 * In a window too narrow for it the sidebar folds to a rail of symbols
 * (`form="rail"`): the same controls in the same order, each named on
 * hover, and the channel list one press away under Messages.
 */
export const Sidebar = memo(function Sidebar({
  form,
  currentRow,
  onOpenChannel,
  onNavigate,
  onOpenPlace,
  onSearch,
  searchButton,
  bell,
}: {
  form: "full" | "rail";
  /** The row the open page lights. */
  currentRow: ShellRowId | null;
  onOpenChannel: (channelId: string) => void;
  /** Opens a page by its address. */
  onNavigate: (path: string) => void;
  /** Opens a place as it was left. */
  onOpenPlace: (path: string) => void;
  onSearch: () => void;
  /** Search's button, which the focus goes back to as Search closes. */
  searchButton?: Ref<HTMLButtonElement>;
  /** The bell, with its panel. */
  bell: ReactNode;
}) {
  // Direct conversations with something new, and the member's own tasks
  // overdue or due today: the phone's Messages and Calendar tabs' counts
  // (#8300).
  const { places } = useShellAccess();
  const messagesCount = useChatTabCounts().conversations;
  const dueCount = useDueTaskCount({ enabled: places.has("calendar") });
  const { rows, more } = useSidebarRows();
  const rail = form === "rail";
  const moreState = currentRow === "more" ? "current" : "rest";

  const prefetch = usePrefetchPages();
  const moreEntries = more.map((place) => {
    const icon = PLACES[place].icon;
    return {
      label: SHELL_PLACE_NAMES[place],
      icon,
      warms: PLACES[place].href,
      onSelect: () => onOpenPlace(PLACES[place].href),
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
          <NewMenu form="rail" onNavigate={onNavigate} />
          <IconButton
            ref={searchButton}
            symbol="search"
            label={SHELL_WORDS.search}
            onClick={onSearch}
          />
          <span aria-hidden="true" className={RAIL_LINE_CLASS} />
        </>
      ) : (
        <>
          <div className={SIDEBAR_HEAD_CLASS}>
            <ChapterButton
              form="full"
              onOpenSettings={() => onNavigate(PLACE_PATHS.chapterSettings)}
            />
            <span className="fr:ml-auto fr:flex fr:shrink-0 fr:items-center fr:gap-2.5">
              <ConnectionMark />
              {bell}
            </span>
          </div>
          <div className={SIDEBAR_ACTIONS_CLASS}>
            <div className="fr:flex-1">
              <NewMenu form="full" onNavigate={onNavigate} />
            </div>
            <IconButton
              ref={searchButton}
              symbol="search"
              label={SHELL_WORDS.search}
              onClick={onSearch}
              surface="filled"
            />
          </div>
        </>
      )}

      {rows.map(({ key, href, icon, row, name }) => {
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
              <Symbol name={icon} size="regular" />
              {count > 0 ? (
                <span className="fr:absolute fr:-top-1 fr:-right-1">
                  <UnreadCount count={count} />
                </span>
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
            <Symbol name={icon} size="regular" />
            <span className="fr:min-w-0 fr:flex-1 fr:truncate">{name}</span>
            {count > 0 ? (
              <>
                <UnreadCount count={count} size="base" />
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
          // Its pages are menu rows, not links, so the menu opening fetches
          // them: a press doesn't wait on the web server (#7607).
          onOpenChange={(opened) => {
            if (opened) prefetch(more.map((place) => PLACES[place].href));
          }}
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
                <Symbol name="grid" size="regular" />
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
                <Symbol name="grid" size="regular" />
                <span className="fr:min-w-0 fr:flex-1 fr:truncate">
                  {SHELL_WORDS.more}
                </span>
                <Symbol name="expand" size="small" />
              </button>
            )
          }
        />
      ) : null}

      {rail ? (
        <>
          <RailChannels onOpen={onOpenChannel} />
          <span className="fr:flex-1" />
        </>
      ) : (
        <div className="fr:flex fr:min-h-0 fr:flex-1 fr:flex-col fr:pt-1">
          <OpenChannelList onOpen={onOpenChannel} />
        </div>
      )}

      <RecordingRow form={form} onOpen={onNavigate} />
      <RestartToUpdate form={form} />
      <div className={rail ? "fr:pb-0.5" : "fr:shrink-0 fr:pt-1"}>
        <AccountMenu form={form} onOpen={onNavigate} />
      </div>
    </Glass>
  );
});

/**
 * The channel list, one press away (R15Shell, "Narrower still"): a list under
 * its button, never a card over the page. It closes on any move made from it
 * (a channel, an album or a channel's details from a row's own menu, one of
 * its Frapp Intelligence rows), and leaves the focus with what that opened.
 */
function RailChannels({ onOpen }: { onOpen: (channelId: string) => void }) {
  // The list is behind its #, so that wears Now's green dot.
  const { access } = useShellLook();
  const eventOn =
    useNowOrNext({ enabled: channelsHomeReads(access).events })?.kind === "now";
  const view = useShellPanelView();
  const { address } = useScreen();
  const [held, setHeld] = useState({ view, address, open: false });
  const moved = held.view !== view || held.address !== address;
  if (moved) setHeld({ view, address, open: false });
  const setOpen = (open: boolean) => setHeld({ view, address, open });
  return (
    <Popover
      open={held.open && !moved}
      onOpenChange={setOpen}
      onCloseAutoFocus={(event) => {
        if (document.activeElement !== document.body) event.preventDefault();
      }}
      side="right"
      align="start"
      width="content"
      padded={false}
      // While you were away starts with its close mark.
      focusPanel
      label={CHANNEL_LIST_WORDS.list}
      className="fr:max-h-dvh fr:w-sidebar fr:overflow-hidden"
      trigger={
        <IconButton
          label={
            eventOn
              ? `${CHANNEL_LIST_WORDS.list}, ${CHANNELS_HOME_WORDS.eventOn}`
              : CHANNEL_LIST_WORDS.list
          }
          word={CHANNEL_LIST_WORDS.list}
          symbol="channel"
        >
          {eventOn ? <OnDot /> : null}
        </IconButton>
      }
    >
      <div className="fr:flex fr:max-h-notifications-tall fr:min-h-0 fr:flex-col fr:p-2">
        <OpenChannelList
          // The channel already open moves nothing, and is picked all the same.
          onOpen={(channelId) => {
            setOpen(false);
            onOpen(channelId);
          }}
        />
      </div>
    </Popover>
  );
}

/** The channel list, lit where the chat page says: it alone draws again when that changes. */
function OpenChannelList({ onOpen }: { onOpen: (channelId: string) => void }) {
  const { channelId } = useOpenChannel();
  return <ChannelList openChannelId={channelId} onOpen={onOpen} />;
}

/** Something is on now: at the rail's channels. */
function OnDot() {
  return (
    <span
      aria-hidden="true"
      className="fr:pointer-events-none fr:absolute fr:top-1 fr:right-1 fr:size-dot fr:rounded-full fr:bg-ok"
    />
  );
}
