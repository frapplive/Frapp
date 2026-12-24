import { useEffect } from "react";
import { Keyboard } from "react-native";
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
import { Invites, RelayCard, Results } from "./over-panel";

const WAITS = { typing: timing.searchDebounce, slow: timing.searchSlow };

/**
 * A council is started on the web (#5933): the phone opens it in the in-app
 * browser, on the web app of this build (staging's on a staging build).
 */
export const startCouncilUrl = () => `${webAppOrigin()}/start-council`;

/** The steps typed at with the keyboard up. */
const TYPED: readonly FindStep[] = ["paste", ...TYPED_STEPS];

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
      home: () => router.replace(HOME_PATH),
    },
  });

  // Only an invite opens this route signed out; with none, sign in first.
  const { status } = session;
  useEffect(() => {
    if (status === "unauthenticated") router.replace(SIGN_IN_FLOW_PATH);
  }, [status, router]);
  const { step } = flow;
  useEffect(() => {
    if (!TYPED.includes(step)) Keyboard.dismiss();
  }, [step]);

  const title = titleOf(flow);
  return (
    <>
      <Stage
        step={step}
        label={title.label}
        view={flow.house}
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
            <SignedInAs flow={flow} leaving={leaving} />
          </>
        ) : null}
      </Stage>
      {leaving.dialog}
    </>
  );
}

/** What the step is called, and whether its title is up. */
function titleOf({ step, theirs, member, searching, failure }: Flow): {
  label: string;
  line?: string;
  shown: boolean;
} {
  if (failure) return { label: START_WORDS.findTitle, shown: true };
  switch (step) {
    case "find":
      // It steps away for the results.
      return { label: START_WORDS.findTitle, shown: !searching };
    case "on-frapp":
      return {
        label: START_WORDS.alreadyOn(theirs?.name ?? ""),
        line: START_WORDS.alreadyOnLine,
        shown: true,
      };
    case "paste":
      return member
        ? { label: START_WORDS.joinAnother, shown: true }
        : { label: START_WORDS.pasteLink, shown: false };
    case "kind":
      return { label: START_WORDS.kindTitle, shown: true };
    // The field's own label says these.
    case "organization":
    case "chapter":
    case "school":
      return { label: START_WORDS[step], shown: false };
  }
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

/** Over the panel: what the search found, or what is waiting already. */
function Above({ flow, leaving }: { flow: Flow; leaving: Leaving }) {
  const { step } = flow;
  if (step === "find" && flow.results) return <Results flow={flow} />;
  if (step !== "find" && !flow.member) return null;
  if (flow.invites.length > 0) return <Invites flow={flow} />;
  return flow.relay ? <RelayCard leaving={leaving} /> : null;
}

/**
 * Which account this is, and another way in: someone who used Frapp before
 * may have come back with another address, and their chapter is there.
 */
function SignedInAs({ flow, leaving }: { flow: Flow; leaving: Leaving }) {
  const { email } = useAuthSession();
  const { step, theirs, relay } = flow;
  if (step === "on-frapp" && theirs) {
    return (
      <AnotherSignIn
        ask={START_WORDS.alreadyIn(theirs.name)}
        leaving={leaving}
      />
    );
  }
  // Apple's hidden address says it on its own card.
  if (step !== "find" || relay) return null;
  return (
    <AnotherSignIn
      who={email ? START_WORDS.signedInAs(email) : null}
      ask={START_WORDS.usedBefore}
      leaving={leaving}
    />
  );
}
