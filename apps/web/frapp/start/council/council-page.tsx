"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { useAccessibleChapters } from "@repo/hooks/use-chapters";
import {
  type CouncilCalls,
  type CouncilFlow,
  type CouncilGo,
  type CouncilStep,
  type CouncilWaits,
  useCouncilFlow,
} from "@repo/hooks/use-council-flow";
import { timing } from "@repo/theme/tokens";
import { ERROR_CARD_WORDS, START_WORDS } from "@repo/validation";
import { useSelectChapter } from "@/lib/auth/select-chapter";
import { useNetwork } from "@/lib/providers/network-provider";
import {
  HOME_PATH,
  JOIN_PATH,
  SIGN_IN_PATH,
  START_COUNCIL_PATH,
} from "../../routes";
import { useConfirmDropUploads } from "../../shell/confirm-drop-uploads";
import { PAGE_PATHS } from "../../shell/pages";
import { useFailureToast } from "@repo/ui/web/failure-toast";
import { errorToast } from "@repo/ui/web/toast";
import { AwayProvider } from "../away";
import { Failed } from "../failed";
import { WordsField } from "../find/asks";
import { MadeRows } from "../made-rows";
import { NameStep } from "../name-step";
import { CodeAsked } from "../sign-in-steps";
import { FieldRelay, Stage } from "../stage";
import { useStartSession } from "../use-start-session";
import { Later, Says } from "../words";
import { Campuses, SchoolEmail } from "./school-asks";
import { TitlePick } from "./title-pick";
import { Waiting } from "./waiting";
import { WhichCouncil } from "./which-council";

const WAITS: CouncilWaits = {
  typing: timing.searchDebounce,
  beat: timing.setUpBeat,
  longest: timing.setUpLongest,
};

/**
 * Starting a council (`useCouncilFlow`), at `/start-council`: the school,
 * proved by an email there, which council, who is starting it, and the council
 * made in front of them. The web's twin of the phone's `frapp/start/council/`.
 * One page, its steps as state, and open to someone in a chapter already.
 */
export function CouncilPage() {
  const router = useRouter();
  const session = useStartSession();
  const { state, userId, email } = session;
  const spaces = useAccessibleChapters();
  const selectChapter = useSelectChapter();
  const { confirmDrop, dialog } = useConfirmDropUploads();
  const { isOffline: offline } = useNetwork();
  const [leaving, setLeaving] = useState(false);
  const hasSpace = Array.isArray(spaces.data) && spaces.data.length > 0;

  const calls = useMemo<CouncilCalls>(
    () => ({ selectChapter, mayLeave: () => confirmDrop("switch") }),
    [selectChapter, confirmDrop],
  );
  const go = useMemo<CouncilGo>(() => {
    const into = (path: string) => {
      setLeaving(true);
      router.replace(path);
    };
    return {
      // A link can open this page, so what is behind it may not be Frapp.
      back: () => router.push(hasSpace ? HOME_PATH : JOIN_PATH),
      toSetup: () => into(PAGE_PATHS.setup),
      intoApp: () => into(HOME_PATH),
    };
  }, [router, hasSpace]);
  const flow = useCouncilFlow({
    app: "web",
    account: { userId, email },
    records: state === "signed-in",
    offline,
    waits: WAITS,
    calls,
    say: (line, track, retry) => errorToast({ line, track, retry }),
    go,
  });
  useFailureToast(flow.startFailure, {
    track: "council-flow: start failed",
    retry: flow.start,
  });
  useFailureToast(flow.searchFailure, {
    track: "council-flow: school search failed",
  });

  // `proxy.ts` signs a visit in before it gets here: this is a session that
  // ended since.
  const signedOut = state === "signed-out";
  useEffect(() => {
    if (!signedOut) return;
    router.replace(
      `${SIGN_IN_PATH}?redirectTo=${encodeURIComponent(START_COUNCIL_PATH)}`,
    );
  }, [signedOut, router]);

  const { step, title } = flow;
  const failure =
    state === "failed"
      ? {
          title: ERROR_CARD_WORDS.title,
          line: null,
          retrying: session.asking,
          retry: session.recheck,
        }
      : flow.failure;

  const stage = {
    step,
    label: title.label,
    view: flow.house,
    // Nobody goes back from a council that is there: only into it.
    back: step === "waiting" ? null : flow.back,
    // Out of the first step the browser goes where it came from.
    browserBack:
      step === "starting"
        ? ("stay" as const)
        : flow.back === go.back
          ? null
          : flow.back,
    layers: dialog,
  };
  return (
    <AwayProvider value={leaving ? "leaving" : "no"}>
      {step === "you" && !failure ? (
        <NameStep
          named={flow.named}
          room={() => flow.house}
          look="seat"
          more={<TitlePick flow={flow} />}
          unmet={flow.unmet}
          action={START_WORDS.setUpCouncil}
          onAction={flow.start}
          agrees
          back={flow.back}
          layers={dialog}
        />
      ) : (
        <Stage {...stage}>
          {failure ? (
            <Failed {...failure} />
          ) : flow.known ? (
            <>
              {title.shown ? (
                <Says
                  title={title.label}
                  line={title.line}
                  stays={step === "code"}
                />
              ) : null}
              <FieldRelay at={step}>
                {(at) => <Asked at={at as CouncilStep} flow={flow} />}
              </FieldRelay>
            </>
          ) : null}
        </Stage>
      )}
    </AwayProvider>
  );
}

/** The one thing a step asks for, or shows. */
function Asked({ at, flow }: { at: CouncilStep; flow: CouncilFlow }) {
  switch (at) {
    case "opening":
    case "you":
      return null;
    case "email":
      return <SchoolEmail flow={flow} />;
    case "campus":
      return <Campuses flow={flow} />;
    case "school":
      return (
        <>
          <WordsField
            here={flow.step === at}
            label={START_WORDS.school}
            value={flow.typedSchool}
            onChange={flow.typeSchool}
            schools={flow.schools}
            onPick={flow.pickSchool}
            unmet={
              flow.schoolFound ? null : START_WORDS.needed(START_WORDS.school)
            }
            pending={flow.busy}
            action={START_WORDS.sendCode}
            track="start-council: send the code"
            onAction={flow.sendToSchool}
          />
          <Later
            label={START_WORDS.schoolMissing}
            href={START_WORDS.schoolMissingMail}
          />
        </>
      );
    case "code": {
      const { form } = flow;
      return (
        <CodeAsked
          code={form.code}
          onChange={form.setCode}
          onComplete={form.check}
          length={form.codeLength}
          checking={form.checking}
          wrong={form.wrongCodes}
          error={form.error}
          seconds={form.wait}
          held={form.pending}
          onAgain={form.resend}
        />
      );
    }
    case "councils":
      return <WhichCouncil flow={flow} />;
    case "council-name":
      return (
        <WordsField
          here={flow.step === at}
          label={START_WORDS.councilName}
          value={flow.ownName}
          maxLength={flow.ownNameMax}
          onChange={flow.typeName}
          unmet={
            flow.nameEnough ? null : START_WORDS.needed(START_WORDS.councilName)
          }
          action={START_WORDS.continue}
          track="start-council: name it"
          onAction={flow.toYou}
        />
      );
    case "starting":
      return <MadeRows rows={flow.rows} />;
    case "waiting":
      return <Waiting flow={flow} />;
  }
}
