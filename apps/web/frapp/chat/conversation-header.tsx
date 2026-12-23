"use client";

import { otherMemberId, useMemberDisplayNames } from "@repo/hooks";
import type { ChannelMeetingEvent } from "@repo/hooks/channel-meeting";
import { awayWordOf } from "@repo/hooks/presence-status";
import {
  backLabel,
  CHANNEL_VIEW_WORDS,
  CONTROL_WORDS,
  CONVERSATION_MENU_WORDS,
  moreLabel,
  SIDE_PANE_WORDS,
} from "@repo/validation";
import type { ChatChannel } from "@/lib/chat/chat-channel";
import { useChapterPresenceContext } from "@/lib/providers/chapter-presence-provider";
import { Face } from "../ui/face";
import { IconButton } from "../ui/icon-button";
import { MoreMenu, type MenuEntry } from "../ui/menu";
import { PaneHeader } from "../ui/pane-header";
import { S } from "../ui/symbol";
import { MeetingHeaderCard } from "./meeting-pane";
import type { ConversationPanes } from "./use-conversation-panes";

/** How many faces stand before a group conversation's name (R15Messages). */
const GROUP_FACES_SHOWN = 3;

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
}) {
  const names = useMemberDisplayNames();
  const presence = useChapterPresenceContext();
  const group = channel.type === "GROUP_DM";
  const other = channel.type === "DM" ? otherMemberId(channel, viewerId) : null;
  const otherLine = other ? presence.lineOf(other) : null;
  const open = panes.side?.kind;
  return (
    <PaneHeader
      title={heading}
      lead={
        back || other || group ? (
          <>
            {back ? (
              <IconButton
                label={backLabel(back.to)}
                word={CONTROL_WORDS.back}
                onClick={back.onBack}
                className="fr:-ml-2.5"
              >
                <S.back aria-hidden="true" />
              </IconButton>
            ) : null}
            {other ? (
              <Face
                name={title}
                src={names.avatarFor(other)}
                tint={names.avatarTintFor(other)}
                size="medium"
                away={awayWordOf(presence, other)}
              />
            ) : null}
            {group ? (
              // A group's first faces, overlapping (R15Messages): the
              // title beside them already names the people.
              <span className="fr:flex fr:-space-x-2" aria-hidden="true">
                {(channel.member_ids ?? [])
                  .filter((id) => id !== viewerId)
                  .slice(0, GROUP_FACES_SHOWN)
                  .map((id) => (
                    <Face
                      key={id}
                      name={names.nameFor(id)}
                      src={names.avatarFor(id)}
                      tint={names.avatarTintFor(id)}
                      size="medium"
                      className="fr:ring-2 fr:ring-pane"
                    />
                  ))}
              </span>
            ) : null}
          </>
        ) : undefined
      }
      meta={
        other
          ? (otherLine ?? undefined)
          : group
            ? CONVERSATION_MENU_WORDS.peopleCount(
                (channel.member_ids ?? []).length,
              )
            : memberCount !== null
              ? CHANNEL_VIEW_WORDS.memberCount(memberCount)
              : undefined
      }
      // R6Chat's order: Search, Pinned, Members, then the three dots.
      // A direct conversation has Search and the three dots (R6DMs),
      // which hold its people and its pinned list.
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
            label={SIDE_PANE_WORDS.search}
            aria-pressed={open === "search"}
            onClick={() => panes.toggle("search")}
          >
            <S.search aria-hidden="true" />
          </IconButton>
          {direct ? null : (
            <IconButton
              label={SIDE_PANE_WORDS.pinned}
              aria-pressed={open === "pinned"}
              onClick={() => panes.toggle("pinned")}
            >
              <S.pin aria-hidden="true" />
            </IconButton>
          )}
          {!direct ? (
            <IconButton
              label={SIDE_PANE_WORDS.members}
              aria-pressed={open === "members"}
              onClick={() =>
                open === "members" ? panes.closeMembers() : panes.showMembers()
              }
            >
              <S.people aria-hidden="true" />
            </IconButton>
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
