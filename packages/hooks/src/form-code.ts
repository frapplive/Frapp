"use client";

import { useMemo } from "react";
import { drawQr, type QrDrawing } from "@repo/formatting/qr";
import { memberViewVocabulary, vocab } from "@repo/org-archetypes";
import { interestFormScanLine, interestFormShownLink } from "@repo/validation";
import { chapterMarkFor } from "./chapter-identity";
import { useCurrentChapter } from "./use-chapters";

/**
 * A sign-up form's code to scan (`spec/behavior/ifc-recruitment.md` § The code
 * to scan), a chapter's or a council's, on a card, on a whole screen, printed
 * or saved: the same drawing on both apps, with whose it is in the middle.
 */
export interface FormCode {
  /** The form's address, which the code carries and Copy link copies. */
  url: string;
  /** The address as a person reads it out. */
  link: string;
  /** What scanning it does: "Scan to sign up for rush". */
  line: string;
  /** What a screen reader hears for it. */
  label: string;
  drawing: QrDrawing;
  /** Whose form it is. */
  chapter: { name: string; logoUrl: string | null; letters: string };
}

/** The words of a form's code, wherever it shows. */
export const FORM_CODE_WORDS = {
  copyLink: "Copy link",
  copyFailed: "Couldn't copy the link",
  share: "Share",
  shareFailed: "Couldn't share the link",
  fullScreen: "Full screen",
  print: "Print",
  printFailed: "Couldn't make the page to print",
  save: "Save",
  saveFailed: "Couldn't save the code",
  qrFor: (name: string) => `QR code for ${name}`,
} as const;

/** A form link in full, from the app's own origin. */
export function interestFormUrl(origin: string, path: string): string {
  return `${origin.replace(/\/$/, "")}${path}`;
}

/** The code for one link to the open chapter's form. */
export function useFormCode({
  origin,
  path,
  name,
}: {
  /** Where the public form lives. */
  origin: string;
  /** The form's path with its code (`interestFormPath`). */
  path: string;
  /** Which code it is: the place it is for. */
  name: string;
}): FormCode {
  const chapter = useCurrentChapter().data;
  const url = interestFormUrl(origin, path);
  const drawing = useMemo(() => drawQr(url, { mark: true }), [url]);
  const mark = chapterMarkFor({
    name: chapter?.name,
    logo_url: chapter?.logo_url,
    branding: chapter?.branding,
  });
  return {
    url,
    link: interestFormShownLink(url),
    line: interestFormScanLine(
      vocab("recruitment", memberViewVocabulary(chapter ?? undefined)),
    ),
    label: FORM_CODE_WORDS.qrFor(name),
    drawing,
    chapter: {
      name: chapter?.name ?? "",
      logoUrl: mark.logoUrl,
      letters: mark.text,
    },
  };
}
