"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import QRCode from "qrcode";
import { codeOf, statusOf } from "@repo/api-sdk";
import {
  askForLinkHref,
  askForNewLinkCopy,
  deadInviteCopy,
  EXISTING_MEMBER_COPY,
  joinErrorCopy,
  joinFirstName,
  joinInviteFrom,
  joinRedeemBody,
  possibleExistingMemberLine,
  redeemChapterId,
  useAccessibleChapters,
  useAskForNewLink,
  useCurrentUser,
  useInviteCardViewed,
  useInviteDetails,
  useInviteFunnel,
  useRedeemInvite,
  type InviteDetails,
  type JoinInvite,
} from "@repo/hooks";
import type { HouseInput, HouseState } from "@repo/hooks/house-layout";
import {
  inviteJoinFailureReason,
  JOIN_WORDS,
  openInAppUrl,
} from "@repo/validation";
import { timing } from "@repo/theme/tokens";
import { useAppInstall } from "@/lib/app-install";
import {
  clearJoinMark,
  inviteVisitId,
  joinPathWithoutThen,
  joinReturnPath,
  joinThenFor,
  readJoinThen,
  rememberJoinMark,
  WELCOME_PATH,
  type JoinThen,
} from "@/lib/auth/join-visit";
import { useSelectChapter } from "@/lib/auth/select-chapter";
import { signOutCurrentSession } from "@/lib/auth/session";
import { useNetwork } from "@/lib/providers/network-provider";
import { usePhonePlatform } from "@/lib/use-phone-platform";
import { HOME_PATH } from "../../routes";
import { useConfirmDropUploads } from "../../shell/confirm-drop-uploads";
import { Button } from "../../ui/button";
import { Face } from "../../ui/face";
import { ErrorCard } from "../../ui/states";
import { House } from "../house";
import { JoinFrame, JoinHeading } from "./join-frame";
import { useJoinSession } from "./join-session";
import { OtherLinkForm } from "./other-link-form";
import { SignInWays, TermsLine } from "./sign-in-ways";

/**
 * `/join` opened with an invite (Cutover 4.2, #6560; boards `M-Join` 1,
 * `N-InviteStates`, `N-WebDesktop`'s laptop invite): the chapter's house
 * before any account, "<Sharer> saved you a seat", and the ways in, where one
 * tap is the sign-in and the join together. Replaces today's invite card
 * (`components/join/join-with-invite.tsx`) for a previewer, on the same
 * rules:
 *
 * - A way in returns here marked `then=join`, and the join runs only when
 *   this browser also left its own mark (`joinThenFor`), so a crafted link
 *   never joins anyone. The mark is read once on arrival and taken off the
 *   address. The only gate above this page is the preview switch, which
 *   hands the same address, mark included, to today's page if it refuses.
 * - Joined, your room lights with your face and a ring (`arriving`), the
 *   count turns over, and after a beat the flow goes on to Your room.
 * - Already in the chapter: your room lit, "Open <chapter>", never a second
 *   sign-in. Someone who looks like a member under another account is asked
 *   first (#5775).
 * - A dead link: the house greyed, no counts and no faces. On a phone,
 *   "Text <sharer>" opens Messages with the ask typed; on a laptop the ask
 *   goes to them as a notification, as today.
 * - On a phone's browser the app is the only way in (2026-11-21): Open in
 *   the app, and Get it.
 */
export function InviteFlow({ token }: { token: string }) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { isOffline } = useNetwork();
  const selectChapter = useSelectChapter();
  const { confirmDrop, dialog: confirmDropDialog } = useConfirmDropUploads();
  const redeem = useRedeemInvite();
  const ask = useAskForNewLink();
  const details = useInviteDetails(token);
  const session = useJoinSession();
  const signedIn = session.state === "signed-in";
  const me = useCurrentUser({ enabled: signedIn });
  const chapters = useAccessibleChapters({ enabled: signedIn });
  const [visitId] = useState(() => inviteVisitId(token));
  const record = useInviteFunnel(token, visitId);
  const phone = usePhonePlatform();
  const { app, installUrl } = useAppInstall(phone);

  // Read once, on arrival: what a sign-in from this page came back to do.
  const [arrivedThen] = useState(() => joinThenFor(token, searchParams));
  const [localThen, setLocalThen] = useState<JoinThen | null>(null);
  const then = localThen ?? arrivedThen;
  const [busy, setBusy] = useState(() => then === "join");
  const [joinError, setJoinError] = useState<string | null>(null);
  const [existingLine, setExistingLine] = useState<string | null>(null);
  const [arrived, setArrived] = useState(false);
  const [askOpen, setAskOpen] = useState(false);
  const [asked, setAsked] = useState(false);
  const [askError, setAskError] = useState<string | null>(null);
  const [pasteOpen, setPasteOpen] = useState(false);
  const acted = useRef(false);

  // The mark comes off the address at once, so a refresh or Back never
  // repeats it (lesson 212: read and strip a return before anything else).
  useEffect(() => {
    if (readJoinThen(searchParams)) {
      router.replace(joinPathWithoutThen(searchParams));
    }
    // Once, on arrival.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const invite = details.data;
  const memberships = Array.isArray(chapters.data) ? chapters.data : [];
  const membership = invite
    ? (memberships.find((each) => each.chapter_id === invite.chapter_id) ??
      null)
    : null;
  const joinInvite = useMemo(
    () =>
      invite
        ? joinInviteFrom(invite, { viewerMemberId: membership?.member_id })
        : null,
    [invite, membership?.member_id],
  );

  useInviteCardViewed(
    record,
    invite && (session.state === "signed-out" || signedIn)
      ? { state: invite.state, signed_in: signedIn }
      : null,
  );

  const goOn = useCallback(
    (to: string) => {
      router.replace(to);
      router.refresh();
    },
    [router],
  );

  const openChapter = useCallback(
    async (chapterId: string) => {
      setBusy(true);
      if (!(await confirmDrop("switch"))) {
        setBusy(false);
        return;
      }
      await selectChapter(chapterId);
      goOn(HOME_PATH);
    },
    [confirmDrop, goOn, selectChapter],
  );

  const join = useCallback(
    async (card: InviteDetails, { asNew = false } = {}) => {
      setBusy(true);
      setJoinError(null);
      try {
        // Joining switches chapter, which ends this tab's bulk upload.
        if (!(await confirmDrop("switch"))) {
          setBusy(false);
          return;
        }
        const result = await redeem.mutateAsync(
          joinRedeemBody(token, { checkExistingMember: !asNew }),
        );
        record({ step: "joined" });
        await selectChapter(redeemChapterId(result) ?? card.chapter_id);
        // Your room lights; the flow goes on after a beat.
        setArrived(true);
      } catch (error) {
        const existing = possibleExistingMemberLine(error);
        if (existing) {
          setExistingLine(existing);
          setBusy(false);
          return;
        }
        // Already in, from another tab or an earlier visit: open it.
        if (statusOf(error) === 409) {
          await selectChapter(card.chapter_id);
          goOn(HOME_PATH);
          return;
        }
        record({
          step: "join-failed",
          reason: inviteJoinFailureReason(statusOf(error), isOffline),
        });
        setJoinError(joinErrorCopy(error));
        setBusy(false);
        if (statusOf(error) === 410) void details.refetch();
      }
    },
    [confirmDrop, details, goOn, isOffline, record, redeem, selectChapter, token],
  );

  useEffect(() => {
    if (!arrived) return;
    const timer = window.setTimeout(() => goOn(WELCOME_PATH), timing.arrivedBeat);
    return () => window.clearTimeout(timer);
  }, [arrived, goOn]);

  const askForLink = useCallback(async () => {
    setAskError(null);
    try {
      await ask.mutateAsync(token);
      record({ step: "new-link-asked" });
      setAsked(true);
    } catch (error) {
      const code = codeOf(error);
      if (code === "invite.still_live") return;
      if (code === "invite.already_member") {
        void chapters.refetch();
        return;
      }
      setAskError(
        isOffline
          ? "You're offline. Reconnect, then ask again."
          : "Couldn't send that. Try again in a moment.",
      );
    }
  }, [ask, chapters, isOffline, record, token]);

  // What a sign-in from this page came back to do, done once.
  useEffect(() => {
    if (acted.current || then === null) return;
    if (details.isError) {
      acted.current = true;
      clearJoinMark();
      // eslint-disable-next-line react-hooks/set-state-in-effect -- acts once on the sign-in's return; each branch starts or releases the hold
      setBusy(false);
      return;
    }
    if (!signedIn || !invite || chapters.isLoading) return;
    acted.current = true;
    clearJoinMark();
    if (membership) {
      setBusy(false);
    } else if (then === "join" && invite.state === "live") {
      void join(invite);
    } else {
      setBusy(false);
      if (then === "ask" && invite.state !== "live") void askForLink();
    }
  }, [
    askForLink,
    chapters.isLoading,
    details.isError,
    invite,
    join,
    membership,
    signedIn,
    then,
  ]);

  const signedInHere = useCallback(
    (next: JoinThen) => {
      setLocalThen(next);
      if (next === "join") setBusy(true);
      session.recheck();
    },
    [session],
  );

  const signInAnotherWay = useCallback(async () => {
    setBusy(true);
    try {
      await signOutCurrentSession({ scope: "local" });
    } finally {
      setExistingLine(null);
      setBusy(false);
      session.recheck();
    }
  }, [session]);

  // ── Reading the invite or the session ──────────────────────────────────
  if (details.isLoading || session.state === "checking") {
    return <JoinHolding />;
  }

  if (details.isError) {
    if (statusOf(details.error) === 404) {
      return (
        <JoinFrame
          label={JOIN_WORDS.unknownTitle}
          heading={
            <JoinHeading
              gold
              eyebrow={JOIN_WORDS.noChapterEyebrow}
              title={JOIN_WORDS.unknownTitle}
              line={JOIN_WORDS.unknownLine}
            />
          }
          house={(width) => <House state="outline" width={width} />}
          panel={<OtherLinkForm />}
        />
      );
    }
    return (
      <JoinFrame
        label={JOIN_WORDS.noChapterEyebrow}
        heading={null}
        house={(width) => <House state="outline" width={width} />}
        panel={
          <ErrorCard
            error={details.error}
            retrying={details.isFetching}
            onRetry={() => void details.refetch()}
          />
        }
      />
    );
  }

  if (session.state === "failed") {
    return (
      <JoinFrame
        label={JOIN_WORDS.noChapterEyebrow}
        heading={null}
        house={(width) => <House state="outline" width={width} />}
        panel={<ErrorCard onRetry={session.recheck} />}
      />
    );
  }

  if (!invite || !joinInvite) return null;

  const firstName = joinFirstName(
    (me.data as { display_name?: string | null } | undefined)?.display_name,
  );
  const memberCase = joinInvite.case === "already-member";
  const live = invite.state === "live";
  const offerApp =
    phone !== null && live && then === null && !memberCase && !arrived;

  const heading = (
    <InviteHeading invite={invite} joinInvite={joinInvite} firstName={firstName} />
  );

  // The house as it stands: your room lit with your face once you're in.
  const house = arrivedHouse(joinInvite, arrived ? me.data : null);
  const drawHouse = (width: number) => (
    <House
      input={house.input}
      state={house.state}
      chapter={{ name: invite.mark_text ?? invite.chapter_name }}
      width={width}
    />
  );

  const counts = joinInvite.home;
  const countLine = (text: string) => (
    <p className="fr:m-0 fr:text-center fr:text-meta fr:text-text-muted">{text}</p>
  );

  let panel: React.ReactNode;
  if (arrived) {
    panel = counts
      ? countLine(JOIN_WORDS.homeCount(counts.home + 1, counts.of))
      : null;
  } else if (memberCase) {
    panel = (
      <>
        {counts ? countLine(JOIN_WORDS.homeCount(counts.home, counts.of)) : null}
        <Button
          variant="main"
          className="fr:w-full"
          pending={busy}
          onClick={() => void openChapter(invite.chapter_id)}
        >
          {JOIN_WORDS.open(invite.chapter_name)}
        </Button>
      </>
    );
  } else if (!live) {
    panel = (
      <DeadPanel
        invite={invite}
        joinInvite={joinInvite}
        onPhone={phone !== null}
        signedIn={signedIn}
        asked={asked}
        asking={ask.isPending}
        askError={askError}
        askOpen={askOpen}
        onAskOpen={() => setAskOpen(true)}
        onAsk={() => void askForLink()}
        pasteOpen={pasteOpen}
        onPasteOpen={() => setPasteOpen(true)}
        signIn={
          <SignInWays
            returnTo={joinReturnPath(searchParams, "ask")}
            onStart={() => rememberJoinMark(token, "ask")}
            onSignedIn={() => signedInHere("ask")}
            record={record}
          />
        }
      />
    );
  } else if (offerApp) {
    panel = (
      <>
        {countLine(JOIN_WORDS.phoneLine(app.name))}
        <Button asChild variant="main" className="fr:w-full">
          <a href={openInAppUrl(phone, token, app)}>{JOIN_WORDS.openInApp(app.name)}</a>
        </Button>
        {installUrl ? (
          <Button asChild className="fr:w-full">
            <a href={installUrl} target="_blank" rel="noopener noreferrer">
              {JOIN_WORDS.getApp(app.name)}
            </a>
          </Button>
        ) : null}
      </>
    );
  } else if (existingLine) {
    panel = (
      <>
        <p className="fr:m-0 fr:text-label fr:font-semibold fr:text-text">
          {EXISTING_MEMBER_COPY.title}
        </p>
        <p className="fr:m-0 fr:text-meta fr:text-text-muted">{existingLine}</p>
        <Button
          variant="main"
          className="fr:w-full"
          disabled={busy}
          onClick={() => void signInAnotherWay()}
        >
          {EXISTING_MEMBER_COPY.signInOther}
        </Button>
        <Button
          className="fr:w-full"
          pending={busy}
          onClick={() => void join(invite, { asNew: true })}
        >
          {EXISTING_MEMBER_COPY.joinAsNew}
        </Button>
        <JoinErrorLine error={joinError} />
        <TermsLine />
      </>
    );
  } else {
    const line = invitePanelLine(joinInvite);
    panel = (
      <>
        {line ? countLine(line) : null}
        {signedIn ? (
          <>
            <Button
              variant="main"
              className="fr:w-full"
              pending={busy}
              onClick={() => void join(invite)}
            >
              {busy
                ? JOIN_WORDS.joining(invite.chapter_name)
                : JOIN_WORDS.join(invite.chapter_name)}
            </Button>
            <JoinErrorLine error={joinError} />
            <TermsLine />
          </>
        ) : (
          <SignInWays
            returnTo={joinReturnPath(searchParams, "join")}
            onStart={() => rememberJoinMark(token, "join")}
            onSignedIn={() => signedInHere("join")}
            record={record}
          />
        )}
        {phone === null && !signedIn ? <PhoneInstead token={token} /> : null}
      </>
    );
  }

  return (
    <>
      <JoinFrame
        label={invite.chapter_name}
        heading={heading}
        house={drawHouse}
        panel={panel}
      />
      {confirmDropDialog}
    </>
  );
}

/** The house the invite draws, or, once joined, with your face in your room. */
export function arrivedHouse(
  joinInvite: JoinInvite,
  me: unknown,
): { input: HouseInput; state: HouseState } {
  const live = joinInvite.houseState === "lit";
  if (!me || !live) {
    return {
      input: joinInvite.house,
      state:
        joinInvite.case === "already-member" || !live
          ? joinInvite.houseState
          : "building",
    };
  }
  const user = me as {
    id?: string;
    display_name?: string | null;
    avatar_url?: string | null;
  };
  const you = "you";
  return {
    input: {
      ...joinInvite.house,
      residents: [
        ...joinInvite.house.residents,
        {
          id: you,
          name: user.display_name ?? null,
          photo: user.avatar_url ?? null,
          classId: null,
          joinedAt: new Date().toISOString(),
          userId: user.id ?? null,
        },
      ],
      viewer: { memberId: you },
    },
    state: "arriving",
  };
}

/** The line over the ways in, by case. */
export function invitePanelLine(joinInvite: JoinInvite): string | null {
  if (joinInvite.case === "months-later" && joinInvite.newestClass) {
    const { name, movedIn, of } = joinInvite.newestClass;
    return JOIN_WORDS.classLine(name, movedIn, of);
  }
  const counts = joinInvite.home;
  return counts ? JOIN_WORDS.homeLine(counts.home, counts.of) : null;
}

function InviteHeading({
  invite,
  joinInvite,
  firstName,
}: {
  invite: InviteDetails;
  joinInvite: JoinInvite;
  firstName: string | null;
}) {
  const eyebrow = JOIN_WORDS.eyebrow(invite.chapter_name, invite.university);
  const sharer = joinInvite.sharerName;
  const sharerFace = sharer ? (
    <Face name={sharer} src={joinInvite.sharer?.avatar_url ?? null} size="small" />
  ) : (
    <Face name={invite.chapter_name} shape="thing" size="small" />
  );
  switch (joinInvite.case) {
    case "already-member": {
      // Your own room in the card's house: when you moved in, and your floor.
      const viewer = joinInvite.house.viewer;
      const mine =
        viewer && "memberId" in viewer
          ? joinInvite.house.residents.find((room) => room.id === viewer.memberId)
          : undefined;
      const floor = joinInvite.house.classes.find(
        (klass) => klass.id === mine?.classId,
      );
      return (
        <JoinHeading
          eyebrow={eyebrow}
          title={JOIN_WORDS.memberTitle(firstName)}
          line={
            mine
              ? JOIN_WORDS.memberLine(mine.joinedAt, floor?.name ?? null)
              : invite.chapter_name
          }
        />
      );
    }
    case "expired":
      return (
        <JoinHeading
          eyebrow={eyebrow}
          title={JOIN_WORDS.expiredTitle}
          lead={sharerFace}
          line={
            sharer
              ? JOIN_WORDS.expiredSharerLine(sharer, invite.sent_at)
              : JOIN_WORDS.chapterLine(invite.chapter_name, invite.member_count)
          }
        />
      );
    case "no-sharer":
      return (
        <JoinHeading
          eyebrow={eyebrow}
          title={JOIN_WORDS.noSharerTitle}
          lead={sharerFace}
          line={JOIN_WORDS.chapterLine(invite.chapter_name, invite.member_count)}
        />
      );
    default:
      return (
        <JoinHeading
          eyebrow={eyebrow}
          title={JOIN_WORDS.liveTitle(sharer ?? invite.chapter_name)}
          lead={sharerFace}
          line={JOIN_WORDS.sharerLine(
            sharer ?? invite.chapter_name,
            joinInvite.sharer?.role_title ?? null,
            invite.sent_at,
          )}
        />
      );
  }
}

/**
 * A dead link's panel (`N-InviteStates`' first): "Your room is still here",
 * and one white button to ask the sharer for a fresh link.
 */
function DeadPanel({
  invite,
  joinInvite,
  onPhone,
  signedIn,
  asked,
  asking,
  askError,
  askOpen,
  onAskOpen,
  onAsk,
  pasteOpen,
  onPasteOpen,
  signIn,
}: {
  invite: InviteDetails;
  joinInvite: JoinInvite;
  onPhone: boolean;
  signedIn: boolean;
  asked: boolean;
  asking: boolean;
  askError: string | null;
  askOpen: boolean;
  onAskOpen: () => void;
  onAsk: () => void;
  pasteOpen: boolean;
  onPasteOpen: () => void;
  signIn: React.ReactNode;
}) {
  const sharer = joinInvite.sharerName;
  const copy = deadInviteCopy(invite);
  const askCopy = askForNewLinkCopy(invite);
  const line = (
    <p className="fr:m-0 fr:text-center fr:text-meta fr:text-text-muted">
      {JOIN_WORDS.expiredLine(sharer)}
    </p>
  );
  if (pasteOpen) {
    return (
      <>
        {line}
        <OtherLinkForm />
      </>
    );
  }
  const haveLink = (
    <Button
      variant="quiet"
      className="fr:w-full fr:border-transparent fr:bg-transparent"
      onClick={onPasteOpen}
    >
      {JOIN_WORDS.haveLink}
    </Button>
  );
  // On a phone, Messages opens with the ask typed.
  if (onPhone) {
    return (
      <>
        {line}
        <Button asChild variant="main" className="fr:w-full">
          <a href={askForLinkHref(JOIN_WORDS.askText(invite.chapter_name))}>
            {JOIN_WORDS.textSharer(sharer)}
          </a>
        </Button>
        {haveLink}
      </>
    );
  }
  // On a laptop, the sharer is told by name, which needs an account.
  if (asked) {
    return (
      <>
        {line}
        <p role="status" className="fr:m-0 fr:text-center fr:text-meta fr:text-ok">
          {askCopy.sent}
        </p>
      </>
    );
  }
  if (!signedIn && askOpen) {
    return (
      <>
        <p className="fr:m-0 fr:text-meta fr:text-text-muted">{askCopy.signedOutHint}</p>
        {signIn}
      </>
    );
  }
  return (
    <>
      {line}
      <Button
        variant="main"
        className="fr:w-full"
        pending={asking}
        onClick={signedIn ? onAsk : onAskOpen}
      >
        {copy.ask}
      </Button>
      {askError ? (
        <p role="alert" className="fr:m-0 fr:text-center fr:text-meta fr:text-bad">
          {askError}
        </p>
      ) : (
        <p className="fr:m-0 fr:text-center fr:text-caption fr:text-text-faint">
          {askCopy.hint}
        </p>
      )}
      {haveLink}
    </>
  );
}

function JoinErrorLine({ error }: { error: string | null }) {
  return error ? (
    <p role="alert" className="fr:m-0 fr:text-center fr:text-meta fr:text-bad">
      {error}
    </p>
  ) : null;
}

/** The screen while the invite and the session are read: the outline, quiet. */
export function JoinHolding() {
  return (
    <JoinFrame
      label={JOIN_WORDS.noChapterEyebrow}
      heading={null}
      house={(width) => <House state="outline" width={width} />}
      panel={null}
    />
  );
}

/**
 * "On your phone instead" (`N-WebDesktop`): this seat's link as a code a
 * phone scans, for anyone who'd rather join in the app, as most do.
 */
function PhoneInstead({ token }: { token: string }) {
  const [qr, setQr] = useState<string | null>(null);
  useEffect(() => {
    let live = true;
    const url = new URL("/join", window.location.origin);
    url.searchParams.set("token", token);
    QRCode.toDataURL(url.toString(), { width: 256, margin: 1, errorCorrectionLevel: "M" })
      .then((data) => {
        if (live) setQr(data);
      })
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [token]);
  if (!qr) return null;
  return (
    <div className="fr:mt-2 fr:flex fr:items-center fr:gap-4 fr:rounded-group fr:border fr:border-line fr:bg-raised fr:p-3">
      {/* eslint-disable-next-line @next/next/no-img-element -- a QR code drawn here, as a data address */}
      <img
        src={qr}
        alt=""
        className="fr:block fr:size-qr-code-small fr:shrink-0 fr:rounded-tile"
      />
      <div className="fr:flex fr:min-w-0 fr:flex-col fr:gap-0.5">
        <p className="fr:m-0 fr:text-label fr:font-semibold fr:text-text">
          {JOIN_WORDS.phoneInsteadTitle}
        </p>
        <p className="fr:m-0 fr:text-meta fr:text-text-muted">
          {JOIN_WORDS.phoneInsteadLine}
        </p>
      </div>
    </div>
  );
}
