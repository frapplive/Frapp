import { useMemo } from "react";
import { Share } from "react-native";
import { Redirect, useLocalSearchParams, useRouter } from "expo-router";
import type { FoundingChoice } from "@repo/hooks/founding";
import { BARE_ROOM } from "@repo/hooks/start-house";
import {
  useFoundFlow,
  useFoundingStart,
  type FoundCalls,
  type FoundWaits,
} from "@repo/hooks/use-found-flow";
import { START_WORDS } from "@repo/validation";
import { useAuthSession } from "@/lib/auth-session";
import { useHoldSwipeBack } from "@/lib/back-target";
import { useConnection } from "@/lib/connection/use-connection";
import { webJoinUrl } from "@/lib/onboarding/chapter-wizard/invite-link";
import { confirmDropUploads } from "@/lib/backwork/session";
import { useSelectChapter } from "@/lib/select-chapter";
import { isFirebaseTestLab } from "@/lib/test-lab";
import { landInApp } from "../../shell/land-in-app";
import { HOME_PATH } from "../../shell/places";
import { timing } from "@repo/theme/phone";
import { useAndroidBack } from "@repo/ui/phone/android-back";
import { useFailureToast } from "@repo/ui/phone/failure-toast";
import { useUi } from "@repo/ui/phone/around";
import { errorToast } from "@repo/ui/phone/toast";
import { useHeldPhoto } from "../held-photo";
import { NameStep } from "../name-step";
import { JOIN_FLOW_PATH, SIGN_IN_FLOW_PATH } from "../paths";
import { Stage } from "../stage";
import { ColorStep } from "./color-step";
import { CouncilStep } from "./council-step";
import { useHeldLogo } from "./held-logo";
import { ReadyStep } from "./ready-step";
import { SettingUpStep } from "./setting-up-step";
import { ShareStep } from "./share-step";
import { useCopying } from "@repo/ui/phone/copy";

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
 * Opened with nothing picked, it is Find's to ask, with the chapter a link
 * straight here names, which Find keeps while they sign in; and the app's once
 * they have a chapter (`useFoundingStart`).
 */
export function FoundFlow() {
  const { status } = useAuthSession();
  const { chapter } = useLocalSearchParams<{ chapter?: string }>();
  const opens = useFoundingStart(
    status === "hydrating" ? null : status === "authenticated",
  );
  switch (opens.to) {
    case "find":
      return (
        <Redirect
          href={
            chapter
              ? `${JOIN_FLOW_PATH}?chapter=${encodeURIComponent(chapter)}`
              : JOIN_FLOW_PATH
          }
        />
      );
    case "app":
      return <Redirect href={HOME_PATH} />;
    case "flow":
      return status === "unauthenticated" ? (
        <Redirect href={SIGN_IN_FLOW_PATH} />
      ) : (
        <Founding start={opens.start} signedIn={status === "authenticated"} />
      );
    case null:
      return (
        <Stage step="opening" label={START_WORDS.brand} view={BARE_ROOM}>
          {null}
        </Stage>
      );
  }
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
      mayLeave: () => confirmDropUploads("switch"),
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
      intoApp: () => landInApp(router),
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
    track: flow.failureTrack,
    retry: flow.tryAgain,
  });

  // No Back is drawn on these, so Android's own is answered here: held while
  // the chapter is being made, "Not now" to its council, and into it once it
  // is ready.
  const { back } = flow;
  useAndroidBack(
    flow.step === "setting-up" ||
      flow.step === "council" ||
      flow.step === "ready"
      ? () => back?.()
      : undefined,
  );
  // An iPhone's swipe would leave the whole flow, and not go back a step.
  useHoldSwipeBack(true);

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
          action={START_WORDS.setUpNamed(flow.name)}
          onAction={flow.setUp}
          agrees
          back={flow.back}
        />
      );
    case "setting-up":
      return <SettingUpStep flow={flow} />;
    case "council":
      return <CouncilStep flow={flow} />;
    case "ready":
      return <ReadyStep flow={flow} />;
    case "share":
      return <ShareStep flow={flow} />;
  }
}
