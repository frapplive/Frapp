"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { statusOf } from "@repo/api-sdk";
import { inviteJoinFailureReason } from "@repo/validation";
import { possibleExistingMemberLine, type InviteDetails } from "./invite-card";
import { joinErrorCopy, redeemChapterId } from "./join-errors";
import { arrivedHouse, joinInviteFrom } from "./join-invite";
import type { JoinThen } from "./join-mark";
import { joinRedeemBody } from "./legal-acceptance";
import { actionFailure, type ActionFailure } from "./use-failure-line";
import { useActiveChapterId } from "./use-frapp-client";
import { useHouse } from "./use-house";
import type { RecordInviteStep } from "./use-invite-funnel";
import { useRedeemInvite } from "./use-invites";

/** The invite (`useInviteDetails`), as much of it as the join reads. */
type InviteRead = {
  data: InviteDetails | undefined;
  isError: boolean;
  refetch: () => unknown;
};

/**
 * What the visitor is shown under the heading. Web offers its app first, on a
 * phone's browser, where these end in `existing` or `join`.
 */
export type InviteStep =
  /** Joined here: your room lights. */
  | "arrived"
  /** Already in the chapter: open it. */
  | "member"
  /** The link doesn't work: get another. */
  | "dead"
  /** "Already a member?": someone here has their name (#5775). */
  | "existing"
  /** The ways in or, signed in, Join. */
  | "join";

/** What only an app has: its session, its kept mark, its router. */
export type InviteJoinApp = {
  token: string;
  details: InviteRead;
  /** The signed-in visitor's chapters, once read. */
  memberships: unknown;
  /** Those chapters are still being read, so what a sign-in came back to do waits. */
  membershipsPending: boolean;
  signedIn: boolean;
  isOffline: boolean;
  record: RecordInviteStep;
  /** Read once, on arrival: what a sign-in from this invite came back to do. */
  arrivedThen: () => JoinThen | null;
  /** The mark a way in left (`arrivedThen`'s source). */
  mark: {
    clear: () => void;
    /** Takes it as it is acted on. False when it isn't there any more: nothing is done. */
    take: (then: JoinThen) => boolean;
  };
  /** An `ask` came back, signed in, to a link that is still dead. */
  onAskReturn?: () => void;
  /** Asked before the chapter switches. False stays here. */
  confirmSwitch?: () => Promise<boolean>;
  selectChapter: (chapterId: string) => Promise<unknown>;
  /** The invite is done with: joined, or its chapter opened. */
  onDone?: () => void;
  /** Joined, before the chapter opens. */
  onJoined?: () => void;
  /** The chapter's first screen. */
  goHome: () => void;
  /** Your room, `arrivedBeat` ms after its window lights. */
  goToRoom: () => void;
  arrivedBeat: number;
  /**
   * After "Sign in another way", the next sign-in from here joins by itself.
   * The phone's; web's button waits instead, and spins (#8793).
   */
  joinsAfterSignOut: boolean;
};

/**
 * Joining from an invite (Cutover 4.2, #6560), for web's and the phone's
 * `frapp/onboarding/join/invite-flow.tsx` (#8792): who the visitor is to the
 * chapter, the join and each way it ends, and what a sign-in started here
 * comes back to do. Each app reads the invite and draws it.
 *
 * - The join runs by itself only for a sign-in that left the app's own mark,
 *   so a crafted link never joins anyone.
 * - Joined, your window lights (`house`), and after a beat the flow goes on
 *   to Your room.
 * - Someone who looks like a member under another account is asked first
 *   (`existingLine`, #5775).
 */
export function useInviteJoin(input: InviteJoinApp) {
  const app = useRef(input);
  useEffect(() => {
    app.current = input;
  });
  const { details, signedIn, membershipsPending, arrivedBeat } = input;
  const { mutateAsync } = useRedeemInvite();

  const [arrivedThen] = useState(input.arrivedThen);
  const [localThen, setLocalThen] = useState<JoinThen | null>(null);
  const then = localThen ?? arrivedThen;
  const [busy, setBusy] = useState(() => then === "join");
  const [failure, setFailure] = useState<
    (ActionFailure & { asNew: boolean }) | null
  >(null);
  const [existingLine, setExistingLine] = useState<string | null>(null);
  const [arrived, setArrived] = useState(false);
  // Set while this screen's own join runs. The new membership can be read
  // before the join is done, and the card would turn into "already a member".
  const [moving, setMoving] = useState(false);
  const acted = useRef(false);
  const joining = useRef(false);

  const invite = details.data;
  const memberships: { chapter_id?: string; member_id?: string }[] =
    Array.isArray(input.memberships) ? input.memberships : [];
  const membership = invite
    ? (memberships.find((each) => each.chapter_id === invite.chapter_id) ??
      null)
    : null;
  const isMember = membership !== null;
  const viewerMemberId = moving ? null : membership?.member_id;
  // Already a member: your own house, lit, even on a dead link. The house
  // read is the active chapter's, so it stands in only when that is the
  // invite's chapter.
  const activeChapterId = useActiveChapterId();
  const ownHouseHere =
    isMember && !!invite && activeChapterId === invite.chapter_id;
  const ownHouse = useHouse({ enabled: ownHouseHere });
  const ownHouseData = ownHouseHere ? (ownHouse.data ?? null) : null;
  const joinInvite = useMemo(
    () =>
      invite
        ? joinInviteFrom(invite, { viewerMemberId, ownHouse: ownHouseData })
        : null,
    [invite, viewerMemberId, ownHouseData],
  );

  const enter = useCallback(async (chapterId: string) => {
    app.current.onDone?.();
    await app.current.selectChapter(chapterId);
    app.current.goHome();
  }, []);

  /** Opens a chapter the visitor is already in. */
  const openChapter = useCallback(
    async (chapterId: string) => {
      setBusy(true);
      if (app.current.confirmSwitch && !(await app.current.confirmSwitch())) {
        setBusy(false);
        return;
      }
      await enter(chapterId);
    },
    [enter],
  );

  const join = useCallback(
    async (card: InviteDetails, { asNew = false } = {}) => {
      // A second tap can land before the button holds.
      if (joining.current) return;
      joining.current = true;
      const { isOffline } = app.current;
      setBusy(true);
      setFailure(null);
      try {
        if (app.current.confirmSwitch && !(await app.current.confirmSwitch())) {
          joining.current = false;
          setBusy(false);
          return;
        }
        setMoving(true);
        const result = await mutateAsync(
          joinRedeemBody(app.current.token, { checkExistingMember: !asNew }),
        );
        app.current.record({ step: "joined" });
        app.current.onDone?.();
        app.current.onJoined?.();
        await app.current.selectChapter(
          redeemChapterId(result) ?? card.chapter_id,
        );
        // Your room lights; the flow goes on after a beat.
        setArrived(true);
      } catch (error) {
        joining.current = false;
        setMoving(false);
        const existing = possibleExistingMemberLine(error);
        if (existing) {
          setExistingLine(existing);
          setBusy(false);
          return;
        }
        // Already in, from another tab, device or an earlier visit: open it.
        if (statusOf(error) === 409) {
          await enter(card.chapter_id);
          return;
        }
        app.current.record({
          step: "join-failed",
          reason: inviteJoinFailureReason(statusOf(error), isOffline),
        });
        setFailure({ ...actionFailure(error, joinErrorCopy(error)), asNew });
        setBusy(false);
        // A link that died since the card was read gets the dead card.
        if (statusOf(error) === 410) void app.current.details.refetch();
      }
    },
    [enter, mutateAsync],
  );

  useEffect(() => {
    if (!arrived) return;
    const timer = setTimeout(() => app.current.goToRoom(), arrivedBeat);
    return () => clearTimeout(timer);
  }, [arrived, arrivedBeat]);

  // What a sign-in from this invite came back to do, done once. The mark goes
  // first, so a refresh or a relaunch never repeats it.
  useEffect(() => {
    if (acted.current || then === null) return;
    const { mark, onAskReturn } = app.current;
    if (details.isError) {
      acted.current = true;
      mark.clear();
      // eslint-disable-next-line react-hooks/set-state-in-effect -- acts once on the sign-in's return; each branch starts or releases the hold
      setBusy(false);
      return;
    }
    if (!signedIn || !invite || membershipsPending) return;
    acted.current = true;
    const marked = mark.take(then);
    if (marked && !isMember && then === "join" && invite.state === "live") {
      void join(invite);
      return;
    }
    setBusy(false);
    if (marked && !isMember && then === "ask" && invite.state !== "live") {
      onAskReturn?.();
    }
  }, [
    details.isError,
    invite,
    isMember,
    join,
    membershipsPending,
    signedIn,
    then,
  ]);

  /** A way in was taken here: its return carries on with `next`. */
  const carryOn = useCallback((next: JoinThen) => {
    setLocalThen(next);
    if (next === "join") setBusy(true);
  }, []);

  /** Lets go of a hold whose sign-in never came back. */
  const release = useCallback(() => setBusy(false), []);

  /** "Sign in another way": out of this account, and back to this invite. */
  const signInAnotherWay = useCallback(
    async (signOut: () => Promise<unknown>) => {
      setBusy(true);
      try {
        await signOut();
      } finally {
        if (app.current.joinsAfterSignOut) {
          acted.current = false;
          setLocalThen(null);
        }
        setExistingLine(null);
        setBusy(false);
      }
    },
    [],
  );

  const step: InviteStep = arrived
    ? "arrived"
    : joinInvite?.case === "already-member"
      ? "member"
      : joinInvite && joinInvite.state !== "live"
        ? "dead"
        : existingLine
          ? "existing"
          : "join";

  return {
    step,
    /** The invite as the visitor stands to it; null until it is read. */
    joinInvite,
    /** The house as it stands: your window lit once you're in. */
    house: joinInvite ? arrivedHouse(joinInvite, arrived) : null,
    then,
    /** A way in was taken on this screen, not before it opened. */
    startedHere: localThen !== null,
    busy,
    /** "Kamryn Gavin is already a member of …", when the join asked. */
    existingLine,
    /** Why the join failed, for the app's error toast. */
    failure,
    /** Its Try again: the same join, as a new member if that was the ask. */
    retry: () => {
      if (invite) void join(invite, { asNew: failure?.asNew });
    },
    join: (options?: { asNew?: boolean }) => {
      if (invite) void join(invite, options);
    },
    open: () => {
      if (invite) void openChapter(invite.chapter_id);
    },
    carryOn,
    release,
    signInAnotherWay,
  };
}
