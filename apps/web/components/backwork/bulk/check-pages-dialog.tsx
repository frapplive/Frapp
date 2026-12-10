"use client";

import { useState } from "react";
import { Loader2 } from "lucide-react";
import type { BackworkDraft } from "@repo/hooks";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { draftLabel } from "@/lib/backwork-bulk/drafts";
import { useCheckPages } from "@/lib/backwork-bulk/use-check-pages";
import { PdfRedactor } from "./pdf-redactor";

/**
 * "Check pages" for a draft saved by "Save the rest" (#5252): the stored file
 * as the chapter would get it, in the same editor as the queue, so the
 * uploader can page through it and box anything the suggestions missed (a
 * handwritten name with no label, a name in a margin). "Looks right" marks
 * the draft checked; with a box added, the file is flattened again on this
 * device first and the new copy replaces the stored one. Until then the AI
 * fill doesn't read it and it can't be published.
 *
 * Comparables: Google Photos' and Lightroom's import review (a batch comes in
 * on its own and each item is looked at before it is shared), and Adobe
 * Acrobat's redaction review, where suggested marks are checked page by page
 * before they are applied.
 */
export function CheckPagesDialog({
  draft,
  onClose,
}: {
  /** The draft to check; the dialog is open while there is one. */
  draft: BackworkDraft | null;
  onClose: () => void;
}) {
  // Closing mid-save would tear down the document while it is flattened and
  // leave an uploaded copy no draft points at, so the dialog stays until the
  // save answers.
  const [saving, setSaving] = useState(false);
  return (
    <Dialog open={!!draft} onOpenChange={(open) => !open && !saving && onClose()}>
      <DialogContent className="max-h-[92vh] max-w-4xl overflow-y-auto">
        {draft ? (
          <CheckPages
            key={draft.id}
            draft={draft}
            saving={saving}
            onSaving={setSaving}
            onDone={onClose}
          />
        ) : null}
      </DialogContent>
    </Dialog>
  );
}

function CheckPages({
  draft,
  saving,
  onSaving,
  onDone,
}: {
  draft: BackworkDraft;
  saving: boolean;
  onSaving: (saving: boolean) => void;
  onDone: () => void;
}) {
  const { loaded, boxes, setBoxes, loadPreview, added, looksRight, doc } =
    useCheckPages({ draft, saving, onSaving, onDone });

  return (
    <>
      <DialogHeader>
        <DialogTitle>Check pages: {draftLabel(draft)}</DialogTitle>
        <DialogDescription>
          {draft.is_redacted
            ? "This is the file as your chapter would get it, with the suggested boxes already burned in."
            : "No names or IDs were found to box, so this is your original file."}{" "}
          Page through it and draw a box over any name, ID or signature that still shows.
        </DialogDescription>
      </DialogHeader>
      {loaded.status === "ready" ? (
        <PdfRedactor
          pageCount={loaded.doc.numPages}
          loadPreview={loadPreview}
          boxes={boxes}
          onChange={setBoxes}
        />
      ) : loaded.status === "failed" ? (
        <p role="alert" className="text-caption text-destructive-text">
          {loaded.message}
        </p>
      ) : (
        <div className="flex aspect-[8.5/11] w-full items-center justify-center rounded-lg border border-border bg-surface-1">
          <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" aria-label="Loading the pages" />
        </div>
      )}
      <DialogFooter className="items-center gap-2 sm:justify-between">
        <p className="text-caption text-muted-foreground" aria-live="polite">
          {added === 0
            ? draft.is_redacted
              ? "Nothing to add? It's ready for the AI fill and to publish."
              : "Nothing to add? It's ready to publish as it is."
            : `${added} new ${added === 1 ? "box" : "boxes"}. The file is flattened again on this device before it's saved.`}
        </p>
        <Button type="button" onClick={looksRight} disabled={!doc || saving} aria-busy={saving}>
          {added === 0 ? "Looks right" : "Save boxes"}
        </Button>
      </DialogFooter>
    </>
  );
}
