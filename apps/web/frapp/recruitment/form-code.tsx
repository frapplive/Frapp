"use client";

import { useState } from "react";
import {
  FORM_CODE_WORDS as WORDS,
  interestFormUrl,
  useFormCode,
  type FormCode,
} from "@repo/hooks/form-code";
import { failureLine } from "@repo/hooks/error-copy";
import { useChapterAccent } from "@repo/hooks/use-chapter-accent";
import { useSignUpPage } from "@repo/hooks/use-interest-form";
import { CONTROL_WORDS } from "@repo/validation";
import { CodeCard } from "@repo/ui/web/code-card";
import { CodeStage } from "@repo/ui/web/code-stage";
import { ChapterMark } from "@repo/ui/web/chapter-mark";
import { Button } from "@repo/ui/web/button";
import { IconButton } from "@repo/ui/web/icon-button";
import { openInTab } from "../ui/open-in-tab";
import { useScreenAwake } from "../ui/screen-awake";
import { errorToast } from "@repo/ui/web/toast";
import { Viewer, ViewerClose } from "@repo/ui/web/viewer";
import { saveCodePicture } from "./code-picture";
import { CopyButton } from "@repo/ui/web/copy-button";

/** Where the public form lives: this app's own origin. */
const origin = () =>
  typeof window === "undefined" ? "" : window.location.origin;

/** A form's link in full. */
export const formUrl = (path: string) => interestFormUrl(origin(), path);

/** One of the form's codes, on this app's own origin. */
export const useAppFormCode = (path: string, name: string) =>
  useFormCode({ origin: origin(), path, name });

/** Saves one of the form's codes as a picture, or says it couldn't. */
export function useSaveCode() {
  const colors = useChapterAccent();
  return ({ drawing, chapter }: FormCode, name: string) =>
    void saveCodePicture(drawing, name, { ...chapter, colors }).catch(() =>
      errorToast({ line: WORDS.saveFailed }),
    );
}

/** Whose form it is, filling the middle of its code. */
const markOf = ({ chapter }: FormCode) => (
  <ChapterMark
    size="fill"
    name={chapter.name}
    text={chapter.letters}
    logoUrl={chapter.logoUrl}
  />
);

/**
 * A sign-up form's code, a chapter's or a council's: the card to scan it from,
 * then the window to itself, a page to print and a picture to save.
 */
export function FormCodeCard({
  name,
  path,
  labelId,
}: {
  /** Which code it is: the place it is for. */
  name: string;
  /** The form's path with its code (`interestFormPath`). */
  path: string;
  /** The code's id, null for the link with none. Left out, nothing prints. */
  labelId?: string | null;
}) {
  const code = useAppFormCode(path, name);
  const save = useSaveCode();
  const [full, setFull] = useState(false);
  return (
    <div className="fr:flex fr:w-full fr:flex-col fr:gap-2.5">
      <CodeCard
        title={code.line}
        link={code.link}
        code={{
          drawing: code.drawing,
          label: code.label,
          mark: markOf(code),
          size: "web",
        }}
        copy={
          <CopyButton
            value={code.url}
            label={WORDS.copyLink}
            track="Copy sign-up link"
            failed={WORDS.copyFailed}
          />
        }
      />
      <Button
        label={WORDS.fullScreen}
        variant="accent"
        onClick={() => setFull(true)}
      />
      <div className="fr:flex fr:gap-2.5">
        {labelId === undefined ? null : <PrintButton labelId={labelId} />}
        <div className="fr:flex-1">
          <Button
            label={WORDS.save}
            symbol="download"
            wide
            onClick={() => save(code, name)}
          />
        </div>
      </div>
      <FullScreen code={code} open={full} onClose={() => setFull(false)} />
    </div>
  );
}

/** Opens the page to print in a tab of its own, where the browser prints it. */
function PrintButton({ labelId }: { labelId: string | null }) {
  const page = useSignUpPage();
  const print = () =>
    void openInTab(() => page.mutateAsync(labelId)).catch((error: unknown) =>
      errorToast({ line: failureLine(error, WORDS.printFailed) }),
    );
  return (
    <div className="fr:flex-1">
      <Button
        label={WORDS.print}
        symbol="print"
        wide
        pending={page.isPending}
        onClick={print}
      />
    </div>
  );
}

/** The code filling the window, for a laptop turned round on a table. */
function FullScreen({
  code,
  open,
  onClose,
}: {
  code: FormCode;
  open: boolean;
  onClose: () => void;
}) {
  return (
    <Viewer open={open} onClose={onClose} label={code.label}>
      <Awake />
      <CodeStage
        name={code.chapter.name}
        line={code.line}
        link={code.link}
        code={{
          drawing: code.drawing,
          label: code.label,
          mark: markOf(code),
        }}
        close={
          <div className="fr:absolute fr:top-4 fr:right-4">
            <ViewerClose asChild>
              <IconButton symbol="close" label={CONTROL_WORDS.close} />
            </ViewerClose>
          </div>
        }
      />
    </Viewer>
  );
}

function Awake() {
  useScreenAwake();
  return null;
}
