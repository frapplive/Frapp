import { useCallback, useEffect, useState } from "react";
import { useRouter } from "expo-router";
import { useQueryClient } from "@tanstack/react-query";
import {
  CHANNEL_LIST_KEY,
  startFailureOf,
  useActiveChapterId,
  useChannels,
  useConfirmChapterLogo,
  useCurrentUser,
  useHouse,
  useOnboardChapter,
  useRequestChapterLogoUploadUrl,
  useStartFunnel,
} from "@repo/hooks";
import { announcementsChannelOf } from "@repo/hooks/chapter-chat-model";
import { failureLine } from "@repo/hooks/error-copy";
import {
  foundChapterBody,
  foundingChannelNames,
  foundingChapterName,
  foundingChoiceIsComplete,
  foundingMarkChapter,
  heldFoundingChoice,
  holdFoundingChoice,
  isAlreadyOnFrapp,
  type FoundStep,
  type FoundingChoice,
} from "@repo/hooks/founding";
import { useFoundingSetup } from "@repo/hooks/founding-setup";
import { FOUND_WORDS } from "@repo/validation";
import type { PickedImage } from "@/lib/chat/attachment-upload";
import { useAuthSession } from "@/lib/auth-session";
import { useHoldSwipeBack } from "@/lib/back-target";
import { useBackToClose } from "@/lib/back-to-close";
import { useConnection } from "@/lib/connection/use-connection";
import { onboardedChapterId } from "@/lib/onboarding/chapter-wizard/invite-link";
import {
  pickChapterLogo,
  setPickedChapterLogo,
} from "@/lib/onboarding/chapter-wizard/chapter-logo";
import { useSelectChapter } from "@/lib/select-chapter";
import { isFirebaseTestLab } from "@/lib/test-lab";
import { landInApp } from "../../shell/land-in-app";
import { channelPath } from "../../shell/places";
import {
  actionFailure,
  type ActionFailure,
  useFailureToast,
} from "../../ui/failure-toast";
import { errorToast, toastLine } from "../../ui/toast";
import { JOIN_FLOW_PATH } from "../join/join-paths";
import { ColourStep } from "./colour-step";
import { MovingStep } from "./moving-step";
import { OpenStep } from "./open-step";
import { SetupStep } from "./setup-step";
import { ShareSheet, useFoundingLink } from "./share-sheet";
import { useHouseLive } from "./use-house-live";

/** Today's sign-in, for a visit here with no account. */
const SIGN_IN_PATH = "/sign-in";

/**
 * The founder's path on the phone (Cutover 4.4, #6562; `M-Found` and the
 * "Marcus founding" lane of `O-Paths`): the chapter's colour, the chapter
 * being set up while it is made (#8311), the house opening, Bring them in,
 * and their rooms lighting as they join. Web's
 * `found-page.tsx`, on the same steps (`FOUND_STEPS`). It starts from the
 * chapter picked on Find your chapter (`heldFoundingChoice`, #8311), the
 * page before it; opened with nothing picked, it goes back there.
 *
 * One route, the steps as state: `POST /v1/chapters/onboard` flips the
 * membership count to 1 mid-flow, and every gate spares `/found` by its
 * exact name (`FOUND_FLOW_PATH`), as it spares today's `/create-chapter`.
 * Open <chapter> shows the chapter being set up, makes the chapter, makes
 * it the active one, then sends the logo picked on the colour step (the
 * logo routes act on the active chapter). The setup screen moves on to the
 * open house by itself (`useFoundingSetup`). A new chapter is free with no card (#8877): the path ends at the chapter. There is no chat
 * display step (`G-Found`, #6459). The officer checklist that follows
 * founding is #6563, not built yet.
 *
 * Going back: from the colour step, Back, Android's back and the iOS swipe
 * all leave for Find your chapter, which still holds the search. While the
 * chapter is being made and shown set up the way back is held, since it may
 * exist a moment later. Once the chapter exists there is no before to go back to, so back
 * goes into the app at it, as Later does; with Bring them in up, back
 * closes the sheet (the sheet's own).
 *
 * It records the start funnel's steps from the look to opening the chapter
 * (#8874); finding it is Find your chapter's.
 */
export function FoundFlow() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const { status } = useAuthSession();
  const selectChapter = useSelectChapter();
  const onboard = useOnboardChapter();
  const requestLogoUrl = useRequestChapterLogoUploadUrl();
  const confirmLogo = useConfirmChapterLogo();
  const activeChapterId = useActiveChapterId();
  const me = useCurrentUser({ enabled: status === "authenticated" });
  const { isOffline } = useConnection();
  const record = useStartFunnel({
    app: "mobile",
    enabled: status === "authenticated" && !isFirebaseTestLab(),
  });

  const [step, setStep] = useState<FoundStep>("colour");
  const [choice, setChoice] = useState<FoundingChoice | null>(
    heldFoundingChoice,
  );
  const [logo, setLogo] = useState<PickedImage | null>(null);
  // Why the chapter didn't open: the founder stays on the colour step to
  // try again, or goes back to finding it when someone else opened it first.
  const [failure, setFailure] = useState<ActionFailure | null>(null);
  // Open has been pressed once: a try that failed comes back to the colour
  // step with the look already chosen, which the start funnel counts once.
  const [tried, setTried] = useState(false);
  const [chapterId, setChapterId] = useState<string | null>(null);
  const [openedAt, setOpenedAt] = useState<string | null>(null);
  // Whether a link has gone out: closing the sheet then goes back to
  // watching them move in, not to the open house.
  const [shared, setShared] = useState(false);

  const open = chapterId !== null && activeChapterId === chapterId;
  const house = useHouse({ enabled: open }).data;
  const channels = useChannels({ enabled: open });
  // Asked for as soon as the chapter exists, so the setup screen can tick
  // it and Bring them in opens with it ready.
  const link = useFoundingLink(open);
  const founder = me.data as
    | { display_name?: string | null; avatar_url?: string | null }
    | undefined;
  const setupRows = useFoundingSetup(
    {
      founder: founder?.display_name ?? null,
      made: open,
      channels: channels.isSuccess
        ? foundingChannelNames(channels.data)
        : channels.isError
          ? []
          : null,
      link: link.state,
    },
    () => setStep((now) => (now === "setup" ? "open" : now)),
  );
  // The sheet too: a brother can tap the link while it's still up.
  useHouseLive(chapterId, {
    enabled: open && (step === "share" || step === "moving"),
  });
  const announcements = announcementsChannelOf(
    Array.isArray(channels.data)
      ? (channels.data as {
          id: string;
          name: string;
          type: string;
          is_read_only?: boolean | null;
        }[])
      : [],
  );

  useEffect(() => {
    if (status === "unauthenticated") router.replace(SIGN_IN_PATH);
  }, [status, router]);

  /** Back to Find your chapter, the page this one is pushed from. */
  const toFind = useCallback(() => {
    if (router.canGoBack()) router.back();
    else router.replace(JOIN_FLOW_PATH);
  }, [router]);
  // Opened with no chapter picked (a link straight here): pick one first.
  useEffect(() => {
    if (!choice) router.replace(JOIN_FLOW_PATH);
  }, [choice, router]);

  /** Into the app, at the chapter. */
  const intoApp = useCallback(
    (path?: string) => landInApp(router, path),
    [router],
  );
  /** Into the app at the new chapter's Announcements, once it's read. */
  const announcementsId = announcements?.id ?? null;
  const enterChapter = useCallback(
    () => intoApp(announcementsId ? channelPath(announcementsId) : undefined),
    [intoApp, announcementsId],
  );

  const founded = chapterId !== null;
  // The chapter is being made, or has been and is being shown set up.
  const opening = step === "setup";
  const goBack = useCallback(() => {
    // Held while the chapter is being made and shown set up: it may exist
    // a moment later, and the screen moves on by itself.
    if (opening) return;
    if (founded) {
      enterChapter();
      return;
    }
    toFind();
  }, [founded, enterChapter, opening, toFind]);
  // Android's back while the chapter is being made, and on the open and
  // moving screens. Bring them in's sheet answers it itself while it is up.
  useBackToClose(
    opening || (founded && (step === "open" || step === "moving")),
    goBack,
  );
  useHoldSwipeBack(opening || founded);

  const pickLogo = async () => {
    const picked = await pickChapterLogo();
    if (picked.status === "picked") setLogo(picked.image);
    else if (picked.status === "refused")
      errorToast({ line: picked.reason, track: "found-flow: logo refused" });
  };

  const openChapter = async () => {
    if (!choice || opening || !foundingChoiceIsComplete(choice)) return;
    // After a failure the look is already chosen: only the asking is again.
    if (!tried) record({ step: "choose-look", outcome: "finished" });
    setTried(true);
    record({ step: "open-chapter", outcome: "reached" });
    setStep("setup");
    setFailure(null);
    let exists = false;
    try {
      const made = await onboard.mutateAsync(foundChapterBody(choice));
      // The chapter exists from here, whether or not it opens.
      exists = true;
      record({ step: "open-chapter", outcome: "finished" });
      // The chapter is made: the next visit to Find starts clean.
      holdFoundingChoice(null);
      const id = onboardedChapterId(made);
      const active = id ? await selectChapter(id) : false;
      if (!id || !active) {
        // The chapter exists but isn't this session's yet: the app's gate
        // opens it from here, and the founder invites from inside.
        intoApp();
        return;
      }
      // The channel list is keyed without the chapter: a list read before
      // the chapter existed would stand in for its seeded channels.
      queryClient.removeQueries({ queryKey: CHANNEL_LIST_KEY });
      // Still on the setup screen: it ticks what the chapter now has, then
      // hands over to the open house.
      setChapterId(id);
      if (logo) {
        const sent = await setPickedChapterLogo(logo, {
          requestUploadUrl: requestLogoUrl.mutateAsync,
          confirm: confirmLogo.mutateAsync,
        });
        if (sent.status === "refused")
          errorToast({
            line: toastLine(FOUND_WORDS.logoFailed, sent.reason),
            track: "found-flow: logo failed",
          });
      }
    } catch (caught) {
      if (!exists) {
        record({
          step: "open-chapter",
          outcome: "failed",
          reason: startFailureOf(caught, isOffline),
        });
      }
      if (isAlreadyOnFrapp(caught)) {
        // Someone founded this row while the founder picked a colour: back
        // to Find, where its row now leads to joining once the search is
        // asked again (`useOnboardChapter` reads the directory again).
        holdFoundingChoice(null);
        errorToast({
          line: FOUND_WORDS.alreadyOnFrapp,
          track: "found-flow: already on Frapp",
        });
        toFind();
        return;
      }
      // Back to the colour step, which keeps the colour and the logo.
      setStep("colour");
      setFailure(
        actionFailure(caught, failureLine(caught, FOUND_WORDS.openFailed)),
      );
    }
  };

  useFailureToast(failure, {
    track: "found-flow: open chapter failed",
    retry: () => void openChapter(),
  });

  if (!choice) return null;

  const name = foundingChapterName(choice.identity);
  const school = choice.identity.university.trim();
  // The mark's chapter: named as `chapters.name` will be, not the heading.
  const mark = foundingMarkChapter(choice);

  if (step === "colour") {
    return (
      <ColourStep
        choice={choice}
        record={record}
        again={tried}
        logoUri={logo?.uri ?? null}
        onPick={(hex) =>
          setChoice({
            ...choice,
            identity: { ...choice.identity, colorAccent: hex },
          })
        }
        onLogo={() => void pickLogo()}
        onRemoveLogo={() => setLogo(null)}
        onBack={goBack}
        onOpen={() => void openChapter()}
      />
    );
  }

  const logoUrl = logo?.uri ?? null;
  if (step === "setup") {
    return (
      <SetupStep
        name={name}
        school={school}
        logoUrl={logoUrl}
        mark={mark}
        accent={choice.identity.colorAccent}
        founderPhoto={founder?.avatar_url ?? null}
        rows={setupRows}
      />
    );
  }
  if (step === "moving") {
    return (
      <MovingStep
        name={name}
        school={school}
        logoUrl={logoUrl}
        mark={mark}
        house={house}
        openedAt={openedAt}
        onOpenChapter={enterChapter}
        onShareAgain={() => setStep("share")}
      />
    );
  }

  return (
    <>
      <OpenStep
        name={name}
        school={school}
        logoUrl={logoUrl}
        mark={mark}
        house={house}
        dimmed={step === "share"}
        onBringThemIn={() => {
          setOpenedAt((since) => since ?? new Date().toISOString());
          setStep("share");
        }}
        onLater={enterChapter}
      />
      <ShareSheet
        open={step === "share"}
        name={name}
        founder={founder?.display_name ?? null}
        house={house}
        mark={mark}
        logoUrl={logoUrl}
        link={link}
        onClose={() => setStep(shared ? "moving" : "open")}
        onShared={() => {
          setShared(true);
          setStep("moving");
        }}
        onCopied={() => setShared(true)}
      />
    </>
  );
}
