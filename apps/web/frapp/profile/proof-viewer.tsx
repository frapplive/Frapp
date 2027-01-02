"use client";

import { useState } from "react";
import { PROFILE_RECORDS_WORDS as WORDS } from "@repo/hooks/profile-records";
import { PHOTOS_COPY } from "@repo/validation";
import { IconButton } from "@repo/ui/web/icon-button";
import { PhotoViewer } from "@repo/ui/web/photo-viewer";
import { errorToast } from "@repo/ui/web/toast";
import { downloadBlob } from "../download";
import { PdfFile } from "../resources/file-view";
import { FileViewer } from "../ui/file-viewer";

/** A service entry's proof, with the link that reads it. */
export type Proof = {
  /** What was done, which the viewer is named for. */
  title: string;
  /** Where it is kept, whose ending says whether it is a photo or a PDF. */
  path: string;
  url: string;
};

const endingOf = (path: string) =>
  path.slice(path.lastIndexOf(".") + 1).toLowerCase();

/**
 * A service entry's proof, large over the page: a photo in the viewer every
 * photo opens in, a PDF in the one chat's open in. Its link is read as it is
 * pressed, so it is new whenever this opens.
 */
export function ProofViewer({
  proof,
  freshUrl,
  onClose,
}: {
  /** The one shown, or null while the viewer is closed. */
  proof: Proof | null;
  /** A newly signed link, for when this one stops working. */
  freshUrl: () => Promise<string | null>;
  onClose: () => void;
}) {
  const [attempt, setAttempt] = useState(0);
  const [saving, setSaving] = useState(false);
  const save = async () => {
    if (!proof || saving) return;
    setSaving(true);
    try {
      const response = await fetch(proof.url);
      if (!response.ok) throw new Error(String(response.status));
      downloadBlob(await response.blob(), `proof.${endingOf(proof.path)}`);
    } catch {
      errorToast({ line: WORDS.proofFailed });
    } finally {
      setSaving(false);
    }
  };
  const isPdf = proof !== null && endingOf(proof.path) === "pdf";
  const photo = isPdf ? null : proof;
  return (
    <>
      <FileViewer
        name={isPdf ? proof.title : null}
        onClose={onClose}
        actions={
          <IconButton
            symbol="download"
            label={PHOTOS_COPY.download}
            disabled={saving}
            onClick={() => void save()}
          />
        }
      >
        {isPdf ? (
          <PdfFile
            key={attempt}
            url={proof.url}
            title={proof.title}
            onRetry={() => setAttempt((count) => count + 1)}
            freshUrl={freshUrl}
            from="hours"
            fillsWindow
          />
        ) : null}
      </FileViewer>
      <PhotoViewer
        photos={
          photo
            ? [{ id: photo.path, label: WORDS.proof, original: photo.url }]
            : []
        }
        openId={photo?.path ?? null}
        onShow={() => undefined}
        onClose={onClose}
        title={photo?.title ?? ""}
        label={photo?.title}
        refresh={freshUrl}
        tileAttribute="data-proof"
        actions={[
          {
            symbol: "download",
            label: PHOTOS_COPY.download,
            busy: saving,
            onPress: () => void save(),
          },
        ]}
      />
    </>
  );
}
