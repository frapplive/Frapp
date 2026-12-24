import { useCallback, useMemo, useState } from "react";
import { Share } from "react-native";
import { Redirect, useLocalSearchParams, useRouter } from "expo-router";
import {
  foundingChoiceIsComplete,
  heldFoundingChoice,
  type FoundingChoice,
} from "@repo/hooks/founding";
import {
  useFoundFlow,
  type FoundCalls,
  type FoundWaits,
} from "@repo/hooks/use-found-flow";
import { START_WORDS } from "@repo/validation";
import { useAuthSession } from "@/lib/auth-session";
import { useHoldSwipeBack } from "@/lib/back-target";
import { useBackToClose } from "@/lib/back-to-close";
import { useConnection } from "@/lib/connection/use-connection";
import { webJoinUrl } from "@/lib/onboarding/chapter-wizard/invite-link";
import { useSelectChapter } from "@/lib/select-chapter";
import { isFirebaseTestLab } from "@/lib/test-lab";
import { landInApp } from "../../shell/land-in-app";
import { channelPath } from "../../shell/places";
import { timing } from "../../theme";
import { useCopying } from "../../ui/copy";
import { useFailureToast } from "../../ui/failure-toast";
import { useUi } from "../../ui/provider";
import { errorToast } from "../../ui/toast";
import { useHeldPhoto } from "../held-photo";
import { NameStep } from "../name-step";
import { JOIN_FLOW_PATH, SIGN_IN_FLOW_PATH } from "../paths";
import { ColorStep } from "./color-step";
import { type HeldLogo, useHeldLogo } from "./held-logo";
import { PickedAccent } from "./picked-accent";
import { ReadyStep } from "./ready-step";
import { SettingUpStep } from "./setting-up-step";
import { ShareStep } from "./share-step";

const WAITS: FoundWaits = {
  hang: timing.chapterHangs,
  beat: timing.setUpBeat,
  longest: timing.setUpLongest,
  copied: timing.copiedThenIn,
};

/**
 * Starting a chapter (`useFoundFlow`), on `/found`: the chapter picked on Find
 * your chapter, its color, its founder, and the chapter made in front of them.
 *
 * One route, its steps as state: making the chapter puts its founder in one,
 * and every gate spares this route by its exact name (`FOUND_FLOW_PATH`), so
 * one of its own for the later steps would be pulled into the app.
 *
 * Opened with nothing picked (a link straight here), it is Find's to ask, with
 * the chapter the link names, which Find keeps while they sign in.
 */
export function FoundFlow() {
  const { status } = useAuthSession();
  const { chapter } = useLocalSearchParams<{ chapter?: string }>();
  // Read once: it is let go of as the chapter is made, and this goes on.
  const [start] = useState(heldFoundingChoice);
  if (!start || !foundingChoiceIsComplete(start)) {
    return (
      <Redirect
        href={
          chapter
            ? `${JOIN_FLOW_PATH}?chapter=${encodeURIComponent(chapter)}`
            : JOIN_FLOW_PATH
        }
      />
    );
  }
  if (status === "unauthenticated") {
    return <Redirect href={SIGN_IN_FLOW_PATH} />;
  }
  return <Founding start={start} signedIn={status === "authenticated"} />;
}

function Founding({
  start,
  signedIn,
}: {
  start: FoundingChoice;
  signedIn: boolean;
}) {
  const router = useRouter();
  const { reduceMotion } = useUi();
  const photo = useHeldPhoto();
  const logo = useHeldLogo();
  const selectChapter = useSelectChapter();
  const calls = useMemo<FoundCalls>(
    () => ({
      selectChapter: (id) => selectChapter(id),
      joinUrl: (token) => webJoinUrl(token),
      // An iPhone says when its sheet was closed with nothing sent. Android
      // answers the moment the sheet opens, which is as much as it knows.
      share: async (message) =>
        (await Share.share({ message })).action !== Share.dismissedAction,
    }),
    [selectChapter],
  );
  const go = useMemo(
    () => ({
      toFind: () => {
        if (router.canGoBack()) router.back();
        else router.replace(JOIN_FLOW_PATH);
      },
      intoApp: (channelId: string | null) =>
        landInApp(router, channelId ? channelPath(channelId) : null),
    }),
    [router],
  );
  const flow = useFoundFlow({
    app: "mobile",
    records: signedIn && !isFirebaseTestLab(),
    offline: useConnection().isOffline,
    start,
    still: reduceMotion,
    waits: WAITS,
    photo,
    logo,
    calls,
    copying: useCopying(),
    say: (line, track) => errorToast({ line, track }),
    go,
  });
  useFailureToast(flow.failure, {
    track:
      flow.step === "share"
        ? "found-flow: link failed"
        : "found-flow: set up failed",
    retry: flow.tryAgain,
  });

  // No Back is drawn on these two, so Android's own is answered here: held
  // while the chapter is being made, and into it once it is ready.
  const { step, back } = flow;
  const answerBack = useCallback(() => back?.(), [back]);
  useBackToClose(step === "setting-up" || step === "ready", answerBack);
  // An iPhone's swipe would leave the whole flow, and not go back a step.
  useHoldSwipeBack(true);

  return (
    <PickedAccent hex={flow.accent}>
      <Step flow={flow} photo={photo} logo={logo} />
    </PickedAccent>
  );
}

function Step({
  flow,
  photo,
  logo,
}: {
  flow: ReturnType<typeof useFoundFlow>;
  photo: ReturnType<typeof useHeldPhoto>;
  logo: HeldLogo;
}) {
  switch (flow.step) {
    case "hang":
    case "color":
      return <ColorStep flow={flow} logo={logo} />;
    case "name":
      return (
        <NameStep
          named={flow.named}
          photo={photo}
          room={flow.roomWith}
          line={START_WORDS.asPresident}
          action={START_WORDS.setUpNamed(flow.name)}
          onAction={flow.setUp}
          agrees
          back={flow.back}
        />
      );
    case "setting-up":
      return <SettingUpStep flow={flow} />;
    case "ready":
      return <ReadyStep flow={flow} />;
    case "share":
      return <ShareStep flow={flow} logoUri={logo.uri} />;
  }
}
