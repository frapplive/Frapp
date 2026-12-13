import { useEffect, useState } from "react";
import { useRouter } from "expo-router";
import { useQueryClient } from "@tanstack/react-query";
import { codeOf } from "@repo/api-sdk";
import {
  CHANNEL_LIST_KEY,
  useActiveChapterId,
  useChannels,
  useConfirmChapterLogo,
  useCurrentUser,
  useHouse,
  useOnboardChapter,
  useRequestChapterLogoUploadUrl,
} from "@repo/hooks";
import { announcementsChannelOf } from "@repo/hooks/chapter-chat-model";
import { errorCopy } from "@repo/hooks/error-copy";
import {
  foundChapterBody,
  foundingChapterName,
  foundingChoiceIsComplete,
  type FoundStep,
  type FoundingChoice,
} from "@repo/hooks/founding";
import { FOUND_WORDS } from "@repo/validation";
import type { PickedImage } from "@/lib/chat/attachment-upload";
import { useAuthSession } from "@/lib/auth-session";
import { onboardedChapterId } from "@/lib/onboarding/chapter-wizard/invite-link";
import {
  pickChapterLogo,
  setPickedChapterLogo,
} from "@/lib/onboarding/chapter-wizard/chapter-logo";
import { useSelectChapter } from "@/lib/select-chapter";
import { HOME_PATH, channelPath } from "../../shell/places";
import { toast } from "../../ui/toast";
import { endJoinFlow } from "../join/join-preview";
import { ColourStep } from "./colour-step";
import { FindStep } from "./find-step";
import { MovingStep } from "./moving-step";
import { OpenStep } from "./open-step";
import { ShareSheet } from "./share-sheet";
import { useHouseLive } from "./use-house-live";

/** The API's word for a directory row someone else founded meanwhile. */
export const ALREADY_ON_FRAPP_CODE = "chapter.already_on_frapp";

/** Today's sign-in, for a visit here with no account. */
const SIGN_IN_PATH = "/sign-in";

const OPEN_FAILED =
  "Couldn't open that chapter. Check the details and try again.";

/**
 * The founder's path on the phone (Cutover 4.4, #6562; `M-Found` and the
 * "Marcus founding" lane of `O-Paths`): Find your chapter, its colour, the
 * house opening, Bring them in, and their rooms lighting as they join. Web's
 * `found-page.tsx`, on the same steps (`FOUND_STEPS`).
 *
 * One route, the steps as state: `POST /v1/chapters/onboard` flips the
 * membership count to 1 mid-flow, and every gate spares `/x/found` by its
 * exact name (`FOUND_FLOW_PATH`), as it spares today's `/create-chapter`.
 * Open <chapter> makes the chapter, makes it the active one, then sends the
 * logo picked on the colour step (the logo routes act on the active
 * chapter). Billing is off: the path ends at the chapter. There is no chat
 * display step (`G-Found`, #6459). The officer checklist that follows
 * founding is #6563, not built yet.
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

  const [step, setStep] = useState<FoundStep>("find");
  const [choice, setChoice] = useState<FoundingChoice | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [logo, setLogo] = useState<PickedImage | null>(null);
  const [opening, setOpening] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [chapterId, setChapterId] = useState<string | null>(null);
  const [openedAt, setOpenedAt] = useState<string | null>(null);
  // Whether a link has gone out: closing the sheet then goes back to
  // watching them move in, not to the open house.
  const [shared, setShared] = useState(false);

  const open = chapterId !== null && activeChapterId === chapterId;
  const house = useHouse({ enabled: open }).data;
  const channels = useChannels({ enabled: open });
  useHouseLive(chapterId, { enabled: open && step === "moving" });

  useEffect(() => {
    if (status === "unauthenticated") router.replace(SIGN_IN_PATH);
  }, [status, router]);

  /** Into the app, at the chapter: the flow's latch ends there. */
  const intoApp = (path?: string) => {
    endJoinFlow();
    router.replace(HOME_PATH);
    if (path) router.push(path);
  };

  const pickLogo = async () => {
    const picked = await pickChapterLogo();
    if (picked.status === "picked") setLogo(picked.image);
    else if (picked.status === "refused") toast({ line: picked.reason });
  };

  const openChapter = async () => {
    if (!choice || opening || !foundingChoiceIsComplete(choice)) return;
    setOpening(true);
    setError(null);
    try {
      const made = await onboard.mutateAsync(foundChapterBody(choice));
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
      setChapterId(id);
      setStep("open");
      if (logo) {
        const sent = await setPickedChapterLogo(logo, {
          requestUploadUrl: requestLogoUrl.mutateAsync,
          confirm: confirmLogo.mutateAsync,
        });
        if (sent.status === "refused") toast({ line: FOUND_WORDS.logoFailed });
      }
    } catch (caught) {
      if (codeOf(caught) === ALREADY_ON_FRAPP_CODE) {
        // Someone founded this row while the founder picked a colour: back
        // to Find, where its row now leads to joining.
        setNotice(FOUND_WORDS.alreadyOnFrapp);
        setStep("find");
        return;
      }
      setError(errorCopy(caught, OPEN_FAILED));
    } finally {
      setOpening(false);
    }
  };

  if (step === "find" || !choice) {
    return (
      <FindStep
        previous={choice}
        notice={notice}
        onChoose={(next) => {
          setChoice(next);
          setNotice(null);
          setError(null);
          setStep("colour");
        }}
      />
    );
  }

  const name = foundingChapterName(choice.identity);
  const school = choice.identity.university.trim();
  const branding = foundChapterBody(choice).branding as Record<string, unknown>;

  if (step === "colour") {
    return (
      <ColourStep
        choice={choice}
        logoUri={logo?.uri ?? null}
        opening={opening}
        error={error}
        onPick={(hex) =>
          setChoice({
            ...choice,
            identity: { ...choice.identity, colorAccent: hex },
          })
        }
        onLogo={() => void pickLogo()}
        onRemoveLogo={() => setLogo(null)}
        onBack={() => {
          setError(null);
          setStep("find");
        }}
        onOpen={() => void openChapter()}
      />
    );
  }

  const logoUrl = logo?.uri ?? null;
  const founder =
    (me.data as { display_name?: string | null } | undefined)?.display_name ??
    null;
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

  if (step === "moving") {
    return (
      <MovingStep
        name={name}
        school={school}
        logoUrl={logoUrl}
        branding={branding}
        house={house}
        openedAt={openedAt}
        onOpenChapter={() =>
          intoApp(announcements ? channelPath(announcements.id) : undefined)
        }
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
        branding={branding}
        house={house}
        dimmed={step === "share"}
        onBringThemIn={() => {
          setOpenedAt((since) => since ?? new Date().toISOString());
          setStep("share");
        }}
        onLater={() => intoApp()}
      />
      <ShareSheet
        open={step === "share"}
        name={name}
        founder={founder}
        house={house}
        branding={branding}
        logoUrl={logoUrl}
        onClose={() => setStep(shared ? "moving" : "open")}
        onShared={() => {
          setShared(true);
          setStep("moving");
        }}
      />
    </>
  );
}
