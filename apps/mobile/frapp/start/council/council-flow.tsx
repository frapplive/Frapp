import { useEffect, useMemo } from "react";
import { useRouter } from "expo-router";
import {
  type CouncilCalls,
  type CouncilFlow as Flow,
  type CouncilGo,
  type CouncilStep,
  type CouncilWaits,
  useCouncilFlow,
} from "@repo/hooks/use-council-flow";
import { START_WORDS } from "@repo/validation";
import { useAuthSession } from "@/lib/auth-session";
import { useHoldSwipeBack } from "@/lib/back-target";
import { useConnection } from "@/lib/connection/use-connection";
import { confirmDropUploads } from "@/lib/backwork/session";
import { useSelectChapter } from "@/lib/select-chapter";
import { isFirebaseTestLab } from "@/lib/test-lab";
import { landInApp } from "../../shell/land-in-app";
import { HOME_PATH, SHELL_PATHS } from "../../shell/places";
import { timing } from "@repo/theme/phone";
import { useAndroidBack } from "@repo/ui/phone/android-back";
import { useFailureToast } from "@repo/ui/phone/failure-toast";
import { errorToast } from "@repo/ui/phone/toast";
import { Failed } from "../failed";
import { WordsField } from "../find/asks";
import { Schools } from "../find/over-panel";
import { MadeRows } from "@repo/ui/phone/made-rows";
import { NameStep } from "../name-step";
import { SIGN_IN_FLOW_PATH } from "../paths";
import { CodeAsked } from "../sign-in-steps";
import { FieldRelay, Stage } from "../stage";
import { Says } from "../words";
import { Campuses, SchoolEmail, SchoolMissing } from "./school-asks";
import { TitlePick } from "./title-pick";
import { Waiting } from "./waiting";
import { WhichCouncil } from "./which-council";

const WAITS: CouncilWaits = {
  typing: timing.searchDebounce,
  beat: timing.setUpBeat,
  longest: timing.setUpLongest,
};

/** The steps typed at with the keyboard up. */
const TYPED: readonly CouncilStep[] = [
  "email",
  "school",
  "code",
  "council-name",
];

/**
 * Starting a council (`useCouncilFlow`), on `/start-council`: the school,
 * proved by an email there, which council, who is starting it, and the council
 * made in front of them. One route, its steps as state, for the reason
 * starting a chapter is (`FOUND_FLOW_PATH`), and open to someone in a chapter
 * already.
 */
export function CouncilFlow() {
  const router = useRouter();
  const session = useAuthSession();
  const { status } = session;
  const signedIn = status === "authenticated";
  const selectChapter = useSelectChapter();
  const calls = useMemo<CouncilCalls>(
    () => ({
      selectChapter: (id) => selectChapter(id),
      mayLeave: () => confirmDropUploads("switch"),
    }),
    [selectChapter],
  );
  const go = useMemo<CouncilGo>(
    () => ({
      back: () => {
        if (router.canGoBack()) router.back();
        else router.replace(HOME_PATH);
      },
      toSetup: () => landInApp(router, SHELL_PATHS.setup),
      intoApp: () => landInApp(router),
    }),
    [router],
  );
  const flow = useCouncilFlow({
    app: "mobile",
    account: {
      userId: signedIn ? session.userId : null,
      email: session.email,
    },
    records: signedIn && !isFirebaseTestLab(),
    offline: useConnection().isOffline,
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

  useEffect(() => {
    if (status === "unauthenticated") router.replace(SIGN_IN_FLOW_PATH);
  }, [status, router]);
  const { step, title, failure, back } = flow;

  // No Back is drawn on these two, so Android's own is answered here: held
  // while the council is being made, and into it once it is there.
  useAndroidBack(
    step === "starting" || step === "waiting" ? () => back?.() : undefined,
  );
  // An iPhone's swipe would leave the whole flow, and not go back a step.
  useHoldSwipeBack(true);

  if (step === "you") {
    return (
      <NameStep
        named={flow.named}
        room={() => flow.house}
        look="seat"
        more={<TitlePick flow={flow} />}
        unmet={flow.unmet}
        action={START_WORDS.setUpCouncil}
        onAction={flow.start}
        agrees
        back={back}
      />
    );
  }
  return (
    <Stage
      step={step}
      label={title.label}
      view={flow.house}
      typed={flow.known && !failure && TYPED.includes(step)}
      back={step === "waiting" ? null : back}
      above={
        flow.schools ? (
          <Schools {...flow.schools} onPick={flow.pickSchool} />
        ) : null
      }
    >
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
  );
}

/** The one thing a step asks for, or shows. */
function Asked({ at, flow }: { at: CouncilStep; flow: Flow }) {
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
            unmet={
              flow.schoolFound ? null : START_WORDS.needed(START_WORDS.school)
            }
            pending={flow.busy}
            action={START_WORDS.sendCode}
            track="start-council: send the code"
            onAction={flow.sendToSchool}
          />
          <SchoolMissing />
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
