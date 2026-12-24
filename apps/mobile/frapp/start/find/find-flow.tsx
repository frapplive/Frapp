import { useEffect } from "react";
import { useLocalSearchParams, useRouter } from "expo-router";
import * as WebBrowser from "expo-web-browser";
import {
  type FindFlow as Flow,
  type FindStep,
  searchToStartWith,
  TYPED_STEPS,
  useFindFlow,
} from "@repo/hooks/use-find-flow";
import { START_WORDS } from "@repo/validation";
import { useAuthSession } from "@/lib/auth-session";
import { useConnection } from "@/lib/connection/use-connection";
import { webAppOrigin } from "@/lib/onboarding/chapter-wizard/invite-link";
import { isFirebaseTestLab } from "@/lib/test-lab";
import { HOME_PATH } from "../../shell/places";
import { timing } from "../../theme";
import { Button } from "../../ui/button";
import { type Leaving, useLeaving } from "../leaving";
import { FOUND_FLOW_PATH, joinFlowPath, SIGN_IN_FLOW_PATH } from "../paths";
import { FieldRelay, Stage } from "../stage";
import { Later, LaterPair, Says } from "../words";
import { AnotherSignIn, Kinds, LinkField, Search, TypedField } from "./asks";
import { Invites, RelayCard, Results, Schools } from "./over-panel";

const WAITS = { typing: timing.searchDebounce, slow: timing.searchSlow };

/**
 * A council is started on the web (#5933): the phone opens it in the in-app
 * browser, on the web app of this build (staging's on a staging build).
 */
export const startCouncilUrl = () => `${webAppOrigin()}/start-council`;

const TYPED: readonly FindStep[] = TYPED_STEPS;

/**
 * Find your chapter (`useFindFlow`), on `/join` with no invite in hand: the
 * room with bare walls, and one search under it. A `?chapter=` in the link is
 * already typed in.
 */
export function FindFlow() {
  const { chapter } = useLocalSearchParams<{ chapter?: string }>();
  const starts = searchToStartWith(chapter);
  // Another link while this is up is another search.
  return <Finding key={starts} starts={starts} />;
}

function Finding({ starts }: { starts: string }) {
  const router = useRouter();
  const session = useAuthSession();
  const signedIn = session.status === "authenticated";
  const leaving = useLeaving();
  const flow = useFindFlow({
    app: "mobile",
    account: {
      userId: signedIn ? session.userId : null,
      email: session.email,
    },
    records: !isFirebaseTestLab(),
    offline: useConnection().isOffline,
    starts,
    waits: WAITS,
    go: {
      toFounding: () => router.push(FOUND_FLOW_PATH),
      toInvite: (token) => router.push(joinFlowPath(token)),
      toCouncil: () => void WebBrowser.openBrowserAsync(startCouncilUrl()),
      home: () => {
        if (router.canGoBack()) router.back();
        else router.replace(HOME_PATH);
      },
    },
  });

  // Only an invite opens this route signed out; with none, sign in first.
  const { status } = session;
  useEffect(() => {
    if (status === "unauthenticated") router.replace(SIGN_IN_FLOW_PATH);
  }, [status, router]);

  const { step, title, otherAccount } = flow;
  // A member's field waits to be tapped, with their invites over it.
  const typed =
    flow.known &&
    !flow.failure &&
    (step === "paste" ? !flow.member : TYPED.includes(step));
  return (
    <>
      <Stage
        step={step}
        label={title.label}
        view={flow.house}
        typed={typed}
        back={flow.back}
        menu={leaving.menu}
        above={<Above flow={flow} leaving={leaving} />}
      >
        {flow.failure ? (
          <>
            <Says title={flow.failure.title} line={flow.failure.line} />
            <Button
              wide
              variant="main"
              label={START_WORDS.tryAgain}
              pending={flow.failure.retrying}
              onPress={flow.failure.retry}
            />
          </>
        ) : flow.known ? (
          <>
            {title.shown ? (
              <Says title={title.label} line={title.line} />
            ) : null}
            <FieldRelay at={step}>
              {(at) => <Asked at={at as FindStep} flow={flow} />}
            </FieldRelay>
            {step === "find" ? (
              <LaterPair>
                <Later
                  strong
                  label={START_WORDS.haveLink}
                  onPress={flow.paste}
                />
                <Later
                  strong
                  label={START_WORDS.startCouncil}
                  onPress={flow.startCouncil}
                />
              </LaterPair>
            ) : null}
            {otherAccount ? (
              <AnotherSignIn {...otherAccount} leaving={leaving} />
            ) : null}
          </>
        ) : null}
      </Stage>
      {leaving.dialog}
    </>
  );
}

/** The one thing a step asks for. */
function Asked({ at, flow }: { at: FindStep; flow: Flow }) {
  switch (at) {
    case "find":
      return <Search flow={flow} />;
    case "on-frapp":
      return (
        <Button
          wide
          variant="main"
          label={START_WORDS.pasteLink}
          onPress={flow.paste}
        />
      );
    case "paste":
      return <LinkField flow={flow} />;
    case "kind":
      return <Kinds flow={flow} />;
    case "organization":
    case "chapter":
    case "school":
      return <TypedField flow={flow} at={at} />;
  }
}

/** Over the panel: what was found for the field, or what is waiting already. */
function Above({ flow, leaving }: { flow: Flow; leaving: Leaving }) {
  const { step, schools } = flow;
  if (schools) return <Schools {...schools} onPick={flow.pickSchool} />;
  if (step === "find" && flow.results) return <Results flow={flow} />;
  if (step !== "find" && !flow.member) return null;
  if (flow.invites.length > 0) return <Invites flow={flow} />;
  return flow.relay ? <RelayCard leaving={leaving} /> : null;
}
