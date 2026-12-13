"use client";

import { useState } from "react";
import {
  messageRowState,
  otherRealMemberId,
  startDmFailedTitle,
} from "@repo/chat-core/message-member";
import { CHAT_MUTE_COPY, namedMutes, type NamedChatMute } from "@repo/chat-core/chat-mute";
import {
  CHAT_TIMEOUT_COPY,
  runningTimeoutLine,
} from "@repo/chat-core/chat-timeout";
import { blockActionLabel, unblockActionLabel } from "@repo/chat-core/block-copy";
import { formatWeekdayDay } from "@repo/formatting";
import {
  MEMBER_CONTACT_COPY,
  needsBaseRole,
  phoneReachStateLabel,
} from "@repo/validation";
import {
  DIRECTORY_WORDS as WORDS,
  memberCorrection,
  memberFacts,
  type MemberFact,
} from "./directory-page";
import { dmChannelIdOf } from "./dm-search";
import { cutChips } from "./member-assignments";
import { useStandings } from "./standings";
import { useChannels, useGetOrCreateDm } from "./use-chat";
import { useBlockedUserIds } from "./use-chat-safety";
import type { Directory } from "./use-directory";
import { useNowDate } from "./use-now";
import { ledgerAccess } from "./points-tools";
import { pointsRecord } from "./profile-records";
import { usePointWords } from "./use-point-words";
import { useMemberPoints } from "./use-points";
import { useMyPermissions } from "./use-user";
import {
  useCorrectMemberProfile,
  useGiveRole,
  useMemberByUserId,
  useRemoveMember,
} from "./use-members";

/**
 * A member's page (R8Member, R8Exec, R8Phones, R15Directory; #6454 step
 * 3D3) as web's pane (`apps/web/frapp/directory/member-pane.tsx`) and the
 * phone's screen (`apps/mobile/frapp/directory/member-screen.tsx`) both work
 * it out, so the two can't drift: the "..." actions, their line, facts,
 * roles and points, Message, and the writes behind Edit name and year, Give
 * a role and Remove. Each app keeps its drawing, opens a conversation at its
 * own address, and says a toast its own way.
 */

export type MemberPageMember = NonNullable<
  ReturnType<typeof useMemberByUserId>["data"]
>;

/** How each app says what a write did: a toast, and its line for a failure. */
export type MemberPageSay = {
  toast: (line: string) => void;
  failedLine: (title: string, error: unknown) => string;
};

/**
 * What "..." asks: one dialog or sheet at a time. Unmuting one channel is
 * `MemberPageModeration.unmuting`, since it names the mute.
 */
export type MemberAsk =
  | "edit"
  | "role"
  | "remove"
  | "timeOut"
  | "liftTimeout"
  | "muteEverywhere"
  | "block"
  | "unblock";

/** The symbols each app draws in "...": a lift, an unmute and an unblock reuse theirs. */
export type MemberMenuIcon =
  | "edit"
  | "role"
  | "remove"
  | "timeOut"
  | "mute"
  | "block";

/** One "..." entry, with the icon each app draws for it. */
export type MemberMenuAction<I> = {
  label: string;
  icon: I;
  danger?: true;
  onSelect: () => void;
};

/**
 * The moderation a member page offers (#7529; today's
 * `member-detail-sheet.tsx` and the phone's `member-profile-screen.tsx`),
 * each only where the member read allows it: Time out, or Lift timeout
 * while one runs (`viewer_can_timeout`); Mute in all channels while they
 * aren't, and Unmute for each mute (`viewer_can_mute`; muting in one
 * channel starts from a message there); Block or Unblock. Never on your own
 * page: the API refuses each on yourself.
 */
export type MemberModeration = {
  /** The page is the viewer's own. */
  self: boolean;
  timeoutRunning: boolean;
  /** Their mutes the viewer can name, all channels first (`namedMutes`). */
  mutes: readonly NamedChatMute[];
  /** On the viewer's block list, as far as it is known (`ids`, a floor). */
  blocked: boolean;
  /** Their name, for Block and Unblock's labels. */
  name: string;
  onUnmute: (mute: NamedChatMute) => void;
};

/**
 * The rare actions behind "...", each only for someone who may use it, as
 * the member read says (`viewer_can_edit_profile`, `viewer_can_remove`, and
 * `roles:manage` for Give a role): Edit name and year, Give a role, then
 * the moderation (`MemberModeration`), and Remove from the chapter last and
 * red, after a separator.
 */
export function memberMenuActions<I>({
  profile,
  dir,
  givable,
  ask,
  icons,
  moderation,
}: {
  profile:
    | Pick<
        MemberPageMember,
        | "viewer_can_edit_profile"
        | "viewer_can_remove"
        | "viewer_can_timeout"
        | "viewer_can_mute"
      >
    | undefined;
  dir: Pick<Directory, "can" | "chapterName">;
  givable: readonly unknown[];
  ask: (what: MemberAsk) => void;
  icons: Record<MemberMenuIcon, I>;
  moderation?: MemberModeration;
}): (MemberMenuAction<I> | "separator")[] {
  const other = moderation !== undefined && !moderation.self;
  const canTimeOut = other && profile?.viewer_can_timeout === true;
  const canMute = other && profile?.viewer_can_mute === true;
  const mutedEverywhere =
    moderation?.mutes.some((mute) => mute.channelId === null) ?? false;
  const more: (MemberMenuAction<I> | "separator")[] = [
    ...(profile?.viewer_can_edit_profile
      ? [
          {
            label: WORDS.editNameAndYear,
            icon: icons.edit,
            onSelect: () => ask("edit"),
          },
        ]
      : []),
    ...(dir.can.giveRole && givable.length > 0
      ? [
          {
            label: WORDS.giveRole,
            icon: icons.role,
            onSelect: () => ask("role"),
          },
        ]
      : []),
    // Moderation, before the removal it stops short of.
    ...(canTimeOut
      ? [
          moderation!.timeoutRunning
            ? {
                label: CHAT_TIMEOUT_COPY.lift,
                icon: icons.timeOut,
                onSelect: () => ask("liftTimeout"),
              }
            : {
                label: CHAT_TIMEOUT_COPY.action,
                icon: icons.timeOut,
                onSelect: () => ask("timeOut"),
              },
        ]
      : []),
    ...(canMute && !mutedEverywhere
      ? [
          {
            label: CHAT_MUTE_COPY.action(null),
            icon: icons.mute,
            onSelect: () => ask("muteEverywhere"),
          },
        ]
      : []),
    ...(canMute
      ? moderation!.mutes.map((mute) => ({
          label: CHAT_MUTE_COPY.unmute(mute.channelName),
          icon: icons.mute,
          onSelect: () => moderation!.onUnmute(mute),
        }))
      : []),
    ...(other
      ? [
          moderation!.blocked
            ? {
                label: unblockActionLabel(moderation!.name || null),
                icon: icons.block,
                onSelect: () => ask("unblock"),
              }
            : {
                label: blockActionLabel(moderation!.name || null),
                icon: icons.block,
                danger: true as const,
                onSelect: () => ask("block"),
              },
        ]
      : []),
    ...(profile?.viewer_can_remove
      ? [
          "separator" as const,
          {
            label: WORDS.removeFrom(dir.chapterName ?? WORDS.title),
            icon: icons.remove,
            danger: true as const,
            onSelect: () => ask("remove"),
          },
        ]
      : []),
  ];
  // A lone separator before nothing is no menu.
  return more.filter((entry, index) => entry !== "separator" || index > 0);
}

/**
 * The member a page is opened on: their list row and their own read, merged
 * (`member`, `null` until either is there), the roles the viewer may give
 * them by the rank rules too, the "..." entries, and which of its dialogs or
 * sheets is asked.
 */
export function useMemberPage<I>(
  userId: string,
  dir: Directory,
  icons: Record<MemberMenuIcon, I>,
) {
  const read = useMemberByUserId(userId);
  const row = dir.rowFor(userId);
  const profile = read.data;
  const [asking, setAsking] = useState<MemberAsk | null>(null);
  const [unmuting, setUnmuting] = useState<NamedChatMute | null>(null);
  const now = useNowDate();
  const blockList = useBlockedUserIds();
  // A channel's mute is named from the viewer's own channel list, read only
  // while the member has a mute (one in a channel they can't read stays
  // unlisted), as today's profile does.
  const hasMutes = (profile?.chat_mutes?.length ?? 0) > 0;
  const channels = useChannels({ enabled: hasMutes });
  const mutes = hasMutes ? namedMutes(profile?.chat_mutes, channels.data) : [];
  const timeoutLine = runningTimeoutLine(
    profile?.chat_timeout_until,
    profile?.chat_timeout_reason,
    now,
  );
  const moderation: MemberModeration = {
    self: userId === dir.viewerId,
    timeoutRunning: timeoutLine !== null,
    mutes,
    blocked: blockList.ids.has(userId),
    name: row?.name ?? profile?.display_name ?? "",
    onUnmute: setUnmuting,
  };
  const member =
    row || profile
      ? ({ ...row?.member, ...profile } as MemberPageMember)
      : null;
  const givable = member
    ? dir.givableRolesFor({ userId, roleIds: member.role_ids ?? [] })
    : [];
  return {
    read,
    profile,
    name: row?.name ?? profile?.display_name ?? "",
    member,
    givable,
    asking,
    setAsking,
    /** The mute whose Unmute was picked, asked about first. */
    unmuting,
    setUnmuting,
    /**
     * The lines under their name while they're timed out or muted, as
     * today's profile shows them: to the member and whoever can moderate,
     * since the read carries them to no one else.
     */
    moderationLines: [
      ...(timeoutLine ? [timeoutLine] : []),
      ...mutes.map((mute) => CHAT_MUTE_COPY.mutedIn(mute.channelName, mute.reason)),
    ],
    entries: memberMenuActions({
      profile,
      dir,
      givable,
      ask: setAsking,
      icons,
      moderation,
    }),
  };
}

/**
 * Their line: an office (R8Member, R8Phones), an alumnus's class and city,
 * or for a member who joined lately how they came in (R8Exec), from the
 * Invited list an officer reads.
 */
export function memberLine(
  member: MemberPageMember,
  dir: Pick<Directory, "invited" | "rowFor" | "titleOf">,
): string | null {
  const userId = member.user_id;
  const joined = dir.invited.recent.find(
    (entry) => entry.status === "joined" && entry.joined_user_id === userId,
  );
  const joinedDay = formatWeekdayDay(joined?.joined_at ?? member.created_at);
  if (member.is_alumni === true) return dir.rowFor(userId)?.line ?? null;
  if (member.has_completed_onboarding !== true || joined) {
    return [
      joinedDay ? WORDS.joinedOn(joinedDay) : null,
      joined
        ? joined.reusable
          ? WORDS.joinedWithLink
          : joined.invited_by_name.trim()
            ? WORDS.invitedBy(joined.invited_by_name.trim())
            : null
        : null,
    ]
      .filter(Boolean)
      .join(" · ");
  }
  return dir.titleOf(member.role_ids ?? []);
}

/** A fact's Copy (an email or a number only), or `null` for none. */
export function memberFactCopy(
  fact: Pick<MemberFact, "key">,
  plain: boolean,
): { label: string; failed: string } | null {
  if (plain || (fact.key !== "email" && fact.key !== "phone")) return null;
  return fact.key === "email"
    ? {
        label: MEMBER_CONTACT_COPY.copyEmail,
        failed: MEMBER_CONTACT_COPY.copyEmailFailed,
      }
    : {
        label: MEMBER_CONTACT_COPY.copyPhone,
        failed: MEMBER_CONTACT_COPY.copyPhoneFailed,
      };
}

/**
 * What the page shows under the header: their line, their facts (and the
 * phone app's reach as a plain fact), the number and email Call, Text and
 * Email use, their roles, highest first with the Everyone role left out
 * (three, then "N more"), and Points with their place.
 */
export function useMemberBody(member: MemberPageMember, dir: Directory) {
  const userId = member.user_id;
  const alumnus = member.is_alumni === true;
  const [rolesOpen, setRolesOpen] = useState(false);

  const facts = memberFacts({
    member,
    className: dir.classNameOf(member.pledge_class_id),
    classWord: dir.classWord,
    place: dir.placeOf(userId),
  });
  const reach = dir.reachOf(userId);
  const held = dir.heldRolesOf(member.role_ids ?? []);

  // Points: the semester's total and place, for an active in a chapter that
  // keeps points (the board is readable to every member, as
  // `GET /v1/points/leaderboard` is to anyone with members:view).
  const showsPoints = dir.modules.points && !alumnus;
  const standings = useStandings(
    showsPoints ? "points" : null,
    "semester",
    dir.pointWords,
  );
  const rank = showsPoints ? standings.rankOf(userId) : null;

  return {
    alumnus,
    line: memberLine(member, dir),
    facts,
    /** The phone app's reach, as a fact with no Copy. */
    reachFact: reach
      ? {
          key: "phone" as const,
          label: WORDS.phoneApp,
          value: phoneReachStateLabel(reach.state),
        }
      : null,
    phone: facts.find((fact) => fact.key === "phone")?.raw ?? null,
    email: member.email?.trim() || null,
    held,
    cut: cutChips(held, rolesOpen),
    setRolesOpen,
    // Asked of the roles themselves, not the row's line, which may lead with
    // an office ("Secretary · No base role yet").
    missingBase:
      dir.can.giveRole &&
      !alumnus &&
      needsBaseRole(dir.roles, member.role_ids ?? []),
    /** Points and their place, once read; `null` hides the row. */
    points:
      showsPoints && !standings.isLoading && !standings.isError
        ? WORDS.pointsLine(
            standings.figure(standings.totalOf(userId)),
            rank !== null ? WORDS.placeOf(rank, dir.counts.actives) : null,
          )
        : null,
  };
}

/**
 * Edit name and year (R15Directory's officer "..."): opened again, it starts
 * from what is saved; only what changed is sent (`correctionPatch`), and
 * nothing changed closes.
 */
export function useEditMemberName({
  open,
  close,
  memberId,
  name,
  year,
  say,
}: {
  open: boolean;
  close: () => void;
  memberId: string;
  name: string;
  year: number | null;
  say: MemberPageSay;
}) {
  const [draftName, setDraftName] = useState(name);
  const [draftYear, setDraftYear] = useState(year ? String(year) : "");
  const [tried, setTried] = useState(false);
  const [wasOpen, setWasOpen] = useState(open);
  // Opened again (by state: web's Radix onOpenChange never reports it).
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) {
      setDraftName(name);
      setDraftYear(year ? String(year) : "");
      setTried(false);
    }
  }
  const save = useCorrectMemberProfile();
  const check = memberCorrection(
    { name, year },
    { name: draftName, year: draftYear },
  );
  return {
    draftName,
    setDraftName,
    draftYear,
    setDraftYear,
    nameError: tried ? check.nameError : null,
    yearError: tried ? check.yearError : null,
    pending: save.isPending,
    submit: () => {
      setTried(true);
      if (!check.patch) return;
      if (Object.keys(check.patch).length === 0) {
        close();
        return;
      }
      save.mutate(
        { id: memberId, ...check.patch },
        {
          onSuccess: () => {
            say.toast(WORDS.saved);
            close();
          },
          onError: (error) =>
            say.toast(say.failedLine(WORDS.saveFailed, error)),
        },
      );
    },
  };
}

/** Give a role to this one member: the roles the viewer may give that they don't hold. */
export function useGiveMemberRole({
  memberId,
  dir,
  givable,
  held,
  close,
  say,
}: {
  memberId: string;
  dir: Pick<Directory, "roles">;
  givable: Directory["givableRoles"];
  held: readonly string[];
  close: () => void;
  say: MemberPageSay;
}) {
  const give = useGiveRole();
  const holds = new Set(held);
  return {
    options: givable
      .filter((role) => !holds.has(role.id))
      .map((role) => ({ value: role.id, label: role.name })),
    pending: give.isPending,
    give: (roleId: string) => {
      if (give.isPending) return;
      const role = dir.roles.find((r) => r.id === roleId)?.name ?? "";
      give.mutate(
        { role_id: roleId, member_ids: [memberId] },
        {
          onSuccess: ([answer]) => {
            if (
              answer?.outcome === "given" ||
              answer?.outcome === "already_held"
            ) {
              say.toast(WORDS.gaveRole(role, 1));
              close();
            } else {
              say.toast(answer?.message ?? WORDS.failed);
            }
          },
          onError: (error) => say.toast(say.failedLine(WORDS.failed, error)),
        },
      );
    },
  };
}

/** Removing a member, once asked (it can't be undone from here). */
export function useRemoveMemberAsk({
  memberId,
  name,
  close,
  onRemoved,
  say,
}: {
  memberId: string;
  name: string;
  close: () => void;
  onRemoved: () => void;
  say: MemberPageSay;
}) {
  const remove = useRemoveMember();
  return {
    pending: remove.isPending,
    remove: () =>
      remove.mutate(memberId, {
        onSuccess: () => {
          say.toast(WORDS.removed(name));
          close();
          onRemoved();
        },
        onError: (error) =>
          say.toast(say.failedLine(WORDS.removeFailed(name), error)),
      }),
  };
}

/**
 * The page's Message: another real member you haven't blocked
 * (`@repo/chat-core/message-member`). Pressing it retries a block list that
 * failed to load, or opens the direct conversation with them, starting it if
 * there is none. `openChannel` is each app's own address for a conversation.
 */
export function useMemberMessage(input: {
  userId: string;
  viewerId: string | null;
  name: string;
  openChannel: (channelId: string) => void;
  say: MemberPageSay;
}) {
  const { userId, viewerId, name, openChannel, say } = input;
  const blockList = useBlockedUserIds();
  const dm = useGetOrCreateDm({ awaitRefetch: false });
  const state = messageRowState({
    memberId: otherRealMemberId(userId, viewerId),
    blockList,
  });
  const message = () => {
    if (state.kind === "retry") {
      blockList.retry();
      return;
    }
    if (state.kind !== "ready") return;
    dm.mutate(
      { member_id: userId },
      {
        onSuccess: (data) => {
          const channelId = dmChannelIdOf(data);
          if (channelId) openChannel(channelId);
          else say.toast(startDmFailedTitle(name));
        },
        onError: (error) =>
          say.toast(say.failedLine(startDmFailedTitle(name), error)),
      },
    );
  };
  return { state, pending: dm.isPending, message };
}

/**
 * Another member's points on their page (R15Profile, "another member's
 * points"; 3D7, #7439): for a viewer who holds `points:view_all`, the lines
 * behind their number this semester, newest first, as your own Points tab
 * draws yours (`pointsRecord`), and Adjust for one who holds
 * `points:adjust`. Nobody else reads them: the API refuses, and a member's
 * place stays the one row every member sees (`useMemberBody`). Never on an
 * alumnus or where the chapter doesn't use points.
 */
export function useMemberPointsHistory(userId: string, shows: boolean) {
  const access = ledgerAccess(useMyPermissions().data?.permissions);
  const on = shows && access.canView;
  const read = useMemberPoints(userId, "semester", { enabled: on });
  const words = usePointWords();
  return {
    shown: on,
    canAdjust: on && access.canAdjust,
    read,
    lines: pointsRecord(read.data, new Date(), words).lines,
  };
}
