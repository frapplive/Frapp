"use client";

import { failureLine } from "@repo/hooks/error-copy";
import {
  useCallback,
  useEffect,
  useMemo,
  useState,
  type CSSProperties,
} from "react";
import { useRouter } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import {
  houseKey,
  houseQuery,
  startFailureOf,
  useChannels,
  useChapterAccent,
  useCurrentUser,
  useFrappClient,
  useOnboardChapter,
  useStartFunnel,
  useUploadChapterLogo,
  type ChapterLogoUpload,
} from "@repo/hooks";
import { chapterAccentVars } from "@repo/chapter-theme/accent-vars";
import {
  FOUNDING_HOUSE_REREAD_MS,
  foundChapterBody,
  foundingChannelNames,
  foundingChapterName,
  foundingChoiceIsComplete,
  heldFoundingChoice,
  holdFoundingChoice,
  isAlreadyOnFrapp,
  type FoundStep,
  type FoundingChoice,
} from "@repo/hooks/founding";
import { useFoundingSetup } from "@repo/hooks/founding-setup";
import { FOUND_WORDS } from "@repo/validation";
import { seatCounts } from "@repo/validation/house";
import { announcementsChannelOf } from "@repo/hooks/chapter-chat-model";
import { useSelectChapter } from "@/lib/auth/select-chapter";
import { useAuthUserId } from "@/lib/auth/use-auth-user-id";
import { downscaleImage } from "@/lib/downscale-image";
import { useNetwork } from "@/lib/providers/network-provider";
import { useRealtimeTable } from "@/lib/realtime/use-realtime-table";
import { JOIN_PATH } from "../../routes";
import { chatAddress } from "../../shell/open-channel";
import { CHAT_PATH } from "../../shell/pages";
import {
  actionFailure,
  type ActionFailure,
  useFailureToast,
} from "../../ui/failure-toast";
import { errorToast } from "../../ui/toast";
import { ColourStep } from "./colour-step";
import { pickedAccentStyle } from "../picked-accent";
import { foundingMark } from "./found-look";
import { House } from "../house";
import { MovingScreen, OpenScreen } from "./house-steps";
import { SetupScreen } from "./setup-screen";
import { ShareSheet, useFoundingLink } from "./share-sheet";

type Channel = {
  id: string;
  name: string;
  type: string;
  is_read_only: boolean | null;
};

/**
 * Founding a chapter on the web (Cutover 4.4, #6562; `M-Found` and the
 * "Marcus founding" lane of `O-Paths`): the chapter's colour, the chapter
 * being set up while it is made (#8311), the house opening, Bring them in,
 * and their rooms lighting as they join. The
 * phone's `found-flow.tsx`, on the same steps (`FOUND_STEPS`). Served at
 * `/found`. It starts from the chapter picked on Find your chapter
 * (`heldFoundingChoice`, #8311), the page before it; opened with nothing
 * picked (a link straight here, a reload), it goes back there.
 *
 * One page with the steps as state, because opening the chapter switches
 * the account into it halfway through. A new chapter starts free with no
 * card (#8877), so the flow ends at the chapter, in its Announcements.
 *
 * Back from the colour step leaves for Find your chapter. While the chapter
 * is being made and shown set up there is nothing to press: it may exist a
 * moment later, and the page moves on by itself (`useFoundingSetup`).
 *
 * It records the start funnel's steps from finding the chapter to opening
 * it (#8874).
 *
 * The officer checklist that follows founding is #6563's, not built yet.
 */
export function FoundPage() {
  const router = useRouter();
  const me = useCurrentUser();
  const onboard = useOnboardChapter();
  const selectChapter = useSelectChapter();
  const uploadLogo = useUploadChapterLogo();
  const client = useFrappClient();
  const { isOffline } = useNetwork();
  const record = useStartFunnel({
    app: "web",
    enabled: useAuthUserId() !== null,
  });

  const [step, setStep] = useState<FoundStep>("colour");
  const [choice, setChoice] = useState<FoundingChoice | null>(
    heldFoundingChoice,
  );
  const [logo, setLogo] = useState<ChapterLogoUpload | null>(null);
  const logoUrl = useObjectUrl(logo?.body ?? null);
  // Why the chapter didn't open: the founder stays on the colour step to
  // try again, or goes back to finding it when someone else opened it first.
  const [failure, setFailure] = useState<ActionFailure | null>(null);
  // Open has been pressed once: a try that failed comes back to the colour
  // step with the look already chosen, which the start funnel counts once.
  const [tried, setTried] = useState(false);
  const [chapterId, setChapterId] = useState<string | null>(null);
  const [openedAt, setOpenedAt] = useState<string | null>(null);
  // Whether Bring them in has been through once: the sheet then stands
  // over the rooms lighting, not the opening.
  const [shared, setShared] = useState(false);

  const opened = chapterId !== null;
  // While the founder watches the rooms light: the change ping first, a
  // slow read as the net under it for a ping that never came (rule: a
  // broadcast has no replay), and react-query's read on focus.
  const watching = step === "share" || step === "moving";
  const house = useQuery({
    ...houseQuery(client, chapterId),
    enabled: opened,
    refetchInterval: watching ? FOUNDING_HOUSE_REREAD_MS : false,
  });
  useRealtimeTable({
    table: "members",
    scopeId: chapterId,
    invalidate: [houseKey(chapterId)],
    enabled: watching,
  });
  const channels = useChannels({ enabled: opened });
  const link = useFoundingLink(opened);
  const founder = me.data as
    | { display_name?: string | null; avatar_url?: string | null }
    | undefined;
  const setupRows = useFoundingSetup(
    {
      founder: founder?.display_name ?? null,
      made: opened,
      channels: channels.isSuccess
        ? foundingChannelNames(channels.data)
        : channels.isError
          ? []
          : null,
      link: link.state,
    },
    () => setStep((now) => (now === "setup" ? "open" : now)),
  );

  const chapterAccent = useChapterAccent();
  const accent: CSSProperties | undefined = useMemo(() => {
    if (opened && chapterAccent) {
      return chapterAccentVars(chapterAccent) as CSSProperties;
    }
    return choice ? pickedAccentStyle(choice.identity.colorAccent) : undefined;
  }, [opened, chapterAccent, choice]);

  const listed = (
    Array.isArray(channels.data) ? channels.data : []
  ) as Channel[];

  /** Back to Find your chapter, the page this one is pushed from. */
  const toFind = useCallback(() => {
    if (window.history.length > 1) router.back();
    else router.replace(JOIN_PATH);
  }, [router]);
  // Opened with no chapter picked (a link straight here): pick one first.
  useEffect(() => {
    if (!choice) router.replace(JOIN_PATH);
  }, [choice, router]);

  /** Into the app, in the chapter's Announcements (or chat, without one). */
  const goInside = () => {
    const announcements = announcementsChannelOf(listed);
    router.replace(announcements ? chatAddress(announcements.id) : CHAT_PATH);
  };

  const open = async () => {
    if (!choice || !foundingChoiceIsComplete(choice) || step !== "colour")
      return;
    // After a failure the look is already chosen: only the asking is again.
    if (!tried) record({ step: "choose-look", outcome: "finished" });
    setTried(true);
    record({ step: "open-chapter", outcome: "reached" });
    setStep("setup");
    setFailure(null);
    let id: string;
    try {
      id = (await onboard.mutateAsync(foundChapterBody(choice))).id;
    } catch (error) {
      record({
        step: "open-chapter",
        outcome: "failed",
        reason: startFailureOf(error, isOffline),
      });
      // Back to the colour step, which keeps the colour and the logo.
      setStep("colour");
      if (isAlreadyOnFrapp(error)) {
        // Someone founded this row while the founder picked a colour: back
        // to Find, where its row now leads to joining once the search is
        // asked again (`useOnboardChapter` reads the directory again).
        holdFoundingChoice(null);
        errorToast({
          line: FOUND_WORDS.alreadyOnFrapp,
          track: "found-page: already on Frapp",
        });
        toFind();
        return;
      }
      setFailure(
        actionFailure(error, failureLine(error, FOUND_WORDS.openFailed)),
      );
      return;
    }
    record({ step: "open-chapter", outcome: "finished" });
    // The chapter is made: the next visit to Find starts clean.
    holdFoundingChoice(null);
    // The chapter exists either way. If it couldn't be made the active one,
    // everything after this (the logo, the house, the link, the channels)
    // would act on whichever chapter still is, so go into the app instead,
    // as the phone does; the chapter switcher has the new one.
    if (!(await selectChapter(id))) {
      router.replace(CHAT_PATH);
      return;
    }
    // Still on the setup page: it ticks what the chapter now has, then hands
    // over to the open house.
    setChapterId(id);
    setOpenedAt(new Date().toISOString());
    // After the switch, so the logo routes resolve the new chapter. A failed
    // upload doesn't undo an opened chapter: Settings has the same control.
    if (logo) {
      try {
        // Stored at 512, as every surface draws it smaller (#2912).
        await uploadLogo.mutateAsync(
          await downscaleImage(logo, { keepAlpha: true }),
        );
      } catch (error) {
        errorToast({
          line: failureLine(error, FOUND_WORDS.logoFailed),
          track: "found-page: logo failed",
        });
      }
    }
  };

  useFailureToast(failure, {
    track: "found-page: open chapter failed",
    retry: () => void open(),
  });

  if (!choice) return null;

  const chapterName = foundingChapterName(choice.identity);
  const mark = foundingMark(choice, logoUrl);

  if (step === "colour") {
    return (
      <ColourStep
        choice={choice}
        record={record}
        again={tried}
        logo={logo}
        logoUrl={logoUrl}
        accent={accent}
        onAccent={(hex) =>
          setChoice({
            ...choice,
            identity: { ...choice.identity, colorAccent: hex },
          })
        }
        onLogo={setLogo}
        onBack={toFind}
        onOpen={() => void open()}
      />
    );
  }

  const screen = {
    chapterName,
    school: choice.identity.university.trim(),
    mark,
    accent,
    house: house.data,
  };
  if (step === "setup") {
    return (
      <SetupScreen
        chapterName={chapterName}
        school={screen.school}
        mark={mark}
        accent={pickedAccentStyle(choice.identity.colorAccent)}
        founderPhoto={founder?.avatar_url ?? null}
        rows={setupRows}
      />
    );
  }
  const founderName = founder?.display_name ?? null;
  const under =
    step === "moving" || (step === "share" && shared) ? (
      <MovingScreen
        {...screen}
        openedAt={openedAt}
        onOpenChapter={goInside}
        onShareAgain={() => setStep("share")}
      />
    ) : (
      <OpenScreen
        {...screen}
        channelNames={foundingChannelNames(listed)}
        onBringThemIn={() => setStep("share")}
        onLater={goInside}
      />
    );

  return (
    <>
      {under}
      <ShareSheet
        open={step === "share"}
        founderName={founderName}
        chapterName={chapterName}
        link={link}
        preview={(width) => (
          // The sheet draws in a portal, outside the page's accent scope, so
          // the house takes the chapter's colour from here.
          <div style={accent}>
            <House
              counts={house.data ? seatCounts(house.data) : null}
              state={house.data ? "lit" : "empty"}
              chapter={mark}
              width={width}
            />
          </div>
        )}
        onDone={() => {
          setShared(true);
          setStep("moving");
        }}
      />
    </>
  );
}

/** A preview address for a file waiting in the browser, released with it. */
function useObjectUrl(file: Blob | null): string | null {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    if (!file) {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- the address is an external resource this effect owns
      setUrl(null);
      return;
    }
    const next = URL.createObjectURL(file);
    setUrl(next);
    return () => URL.revokeObjectURL(next);
  }, [file]);
  return url;
}
