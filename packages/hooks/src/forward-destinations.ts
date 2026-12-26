/**
 * The Forward picker's destination rules and copy (#4864, #4907,
 * `spec/behavior/chat/README.md` § Forward): which conversations a forward can
 * go to, how the search narrows them, and what a failure says. Shared by the
 * phone's Forward to sheet and web's Forward dialog, so the two pickers offer
 * the same conversations and say the same things.
 */

import { statusOf } from "@repo/api-sdk";
import {
  composerSendFailure,
  type ActionFailure,
} from "@repo/chat-core/failed-send-notice";
import { COMPOSER_WORDS, isDirectChannel } from "@repo/validation";
import {
  directChannelDisplayName,
  type DirectChannelNameInput,
  type DisplayNameMap,
} from "./display-names";
import { normalizeDmSearchText } from "./dm-search";

/** The picker's title. */
export const FORWARD_SHEET_TITLE = "Forward to";
export const FORWARD_SEARCH_PLACEHOLDER = "Search channels and people";
/** Said to a screen reader once the forward lands. */
export const FORWARD_DONE_ANNOUNCEMENT = "Forwarded";
/** A refusal (403 / 404): the destination or the message is out of reach. */
export const FORWARD_UNAVAILABLE_BODY =
  "You can't forward this message there anymore. It may have been deleted, or you may no longer be able to post in that conversation.";
/** A 400: the API says this message can't be forwarded. */
export const FORWARD_REFUSED_BODY = "This message can't be forwarded.";
export const FORWARD_NO_MATCHES = "No channels or people match that search.";
export const FORWARD_NO_DESTINATIONS =
  "There's nowhere you can post right now.";

/**
 * What a failed forward says, and whether trying again can help: a refusal
 * says why the message can't go there, anything else what went wrong
 * (`composerSendFailure`).
 */
export function forwardFailure(error: unknown): ActionFailure {
  const status = statusOf(error);
  if (status === 403 || status === 404) {
    return { line: FORWARD_UNAVAILABLE_BODY, retry: false };
  }
  if (status === 400) return { line: FORWARD_REFUSED_BODY, retry: false };
  return composerSendFailure(COMPOSER_WORDS.forwardFailed, error);
}

/** What the picker reads off a channel-list row. */
export interface ForwardableChannel extends Omit<
  DirectChannelNameInput,
  "member_ids"
> {
  id: string;
  /** Web's list may leave it unset on a channel that isn't a DM. */
  member_ids?: readonly string[] | null;
  /** A DM the member hid from their list. */
  hidden?: boolean;
  can_post?: boolean;
  is_audit_log?: boolean;
}

/** One conversation the picker offers. */
export interface ForwardDestination {
  id: string;
  /** `#general` for a channel, the other member (or the group) for a DM. */
  label: string;
  direct: boolean;
  /** The one other person in it, whose face stands beside it. */
  faceId?: string;
  /**
   * Set on a member offered in place of a direct conversation (`people`):
   * the pick is that member, who may have no conversation with the viewer
   * yet. `id` is then the member's id too.
   */
  userId?: string;
}

/** A member the picker can offer, as the people finder lists them. */
export interface ForwardPerson {
  id: string;
  name: string;
}

/**
 * Where the people a picker offers in place of direct conversations stand
 * (`people`): while they load or fail to, the picker says so, never that
 * there is nobody to pick.
 */
export interface ForwardPeopleRead {
  loading: boolean;
  failed: boolean;
  error?: unknown;
  retrying?: boolean;
  retry?: () => void;
}

/**
 * A draft's To tell picker's people (#7531): every member the finder lists
 * but the viewer, who is never told their own news (the post skips them).
 * Null while the viewer isn't known yet, so the viewer is never offered:
 * the picker waits as it does for the members.
 */
export function tellPeopleOf(
  choices: readonly { kind: string; id: string; name: string }[],
  viewerId: string | null,
): ForwardPerson[] | null {
  if (!viewerId) return null;
  return choices
    .filter((choice) => choice.kind === "person" && choice.id !== viewerId)
    .map(({ id, name }) => ({ id, name }));
}

/** Whom a To tell pick sends to: the member picked, or the conversation. */
export function tellRecipientOf(
  destination: ForwardDestination,
): { userId: string } | { channelId: string } {
  return destination.userId
    ? { userId: destination.userId }
    : { channelId: destination.id };
}

/**
 * Every conversation the viewer can post in: channels A to Z, then direct
 * messages A to Z. The current channel is offered too (as Discord does). A
 * row whose `can_post` is false is left out, and so is the audit log, which
 * only Frapp posts in; so is a DM the member hid from their list, as the
 * Messages list leaves it out.
 *
 * With `people` (a draft's To tell recipient, #7531), every member but the
 * viewer is offered in place of the one-to-one conversations, so a member
 * nobody has messaged yet can be picked; group conversations stay.
 */
export function forwardDestinations(
  channels: readonly ForwardableChannel[],
  viewerId: string | null,
  names: DisplayNameMap,
  people?: readonly ForwardPerson[],
): ForwardDestination[] {
  const postable = channels.filter(
    (channel) =>
      !channel.hidden &&
      channel.can_post !== false &&
      !channel.is_audit_log &&
      !(people && channel.type === "DM"),
  );
  const rows: ForwardDestination[] = postable.map((channel) => ({
    id: channel.id,
    label: conversationName(channel, viewerId, names),
    direct: isDirectChannel(channel),
    faceId:
      channel.type === "DM"
        ? channel.member_ids?.find((id) => id !== viewerId)
        : undefined,
  }));
  for (const person of people ?? []) {
    if (person.id === viewerId) continue;
    rows.push({
      id: person.id,
      label: person.name,
      direct: true,
      faceId: person.id,
      userId: person.id,
    });
  }
  const byLabel = (a: ForwardDestination, b: ForwardDestination) =>
    a.label.localeCompare(b.label);
  return [
    ...rows.filter((row) => !row.direct).sort(byLabel),
    ...rows.filter((row) => row.direct).sort(byLabel),
  ];
}

/**
 * A conversation's name as the pickers write it: `#general` for a channel,
 * the other member (or the group) for a direct one.
 */
export function conversationName(
  channel: ForwardableChannel,
  viewerId: string | null,
  names: DisplayNameMap,
): string {
  const name = directChannelDisplayName(
    { ...channel, member_ids: [...(channel.member_ids ?? [])] },
    viewerId,
    names,
  );
  return isDirectChannel(channel) ? name : `#${name}`;
}

/**
 * The rows a search keeps: a label containing the query, accents, case and a
 * leading `#` ignored, so "gen" and "#gen" both find `#general`.
 */
export function filterForwardDestinations(
  rows: ForwardDestination[],
  query: string,
): ForwardDestination[] {
  const needle = normalizeDmSearchText(query.replace(/^\s*#/, ""));
  if (!needle) return rows;
  return rows.filter((row) =>
    normalizeDmSearchText(row.label.replace(/^#/, "")).includes(needle),
  );
}
