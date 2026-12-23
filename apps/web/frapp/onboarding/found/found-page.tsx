"use client";

import { failureLine } from "@repo/hooks/error-copy";
import { useEffect, useMemo, useState, type CSSProperties } from "react";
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
  isAlreadyOnFrapp,
  foundingChapterName,
  foundingChoiceIsComplete,
  type FoundStep,
  type FoundingChoice,
} from "@repo/hooks/founding";
import { FOUND_WORDS } from "@repo/validation";
import { seatCounts } from "@repo/validation/house";
import { announcementsChannelOf } from "@repo/hooks/chapter-chat-model";
import { useSelectChapter } from "@/lib/auth/select-chapter";
import { useAuthUserId } from "@/lib/auth/use-auth-user-id";
import { downscaleImage } from "@/lib/downscale-image";
import { useNetwork } from "@/lib/providers/network-provider";
import { useRealtimeTable } from "@/lib/realtime/use-realtime-table";
import { chatAddress } from "../../shell/open-channel";
import { CHAT_PATH } from "../../shell/pages";
import {
  actionFailure,
  type ActionFailure,
  useFailureToast,
} from "../../ui/failure-toast";
import { errorToast } from "../../ui/toast";
import { ColourStep } from "./colour-step";
import { FindStep } from "./find-step";
import { pickedAccentStyle } from "../picked-accent";
import { foundingMark } from "./found-look";
import { House } from "../house";
import { MovingScreen, OpenScreen } from "./house-steps";
import { ShareSheet, useFoundingLink } from "./share-sheet";

type Channel = {
  id: string;
  name: string;
  type: string;
  is_read_only: boolean | null;
};

/**
 * Founding a chapter on the web (Cutover 4.4, #6562; `M-Found` and the
 * "Marcus founding" lane of `O-Paths`): Find your chapter, its colour, the
 * house opening, Bring them in, and their rooms lighting as they join.
 * Served at `/found`, which `/join`'s Start a chapter opens. One page with
 * the steps as state (`FOUND_STEPS`), as today's wizard is, because opening
 * the chapter switches the account into it halfway through. A new
 * chapter starts free with no card (#8877), so the flow ends at the chapter,
 * in its Announcements.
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

  const [step, setStep] = useState<FoundStep>("find");
  const [choice, setChoice] = useState<FoundingChoice | null>(null);
  const [logo, setLogo] = useState<ChapterLogoUpload | null>(null);
  const logoUrl = useObjectUrl(logo?.body ?? null);
  const [opening, setOpening] = useState(false);
  // Why the chapter didn't open: the founder stays on the colour step to
  // try again, or goes back to finding it when someone else opened it first.
  const [failure, setFailure] = useState<ActionFailure | null>(null);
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

  /** Into the app, in the chapter's Announcements (or chat, without one). */
  const goInside = () => {
    const announcements = announcementsChannelOf(listed);
    router.replace(announcements ? chatAddress(announcements.id) : CHAT_PATH);
  };

  const open = async () => {
    if (!choice || !foundingChoiceIsComplete(choice) || opening) return;
    // After a failure the look is already chosen: only the asking is again.
    if (!failure) record({ step: "choose-look", outcome: "finished" });
    record({ step: "open-chapter", outcome: "reached" });
    setOpening(true);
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
      setOpening(false);
      if (isAlreadyOnFrapp(error)) {
        // Someone founded this row while the founder was on the colour step.
        setChoice(null);
        setLogo(null);
        setFailure({ line: FOUND_WORDS.alreadyOnFrapp, retry: false });
        setStep("find");
        return;
      }
      setFailure(
        actionFailure(error, failureLine(error, FOUND_WORDS.openFailed)),
      );
      return;
    }
    record({ step: "open-chapter", outcome: "finished" });
    // The chapter exists either way. If it couldn't be made the active one,
    // everything after this (the logo, the house, the link, the channels)
    // would act on whichever chapter still is, so go into the app instead,
    // as the phone does; the chapter switcher has the new one.
    if (!(await selectChapter(id))) {
      setOpening(false);
      router.replace(CHAT_PATH);
      return;
    }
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
    setChapterId(id);
    setOpenedAt(new Date().toISOString());
    setOpening(false);
    setStep("open");
  };

  useFailureToast(failure, {
    track: "found-page: open chapter failed",
    retry: () => void open(),
  });

  if (step === "find" || !choice) {
    return (
      <FindStep
        previous={choice}
        record={record}
        onChoose={(next) => {
          setChoice(next);
          setFailure(null);
          setStep("colour");
        }}
      />
    );
  }

  const chapterName = foundingChapterName(choice.identity);
  const mark = foundingMark(choice, logoUrl);

  if (step === "colour") {
    return (
      <ColourStep
        choice={choice}
        record={record}
        logo={logo}
        logoUrl={logoUrl}
        accent={accent}
        opening={opening}
        onAccent={(hex) =>
          setChoice({
            ...choice,
            identity: { ...choice.identity, colorAccent: hex },
          })
        }
        onLogo={setLogo}
        onBack={() => {
          setFailure(null);
          setStep("find");
        }}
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
  const founderName =
    (me.data as { display_name?: string | null } | undefined)?.display_name ??
    null;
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
