"use client";

/**
 * Joining a chapter from an invite, the same on web and the phone: that
 * chapter's own house from the street, the ways in, and through its door into
 * a room its people already live in, where your own frame is waiting. Each app
 * draws what this says and passes what only it has (its session, its kept
 * mark, its router); who the visitor is to the chapter, what is asked next,
 * the join and every way it ends are decided here.
 *
 * Signing in never joins by itself, so no link can: it is always a press on
 * Join, which saves the name first, because that is what the chapter reads.
 *
 * A subpath export (`@repo/hooks/use-invite-flow`), like `./founding`.
 */

import { useCallback, useEffect, useRef, useState } from "react";
import { statusOf } from "@repo/api-sdk";
import {
  FRAPP_HOUSE,
  type HouseView,
  type HouseYou,
} from "@repo/house-scene/view";
import {
  extractInviteToken,
  inviteJoinFailureReason,
  ONBOARDING_PROFILE_ANSWERED_EVENT,
  START_WORDS,
  type AnalyticsProperties,
} from "@repo/validation";
import { errorCopy } from "./error-copy";
import { possibleExistingMemberLine, type InviteDetails } from "./invite-card";
import { joinErrorCopy, redeemChapterId } from "./join-errors";
import { inviteSharerName } from "./join-invite";
import { joinRedeemBody } from "./legal-acceptance";
import {
  BARE_ROOM,
  chapterOnTheStreet,
  roomOfAChapter,
  type RoomSoFar,
} from "./start-house";
import { useCurrentChapter, useListChapters } from "./use-chapters";
import { actionFailure, type ActionFailure } from "./use-failure-line";
import { useActiveChapterId } from "./use-frapp-client";
import { useInviteCardViewed, useInviteFunnel } from "./use-invite-funnel";
import { useInviteDetails, useRedeemInvite } from "./use-invites";
import type { NameStepState } from "./use-name-step";

export type InviteStep =
  /** Nothing is said until every read it depends on is in. */
  | "reading"
  /** The invite couldn't be read. */
  | "failed"
  /** It isn't one. */
  | "unknown"
  /** The link doesn't work any more. */
  | "dead"
  /** Another link is being pasted. */
  | "paste"
  /** They are in this chapter already. */
  | "member"
  /** Signed out: the ways in. */
  | "invite"
  /** Signed in before the link was opened: the invite, and its door. */
  | "door"
  /** In the room: who you are, and Join. */
  | "name"
  /** Someone here has their name (#5775). */
  | "existing"
  /** They are in. */
  | "joined";

/** A photo picked before there is a chapter to keep it in. */
export type PhotoInHand = { picked: boolean; send: () => Promise<unknown> };

/** Who is joining: what they typed (`useNameStep`), and their photo. */
export type Joiner = {
  named: Pick<NameStepState, "save" | "answered">;
  photo: PhotoInHand;
};

export type InviteFlowApp = {
  token: string;
  /** The visit its steps are recorded under, each app's own. */
  visitId: string | null;
  /** `reading` until the app knows whether anyone is signed in. */
  session: "reading" | "out" | "in";
  offline: boolean;
  /**
   * That they went in at this door, by a way in or by Continue. An app keeps
   * it beside the invite, because a sign-in can leave the page or the app, and
   * whoever comes back is in the room.
   */
  door: { opened: () => boolean; open: () => void };
  signOut: () => Promise<unknown>;
  /** Asked before the chapter switches. False stays here. */
  confirmSwitch?: () => Promise<boolean>;
  selectChapter: (chapterId: string) => Promise<unknown>;
  /** The invite is done with: joined, declined, or its chapter opened. */
  forget: () => void;
  /** The join has landed, before the chapter opens. */
  onJoined?: () => void;
  /** Records an event, once the chapter has said that it may. */
  track: (event: string, properties: AnalyticsProperties) => void;
  go: {
    /** The app. */
    home: () => void;
    /** Find your chapter; signing in, for someone who hasn't. */
    find: () => void;
    /** Another invite's own house. */
    toInvite: (token: string) => void;
  };
};

export type InviteFlow = ReturnType<typeof useInviteFlow>;

export function useInviteFlow(input: InviteFlowApp) {
  const app = useRef(input);
  useEffect(() => {
    app.current = input;
  });
  const { token, session } = input;
  const signedIn = session === "in";

  const details = useInviteDetails(token);
  const chapters = useListChapters({ enabled: signedIn });
  const redeem = useRedeemInvite();
  const record = useInviteFunnel(token, input.visitId);
  const activeChapterId = useActiveChapterId();

  const [opened, setOpened] = useState(input.door.opened);
  // They were signed out here, so a sign-in is one they made at this house.
  const [wasOut, setWasOut] = useState(false);
  const [pasting, setPasting] = useState(false);
  const [link, setLink] = useState("");
  const [wrongLink, setWrongLink] = useState(false);
  const [doing, setDoing] = useState(false);
  /** "Kamryn Gavin is already a member of …", when the join asked. */
  const [existing, setExisting] = useState<string | null>(null);
  const [failure, setFailure] = useState<
    (ActionFailure & { asNew: boolean }) | null
  >(null);
  // The invite as it was when Join was pressed. A link for one person is used
  // up by the join, and the new membership can be read before it is done, and
  // neither may turn the room into another screen under them.
  const [held, setHeld] = useState<InviteDetails | null>(null);
  const [joined, setJoined] = useState(false);
  // An app drops what it has read as the account changes. The house stays the
  // invite's while that is read again.
  const [read, setRead] = useState<InviteDetails | null>(null);
  if (details.data && details.data !== read) setRead(details.data);
  const joining = useRef(false);
  const joiner = useRef<{
    photo: PhotoInHand | null;
    answered: AnalyticsProperties | null;
  }>({ photo: null, answered: null });

  if (session === "out") {
    if (!wasOut) setWasOut(true);
    // What was asked and refused was the last account's.
    if (existing !== null) setExisting(null);
    if (failure !== null) setFailure(null);
  }

  const invite = held ?? details.data ?? read;
  const memberships =
    signedIn && Array.isArray(chapters.data) ? chapters.data : [];
  const isMember =
    !held && memberships.some((each) => each.chapter_id === invite?.chapter_id);
  // A member of another chapter can go back to it, and has none to find.
  const elsewhere = memberships.length > 0;

  useInviteCardViewed(
    record,
    invite && session !== "reading"
      ? { state: invite.state, signed_in: signedIn }
      : null,
  );

  // Their photo goes to the chapter's own folder, so not before the app has
  // opened the chapter.
  const joinedChapter = joined ? invite?.chapter_id : undefined;
  useEffect(() => {
    if (!joinedChapter || joinedChapter !== activeChapterId) return;
    const { photo } = joiner.current;
    joiner.current.photo = null;
    void photo?.send();
  }, [joinedChapter, activeChapterId]);
  // What came of the name step, the member funnel's second. Nothing is sent
  // for a chapter before it has said whether it may be.
  const chapter = useCurrentChapter({ enabled: joined });
  const mayTell = !!joinedChapter && chapter.data?.id === joinedChapter;
  useEffect(() => {
    if (!mayTell) return;
    const { answered } = joiner.current;
    joiner.current.answered = null;
    if (answered) app.current.track(ONBOARDING_PROFILE_ANSWERED_EVENT, answered);
  }, [mayTell]);

  const enter = useCallback(async (chapterId: string) => {
    app.current.forget();
    await app.current.selectChapter(chapterId);
    app.current.go.home();
  }, []);

  const maySwitch = async () =>
    !app.current.confirmSwitch || (await app.current.confirmSwitch());

  async function join(
    { named, photo }: Joiner,
    { asNew = false }: { asNew?: boolean } = {},
  ) {
    // A second tap can land before the button holds.
    if (joining.current || !invite) return;
    joining.current = true;
    setDoing(true);
    setFailure(null);
    const stay = () => {
      joining.current = false;
      setHeld(null);
      setDoing(false);
    };
    const answered = named.answered(photo.picked);
    // The name was saved by the press that asked about it.
    if (!(await maySwitch()) || !(asNew || (await named.save()))) {
      return stay();
    }
    const card = invite;
    setHeld(card);
    let result: unknown;
    try {
      result = await redeem.mutateAsync(
        joinRedeemBody(token, { checkExistingMember: !asNew }),
      );
    } catch (error) {
      const someone = possibleExistingMemberLine(error);
      if (someone) {
        setExisting(someone);
        return stay();
      }
      const status = statusOf(error);
      // Already in, from another tab, device or an earlier visit: open it.
      if (status === 409) return enter(card.chapter_id);
      record({
        step: "join-failed",
        reason: inviteJoinFailureReason(status, app.current.offline),
      });
      // A link that died since it was read says so itself, where a deleted
      // account, refused the same way, finds it alive.
      const now = status === 410 ? await details.refetch() : null;
      if (!now?.data || now.data.state === "live") {
        setFailure({ ...actionFailure(error, joinErrorCopy(error)), asNew });
      }
      return stay();
    }
    record({ step: "joined" });
    app.current.forget();
    app.current.onJoined?.();
    joiner.current = { photo, answered };
    await app.current.selectChapter(
      redeemChapterId(result) ?? card.chapter_id,
    );
    setJoined(true);
    setDoing(false);
  }

  async function open() {
    if (doing || !invite) return;
    setDoing(true);
    if (await maySwitch()) await enter(invite.chapter_id);
    else setDoing(false);
  }

  async function signInAnotherWay() {
    if (doing) return;
    setDoing(true);
    try {
      await app.current.signOut();
    } catch (error) {
      // The toast's Try again joins, so this one has none: its button is here.
      setFailure({ line: errorCopy(error), retry: false, asNew: false });
    }
    setDoing(false);
  }

  const chaptersPending = signedIn && chapters.isPending;
  const step = stepOf();
  function stepOf(): InviteStep {
    if (joined) return "joined";
    if (session === "reading") return "reading";
    if (pasting) return "paste";
    if (!invite) {
      if (!details.isError) return "reading";
      return statusOf(details.error) === 404 ? "unknown" : "failed";
    }
    const live = invite.state === "live";
    if (chaptersPending) {
      // Just signed in here: the ways in stay up till it is known where to.
      return live && wasOut ? "invite" : "reading";
    }
    if (isMember) return "member";
    if (!live) return "dead";
    if (!signedIn) return "invite";
    if (existing) return "existing";
    return opened ? "name" : "door";
  }

  const known = invite && inviteRoom(invite);
  const outside = known
    ? chapterOnTheStreet(known.room, invite.mark_text)
    : FRAPP_HOUSE;
  const leave = (to: "home" | "find") => () => {
    app.current.forget();
    app.current.go[to]();
  };

  return {
    step,
    /** The invite, in words; null until it is read. */
    card: invite && inviteCardWords(invite),
    /** The house from outside, for every step but the room's. */
    street:
      // Up to its door, with the other link in hand.
      step === "paste" && known
        ? ({ ...outside, place: "porch" } satisfies HouseView)
        : outside,
    /** Where they stand while it is being read. */
    whileReading: whileReading(),
    /** The chapter's room, with your own frame as it stands. */
    room: (you: HouseYou): HouseView =>
      known
        ? {
            ...roomOfAChapter(known.room, {
              people: known.people,
              you,
              isIn: joined,
            }),
            // The same flag, for someone walked in from the street.
            letters: outside.letters,
          }
        : BARE_ROOM,

    /** A way in was used, or Continue: whoever is signed in is in the room. */
    goIn: () => {
      input.door.open();
      setOpened(true);
    },
    record,

    /** Something is on its way, and every button holds. */
    doing,
    /** Joined, and what came of it is told: nothing is lost by leaving. */
    told: mayTell,
    join: (who: Joiner, options?: { asNew?: boolean }) =>
      void join(who, options),
    /** Why the join failed, for the app's error toast. */
    failure,
    existing,
    signInAnotherWay: () => void signInAnotherWay(),
    open: () => void open(),

    /** One step back, or null where nothing is behind or one is on its way. */
    back: doing ? null : before(),
    /** The quiet way out, for someone in no chapter. */
    findAnother: elsewhere ? null : leave("find"),

    /** The invite couldn't be read: what is said, and reading it again. */
    unread: details.isError
      ? {
          line: errorCopy(details.error),
          retrying: details.isFetching,
          retry: () => void details.refetch(),
        }
      : null,

    paste: () => setPasting(true),
    link,
    typeLink,
    /** Under the field, until it is typed in again. */
    linkError: wrongLink ? START_WORDS.badLink : null,
    openLink: () => {
      const pasted = extractInviteToken(link);
      setWrongLink(!pasted);
      if (!pasted) return;
      if (pasted !== token) return app.current.go.toInvite(pasted);
      // The same one again: what it says now is the answer.
      setPasting(false);
      typeLink("");
      void details.refetch();
    },
  };

  function typeLink(next: string) {
    setLink(next);
    setWrongLink(false);
  }

  function before(): (() => void) | null {
    switch (step) {
      case "paste":
        return () => {
          setPasting(false);
          typeLink("");
        };
      case "existing":
        return () => setExisting(null);
      case "name":
        return () => setOpened(false);
      case "reading":
      case "joined":
        return null;
      default:
        return elsewhere ? leave("home") : null;
    }
  }

  function whileReading(): HouseView {
    // Someone looking for their chapter is in the bare room already, and
    // someone who has been through this door is on the way to its own.
    const inside = signedIn && (opened || (!chaptersPending && !elsewhere));
    return inside ? BARE_ROOM : outside;
  }
}

/** What hangs in the chapter's room: only what the invite itself tells. */
function inviteRoom(invite: InviteDetails): {
  room: RoomSoFar;
  people: HouseView["people"];
} {
  return {
    room: {
      accent: invite.accent_color,
      name: invite.chapter_name,
      school: invite.school_short ?? invite.university,
      designation: invite.designation,
      foundedYear: invite.founded_year,
    },
    people: (invite.house?.members ?? []).map(
      ({ id, initials, avatar_url }) => ({ id, initials, photo: avatar_url }),
    ),
  };
}

export type InviteCardWords = {
  chapter: string;
  school: string;
  /**
   * Whose copy of the link this is, while they are still in the chapter: the
   * name of someone who has left is never shown again.
   */
  sharer: { name: string; title: string | null; photo: string | null } | null;
  title: string;
  line: string;
  /** What a link that doesn't work says instead. */
  dead: { title: string; line: string | null };
};

export function inviteCardWords(invite: InviteDetails): InviteCardWords {
  const chapter = invite.chapter_name;
  const name = inviteSharerName(invite.sharer);
  const first = invite.sharer?.first_name?.trim();
  return {
    chapter,
    school: invite.university,
    sharer: name
      ? {
          name,
          title: invite.sharer?.role_title ?? null,
          photo: invite.sharer?.avatar_url ?? null,
        }
      : null,
    title: first
      ? START_WORDS.invited(first, chapter)
      : START_WORDS.invitedBy(chapter),
    line: START_WORDS.inside(invite.member_count),
    dead:
      invite.state === "locked"
        ? { title: START_WORDS.lockedLink(chapter), line: null }
        : { title: START_WORDS.deadLink, line: START_WORDS.deadLinkLine },
  };
}
