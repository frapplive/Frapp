import { useEffect, useState } from "react";
import * as ExpoLinking from "expo-linking";
import { useRouter } from "expo-router";
import { yourFrame } from "@repo/hooks/start-house";
import {
  type InviteCardWords,
  type InviteFlow as Flow,
  useInviteFlow,
} from "@repo/hooks/use-invite-flow";
import { useNameStep } from "@repo/hooks/use-name-step";
import { START_WORDS } from "@repo/validation";
import { useAuthSession } from "@/lib/auth-session";
import { useConnection } from "@/lib/connection/use-connection";
import { successHaptic } from "@/lib/haptics";
import { usePushPrimer } from "@/lib/notifications/use-push-primer";
import {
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
import { useLatestTrack } from "@/lib/use-latest-track";
import { HOME_PATH } from "../../shell/places";
import { Button } from "../../ui/button";
import { useFailureToast } from "../../ui/failure-toast";
import { useHeldPhoto } from "../held-photo";
import { NameStep } from "../name-step";
import { JOIN_FLOW_PATH, joinFlowPath, SIGN_IN_FLOW_PATH } from "../paths";
import { SignInSteps, usePhoneSignIn } from "../sign-in-steps";
import { Stage } from "../stage";
import { Later, Says } from "../words";
import { DoorStep, Invited, InviteAnswer, PasteStep } from "./invite-steps";
import { NotificationsStep } from "./notifications-step";

/**
 * `/join` with an invite: that chapter's own house, through its door, and into
 * its room (`useInviteFlow`).
 *
 * The invite is remembered on the phone from the first way in used, and marked
 * as gone into, because a sign-in can leave the app and the app can be closed
 * under it: whoever comes back is let into the same room.
 */
export function InviteFlow({ token }: { token: string }) {
  const router = useRouter();
  const { status, signOut, callbackError } = useAuthSession();
  const { isOffline } = useConnection();
  const selectChapter = useSelectChapter();
  const track = useLatestTrack();
  const [visitId] = useState(() => inviteVisitId(token));
  const signedIn = status === "authenticated";
  const flow = useInviteFlow({
    token,
    visitId,
    session: status === "hydrating" ? "reading" : signedIn ? "in" : "out",
    offline: isOffline,
    door: {
      opened: () =>
        peekRememberedInviteToken() === token &&
        peekRememberedInviteThen() !== null,
      open: () => rememberInviteToken(token, "join"),
    },
    signOut: () => {
      // It waits through the sign-out for the next way in (#5775).
      keepInviteThroughSignOut(token);
      return signOut();
    },
    selectChapter,
    forget: consumeRememberedInviteToken,
    onJoined: successHaptic,
    track,
    go: {
      home: () => router.replace(HOME_PATH),
      find: () => router.replace(signedIn ? JOIN_FLOW_PATH : SIGN_IN_FLOW_PATH),
      toInvite: (other) => router.replace(joinFlowPath(other)),
    },
  });
  useLaunchLinkHandled(token);
  useForgottenOnLeaving(token);
  // A Google or Apple return that couldn't become a session, as sign-in says it.
  useFailureToast(callbackError, { track: "invite-flow: return failed" });

  const { card } = flow;
  switch (flow.step) {
    case "paste":
      return <PasteStep flow={flow} />;
    case "failed":
      return (
        <InviteAnswer
          flow={flow}
          step="failed"
          brand={!signedIn}
          title={START_WORDS.inviteFailed}
          line={flow.unread?.line}
        >
          <Button
            wide
            variant="main"
            label={START_WORDS.tryAgain}
            pending={flow.unread?.retrying}
            onPress={() => flow.unread?.retry()}
          />
          <FindAnother flow={flow} />
        </InviteAnswer>
      );
    case "unknown":
      return (
        <InviteAnswer
          flow={flow}
          step="unknown"
          brand={!signedIn}
          title={START_WORDS.unknownLink}
          line={START_WORDS.deadLinkLine}
        >
          <OtherLink flow={flow} />
        </InviteAnswer>
      );
    case "reading":
      break;
    default:
      if (!card) break;
      if (flow.step === "dead") {
        return (
          <InviteAnswer
            flow={flow}
            step="dead"
            brand={!signedIn}
            title={card.dead.title}
            line={card.dead.line}
          >
            <OtherLink flow={flow} />
          </InviteAnswer>
        );
      }
      if (flow.step === "member") {
        return (
          <InviteAnswer
            flow={flow}
            step="member"
            brand={false}
            title={START_WORDS.alreadyMember(card.chapter)}
          >
            <Button
              wide
              variant="main"
              label={START_WORDS.openChapter(card.chapter)}
              track="invite-flow: open"
              pending={flow.doing}
              onPress={flow.open}
            />
          </InviteAnswer>
        );
      }
      return flow.step === "invite" ? (
        <WaysIn flow={flow} card={card} />
      ) : (
        <LetIn flow={flow} card={card} />
      );
  }
  return (
    <Stage step="reading" label={START_WORDS.brand} view={flow.whileReading}>
      {null}
    </Stage>
  );
}

/** Signed out: signing in at this chapter's own house. */
function WaysIn({ flow, card }: { flow: Flow; card: InviteCardWords }) {
  const signIn = usePhoneSignIn({
    screen: "/join",
    onStart: flow.goIn,
    record: flow.record,
  });
  return (
    <SignInSteps
      flow={signIn}
      house={flow.street}
      label={card.title}
      first={<Invited card={card} />}
    />
  );
}

/**
 * Signed in: through the door, into the room, and onto the wall. It is one
 * screen for as long as one account is signed in, so what was typed and the
 * photo that was picked are kept from step to step, and the next account
 * starts with neither.
 */
function LetIn({ flow, card }: { flow: Flow; card: InviteCardWords }) {
  const router = useRouter();
  const named = useNameStep();
  const photo = useHeldPhoto();
  const primer = usePushPrimer();
  const join = (options?: { asNew?: boolean }) =>
    flow.join({ named, photo }, options);
  useFailureToast(flow.failure, {
    track: "invite-flow: join failed",
    retry: () => join({ asNew: flow.failure?.asNew }),
  });
  const mine = (waiting: boolean) =>
    flow.room(
      yourFrame({ ...named.name, photo: photo.print ?? named.photo }, waiting),
    );

  switch (flow.step) {
    case "joined":
      return (
        <NotificationsStep
          primer={primer}
          view={mine(false)}
          onDone={() => router.replace(HOME_PATH)}
        />
      );
    case "existing":
      return (
        <Stage
          step="existing"
          label={START_WORDS.maybeMember}
          view={mine(true)}
          back={flow.back}
        >
          <Says
            title={START_WORDS.maybeMember}
            line={START_WORDS.maybeMemberLine(
              flow.existing ?? "",
              card.chapter,
            )}
          />
          <Button
            wide
            variant="main"
            label={START_WORDS.anotherSignIn}
            pending={flow.doing}
            onPress={flow.signInAnotherWay}
          />
          <Later
            label={START_WORDS.joinAsNew}
            held={flow.doing}
            onPress={() => join({ asNew: true })}
          />
        </Stage>
      );
    case "name":
      return (
        <NameStep
          named={named}
          photo={photo}
          room={(you) => flow.room(you)}
          waiting
          action={START_WORDS.join}
          doing={flow.doing}
          onAction={() => join()}
          back={flow.back}
        />
      );
    default:
      return <DoorStep flow={flow} card={card} />;
  }
}

/** A link that doesn't work: another one, or another chapter. */
function OtherLink({ flow }: { flow: Flow }) {
  return (
    <>
      <Button
        wide
        variant="main"
        label={START_WORDS.pasteLink}
        onPress={flow.paste}
      />
      <FindAnother flow={flow} />
    </>
  );
}

function FindAnother({ flow }: { flow: Flow }) {
  return flow.findAnother ? (
    <Later label={START_WORDS.findAnother} onPress={flow.findAnother} />
  ) : null;
}

/**
 * The link that opened the app is handled once it has landed here: `useURL`
 * keeps answering with it for as long as the app runs, and would bring this
 * invite back after it is joined or declined.
 */
function useLaunchLinkHandled(token: string) {
  const launchUrl = ExpoLinking.useURL();
  useEffect(() => {
    if (peekInviteTokenFromLink(launchUrl) === token) {
      takeInviteTokenFromLink(launchUrl);
    }
  }, [launchUrl, token]);
}

/**
 * However this closes, the invite is done with, and nothing opens it again now
 * or on the next launch. Except one that someone has gone into, whose sign-in
 * may have left the app, and one kept through a sign-out to come back to
 * (#5775).
 */
function useForgottenOnLeaving(token: string) {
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
}
