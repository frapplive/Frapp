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

import { useEffect, useRef, useState } from "react";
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
  pastedInviteToken,
  START_WORDS,
  type AnalyticsProperties,
} from "@repo/validation";
import { errorCopy } from "./error-copy";
import {
  inviteSharerName,
  possibleExistingMemberLine,
  type InviteDetails,
} from "./invite-card";
import { joinErrorCopy, redeemChapterId } from "./join-errors";
import { joinRedeemBody } from "./legal-acceptance";
import {
  BARE_ROOM,
  chapterOnTheStreet,
  roomOfAChapter,
  type RoomSoFar,
} from "./start-house";
import {
  type ChapterMembershipSummary,
  useCurrentChapter,
  useListChapters,
} from "./use-chapters";
import { actionFailure, type ActionFailure } from "./use-failure-line";
import { useActiveChapterId } from "./use-frapp-client";
import { useInviteCardViewed, useInviteFunnel } from "./use-invite-funnel";
import { useInviteDetails, useRedeemInvite } from "./use-invites";
import type { NameStepState } from "./use-name-step";

/** How long plain ground waits to be told whose house it is, before Frapp's stands in. */
export const HOUSE_KNOWN_MS = 1_200;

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
  /** False: it isn't open. `onRefused` first, where the server said no. */
  selectChapter: (
    chapterId: string,
    options: { onRefused: () => void },
  ) => Promise<boolean>;
  /** The invite is done with: joined, declined, or its chapter opened. */
  forget: () => void;
  /** The join has landed, before the chapter opens. */
  onJoined?: () => void;
  /** Records an event, once the chapter has said that it may. */
  track: (event: string, properties: AnalyticsProperties) => void;
  go: {
    /** The app, in the chapter just opened. */
    home: () => void;
    /** Where a member was in the app, before the invite. */
    back: () => void;
    /** Find your chapter; signing in, for someone who hasn't. */
    find: () => void;
    /** Another invite's own house. */
    toInvite: (token: string) => void;
  };
};

/**
 * A chapter that has them: this invite's own join put them in, or they were in
 * already.
 */
type Theirs = { chapterId: string; joined: boolean };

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
  // Theirs, and not open yet. Join opens it, and joins nothing twice.
  const [theirs, setTheirs] = useState<Theirs | null>(null);
  // The last join was never answered, so it may have landed.
  const [unanswered, setUnanswered] = useState(false);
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
    // What was asked, refused and left half done was the last account's.
    if (existing !== null) setExisting(null);
    if (failure !== null) setFailure(null);
    if (unanswered) setUnanswered(false);
    if (theirs && !joined) {
      setTheirs(null);
      setHeld(null);
    }
  }

  const invite = held ?? details.data ?? read;
  const memberships =
    signedIn && Array.isArray(chapters.data) ? chapters.data : [];
  const isMember = !held && hasChapter(memberships, invite?.chapter_id);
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
    if (answered)
      app.current.track(ONBOARDING_PROFILE_ANSWERED_EVENT, answered);
  }, [mayTell]);

  const maySwitch = async () =>
    !app.current.confirmSwitch || (await app.current.confirmSwitch());

  /**
   * Into a chapter that has them. One that wouldn't open is said, and keeps
   * the invite, so nobody goes on in the chapter they were in before it.
   */
  async function goInto(chapter: Theirs) {
    let refused = false;
    const opened = await app.current.selectChapter(chapter.chapterId, {
      onRefused: () => {
        refused = true;
      },
    });
    if (opened) {
      app.current.forget();
      if (!chapter.joined) return app.current.go.home();
      setJoined(true);
    } else {
      // Not theirs any more: their chapters say so, read again.
      if (refused) {
        setTheirs(null);
        setHeld(null);
        void chapters.refetch();
      }
      setExisting(null);
      setFailure({
        line: refused ? START_WORDS.chapterRefused : START_WORDS.chapterFailed,
        retry: !refused,
        asNew: false,
      });
      joining.current = false;
    }
    setDoing(false);
  }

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
    joiner.current = { photo, answered };
    if (theirs) return goInto(theirs);
    const failed = (error: unknown) =>
      record({
        step: "join-failed",
        reason: inviteJoinFailureReason(statusOf(error), app.current.offline),
      });
    // The name was saved by the press that asked about it.
    if (!(await maySwitch()) || !(asNew || (await named.save(failed)))) {
      return stay();
    }
    const card = invite;
    setHeld(card);
    const landed = { chapterId: card.chapter_id, joined: true };
    try {
      const result = await redeem.mutateAsync(
        joinRedeemBody(token, { checkExistingMember: !asNew }),
      );
      landed.chapterId = redeemChapterId(result) ?? card.chapter_id;
    } catch (error) {
      const someone = possibleExistingMemberLine(error);
      if (someone) {
        record({ step: "already-member-asked" });
        setExisting(someone);
        return stay();
      }
      const status = statusOf(error);
      setUnanswered(status === undefined || status >= 500);
      if (status === 409) {
        // Already in: by the last press, whose answer was lost, or from
        // another tab, device or an earlier visit.
        landed.joined = unanswered;
      } else {
        const dead = status === 410;
        // A link for one person is used up by the join whose answer was lost.
        const [now, mine] = dead
          ? await Promise.all([details.refetch(), chapters.refetch()])
          : [null, null];
        if (!hasChapter(mine?.data, card.chapter_id)) {
          failed(error);
          // A link that died since it was read says so itself, where a deleted
          // account, refused the same way, finds it alive.
          if (!now?.data || now.data.state === "live") {
            setFailure({
              ...actionFailure(error, joinErrorCopy(error)),
              asNew,
            });
          }
          return stay();
        }
      }
    }
    if (landed.joined) {
      record({ step: "joined" });
      app.current.onJoined?.();
    }
    setTheirs(landed);
    await goInto(landed);
  }

  async function open() {
    if (doing || !invite) return;
    setDoing(true);
    setFailure(null);
    if (await maySwitch()) {
      await goInto({ chapterId: invite.chapter_id, joined: false });
    } else setDoing(false);
  }

  async function signInAnotherWay() {
    if (doing) return;
    setDoing(true);
    setFailure(null);
    try {
      await app.current.signOut();
    } catch (error) {
      // The toast's Try again joins, so this one has none: its button is here.
      setFailure({ line: errorCopy(error), retry: false, asNew: false });
    }
    setDoing(false);
  }

  // Their chapters are read again by the join itself, under the same screen.
  const chaptersPending = signedIn && !held && chapters.isPending;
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
  // Nobody is shown one house and then another, unless the first is a long
  // wait's only sign of life.
  const [longRead, setLongRead] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => setLongRead(true), HOUSE_KNOWN_MS);
    return () => clearTimeout(timer);
  }, []);
  const outside = known
    ? chapterOnTheStreet(known.room, invite.mark_text)
    : FRAPP_HOUSE;
  const leave = (to: "back" | "find") => () => {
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
    /**
     * Where they stand while it is being read: null while it isn't known whose
     * house this is. `onStreet`: back from Apple or Google, who left from there.
     */
    whileReading,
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
      if (doing) return;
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
    back: doing || theirs ? null : before(),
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
    openLink: () => void openOther(extractInviteToken(link)),
    /** What the phone's Paste button read; false when it wasn't an invite. */
    openPasted: (words: string | null) => openOther(pastedInviteToken(words)),
    /** The clipboard couldn't be read. */
    pasteFailed: () => record({ step: "join-failed", reason: "other" }),
  };

  function openOther(pasted: string | null): boolean {
    setWrongLink(!pasted);
    if (!pasted) {
      record({ step: "join-failed", reason: "wrong_link" });
      return false;
    }
    if (pasted !== token) app.current.go.toInvite(pasted);
    else {
      // The same one again: what it says now is the answer.
      setPasting(false);
      typeLink("");
      void details.refetch();
    }
    return true;
  }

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
        return elsewhere ? leave("back") : null;
    }
  }

  function whileReading(onStreet = false): HouseView | null {
    // Someone looking for their chapter is in the bare room already, and
    // someone who has been through this door is on the way to its own.
    const inside = signedIn && (opened || (!chaptersPending && !elsewhere));
    if (inside && !onStreet) return BARE_ROOM;
    return known || longRead ? outside : null;
  }
}

/** Whether a read of someone's chapters has this one in it. */
function hasChapter(
  read: unknown,
  chapterId: string | null | undefined,
): boolean {
  return (
    Array.isArray(read) &&
    (read as readonly ChapterMembershipSummary[]).some(
      (each) => each.chapter_id === chapterId,
    )
  );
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
  };
}
