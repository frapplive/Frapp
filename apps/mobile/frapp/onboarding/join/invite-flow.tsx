import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Linking } from "react-native";
import * as ExpoLinking from "expo-linking";
import { useRouter } from "expo-router";
import { statusOf } from "@repo/api-sdk";
import {
  arrivedHouse,
  askForLinkHref,
  EXISTING_MEMBER_COPY,
  invitePanelLine,
  joinErrorCopy,
  joinFirstName,
  joinInviteFrom,
  joinRedeemBody,
  possibleExistingMemberLine,
  redeemChapterId,
  useActiveChapterId,
  useCurrentUser,
  useHouse,
  useInviteCardViewed,
  useInviteDetails,
  useInviteFunnel,
  useListChapters,
  useRedeemInvite,
  type InviteDetails,
  type JoinInvite,
} from "@repo/hooks";
import { inviteJoinFailureReason, JOIN_WORDS } from "@repo/validation";
import { useAuthSession } from "@/lib/auth-session";
import { useConnection } from "@/lib/connection/use-connection";
import { successHaptic } from "@/lib/haptics";
import {
  clearRememberedInviteThen,
  consumeRememberedInviteToken,
  inviteKeptThroughSignOut,
  keepInviteThroughSignOut,
  peekInviteTokenFromLink,
  peekRememberedInviteThen,
  peekRememberedInviteToken,
  rememberInviteToken,
  takeInviteTokenFromLink,
  type JoinThen,
} from "@/lib/onboarding/invite-token";
import { inviteVisitId } from "@/lib/onboarding/invite-visit";
import { useSelectChapter } from "@/lib/select-chapter";
import { timing } from "../../theme";
import { HOME_PATH } from "../../shell/places";
import { Button } from "../../ui/button";
import { Face } from "../../ui/face";
import {
  actionFailure,
  type ActionFailure,
  useFailureToast,
} from "../../ui/failure-toast";
import { ErrorCard } from "../../ui/states";
import { House } from "../house";
import { JoinFrame, JoinHeading, JoinHolding, PanelLine } from "./join-frame";
import { WELCOME_FLOW_PATH } from "./join-paths";
import { OtherLinkForm } from "./other-link-form";
import { SignInWays, TermsLine } from "./sign-in-ways";

/**
 * `/join` opened with an invite, on the phone (Cutover 4.2, #6560;
 * boards `M-Join` 1 and `N-InviteStates`): the chapter's house before any
 * account, "<Sharer> saved you a seat", and the ways in, where one tap is
 * the sign-in and the join together. Web's `invite-flow.tsx`, case for case
 * and word for word, on today's phone rules
 * (`components/onboarding/join-with-invite.tsx`):
 *
 * - A way in remembers the invite marked `join` (`rememberInviteToken`),
 *   and that mark is what joins: a sign-in can leave the app, and the
 *   screen may mount again while the session settles, so the mark rides on
 *   the phone rather than in this screen's state. A crafted link never
 *   joins anyone.
 * - Joined, your window lights with a ring (`arriving`), the
 *   count turns over, and after a beat (`timing.arrivedBeat`) the flow goes
 *   on to Your room.
 * - Already in the chapter: your room lit, "Open <chapter>", never a second
 *   sign-in. Someone who looks like a member under another account is asked
 *   first (#5775).
 * - A dead link: the house greyed, no counts; "Text <sharer>"
 *   opens Messages with the ask typed (`askForLinkHref`).
 *
 * Nothing says what the visitor has until every read it depends on is in
 * (the invite, the session, and once signed in their chapters and name):
 * until then it is the quiet outline.
 */
export function InviteFlow({ token }: { token: string }) {
  const router = useRouter();
  const { status, signOut, callbackError } = useAuthSession();
  const { isOffline } = useConnection();
  const selectChapter = useSelectChapter();
  const redeem = useRedeemInvite();
  const details = useInviteDetails(token);
  const signedIn = status === "authenticated";
  const me = useCurrentUser({ enabled: signedIn });
  const chapters = useListChapters({ enabled: signedIn });
  const [visitId] = useState(() => inviteVisitId(token));
  const record = useInviteFunnel(token, visitId);

  // What a sign-in from this screen came back to do, read once on arrival.
  const [arrivedThen] = useState<JoinThen | null>(() =>
    peekRememberedInviteToken() === token ? peekRememberedInviteThen() : null,
  );
  const [localThen, setLocalThen] = useState<JoinThen | null>(null);
  const then = localThen ?? arrivedThen;
  const [busy, setBusy] = useState(() => then === "join");
  const [joinFailure, setJoinFailure] = useState<
    (ActionFailure & { asNew: boolean }) | null
  >(null);
  const [existingLine, setExistingLine] = useState<string | null>(null);
  const [arrived, setArrived] = useState(false);
  // Set while this screen's own join runs. The new membership can be read
  // before the join is done, and the card would turn into "already a member".
  const [moving, setMoving] = useState(false);
  const [pasteOpen, setPasteOpen] = useState(false);
  const acted = useRef(false);
  const joining = useRef(false);

  const invite = details.data;
  const memberships = Array.isArray(chapters.data) ? chapters.data : [];
  const membership = invite
    ? (memberships.find((each) => each.chapter_id === invite.chapter_id) ??
      null)
    : null;
  const viewerMemberId = moving ? null : membership?.member_id;
  // Already a member: your own house, lit, even on a dead link. The house
  // read is the active chapter's, so it stands in only when that is the
  // invite's chapter.
  const activeChapterId = useActiveChapterId();
  const ownHouseHere =
    !!membership && !!invite && activeChapterId === invite.chapter_id;
  const ownHouse = useHouse({ enabled: ownHouseHere });
  const ownHouseData = ownHouseHere ? (ownHouse.data ?? null) : null;
  const joinInvite = useMemo(
    () =>
      invite
        ? joinInviteFrom(invite, {
            viewerMemberId,
            ownHouse: ownHouseData,
          })
        : null,
    [invite, viewerMemberId, ownHouseData],
  );

  // The link that opened the app, once it has landed here: marked handled,
  // as today's join screen marks it, so `useURL` (which keeps answering
  // with the launch link for the life of the process) never brings this
  // invite back after it is joined or declined.
  const launchUrl = ExpoLinking.useURL();
  useEffect(() => {
    if (peekInviteTokenFromLink(launchUrl) === token) {
      takeInviteTokenFromLink(launchUrl);
    }
  }, [launchUrl, token]);

  // However the card closes (Back, the edge swipe, another screen), the
  // invite is done with: nothing reopens it now or on the next launch, as
  // today's second-chapter card forgets it. Except a sign-in started here,
  // which carries the invite marked across leaving the app, and "Sign in
  // another way" (#5775), which signs out to come back to this same invite.
  useEffect(
    () => () => {
      if (
        peekRememberedInviteToken() === token &&
        peekRememberedInviteThen() === null &&
        !inviteKeptThroughSignOut()
      ) {
        consumeRememberedInviteToken();
      }
    },
    [token],
  );

  useInviteCardViewed(
    record,
    invite && status !== "hydrating"
      ? { state: invite.state, signed_in: signedIn }
      : null,
  );

  const openChapter = useCallback(
    async (chapterId: string) => {
      setBusy(true);
      consumeRememberedInviteToken();
      await selectChapter(chapterId);
      router.replace(HOME_PATH);
    },
    [router, selectChapter],
  );

  const join = useCallback(
    async (card: InviteDetails, { asNew = false } = {}) => {
      // A second tap can land before the button holds.
      if (joining.current) return;
      joining.current = true;
      setBusy(true);
      setJoinFailure(null);
      try {
        setMoving(true);
        const result = await redeem.mutateAsync(
          joinRedeemBody(token, { checkExistingMember: !asNew }),
        );
        record({ step: "joined" });
        consumeRememberedInviteToken();
        successHaptic();
        await selectChapter(redeemChapterId(result) ?? card.chapter_id);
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
        // Already in, from another device or an earlier visit: open it.
        if (statusOf(error) === 409) {
          await openChapter(card.chapter_id);
          return;
        }
        record({
          step: "join-failed",
          reason: inviteJoinFailureReason(statusOf(error), isOffline),
        });
        setJoinFailure({
          ...actionFailure(error, joinErrorCopy(error)),
          asNew,
        });
        setBusy(false);
        // A link that died since the card was read gets the dead card.
        if (statusOf(error) === 410) void details.refetch();
      }
    },
    [details, isOffline, openChapter, record, redeem, selectChapter, token],
  );
  // A Google or Apple return that couldn't become a session, as sign-in says it.
  useFailureToast(callbackError, { track: "invite-flow: return failed" });
  useFailureToast(joinFailure, {
    track: "invite-flow: join failed",
    retry: () => {
      if (invite) void join(invite, { asNew: joinFailure?.asNew });
    },
  });

  useEffect(() => {
    if (!arrived) return;
    const timer = setTimeout(
      () => router.replace(WELCOME_FLOW_PATH),
      timing.arrivedBeat,
    );
    return () => clearTimeout(timer);
  }, [arrived, router]);

  // What a sign-in from this screen came back to do, done once. The mark
  // comes off the remembered invite first, so a relaunch never repeats it.
  useEffect(() => {
    if (acted.current || then === null) return;
    if (details.isError) {
      acted.current = true;
      clearRememberedInviteThen();
      // eslint-disable-next-line react-hooks/set-state-in-effect -- acts once on the sign-in's return; each branch starts or releases the hold
      setBusy(false);
      return;
    }
    if (!signedIn || !invite || chapters.isPending) return;
    acted.current = true;
    const stillMarked =
      peekRememberedInviteToken() === token &&
      peekRememberedInviteThen() === then;
    if (stillMarked) clearRememberedInviteThen();
    if (!stillMarked || membership) {
      setBusy(false);
    } else if (then === "join" && invite.state === "live") {
      void join(invite);
    } else {
      setBusy(false);
    }
  }, [
    chapters.isPending,
    details.isError,
    invite,
    join,
    membership,
    signedIn,
    then,
    token,
  ]);

  const startSignIn = useCallback(
    (next: JoinThen) => {
      rememberInviteToken(token, next);
      // Each way in taken carries on, even after an earlier one did (#8793).
      acted.current = false;
      setLocalThen(next);
      if (next === "join") setBusy(true);
    },
    [token],
  );

  // A sign-in that was abandoned leaves the visitor signed out: nothing is
  // held for it, whether it began here or before the app was closed (#8794).
  useEffect(() => {
    if (status === "unauthenticated" && busy) {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- the sign-in ended with no session: let go of the hold
      setBusy(false);
    }
  }, [busy, status]);

  const signInAnotherWay = useCallback(async () => {
    setBusy(true);
    // The invite waits through the sign-out for the next way in (#5775).
    keepInviteThroughSignOut(token);
    try {
      await signOut();
    } finally {
      acted.current = false;
      setLocalThen(null);
      setExistingLine(null);
      setBusy(false);
    }
  }, [signOut, token]);

  // ── Reading the invite, the session and, signed in, the account ────────
  const accountPending = signedIn && (chapters.isPending || me.isPending);
  if (details.isPending || status === "hydrating" || accountPending) {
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
          house={(width, height) => (
            <House state="empty" width={width} height={height} />
          )}
          panel={<OtherLinkForm />}
        />
      );
    }
    return (
      <JoinFrame
        label={JOIN_WORDS.noChapterEyebrow}
        heading={null}
        house={(width, height) => (
          <House state="empty" width={width} height={height} />
        )}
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

  if (!invite || !joinInvite) return <JoinHolding />;

  const firstName = joinFirstName(
    (me.data as { display_name?: string | null } | undefined)?.display_name,
  );
  const memberCase = joinInvite.case === "already-member";
  const live = invite.state === "live";
  const house = arrivedHouse(joinInvite, arrived);
  const { counts } = house;

  let panel: React.ReactNode;
  if (arrived) {
    panel = counts ? (
      <PanelLine>{JOIN_WORDS.homeCount(counts.home, counts.total)}</PanelLine>
    ) : null;
  } else if (memberCase) {
    panel = (
      <>
        {counts ? (
          <PanelLine>
            {JOIN_WORDS.homeCount(counts.home, counts.total)}
          </PanelLine>
        ) : null}
        <Button
          track="invite-flow: open"
          wide
          variant="main"
          label={JOIN_WORDS.open(invite.chapter_name)}
          pending={busy}
          onPress={() => void openChapter(invite.chapter_id)}
        />
      </>
    );
  } else if (!live) {
    panel = pasteOpen ? (
      <>
        <PanelLine>{JOIN_WORDS.expiredLine(joinInvite.sharerName)}</PanelLine>
        <OtherLinkForm autoFocus />
      </>
    ) : (
      <>
        <PanelLine>{JOIN_WORDS.expiredLine(joinInvite.sharerName)}</PanelLine>
        <Button
          track="invite-flow: text sharer"
          wide
          variant="main"
          label={JOIN_WORDS.textSharer(joinInvite.sharerName)}
          onPress={() =>
            void Linking.openURL(
              askForLinkHref(JOIN_WORDS.askText(invite.chapter_name)),
            ).catch(() => undefined)
          }
        />
        <Button
          wide
          variant="quiet"
          label={JOIN_WORDS.haveLink}
          onPress={() => setPasteOpen(true)}
        />
      </>
    );
  } else if (existingLine) {
    panel = (
      <>
        <PanelLine>{EXISTING_MEMBER_COPY.title}</PanelLine>
        <PanelLine>{existingLine}</PanelLine>
        <Button
          wide
          variant="main"
          label={EXISTING_MEMBER_COPY.signInOther}
          pending={busy}
          onPress={() => void signInAnotherWay()}
        />
        <Button
          wide
          variant="quiet"
          label={EXISTING_MEMBER_COPY.joinAsNew}
          pending={busy}
          onPress={() => void join(invite, { asNew: true })}
        />
        <TermsLine />
      </>
    );
  } else {
    const line = invitePanelLine(joinInvite);
    panel = (
      <>
        {line ? <PanelLine>{line}</PanelLine> : null}
        {signedIn ? (
          <>
            <Button
              track="invite-flow: joining"
              wide
              variant="main"
              label={
                busy
                  ? JOIN_WORDS.joining(invite.chapter_name)
                  : JOIN_WORDS.join(invite.chapter_name)
              }
              pending={busy}
              onPress={() => void join(invite)}
            />
            <TermsLine />
          </>
        ) : (
          <SignInWays
            onStart={() => startSignIn("join")}
            record={record}
            disabled={busy}
          />
        )}
      </>
    );
  }

  return (
    <JoinFrame
      label={invite.chapter_name}
      heading={
        <InviteHeading
          invite={invite}
          joinInvite={joinInvite}
          firstName={firstName}
        />
      }
      house={(width, height) => (
        <House
          counts={house.counts}
          state={house.state}
          chapter={{
            name: invite.mark_text ?? invite.chapter_name,
            accent: invite.accent_color,
          }}
          width={width}
          height={height}
        />
      )}
      panel={panel}
    />
  );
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
    <Face
      name={sharer}
      src={joinInvite.sharer?.avatar_url ?? null}
      size="small"
    />
  ) : (
    <Face name={invite.chapter_name} shape="thing" size="small" />
  );
  switch (joinInvite.case) {
    case "already-member": {
      const { mine } = joinInvite;
      return (
        <JoinHeading
          eyebrow={eyebrow}
          title={JOIN_WORDS.memberTitle(firstName)}
          line={
            mine
              ? JOIN_WORDS.memberLine(mine.joinedAt, mine.className)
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
          line={JOIN_WORDS.chapterLine(
            invite.chapter_name,
            invite.member_count,
          )}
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
