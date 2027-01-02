"use client";

import type { ReactNode } from "react";
import { otherMemberId } from "@repo/hooks";
import type { ChannelMeetingEvent } from "@repo/hooks/channel-meeting";
import {
  useConversationFace,
  useGroupFaces,
  type GroupFace,
} from "@repo/hooks/conversation-face";
import {
  isCouncilRow,
  isGroupRow,
  isOutsideRow,
  outsideGroupLine,
} from "@repo/hooks/shared-conversations";
import { awayWordOf } from "@repo/hooks/presence-status";
import {
  BETWEEN_WORDS,
  CHANNEL_VIEW_WORDS,
  CONVERSATION_MENU_WORDS,
  isGroupConversation,
  moreLabel,
  SIDE_PANE_WORDS,
} from "@repo/validation";
import type { ChatChannel } from "@/lib/chat/chat-channel";
import { useChapterPresenceContext } from "@/lib/providers/chapter-presence-provider";
import { Face } from "@repo/ui/web/face";
import { FaceStack } from "@repo/ui/web/face-stack";
import { IconButton } from "@repo/ui/web/icon-button";
import { MoreMenu, type MenuEntry } from "@repo/ui/web/menu";
import { usePaneHeaderFold } from "@repo/ui/web/pane-fold";
import { PART_PRESS_CLASS } from "@repo/ui/web/card-press";
import { FOCUS_INSIDE_CLASS } from "@repo/ui/web/focus";
import { pressAttributes } from "@repo/ui/web/press-name";
import { cn } from "../ui/cn";
import { EmojiText } from "@repo/ui/web/emoji";
import { PaneBack, PaneHeader } from "../ui/pane-header";
import { MeetingHeaderCard } from "./meeting-pane";
import type { ConversationPanes } from "./use-conversation-panes";

/** How many faces stand before a group conversation's name (R15Messages). */
const GROUP_FACES_SHOWN = 3;
/** And where the name has little room: enough to read as a group. */
const GROUP_FACES_TIGHT = 2;

/**
 * A conversation's header (R6Chat, R6DMs): who or what it is, who is in it
 * or whether they're online, and the symbols that open a pane beside it.
 */
export function ConversationHeader({
  channel,
  title,
  heading,
  direct,
  viewerId,
  back,
  memberCount,
  meeting,
  entries,
  panes,
  onOpenPerson,
}: {
  channel: ChatChannel;
  /** Its name alone; `heading` is a channel's with its `#`. */
  title: string;
  heading: string;
  direct: boolean;
  viewerId: string | null;
  back?: { to: string; onBack: () => void };
  /** How many read the channel; `null` until that is known. */
  memberCount: number | null;
  meeting: ChannelMeetingEvent | null;
  /** What its three dots hold. */
  entries: MenuEntry[];
  panes: ConversationPanes;
  /** Opens the card of the one other person. */
  onOpenPerson?: (anchor: HTMLElement) => void;
}) {
  const face = useConversationFace()(channel);
  const groupFaces = useGroupFaces()(channel, GROUP_FACES_SHOWN);
  const presence = useChapterPresenceContext();
  const group = isGroupConversation(channel);
  const shared = isCouncilRow(channel) ? channel : null;
  const outside = isOutsideRow(channel) ? channel : null;
  // Only a member here is looked up in who is online: someone at another
  // chapter can be on this roster too.
  const other = channel.type === "DM" ? otherMemberId(channel, viewerId) : null;
  const otherLine = other ? presence.lineOf(other) : null;
  const away = other ? awayWordOf(presence, other) : null;
  const open = panes.side?.kind;
  return (
    <PaneHeader
      title={heading}
      titleMark={
        onOpenPerson ? (
          <PersonName
            name={heading}
            away={away}
            track={PERSON_PRESS}
            onOpen={onOpenPerson}
          />
        ) : undefined
      }
      lead={
        back || face || groupFaces.length > 0 ? (
          <>
            {back ? <PaneBack {...back} /> : null}
            {face ? (
              <PersonFace track={PERSON_PRESS} onOpen={onOpenPerson}>
                <Face name={title} {...face} size="medium" away={away} />
              </PersonFace>
            ) : null}
            {groupFaces.length > 0 ? <GroupFaces faces={groupFaces} /> : null}
          </>
        ) : undefined
      }
      // A group everyone else left has no face, and is still named as one.
      stacked={group}
      meta={
        other
          ? (otherLine ?? undefined)
          : outside
            ? BETWEEN_WORDS.personLine(
                outside.person.title,
                outside.chapter.name,
              )
            : isGroupRow(channel)
              ? outsideGroupLine(channel)
              : group
                ? CONVERSATION_MENU_WORDS.peopleCount(
                    (channel.member_ids ?? []).length,
                  )
                : shared
                  ? BETWEEN_WORDS.headerLine(
                      shared.job,
                      shared.officers,
                      shared.council_officers,
                    )
                  : memberCount !== null
                    ? CHANNEL_VIEW_WORDS.memberCount(memberCount)
                    : undefined
      }
      // R6Chat's order: Search, Pinned, Members, then the three dots.
      // A direct conversation has Search and the three dots (R6DMs),
      // which hold its people and its pinned list. Nothing is pinned between
      // chapters.
      panes={
        <>
          {meeting ? (
            <MeetingHeaderCard
              meeting={meeting}
              pressed={open === "meeting"}
              onPress={() => panes.toggle("meeting")}
            />
          ) : null}
          <IconButton
            symbol="search"
            label={SIDE_PANE_WORDS.search}
            aria-pressed={open === "search"}
            onClick={() => panes.toggle("search")}
          />
          {direct || shared ? null : (
            <IconButton
              symbol="pin"
              label={SIDE_PANE_WORDS.pinned}
              aria-pressed={open === "pinned"}
              onClick={() => panes.toggle("pinned")}
            />
          )}
          {!direct ? (
            <IconButton
              symbol="people"
              label={SIDE_PANE_WORDS.members}
              aria-pressed={open === "members"}
              onClick={() =>
                open === "members" ? panes.closeMembers() : panes.showMembers()
              }
            />
          ) : null}
          <MoreMenu
            label={direct ? CONVERSATION_MENU_WORDS.more : moreLabel(heading)}
            entries={entries}
          />
        </>
      }
    />
  );
}

/**
 * A group's first faces, overlapping (R15Messages): the title beside them
 * already names the people.
 */
function GroupFaces({ faces }: { faces: readonly GroupFace[] }) {
  const tight = usePaneHeaderFold() === "tight";
  return (
    <span aria-hidden="true">
      <FaceStack ringed>
        {faces
          .slice(0, tight ? GROUP_FACES_TIGHT : GROUP_FACES_SHOWN)
          .map(({ key, name, src, tint }) => (
            <Face key={key} name={name} src={src} tint={tint} size="medium" />
          ))}
      </FaceStack>
    </span>
  );
}

/** What a press on their name or face is recorded under. */
const PERSON_PRESS = "conversation-header: person";

/** A header's name that opens whose it is. */
export function PersonName({
  name,
  away = null,
  track,
  onOpen,
}: {
  name: string;
  /** The word their dimmed face stands for, which a screen reader can't see. */
  away?: string | null;
  track: string;
  onOpen: (anchor: HTMLElement) => void;
}) {
  return (
    <button
      type="button"
      {...pressAttributes(track)}
      onClick={(event) => onOpen(event.currentTarget)}
      className={cn(
        "fr:block fr:max-w-full fr:cursor-pointer fr:truncate fr:border-0 fr:bg-transparent fr:p-0 fr:text-left fr:hover:underline",
        FOCUS_INSIDE_CLASS,
      )}
    >
      <EmojiText text={name} />
      {away ? <span className="fr:sr-only">{`, ${away}`}</span> : null}
    </button>
  );
}

/** Their face is the same press as the name, which the keyboard stops at. */
export function PersonFace({
  track,
  onOpen,
  children,
}: {
  track: string;
  onOpen?: (anchor: HTMLElement) => void;
  children: ReactNode;
}) {
  if (!onOpen) return children;
  return (
    <button
      type="button"
      tabIndex={-1}
      aria-hidden="true"
      {...pressAttributes(track)}
      onClick={(event) => onOpen(event.currentTarget)}
      className={cn(PART_PRESS_CLASS, "fr:rounded-full")}
    >
      {children}
    </button>
  );
}
