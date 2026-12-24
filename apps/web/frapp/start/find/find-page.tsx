"use client";

import { useEffect } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import {
  type FindFlow,
  type FindStep,
  searchToStartWith,
  useFindFlow,
} from "@repo/hooks/use-find-flow";
import { timing } from "@repo/theme/tokens";
import { ERROR_CARD_WORDS, START_WORDS } from "@repo/validation";
import { useNetwork } from "@/lib/providers/network-provider";
import {
  FOUND_PATH,
  HOME_PATH,
  JOIN_PATH,
  SIGN_IN_PATH,
  START_COUNCIL_PATH,
} from "../../routes";
import { Button } from "../../ui/button";
import { cn } from "../../ui/cn";
import { type Leaving, useLeaving } from "../leaving";
import { FieldRelay, Stage } from "../stage";
import { useSeen } from "../use-seen";
import { useStartSession } from "../use-start-session";
import { Later, LaterPair, Says } from "../words";
import { AnotherSignIn, Kinds, LinkField, TypedField } from "./asks";
import { Invites, RelayCard } from "./cards";
import { placeInThisTab } from "./kept-place";
import { Search } from "./search";

const WAITS = { typing: timing.searchDebounce, slow: timing.searchSlow };

/**
 * Find your chapter (`useFindFlow`), on `/join` with no invite in the address:
 * the room with bare walls, and one search beside it, or under it on a phone.
 * The web's twin of the phone's `frapp/start/find/`. A `?chapter=` in the
 * address is already typed in.
 */
export function FindPage() {
  const starts = searchToStartWith(useSearchParams().get("chapter"));
  // Another link while this is up is another search.
  return <Finding key={starts} starts={starts} />;
}

function Finding({ starts }: { starts: string }) {
  const router = useRouter();
  const session = useStartSession();
  const { userId, email } = session;
  const leaving = useLeaving(email);
  const { beside } = useSeen();
  const flow = useFindFlow({
    app: "web",
    account: { userId, email },
    offline: useNetwork().isOffline,
    starts,
    memory: placeInThisTab,
    waits: WAITS,
    go: {
      toFounding: () => router.push(FOUND_PATH),
      toInvite: (token) =>
        router.push(`${JOIN_PATH}?token=${encodeURIComponent(token)}`),
      toCouncil: () => router.push(START_COUNCIL_PATH),
      home: () => router.replace(HOME_PATH),
    },
  });

  // `proxy.ts` signs a visit in before it gets here: this is a session that
  // ended since. Leaving on purpose goes there by itself, with nothing kept.
  const gone = session.state === "signed-out" && !leaving.busy;
  useEffect(() => {
    if (gone) router.replace(signInFor(starts));
  }, [gone, starts, router]);

  const { step, title, otherAccount } = flow;
  const failure =
    session.state === "failed"
      ? {
          title: ERROR_CARD_WORDS.title,
          line: null,
          retrying: session.asking,
          retry: session.recheck,
        }
      : flow.failure;
  const found = step === "find" && flow.results !== null;
  // Beside the house the results lie over what is under the field, and
  // nothing moves for them; on a phone they stand where the rest was.
  const covered = found && beside;
  return (
    <Stage
      step={step}
      label={title.label}
      view={flow.house}
      back={flow.back}
      menu={leaving.menu}
      above={
        found && !beside ? null : <Waiting flow={flow} leaving={leaving} />
      }
      layers={leaving.dialog}
    >
      {failure ? (
        <>
          <Says title={failure.title} line={failure.line} />
          <Button
            variant="main"
            className="fr:w-full"
            pending={failure.retrying}
            onClick={failure.retry}
          >
            {START_WORDS.tryAgain}
          </Button>
        </>
      ) : flow.known ? (
        <>
          {title.shown || covered ? (
            <Says title={title.label} line={title.line} />
          ) : null}
          <FieldRelay at={step}>
            {(at) => <Asked at={at as FindStep} flow={flow} />}
          </FieldRelay>
          <div className={cn("fr:contents", covered && "fr:invisible")}>
            {step === "find" ? (
              <LaterPair>
                <Later
                  strong
                  label={START_WORDS.haveLink}
                  onClick={flow.paste}
                />
                <Later
                  strong
                  label={START_WORDS.startCouncil}
                  onClick={flow.startCouncil}
                />
              </LaterPair>
            ) : null}
            {otherAccount ? (
              <AnotherSignIn {...otherAccount} leaving={leaving} />
            ) : null}
          </div>
        </>
      ) : null}
    </Stage>
  );
}

/** Sign-in, and back here with the search the link asked for. */
function signInFor(starts: string): string {
  const back = starts
    ? `${JOIN_PATH}?chapter=${encodeURIComponent(starts)}`
    : JOIN_PATH;
  return `${SIGN_IN_PATH}?redirectTo=${encodeURIComponent(back)}`;
}

/** The one thing a step asks for. */
function Asked({ at, flow }: { at: FindStep; flow: FindFlow }) {
  switch (at) {
    case "find":
      return <Search flow={flow} />;
    case "on-frapp":
      return (
        <Button variant="main" className="fr:w-full" onClick={flow.paste}>
          {START_WORDS.pasteLink}
        </Button>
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

/** What is waiting for this account already. */
function Waiting({ flow, leaving }: { flow: FindFlow; leaving: Leaving }) {
  if (flow.step !== "find" && !flow.member) return null;
  if (flow.invites.length > 0) return <Invites flow={flow} />;
  return flow.relay ? <RelayCard leaving={leaving} /> : null;
}
