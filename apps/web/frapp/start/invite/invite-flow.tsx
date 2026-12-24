"use client";

import { useContext, useEffect, useState, type ReactNode } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { yourFrame } from "@repo/hooks/start-house";
import {
  type InviteCardWords,
  type InviteFlow as Flow,
  useInviteFlow,
} from "@repo/hooks/use-invite-flow";
import { useNameStep } from "@repo/hooks/use-name-step";
import { useFinishJoining } from "@repo/hooks/use-welcome-flow";
import { timing } from "@repo/theme/tokens";
import { START_WORDS } from "@repo/validation";
import { inviteVisitId } from "@/lib/auth/join-visit";
import { useSelectChapter } from "@/lib/auth/select-chapter";
import { signOutCurrentSession } from "@/lib/auth/session";
import { AnalyticsContext } from "@/lib/providers/analytics-provider";
import { useNetwork } from "@/lib/providers/network-provider";
import { usePhonePlatform } from "@/lib/use-phone-platform";
import { HOME_PATH, JOIN_PATH, SIGN_IN_PATH } from "../../routes";
import { useConfirmDropUploads } from "../../shell/confirm-drop-uploads";
import { CHAT_PATH } from "../../shell/pages";
import { Button } from "../../ui/button";
import { useFailureToast } from "../../ui/failure-toast";
import { AwayProvider } from "../away";
import { useHeldPhoto } from "../held-photo";
import { NameStep } from "../name-step";
import { SignInSteps, useWebSignIn } from "../sign-in-steps";
import { Stage } from "../stage";
import { useStartSession } from "../use-start-session";
import { justLeft } from "../walk-in";
import { Later, Says } from "../words";
import { forgetDoor, rememberDoor, wentIn } from "./door-mark";
import {
  AppStep,
  DoorStep,
  FindAnother,
  InviteAnswer,
  Invited,
  OtherLink,
  PasteStep,
} from "./invite-steps";

/** What the shared flow is told of who is here. */
const SESSIONS = {
  checking: "reading",
  failed: "reading",
  "signed-out": "out",
  "signed-in": "in",
} as const;

/**
 * `/join` with an invite: that chapter's own house, through its door, and into
 * its room (`useInviteFlow`), the web's twin of the phone's
 * `frapp/start/invite/invite-flow.tsx`. It shows signed out, as the proxy lets
 * an invite through.
 *
 * In a phone's browser the app is the way in (`AppStep`), unless they are
 * signing in here already.
 */
export function InviteFlow({ token }: { token: string }) {
  const router = useRouter();
  const { isOffline } = useNetwork();
  const selectChapter = useSelectChapter();
  const track = useContext(AnalyticsContext);
  const { confirmDrop, dialog } = useConfirmDropUploads();
  const session = useStartSession();
  const signedIn = session.state === "signed-in";
  const phone = usePhonePlatform();
  const [visitId] = useState(() => inviteVisitId(token));
  // Apple and Google left from the street, and that is where they come back.
  const [returning] = useState(justLeft);
  const [leaving, setLeaving] = useState(false);
  const enter = (path: string) => {
    setLeaving(true);
    router.replace(path);
    router.refresh();
  };
  const flow = useInviteFlow({
    token,
    visitId,
    session: SESSIONS[session.state],
    offline: isOffline,
    door: {
      opened: () => wentIn(token),
      open: () => rememberDoor(token),
    },
    signOut: () => signOutCurrentSession({ scope: "local" }),
    // Switching chapter ends this tab's bulk upload.
    confirmSwitch: () => confirmDrop("switch"),
    selectChapter,
    forget: forgetDoor,
    track: (event, properties) => track?.(event, properties),
    go: {
      home: () => enter(HOME_PATH),
      find: () => router.push(signedIn ? JOIN_PATH : SIGN_IN_PATH),
      toInvite: (other) =>
        router.replace(`${JOIN_PATH}?token=${encodeURIComponent(other)}`),
    },
  });
  return (
    <AwayProvider value={leaving ? "leaving" : "no"}>{step()}</AwayProvider>
  );

  function step(): ReactNode {
    const { card } = flow;
    if (session.state === "failed") {
      return (
        <InviteAnswer
          flow={flow}
          step="failed"
          brand
          title={START_WORDS.inviteFailed}
        >
          <TryAgain retrying={session.asking} onClick={session.recheck} />
        </InviteAnswer>
      );
    }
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
            <TryAgain
              retrying={flow.unread?.retrying ?? false}
              onClick={() => flow.unread?.retry()}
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
              layers={dialog}
            >
              <Button
                variant="main"
                className="fr:w-full"
                track="invite-flow: open"
                pending={flow.doing}
                onClick={flow.open}
              >
                {START_WORDS.openChapter(card.chapter)}
              </Button>
            </InviteAnswer>
          );
        }
        if (phone && (flow.step === "invite" || flow.step === "door")) {
          return (
            <AppStep
              flow={flow}
              card={card}
              token={token}
              phone={phone}
              brand={!signedIn}
            />
          );
        }
        return flow.step === "invite" ? (
          <WaysIn flow={flow} card={card} onSignedIn={session.recheck} />
        ) : (
          <LetIn
            key={session.userId}
            flow={flow}
            card={card}
            layers={dialog}
            onIn={() => enter(CHAT_PATH)}
          />
        );
    }
    return (
      <Stage
        step="reading"
        label={START_WORDS.brand}
        view={returning ? flow.street : flow.whileReading}
      >
        {null}
      </Stage>
    );
  }
}

/** Signed out: signing in at this chapter's own house. */
function WaysIn({
  flow,
  card,
  onSignedIn,
}: {
  flow: Flow;
  card: InviteCardWords;
  onSignedIn: () => void;
}) {
  const search = useSearchParams();
  const signIn = useWebSignIn({
    screen: JOIN_PATH,
    returnTo: `${JOIN_PATH}?${search.toString()}`,
    onStart: flow.goIn,
    onSignedIn,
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
 * page for as long as one account is signed in, so what was typed and the
 * photo that was picked are kept from step to step, and the next account
 * starts with neither.
 */
function LetIn({
  flow,
  card,
  layers,
  onIn,
}: {
  flow: Flow;
  card: InviteCardWords;
  layers: ReactNode;
  /** They are in, and the app can open. */
  onIn: () => void;
}) {
  const named = useNameStep();
  const photo = useHeldPhoto();
  const join = (options?: { asNew?: boolean }) =>
    flow.join({ named, photo }, options);
  useFailureToast(flow.failure, {
    track: "invite-flow: join failed",
    retry: () => join({ asNew: flow.failure?.asNew }),
  });
  // Leaving would not stop a join that is being made.
  const browserBack = flow.doing ? "stay" : flow.back;
  const mine = (waiting: boolean) =>
    flow.room(
      yourFrame({ ...named.name, photo: photo.print ?? named.photo }, waiting),
    );

  switch (flow.step) {
    case "joined":
      return (
        <Stage
          step="joined"
          label={START_WORDS.brand}
          view={mine(false)}
          browserBack="stay"
        >
          <Landed told={flow.told} onIn={onIn} />
        </Stage>
      );
    case "existing":
      return (
        <Stage
          step="existing"
          label={START_WORDS.maybeMember}
          view={mine(true)}
          back={flow.back}
          browserBack={browserBack}
          layers={layers}
        >
          <Says
            title={START_WORDS.maybeMember}
            line={START_WORDS.maybeMemberLine(
              flow.existing ?? "",
              card.chapter,
            )}
          />
          <Button
            variant="main"
            className="fr:w-full"
            pending={flow.doing}
            onClick={flow.signInAnotherWay}
          >
            {START_WORDS.anotherSignIn}
          </Button>
          <Later
            label={START_WORDS.joinAsNew}
            held={flow.doing}
            onClick={() => join({ asNew: true })}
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
          browserBack={browserBack}
          layers={layers}
        />
      );
    default:
      return <DoorStep flow={flow} card={card} />;
  }
}

/**
 * On the wall. The web asks nothing more of anyone, so the app opens as soon
 * as joining is marked done and what came of it is told. A photo goes on being
 * sent behind it, and is never waited for.
 */
function Landed({ told, onIn }: { told: boolean; onIn: () => void }) {
  const finish = useFinishJoining();
  const [finished, setFinished] = useState(false);
  const [late, setLate] = useState(false);
  useEffect(() => {
    let live = true;
    void finish().then(() => {
      if (live) setFinished(true);
    });
    const timer = setTimeout(() => setLate(true), timing.chapterKnown);
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [finish]);
  const opens = finished && (told || late);
  useEffect(() => {
    if (opens) onIn();
    // Once, as it opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [opens]);
  return null;
}

function TryAgain({
  retrying,
  onClick,
}: {
  retrying: boolean;
  onClick: () => void;
}) {
  return (
    <Button
      variant="main"
      className="fr:w-full"
      pending={retrying}
      onClick={onClick}
    >
      {START_WORDS.tryAgain}
    </Button>
  );
}
