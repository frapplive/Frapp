"use client";

import { useState } from "react";
import {
  messageRowState,
  otherRealMemberId,
  startDmFailedTitle,
} from "@repo/chat-core/message-member";
import {
  CHAT_MUTE_COPY,
  namedMutes,
  type NamedChatMute,
} from "@repo/chat-core/chat-mute";
import {
  CHAT_TIMEOUT_COPY,
  runningTimeoutLine,
  timeLeftWords,
} from "@repo/chat-core/chat-timeout";
import {
  blockActionLabel,
  unblockActionLabel,
} from "@repo/chat-core/block-copy";
import { formatCustomFieldValue, formatWeekdayDay } from "@repo/formatting";
import {
  can,
  isChatTimeoutActive,
  MEMBER_CONTACT_COPY,
  emailReach,
  needsBaseRole,
  phoneReachStateLabel,
  TASK_EXTENSION_COPY,
  type PhoneReachState,
  type StatusSymbolName,
} from "@repo/validation";
import {
  DIRECTORY_WORDS as WORDS,
  memberCorrection,
  memberFacts,
  type MemberFact,
} from "./directory-page";
import { dmChannelIdOf } from "./dm-search";
import type { ChapterRole } from "./chapter-roles";
import {
  CHIP_PREVIEW_COUNT,
  cutChips,
  type ChipCut,
} from "./member-assignments";
import { useChatOnly } from "./chapter-gates";
import { useStandings } from "./standings";
import { useChannels, useGetOrCreateDm } from "./use-chat";
import { useBlockedUserIds } from "./use-chat-safety";
import type { Directory } from "./use-directory";
import { useNowDate } from "./use-now";
import { ledgerAccess, POINTS_LEDGER_WORDS } from "./points-tools";
import { pointsRecord, PROFILE_RECORDS_WORDS } from "./profile-records";
import { usePointWords } from "./use-point-words";
import { useMemberPoints } from "./use-points";
import {
  useBlockedFromExtensions,
  useRestoreTaskExtensions,
} from "./use-task-extensions";
import { useMyPermissions } from "./use-user";
import {
  useCorrectMemberProfile,
  useMemberByUserId,
  useMemberDisplayNames,
  useRemoveMember,
} from "./use-members";
import type { Tell } from "./use-failure-line";
import {
  useMemberReleaseRing,
  useMyReleaseRing,
  useSetMemberReleaseRing,
  type ReleaseRing,
} from "./use-release-ring";

/**
 * A member's card (R8Member, R8Exec, R8Phones, R15Directory; #6454 step
 * 3D3; Paul, 2026-12-17: one card, no full profile) as web's card
 * (`apps/web/frapp/directory/member-card.tsx`) and the phone's sheet
 * (`apps/mobile/frapp/directory/member-card.tsx`) both work it out, so the two can't drift: the "..." actions, their line, facts,
 * roles and points, Message, and the writes behind Edit name and year, Give
 * a role and Remove. Each app keeps its drawing, opens a conversation at its
 * own address, and says a toast its own way.
 */

export type MemberPageMember = NonNullable<
  ReturnType<typeof useMemberByUserId>["data"]
>;

/** How each app says what a write did: a toast, and its line for a failure. */
export type MemberPageSay = {
  toast: Tell;
  failedLine: (title: string, error: unknown) => string;
};

/**
 * What "..." asks: one dialog or sheet at a time. Unmuting one channel is
 * `MemberPageModeration.unmuting`, since it names the mute.
 */
export type MemberAsk =
  | "edit"
  | "role"
  | "adjust"
  | "restoreExtension"
  | "giveRing"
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
  | "adjust"
  | "restore"
  | "ring"
  | "message"
  | "copy"
  | "remove"
  | "timeOut"
  | "mute"
  | "block";

/** One "..." entry, with the icon each app draws for it. */
export type MemberMenuAction<I> = {
  label: string;
  /** Its recorded name in analytics, when the label is built at runtime (#8313). */
  track?: string;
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
 * What a viewer with none of the officer actions still gets in "..." (#7898
 * row 6), so the menu is never one red Block: Message, and Copy for the
 * number or email the page shows.
 */
export type MemberPlainActions = {
  message?: () => void;
  copy?: { label: string; track?: string; onSelect: () => void };
};

/**
 * The actions behind "...", each only for someone who may use it, in one
 * order on both apps (Paul, 2026-12-14, #7898 row 6): Roles (`roles:manage`
 * and a role they may set), Adjust points (`points:adjust`, where the
 * chapter keeps points), Restore extension requests (`tasks:manage`, while
 * the member is blocked from asking), Edit name and year
 * (`viewer_can_edit_profile`), Put on beta or Take off beta (the same reach,
 * for an officer who is on beta), then the moderation (`MemberModeration`),
 * and after a separator Block or Unblock, and Remove from the chapter last
 * and red (`viewer_can_remove`). A viewer with none of the officer actions
 * gets Message and Copy first (`MemberPlainActions`), then Block.
 */
export function memberMenuActions<I>({
  profile,
  dir,
  givable,
  ask,
  icons,
  moderation,
  canAdjust = false,
  canRestore = false,
  giveRing = null,
  plain,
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
  dir: Pick<Directory, "can" | "chapterName" | "pointWords">;
  givable: readonly unknown[];
  ask: (what: MemberAsk) => void;
  icons: Record<MemberMenuIcon, I>;
  moderation?: MemberModeration;
  /** Adjust points is theirs on this member. */
  canAdjust?: boolean;
  /** The member is blocked from asking for more time, and the viewer may restore it. */
  canRestore?: boolean;
  /** The ring the viewer may move this member to, or null for neither. */
  giveRing?: ReleaseRing | null;
  plain?: MemberPlainActions;
}): (MemberMenuAction<I> | "separator")[] {
  const other = moderation !== undefined && !moderation.self;
  const canTimeOut = other && profile?.viewer_can_timeout === true;
  const canMute = other && profile?.viewer_can_mute === true;
  const mutedEverywhere =
    moderation?.mutes.some((mute) => mute.channelId === null) ?? false;
  const entry = (
    label: string,
    icon: I,
    onSelect: () => void,
    /**
     * Its recorded name (#8313), always given: a label here is often built
     * from a member's name, so the row is never named by its words.
     */
    track: string,
  ): MemberMenuAction<I> => ({ label, track, icon, onSelect });
  const officer: MemberMenuAction<I>[] = [
    ...(dir.can.giveRole && givable.length > 0
      ? [entry(WORDS.roles, icons.role, () => ask("role"), "Roles")]
      : []),
    ...(canAdjust
      ? [
          entry(
            POINTS_LEDGER_WORDS.adjust(dir.pointWords),
            icons.adjust,
            () => ask("adjust"),
            "Adjust points",
          ),
        ]
      : []),
    ...(canRestore
      ? [
          entry(
            WORDS.restoreExtension,
            icons.restore,
            () => ask("restoreExtension"),
            "Restore extension requests",
          ),
        ]
      : []),
    ...(profile?.viewer_can_edit_profile
      ? [
          entry(
            WORDS.editNameAndYear,
            icons.edit,
            () => ask("edit"),
            "Edit name and year",
          ),
        ]
      : []),
    ...(giveRing
      ? [
          entry(
            WORDS.giveRing[giveRing],
            icons.ring,
            () => ask("giveRing"),
            WORDS.giveRing[giveRing],
          ),
        ]
      : []),
    // Moderation, before the removal it stops short of.
    ...(canTimeOut
      ? [
          moderation!.timeoutRunning
            ? entry(
                CHAT_TIMEOUT_COPY.lift,
                icons.timeOut,
                () => ask("liftTimeout"),
                "Lift timeout",
              )
            : entry(
                CHAT_TIMEOUT_COPY.action,
                icons.timeOut,
                () => ask("timeOut"),
                "Time out",
              ),
        ]
      : []),
    ...(canMute && !mutedEverywhere
      ? [
          entry(
            CHAT_MUTE_COPY.action(null),
            icons.mute,
            () => ask("muteEverywhere"),
            "Mute everywhere",
          ),
        ]
      : []),
    ...(canMute
      ? moderation!.mutes.map((mute) =>
          entry(
            CHAT_MUTE_COPY.unmute(mute.channelName),
            icons.mute,
            () => moderation!.onUnmute(mute),
            "Unmute",
          ),
        )
      : []),
  ];
  const remove = profile?.viewer_can_remove === true;
  const first: MemberMenuAction<I>[] =
    officer.length > 0 || remove
      ? officer
      : [
          ...(plain?.message
            ? [entry(WORDS.message, icons.message, plain.message, "Message")]
            : []),
          ...(plain?.copy
            ? [
                entry(
                  plain.copy.label,
                  icons.copy,
                  plain.copy.onSelect,
                  plain.copy.track ?? "Copy contact",
                ),
              ]
            : []),
        ];
  const last: MemberMenuAction<I>[] = [
    ...(other
      ? [
          moderation!.blocked
            ? entry(
                unblockActionLabel(moderation!.name || null),
                icons.block,
                () => ask("unblock"),
                "Unblock",
              )
            : {
                label: blockActionLabel(moderation!.name || null),
                track: "Block",
                icon: icons.block,
                danger: true as const,
                onSelect: () => ask("block"),
              },
        ]
      : []),
    ...(remove
      ? [
          {
            label: WORDS.removeFrom(dir.chapterName ?? WORDS.title),
            track: "member-page: remove from",
            icon: icons.remove,
            danger: true as const,
            onSelect: () => ask("remove"),
          },
        ]
      : []),
  ];
  // The separator only between two groups that both hold something.
  return [
    ...first,
    ...(first.length > 0 && last.length > 0 ? (["separator"] as const) : []),
    ...last,
  ];
}

/**
 * A status beside a member's name (#7898 row 14): a symbol with its word on
 * hover or tap, never a sentence. A running timeout (the yellow clock), each
 * mute (the red cross), being blocked from asking for more time (the yellow
 * clock), and for an officer who sees it, the phone app's reach.
 */
export type MemberMark = {
  key: string;
  status: StatusSymbolName;
  word: string;
  /** A quieter second line: how long a timeout has left. */
  detail?: string;
};

/** The marks a member's page shows, in this order. Pure, so both apps' specs can pin it. */
export function memberMarks(input: {
  timeoutUntil: string | null | undefined;
  mutes: readonly NamedChatMute[];
  blockedFromExtensions: boolean;
  reach: { state: PhoneReachState } | null | undefined;
  now: Date;
}): MemberMark[] {
  const marks: MemberMark[] = [];
  const until = input.timeoutUntil;
  const rest =
    until && isChatTimeoutActive(until, input.now.getTime())
      ? timeLeftWords(until, input.now)
      : null;
  if (rest) {
    marks.push({
      key: "timeout",
      status: "waiting",
      word: CHAT_TIMEOUT_COPY.word,
      detail: rest,
    });
  }
  for (const mute of input.mutes) {
    marks.push({
      key: `mute:${mute.channelId ?? "all"}`,
      status: "absent",
      word: CHAT_MUTE_COPY.mutedIn(mute.channelName),
    });
  }
  if (input.blockedFromExtensions) {
    marks.push({
      key: "extensions",
      status: "waiting",
      word: TASK_EXTENSION_COPY.blockedWord,
    });
  }
  if (input.reach) {
    marks.push({
      key: "reach",
      status: REACH_STATUS[input.reach.state],
      word: phoneReachStateLabel(input.reach.state),
    });
  }
  return marks;
}

const REACH_STATUS: Readonly<Record<PhoneReachState, StatusSymbolName>> = {
  on: "done",
  off: "absent",
  unknown: "excused",
  web_only: "excused",
};

/**
 * The member a page is opened on: their list row and their own read, merged
 * (`member`, `null` until either is there), the roles the viewer may give
 * them by the rank rules too, the "..." entries, which of its dialogs or
 * sheets is asked, and the marks beside their name. Restore extension
 * requests (it only lifts a block) and the beta ring (the same place undoes
 * it) run at once from "..." and say how it went with `options.say`.
 */
export function useMemberPage<I>(
  userId: string,
  dir: Directory,
  icons: Record<MemberMenuIcon, I>,
  options: {
    /** The chapter keeps tasks: Restore extension requests can apply. */
    tasksOn?: boolean;
    say?: MemberPageSay;
    plain?: MemberPlainActions;
  } = {},
) {
  const read = useMemberByUserId(userId);
  const row = dir.rowFor(userId);
  const profile = read.data;
  const [asking, setAsking] = useState<MemberAsk | null>(null);
  const [unmuting, setUnmuting] = useState<NamedChatMute | null>(null);
  const now = useNowDate();
  const blockList = useBlockedUserIds();
  const permissions = useMyPermissions().data?.permissions;
  const myRing = useMyReleaseRing();
  // A channel's mute is named from the viewer's own channel list, read only
  // while the member has a mute (one in a channel they can't read stays
  // unlisted), as today's profile does.
  const hasMutes = (profile?.chat_mutes?.length ?? 0) > 0;
  const channels = useChannels({ enabled: hasMutes });
  const mutes = hasMutes ? namedMutes(profile?.chat_mutes, channels.data) : [];
  const timeoutLine = runningTimeoutLine(profile?.chat_timeout_until, now);
  const self = userId === dir.viewerId;
  const name = row?.name ?? profile?.display_name ?? "";
  const moderation: MemberModeration = {
    self,
    timeoutRunning: timeoutLine !== null,
    mutes,
    blocked: blockList.ids.has(userId),
    name,
    onUnmute: setUnmuting,
  };
  const member =
    row || profile
      ? ({ ...row?.member, ...profile } as MemberPageMember)
      : null;
  const givable = member
    ? dir.givableRolesFor({ userId, roleIds: member.role_ids ?? [] })
    : [];

  // Restore extension requests (#6096), for whoever manages tasks, while the
  // member is blocked from asking: the list 403s anyone else.
  const chatOnly = useChatOnly();
  const managesTasks =
    !chatOnly &&
    options.tasksOn === true &&
    can("tasks:manage", permissions ?? []);
  const blocked = useBlockedFromExtensions({ enabled: managesTasks });
  const blockedFromExtensions =
    managesTasks &&
    (blocked.data?.some((entry) => entry.user_id === userId) ?? false);
  const restore = useRestoreTaskExtensions();
  const say = options.say;

  // Adjust points on another member who has them, for a `points:adjust` holder.
  const canAdjust =
    member !== null &&
    memberHistoryAsked(member, dir) &&
    !chatOnly &&
    ledgerAccess(permissions).canAdjust;

  // Which build the member gets (#7336). Offered by officers who are on beta
  // themselves, so a chapter on the released app never meets the word.
  const setsRings =
    profile?.viewer_can_edit_profile === true && myRing.data === "beta";
  const memberId = profile?.id ?? "";
  const ring = useMemberReleaseRing(memberId, { enabled: setsRings });
  const setRing = useSetMemberReleaseRing();
  const giveRing: ReleaseRing | null =
    setsRings && ring.data ? (ring.data === "beta" ? "stable" : "beta") : null;

  const ask = (what: MemberAsk) => {
    if (what === "giveRing") {
      if (!giveRing || setRing.isPending) return;
      setRing.mutate(
        { id: memberId, ring: giveRing },
        {
          onSuccess: () => say?.toast(WORDS.ringGiven[giveRing](name)),
          onError: (error) =>
            say?.toast(
              say.failedLine(WORDS.ringFailed[giveRing](name), error),
              "failed",
            ),
        },
      );
      return;
    }
    if (what !== "restoreExtension") {
      setAsking(what);
      return;
    }
    if (restore.isPending) return;
    restore.mutate(userId, {
      onSuccess: () => say?.toast(TASK_EXTENSION_COPY.restored),
      onError: (error) =>
        say?.toast(say.failedLine(WORDS.restoreFailed, error), "failed"),
    });
  };

  return {
    read,
    profile,
    name,
    member,
    givable,
    asking,
    setAsking,
    /** The mute whose Unmute was picked, asked about first. */
    unmuting,
    setUnmuting,
    /**
     * The marks beside their name: a running timeout and each mute (to the
     * member and whoever can moderate, since the read carries them to no one
     * else), a block on asking for more time, and the phone app's reach.
     */
    marks: memberMarks({
      timeoutUntil: profile?.chat_timeout_until,
      mutes,
      blockedFromExtensions,
      reach: dir.reachOf(userId),
      now,
    }),
    entries: memberMenuActions({
      profile,
      dir,
      givable,
      ask,
      icons,
      moderation,
      canAdjust,
      canRestore: blockedFromExtensions && !self,
      giveRing,
      plain: self ? undefined : options.plain,
    }),
  };
}

/**
 * Their line: an office (R8Member, R8Phones), or an alumnus's class and
 * city. How a member who joined lately came in is two short facts
 * (`memberJoinFacts`), never a sentence (#7898 row 14).
 */
export function memberLine(
  member: MemberPageMember,
  dir: Pick<Directory, "rowFor" | "titleOf">,
): string | null {
  if (member.is_alumni === true)
    return dir.rowFor(member.user_id)?.line ?? null;
  return dir.titleOf(member.role_ids ?? []);
}

/**
 * A member's roles as their profile draws them under their name (Paul,
 * 2026-12-17: "show the roles up by the user's top title"): the role their
 * title names, pulled out to lead in its colour, then the rest folded so the
 * row still shows three chips in all. `title` is their office (`memberLine`);
 * pass `null` for an alumnus, whose line is their class and city, so theirs
 * stays words and every role stays in the fold.
 */
export function memberRoleLine(
  held: ChapterRole[],
  title: string | null,
  expanded: boolean,
): { titleRole: ChapterRole | null; cut: ChipCut<ChapterRole> } {
  const titleRole =
    title === null ? null : (held.find((role) => role.name === title) ?? null);
  const others = titleRole ? held.filter((role) => role !== titleRole) : held;
  return {
    titleRole,
    cut: cutChips(
      others,
      expanded,
      titleRole ? CHIP_PREVIEW_COUNT - 1 : CHIP_PREVIEW_COUNT,
    ),
  };
}

/**
 * {@link memberRoleLine} for a member as the Directory reads them: their
 * held roles, and their office as the title unless they are an alumnus,
 * whose line is their class and city. The profile sheet's head reads its
 * colour from the same answer the body draws.
 */
export function memberRoles(
  member: MemberPageMember,
  dir: Pick<Directory, "rowFor" | "titleOf" | "heldRolesOf">,
  expanded: boolean,
): { titleRole: ChapterRole | null; cut: ChipCut<ChapterRole> } {
  return memberRoleLine(
    dir.heldRolesOf(member.role_ids ?? []),
    member.is_alumni === true ? null : memberLine(member, dir),
    expanded,
  );
}

/**
 * For a member who joined lately or hasn't finished setting up (R8Exec):
 * the day they joined and who invited them (or the chapter link), from the
 * Invited list an officer reads. Nothing for anyone else.
 */
export function memberJoinFacts(
  member: MemberPageMember,
  dir: Pick<Directory, "invited">,
): MemberFact[] {
  const userId = member.user_id;
  const joined = dir.invited.recent.find(
    (entry) => entry.status === "joined" && entry.joined_user_id === userId,
  );
  if (member.has_completed_onboarding === true && !joined) return [];
  const facts: MemberFact[] = [];
  const day = formatWeekdayDay(joined?.joined_at ?? member.created_at);
  if (day) facts.push({ key: "joined", label: WORDS.joinedLabel, value: day });
  const by = joined
    ? joined.reusable
      ? WORDS.chapterLink
      : joined.invited_by_name.trim() || null
    : null;
  if (by)
    facts.push({ key: "invitedBy", label: WORDS.invitedByLabel, value: by });
  return facts;
}

/**
 * One of their "More details" (the chapter's own fields, #7898 row 3): the
 * answers the read carries, already filtered by the API to what the viewer
 * may see, an empty one left out, each in the words today's profile shows.
 */
export type MemberDetail = { id: string; label: string; value: string };

export function memberDetails(
  fields: MemberPageMember["custom_fields"] | null | undefined,
): MemberDetail[] {
  return (fields ?? []).flatMap((field) => {
    const value = field.value?.trim();
    if (!value) return [];
    return [
      {
        id: field.field_id,
        label: field.label,
        value: formatCustomFieldValue(field.type, value) ?? value,
      },
    ];
  });
}

/**
 * The facts a member's card shows, shortest first read (Paul, 2026-12-17:
 * "could we make these shorter?"): all but the fraternal order, which is the
 * Directory's to sort by ("more of an internal mechanism"), with their class
 * and graduating year as one line ("Fall 2024, graduating 2028") under the
 * class's word. Either alone keeps its own label.
 */
export function memberCardFacts(facts: readonly MemberFact[]): MemberFact[] {
  const kept = facts.filter((fact) => fact.key !== "order");
  const year = kept.find((fact) => fact.key === "year");
  const pledged = kept.find((fact) => fact.key === "class");
  if (!year || !pledged) return kept;
  return kept.flatMap((fact) =>
    fact.key === "year"
      ? []
      : fact.key === "class"
        ? [
            {
              ...fact,
              value: WORDS.classAndYear(fact.value, year.value),
            },
          ]
        : [fact],
  );
}

/**
 * "..."'s Copy for a viewer with nothing rarer to do: their number, else
 * their email, with its words; `null` when the card shows neither. Each
 * app puts the value on its own clipboard.
 */
export function memberContactCopy(
  member: { phone?: string | null; email?: string | null } | undefined,
): { value: string; label: string; failed: string } | null {
  const phone = member?.phone?.trim();
  if (phone) {
    return {
      value: phone,
      label: MEMBER_CONTACT_COPY.copyPhone,
      failed: MEMBER_CONTACT_COPY.copyPhoneFailed,
    };
  }
  const email = member?.email?.trim();
  if (email && emailReach(email) === "ok") {
    return {
      value: email,
      label: MEMBER_CONTACT_COPY.copyEmail,
      failed: MEMBER_CONTACT_COPY.copyEmailFailed,
    };
  }
  return null;
}

/**
 * Whether a member's card shows points: in a chapter that keeps them, unless
 * a role of theirs leaves them out of points or they have no base role
 * (`spec/behavior/rbac.md` § Included in).
 */
function keepsPoints(
  member: Pick<MemberPageMember, "role_ids">,
  dir: Pick<Directory, "modules" | "includes">,
): boolean {
  return dir.modules.points && dir.includes("points", member.role_ids ?? []);
}

/**
 * Whether a member's card offers their points history from Points: where it
 * shows points ({@link keepsPoints}), never your own (yours is your
 * Profile's). `useMemberPointsHistory` then shows it only to a ledger reader.
 */
export function memberHistoryAsked(
  member: Pick<MemberPageMember, "user_id" | "role_ids">,
  dir: Pick<Directory, "modules" | "viewerId" | "includes">,
): boolean {
  return keepsPoints(member, dir) && member.user_id !== dir.viewerId;
}

/**
 * The card's Points row: their total and place, or, for an officer who reads
 * the ledger, the way into their history while the leaderboard hasn't
 * answered or failed (#8216). `null` hides the row.
 */
export function memberCardPoints(
  read: { total: string; place: string | null } | null,
  opensHistory: boolean,
): { total: string; place: string | null } | null {
  if (read || !opensHistory) return read;
  return { total: PROFILE_RECORDS_WORDS.history, place: null };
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
 * What the card shows under their name: their line, pronouns and bio,
 * their facts (with how they joined, for an officer, and when), their
 * number and email, their roles, highest first with the
 * Everyone role left out (three, then "N more"), their More details, and
 * Points with their place as its hover word.
 */
export function useMemberBody(member: MemberPageMember, dir: Directory) {
  const userId = member.user_id;
  const nickname = useMemberNickname(member);
  const [rolesOpen, setRolesOpen] = useState(false);

  const joinFacts = memberJoinFacts(member, dir);
  const facts = [
    ...memberFacts({
      member,
      className: dir.classNameOf(member.pledge_class_id),
      classWord: dir.classWord,
      place: dir.placeOf(userId),
      orderWord: dir.orderWord,
    }).filter(
      // "Joined" already says when for a member who joined lately; "Member
      // since" would say it again from the same time.
      (fact) => fact.key !== "since" || joinFacts.length === 0,
    ),
    ...joinFacts,
  ];
  const held = dir.heldRolesOf(member.role_ids ?? []);
  const line = memberLine(member, dir);
  const roleLine = memberRoles(member, dir, rolesOpen);

  // Points: the semester's total and place (the board is readable to every
  // member, as `GET /v1/points/leaderboard` is to anyone with members:view).
  const showsPoints = keepsPoints(member, dir);
  const standings = useStandings(
    showsPoints ? "points" : null,
    "semester",
    dir.pointWords,
  );
  const rank = showsPoints ? standings.rankOf(userId) : null;

  return {
    /**
     * Their nickname in this chapter, which the card shows as their name
     * with the real name muted under it (#8231); `null` for none.
     */
    nickname,
    line,
    bio: member.bio?.trim() || null,
    /**
     * Their facts as their card shows them (`memberCardFacts`), the one
     * place another member is read on either app (Paul, 2026-12-17).
     */
    facts: memberCardFacts(facts),
    details: memberDetails(member.custom_fields),
    phone: facts.find((fact) => fact.key === "phone")?.raw ?? null,
    email: facts.find((fact) => fact.key === "email")?.value ?? null,
    held,
    /**
     * Their title's role, drawn first and filled in its colour; `null` for
     * an alumnus or a member with no office, whose line stays words.
     */
    titleRole: roleLine.titleRole,
    /** The rest of their roles after the title, folded behind "N more". */
    cut: roleLine.cut,
    setRolesOpen,
    // Asked of the roles themselves, as the Directory row's mark is.
    missingBase:
      dir.can.giveRole &&
      member.is_alumni !== true &&
      needsBaseRole(dir.roles, member.role_ids ?? []),
    /**
     * Points, once read, and their place as its hover word ("3rd of 23");
     * `null` hides the row.
     */
    points:
      showsPoints && !standings.isLoading && !standings.isError
        ? {
            total: standings.figure(standings.totalOf(userId)),
            place:
              // Of the board, which leaves some members out.
              rank !== null ? WORDS.placeOf(rank, standings.size) : null,
          }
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
            say.toast(say.failedLine(WORDS.saveFailed, error), "failed"),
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
          say.toast(say.failedLine(WORDS.removeFailed(name), error), "failed"),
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
          else say.toast(startDmFailedTitle(name), "failed");
        },
        onError: (error) =>
          say.toast(say.failedLine(startDmFailedTitle(name), error), "failed"),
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
 * place stays the one row every member sees (`useMemberBody`). `shows` is the
 * card's own answer (`memberHistoryAsked`).
 */
export function useMemberPointsHistory(userId: string, shows: boolean) {
  const access = ledgerAccess(useMyPermissions().data?.permissions);
  const chatOnly = useChatOnly();
  const on = shows && access.canView;
  const read = useMemberPoints(userId, "semester", { enabled: on });
  const words = usePointWords();
  return {
    shown: on,
    canAdjust: on && access.canAdjust && !chatOnly,
    read,
    lines: pointsRecord(read.data, new Date(), words).lines,
  };
}

/**
 * A member's shown nickname for their card (#8231): the profile read's, else
 * the roster's. A Directory row carries `null` (the list read never sends
 * nicknames), so the roster answers until the profile lands and the card
 * doesn't open on the real name and swap. Both reads leave nicknames out
 * while the chapter has them off.
 */
function useMemberNickname(member: MemberPageMember): string | null {
  const roster = useMemberDisplayNames();
  const read = (member as { nickname?: string | null }).nickname;
  const nickname = read?.trim() || roster.nicknameFor(member.user_id);
  return nickname?.trim() || null;
}
