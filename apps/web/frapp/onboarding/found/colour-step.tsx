"use client";

import { useRef, type CSSProperties } from "react";
import {
  CHAPTER_PROFILE_WORDS,
  accentSwatchGroups,
  useStartStepReached,
  type ChapterLogoUpload,
  type RecordStartStep,
} from "@repo/hooks";
import { foundingChapterName, type FoundingChoice } from "@repo/hooks/founding";
import {
  FOUND_WORDS,
  acceptAttribute,
  inspectUploadFile,
} from "@repo/validation";
import { FOUNDER_COUNTS } from "@repo/validation/house";
import { Button } from "../../ui/button";
import { errorToast, clearFailure } from "../../ui/toast";
import { Swatch } from "../../settings/chapter-profile-look";
import { House } from "../house";
import { JoinFrame, JoinHeading } from "../join/join-frame";
import { TermsLine } from "../join/sign-in-ways";
import { foundingMark } from "./found-look";

const LOGO_REFUSED = "colour-step: logo refused";

const sameHex = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();

/**
 * The colour (`mf1`): the house standing with the founder's room kept by the
 * door, the chapter's mark over the door repainted the moment a colour is
 * tapped, the organization's own colours first, an optional logo that
 * waits in the browser until the chapter exists (the logo routes are the
 * chapter's), and Open <chapter> with the Terms line under it, which is the
 * founder's acceptance, as today's wizard's checkbox was. The page is gone
 * the moment it is pressed, for the chapter being set up
 * (`setup-screen.tsx`), so nothing here has a waiting look.
 */
export function ColourStep({
  choice,
  record,
  again,
  logo,
  logoUrl,
  accent,
  onAccent,
  onLogo,
  onBack,
  onOpen,
}: {
  choice: FoundingChoice;
  record: RecordStartStep;
  /** Back from a try that failed: not a second arrival at the look. */
  again: boolean;
  logo: ChapterLogoUpload | null;
  /** The waiting logo's preview address, for the mark. */
  logoUrl: string | null;
  accent: CSSProperties | undefined;
  onAccent: (hex: string) => void;
  onLogo: (logo: ChapterLogoUpload | null) => void;
  onBack: () => void;
  onOpen: () => void;
}) {
  useStartStepReached(record, again ? null : { step: "choose-look" });
  const name = foundingChapterName(choice.identity);
  const groups = accentSwatchGroups(
    choice.matchedOrgName ?? choice.identity.name,
  );
  const swatches = [...groups.organization, ...groups.more];
  const input = useRef<HTMLInputElement | null>(null);

  const take = (file: File) => {
    const inspected = inspectUploadFile("image", file);
    if (!inspected.ok) {
      errorToast({
        line:
          inspected.reason === "size"
            ? CHAPTER_PROFILE_WORDS.logoTooLarge
            : CHAPTER_PROFILE_WORDS.logoWrongType,
        track: LOGO_REFUSED,
      });
      return;
    }
    clearFailure(LOGO_REFUSED);
    onLogo({
      body: file,
      filename: file.name,
      contentType: inspected.contentType,
    });
  };

  return (
    <JoinFrame
      label={FOUND_WORDS.colourTitle(name)}
      accent={accent}
      heading={
        <JoinHeading
          gold
          eyebrow={FOUND_WORDS.eyebrow}
          title={FOUND_WORDS.colourTitle(name)}
        />
      }
      house={(width) => (
        <House
          counts={FOUNDER_COUNTS}
          state="lit"
          chapter={foundingMark(choice, logoUrl)}
          width={width}
        />
      )}
      panel={
        <>
          <div
            role="group"
            aria-label={FOUND_WORDS.colourLabel}
            className="fr:flex fr:flex-wrap fr:gap-2"
          >
            {swatches.map((swatch) => (
              <Swatch
                key={`${swatch.name}-${swatch.hex}`}
                swatch={swatch}
                picked={sameHex(swatch.hex, choice.identity.colorAccent)}
                disabled={false}
                onPick={() => onAccent(swatch.hex)}
              />
            ))}
          </div>
          <div className="fr:flex fr:gap-2">
            <Button
              className="fr:flex-1"
              onClick={() => input.current?.click()}
            >
              {logo ? FOUND_WORDS.changeLogo : FOUND_WORDS.addLogo}
            </Button>
            {logo ? (
              <Button
                variant="quietDanger"
                onClick={() => onLogo(null)}
              >
                {FOUND_WORDS.removeLogo}
              </Button>
            ) : null}
            <input
              ref={input}
              type="file"
              hidden
              accept={acceptAttribute("image")}
              aria-label={FOUND_WORDS.addLogo}
              onChange={(event) => {
                const file = event.target.files?.[0];
                // Cleared, so choosing the same file again still fires.
                event.target.value = "";
                if (file) take(file);
              }}
            />
          </div>
          <Button
            track="colour-step: opening"
            variant="main"
            className="fr:w-full"
            onClick={onOpen}
          >
            {FOUND_WORDS.open(name)}
          </Button>
          <TermsLine />
          <Button
            variant="plain"
            size="small"
            className="fr:self-center"
            onClick={onBack}
          >
            {FOUND_WORDS.back}
          </Button>
        </>
      }
    />
  );
}
