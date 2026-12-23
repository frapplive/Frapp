import { useEffect, useState } from "react";
import { Linking } from "react-native";
import * as ExpoLinking from "expo-linking";
import { useRouter } from "expo-router";
import { statusOf } from "@repo/api-sdk";
import {
  askForLinkHref,
  EXISTING_MEMBER_COPY,
  inviteHeadingWords,
  invitePanelLine,
  joinFirstName,
  useCurrentUser,
  useInviteCardViewed,
  useInviteDetails,
  useInviteFunnel,
  useListChapters,
  type InviteDetails,
  type JoinInvite,
} from "@repo/hooks";
import type { JoinThen } from "@repo/hooks/join-mark";
import { useInviteJoin } from "@repo/hooks/use-invite-join";
import { JOIN_WORDS } from "@repo/validation";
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
} from "@/lib/onboarding/invite-token";
import { inviteVisitId } from "@/lib/onboarding/invite-visit";
import { useSelectChapter } from "@/lib/select-chapter";
import { timing } from "../../theme";
import { HOME_PATH } from "../../shell/places";
import { Button } from "../../ui/button";
import { Face } from "../../ui/face";
import { useFailureToast } from "../../ui/failure-toast";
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
 * the sign-in and the join together. Web's `invite-flow.tsx`, word for word.
 * When it joins, asks or refuses is `useInviteJoin` in
 * `@repo/hooks/use-invite-join`, which web reads too; this draws it:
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
  const details = useInviteDetails(token);
  const signedIn = status === "authenticated";
  const me = useCurrentUser({ enabled: signedIn });
  const chapters = useListChapters({ enabled: signedIn });
  const [visitId] = useState(() => inviteVisitId(token));
  const record = useInviteFunnel(token, visitId);

  const [pasteOpen, setPasteOpen] = useState(false);
  const invite = details.data;

  const flow = useInviteJoin({
    token,
    details,
    memberships: chapters.data,
    membershipsPending: chapters.isPending,
    signedIn,
    isOffline,
    record,
    arrivedThen: () =>
      peekRememberedInviteToken() === token ? peekRememberedInviteThen() : null,
    mark: {
      clear: clearRememberedInviteThen,
      take: (then) => {
        const marked =
          peekRememberedInviteToken() === token &&
          peekRememberedInviteThen() === then;
        if (marked) clearRememberedInviteThen();
        return marked;
      },
    },
    selectChapter,
    onDone: consumeRememberedInviteToken,
    onJoined: successHaptic,
    goHome: () => router.replace(HOME_PATH),
    goToRoom: () => router.replace(WELCOME_FLOW_PATH),
    arrivedBeat: timing.arrivedBeat,
  });
  const { joinInvite, house, step, busy, existingLine } = flow;
  const { release } = flow;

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

  // A Google or Apple return that couldn't become a session, as sign-in says it.
  useFailureToast(callbackError, { track: "invite-flow: return failed" });
  useFailureToast(flow.failure, {
    track: "invite-flow: join failed",
    retry: flow.retry,
  });

  const startSignIn = (next: JoinThen) => {
    rememberInviteToken(token, next);
    flow.carryOn(next);
  };

  // A sign-in that was abandoned leaves the visitor signed out: nothing is
  // held for it, whether it began here or before the app was closed (#8794).
  useEffect(() => {
    if (status === "unauthenticated" && busy) release();
  }, [busy, release, status]);

  const signInAnotherWay = () =>
    flow.signInAnotherWay(() => {
      // The invite waits through the sign-out for the next way in (#5775).
      keepInviteThroughSignOut(token);
      return signOut();
    });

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

  if (!invite || !joinInvite || !house) return <JoinHolding />;

  const firstName = joinFirstName(
    (me.data as { display_name?: string | null } | undefined)?.display_name,
  );
  const { counts } = house;

  let panel: React.ReactNode;
  if (step === "arrived") {
    panel = counts ? (
      <PanelLine>{JOIN_WORDS.homeCount(counts.home, counts.total)}</PanelLine>
    ) : null;
  } else if (step === "member") {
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
          onPress={flow.open}
        />
      </>
    );
  } else if (step === "dead") {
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
  } else if (step === "existing" && existingLine) {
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
          onPress={() => flow.join({ asNew: true })}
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
              onPress={() => flow.join()}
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
  const words = inviteHeadingWords(invite, joinInvite, firstName);
  const sharer = joinInvite.sharerName;
  return (
    <JoinHeading
      eyebrow={words.eyebrow}
      title={words.title}
      lead={
        !words.faced ? undefined : sharer ? (
          <Face
            name={sharer}
            src={joinInvite.sharer?.avatar_url ?? null}
            size="small"
          />
        ) : (
          <Face name={invite.chapter_name} shape="thing" size="small" />
        )
      }
      line={words.line}
    />
  );
}
