"use client";

import { Suspense, useEffect, useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";
import type { FoundingChoice } from "@repo/hooks/founding";
import { BARE_ROOM } from "@repo/hooks/start-house";
import {
  type FoundCalls,
  type FoundGo,
  type FoundWaits,
  useFoundFlow,
  useFoundingStart,
} from "@repo/hooks/use-found-flow";
import { timing } from "@repo/theme/tokens";
import { mintJoinUrl, START_WORDS } from "@repo/validation";
import { signInPath } from "@/lib/auth/redirect";
import { useSelectChapter } from "@/lib/auth/select-chapter";
import { useNetwork } from "@/lib/providers/network-provider";
import { FOUND_PATH, HOME_PATH, JOIN_PATH } from "../../routes";
import { useConfirmDropUploads } from "../../shell/confirm-drop-uploads";
import { chatAddress } from "../../shell/open-channel";
import { useFailureToast } from "@repo/ui/web/failure-toast";
import { usePrefersReducedMotion } from "@repo/ui/web/reduced-motion";
import { errorToast } from "@repo/ui/web/toast";
import { AwayProvider } from "../away";
import { useHeldPhoto } from "../held-photo";
import { NameStep } from "../name-step";
import { Stage } from "../stage";
import { useStartSession } from "../use-start-session";
import { ColorStep } from "./color-step";
import { CouncilStep } from "./council-step";
import { useHeldLogo } from "./held-logo";
import { ReadyStep } from "./ready-step";
import { SettingUpStep } from "./setting-up-step";
import { ShareStep } from "./share-step";
import { useCopying } from "@repo/ui/web/copy";
import { useRouter } from "@repo/ui/web/page-move";

const WAITS: FoundWaits = {
  hang: timing.chapterHangs,
  beat: timing.setUpBeat,
  longest: timing.setUpLongest,
  copied: timing.copiedThenIn,
};

/**
 * Starting a chapter (`useFoundFlow`), at `/found`: the chapter picked on Find
 * your chapter, its color, its founder, and the chapter made in front of them.
 * The web's twin of the phone's `frapp/start/found/`. One page, its steps as
 * state.
 *
 * Opened with nothing picked, it is Find's to ask, with the chapter a link
 * straight here names; and the app's once they have a chapter
 * (`useFoundingStart`): a reload, Back out of the app, or a second tab.
 */
export function FoundPage() {
  return (
    <Suspense>
      <Opened />
    </Suspense>
  );
}

function Opened() {
  const router = useRouter();
  const chapter = useSearchParams().get("chapter");
  const { state } = useStartSession();
  const opens = useFoundingStart(
    state === "checking" ? null : state === "signed-in",
  );
  // `proxy.ts` signs a visit in before it gets here: this is a session that
  // ended since, and what was picked went with it (`FrappRoot`).
  const signedOut = state === "signed-out";
  const elsewhere =
    opens.to === "find"
      ? chapter
        ? `${JOIN_PATH}?chapter=${encodeURIComponent(chapter)}`
        : JOIN_PATH
      : opens.to === "app"
        ? HOME_PATH
        : opens.to === "flow" && signedOut
          ? signInPath(FOUND_PATH)
          : null;
  useEffect(() => {
    if (elsewhere) router.replace(elsewhere);
  }, [elsewhere, router]);

  if (opens.to === "flow" && !signedOut) {
    return <Founding start={opens.start} signedIn={state === "signed-in"} />;
  }
  return (
    <Stage step="opening" label={START_WORDS.brand} view={BARE_ROOM}>
      {null}
    </Stage>
  );
}

/** Find pushed this page, so the way back to it is the browser's. */
const backToFind = () => window.history.back();

function Founding({
  start,
  signedIn,
}: {
  start: FoundingChoice;
  signedIn: boolean;
}) {
  const router = useRouter();
  const photo = useHeldPhoto();
  const logo = useHeldLogo();
  const selectChapter = useSelectChapter();
  const { confirmDrop, dialog } = useConfirmDropUploads();
  const [leaving, setLeaving] = useState(false);
  const calls = useMemo<FoundCalls>(
    () => ({
      selectChapter,
      mayLeave: () => confirmDrop("switch"),
      joinUrl: (token) => mintJoinUrl(window.location.origin, token),
      share,
    }),
    [selectChapter, confirmDrop],
  );
  const go = useMemo<FoundGo>(
    () => ({
      toFind: () => router.replace(JOIN_PATH),
      // Not a whole page load, which would cut off a logo or a photo that is
      // still being sent.
      intoApp: (channelId) => {
        setLeaving(true);
        router.replace(channelId ? chatAddress(channelId) : HOME_PATH);
      },
    }),
    [router],
  );
  const flow = useFoundFlow({
    app: "web",
    records: signedIn,
    offline: useNetwork().isOffline,
    start,
    still: usePrefersReducedMotion(),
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
  return (
    <AwayProvider value={leaving ? "leaving" : "no"}>
      {step()}
      {dialog}
    </AwayProvider>
  );

  function step() {
    switch (flow.step) {
      case "hang":
      case "color":
        return <ColorStep flow={flow} logo={logo} back={backToFind} />;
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
}

/** The browser's own share sheet. False: it was closed with nothing sent. */
async function share(text: string): Promise<boolean> {
  try {
    await navigator.share({ text });
    return true;
  } catch (error) {
    if (error instanceof DOMException && error.name === "AbortError") {
      return false;
    }
    throw error;
  }
}
