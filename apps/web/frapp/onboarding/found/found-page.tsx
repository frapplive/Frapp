"use client";

import { useEffect, useMemo, useState, type CSSProperties } from "react";
import { useRouter } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import {
  houseKey,
  houseQuery,
  useChannels,
  useChapterAccent,
  useCurrentUser,
  useFrappClient,
  useOnboardChapter,
  useUploadChapterLogo,
  type ChapterLogoUpload,
} from "@repo/hooks";
import { chapterAccentVars } from "@repo/chapter-theme/accent-vars";
import { errorCopy } from "@repo/hooks/error-copy";
import {
  FOUNDING_HOUSE_REREAD_MS,
  foundChapterBody,
  foundingChapterName,
  foundingChoiceIsComplete,
  type FoundStep,
  type FoundingChoice,
} from "@repo/hooks/founding";
import { FOUND_WORDS, isAnnouncementChannel } from "@repo/validation";
import { useSelectChapter } from "@/lib/auth/select-chapter";
import { downscaleImage } from "@/lib/downscale-image";
import { useRealtimeTable } from "@/lib/realtime/use-realtime-table";
import { chatAddress } from "../../shell/open-channel";
import { CHAT_PATH } from "../../shell/pages";
import { toast } from "../../ui/toast";
import { ColourStep } from "./colour-step";
import { FindStep } from "./find-step";
import { foundingMark, pickedAccentStyle } from "./found-look";
import { FoundHouse, MovingScreen, OpenScreen } from "./house-steps";
import { ShareSheet, useFoundingLink } from "./share-sheet";

/** The API's refusal to found a chapter the directory row already has on Frapp. */
const ALREADY_ON_FRAPP = "chapter.already_on_frapp";

export function isAlreadyOnFrapp(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    (error as { code?: unknown }).code === ALREADY_ON_FRAPP
  );
}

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
 * the chapter switches the account into it halfway through. Billing is off
 * for the beta, so the flow ends at the chapter, in its Announcements.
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

  const [step, setStep] = useState<FoundStep>("find");
  const [choice, setChoice] = useState<FoundingChoice | null>(null);
  const [logo, setLogo] = useState<ChapterLogoUpload | null>(null);
  const logoUrl = useObjectUrl(logo?.body ?? null);
  const [opening, setOpening] = useState(false);
  const [openError, setOpenError] = useState<string | null>(null);
  const [findNotice, setFindNotice] = useState<string | null>(null);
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
  const seeded = listed.filter(
    (channel) => channel.type !== "DM" && channel.type !== "GROUP_DM",
  );

  /** Into the app, in the chapter's Announcements (or chat, without one). */
  const goInside = () => {
    const announcements = seeded.find(isAnnouncementChannel);
    router.replace(announcements ? chatAddress(announcements.id) : CHAT_PATH);
  };

  const open = async () => {
    if (!choice || !foundingChoiceIsComplete(choice) || opening) return;
    setOpening(true);
    setOpenError(null);
    let id: string;
    try {
      id = (await onboard.mutateAsync(foundChapterBody(choice))).id;
    } catch (error) {
      setOpening(false);
      if (isAlreadyOnFrapp(error)) {
        // Someone founded this row while the founder was on the colour step.
        setChoice(null);
        setLogo(null);
        setFindNotice(FOUND_WORDS.alreadyOnFrapp);
        setStep("find");
        return;
      }
      setOpenError(errorCopy(error));
      return;
    }
    // Best effort, as for today's wizard: the chapter exists either way.
    await selectChapter(id);
    // After the switch, so the logo routes resolve the new chapter. A failed
    // upload doesn't undo an opened chapter: Settings has the same control.
    if (logo) {
      try {
        // Stored at 512, as every surface draws it smaller (#2912).
        await uploadLogo.mutateAsync(
          await downscaleImage(logo, { keepAlpha: true }),
        );
      } catch {
        toast({ line: FOUND_WORDS.logoFailed });
      }
    }
    setChapterId(id);
    setOpenedAt(new Date().toISOString());
    setOpening(false);
    setStep("open");
  };

  if (step === "find" || !choice) {
    return (
      <FindStep
        previous={choice}
        notice={findNotice}
        onChoose={(next) => {
          setChoice(next);
          setFindNotice(null);
          setOpenError(null);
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
        logo={logo}
        logoUrl={logoUrl}
        accent={accent}
        opening={opening}
        error={openError}
        onAccent={(hex) =>
          setChoice({
            ...choice,
            identity: { ...choice.identity, colorAccent: hex },
          })
        }
        onLogo={setLogo}
        onBack={() => setStep("find")}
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
        channelNames={seeded.map((channel) => channel.name)}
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
          // the gable takes the chapter's colour from here.
          <div style={accent}>
            <FoundHouse
              house={house.data}
              state="lit"
              mark={mark}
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
