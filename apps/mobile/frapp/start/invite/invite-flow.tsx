import { useState } from "react";
import { Redirect, useRouter } from "expo-router";
import { yourFrame } from "@repo/hooks/start-house";
import { searchAgain } from "@repo/hooks/use-find-flow";
import {
  type InviteCardWords,
  type InviteFlow as Flow,
  useInviteFlow,
} from "@repo/hooks/use-invite-flow";
import { useNameStep } from "@repo/hooks/use-name-step";
import { START_WORDS } from "@repo/validation";
import { useAuthSession } from "@/lib/auth-session";
import { useHoldSwipeBack } from "@/lib/back-target";
import { useConnection } from "@/lib/connection/use-connection";
import { successHaptic } from "@repo/ui/phone/haptics";
import { usePushPrimer } from "@/lib/notifications/use-push-primer";
import {
  consumeRememberedInviteToken,
  keepInviteThroughSignOut,
  rememberInviteToken,
  wentInAtInvite,
} from "@/lib/onboarding/invite-token";
import { inviteVisitId } from "@/lib/onboarding/invite-visit";
import { useInviteInHand } from "@/lib/onboarding/use-invite-in-hand";
import { confirmDropUploads } from "@/lib/backwork/session";
import { useSelectChapter } from "@/lib/select-chapter";
import { useLatestTrack } from "@/lib/use-latest-track";
import { landInApp } from "../../shell/land-in-app";
import { HOME_PATH } from "../../shell/places";
import { useAndroidBack } from "@repo/ui/phone/android-back";
import { Button } from "@repo/ui/phone/button";
import { useFailureToast } from "@repo/ui/phone/failure-toast";
import { useHeldPhoto } from "../held-photo";
import { NameStep } from "../name-step";
import { JOIN_FLOW_PATH, joinFlowPath, SIGN_IN_FLOW_PATH } from "../paths";
import { SignInSteps, usePhoneSignIn } from "../sign-in-steps";
import { Stage } from "../stage";
import { Later } from "@repo/ui/phone/start-later";
import { Says, TermsLine } from "../words";
import { DoorStep, Invited, InviteAnswer, PasteStep } from "./invite-steps";
import { NotificationsStep } from "./notifications-step";

/** The steps an iPhone's swipe would leave with what is on them. */
const HELD: readonly Flow["step"][] = ["paste", "name", "existing", "joined"];
const stay = () => {};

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
      opened: () => wentInAtInvite(token),
      open: () => rememberInviteToken(token, { wentIn: true }),
    },
    confirmSwitch: () => confirmDropUploads("switch"),
    signOut: async () => {
      if (!(await confirmDropUploads("sign-out"))) return;
      // It waits through the sign-out for the next way in (#5775).
      keepInviteThroughSignOut(token);
      return signOut();
    },
    selectChapter,
    forget: consumeRememberedInviteToken,
    onJoined: successHaptic,
    track,
    go: {
      home: () => landInApp(router),
      back: () => {
        if (router.canGoBack()) router.back();
        else router.replace(HOME_PATH);
      },
      find: () => {
        searchAgain();
        router.replace(signedIn ? JOIN_FLOW_PATH : SIGN_IN_FLOW_PATH);
      },
      toInvite: (other) => router.replace(joinFlowPath(other)),
    },
  });
  useInviteInHand(token);
  // Leaving would not stop what is on its way, and would lose what follows it.
  useAndroidBack(flow.doing ? stay : undefined);
  // An iPhone's swipe would leave the whole flow, and not go back a step.
  useHoldSwipeBack(flow.doing || HELD.includes(flow.step));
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
            title={START_WORDS.deadLink}
          >
            <OtherLink flow={flow} />
          </InviteAnswer>
        );
      }
      if (flow.step === "member") {
        return <MemberStep flow={flow} card={card} />;
      }
      return flow.step === "invite" ? (
        <WaysIn flow={flow} card={card} />
      ) : (
        <LetIn flow={flow} card={card} />
      );
  }
  return (
    <Stage step="reading" label={START_WORDS.brand} view={flow.whileReading()}>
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
  const { status, email } = useAuthSession();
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
      return status === "unauthenticated" ? (
        <Redirect href={SIGN_IN_FLOW_PATH} />
      ) : (
        <NotificationsStep
          primer={primer}
          view={mine(false)}
          onDone={() => landInApp(router)}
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
          <TermsLine />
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
          agrees
          back={flow.back}
        />
      );
    default:
      return <DoorStep flow={flow} card={card} email={email} />;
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

/** In this chapter already: it opens, and says so when it won't. */
function MemberStep({ flow, card }: { flow: Flow; card: InviteCardWords }) {
  useFailureToast(flow.failure, {
    track: "invite-flow: open failed",
    retry: flow.open,
  });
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
