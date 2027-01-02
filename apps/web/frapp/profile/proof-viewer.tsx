"use client";

import { useState } from "react";
import { useGetServiceProofUrl } from "@repo/hooks";
import {
  SERVICE_HISTORY_WORDS as WORDS,
  proofUrlOf,
} from "@repo/hooks/points-tools";
import { PHOTOS_COPY } from "@repo/validation";
import { IconButton } from "@repo/ui/web/icon-button";
import { PhotoViewer } from "@repo/ui/web/photo-viewer";
import { errorToast } from "@repo/ui/web/toast";
import { downloadBlob } from "../download";
import { PdfFile } from "../resources/file-view";
import { FileViewer } from "../ui/file-viewer";

/** A service entry's proof, with the link that reads it. */
export type Proof = { entryId: string; url: string };

/** What kind of file it is, from the name it is stored under. */
const extensionOf = (url: string) =>
  new URL(url).pathname.split(".").at(-1)?.toLowerCase() ?? "";

/**
 * A service entry's proof, large over the page: a photo in the viewer every
 * photo opens in, a PDF in the one chat's open in. Your own hours, the
 * service history and Waiting for review open it. Its link is signed as it is
 * pressed (`useProofOpener`), and again when this one has run out.
 */
export function ProofViewer({
  proof,
  title,
  onClose,
}: {
  /** The one shown, or null while the viewer is closed. */
  proof: Proof | null;
  /** What was done, or whose it is, which the viewer is named for. */
  title: string;
  onClose: () => void;
}) {
  const sign = useGetServiceProofUrl();
  const [saving, setSaving] = useState(false);
  const freshUrl = async () =>
    proof && proofUrlOf(await sign.mutateAsync(proof.entryId));
  // The link is served inline, so following it would leave the page: the
  // bytes are fetched and saved.
  const save = async () => {
    if (!proof || saving) return;
    setSaving(true);
    try {
      const response = await fetch(proof.url);
      if (!response.ok) throw new Error(String(response.status));
      downloadBlob(await response.blob(), `proof.${extensionOf(proof.url)}`);
    } catch {
      errorToast({ line: WORDS.proofFailed });
    } finally {
      setSaving(false);
    }
  };
  const isPdf = proof !== null && extensionOf(proof.url) === "pdf";
  const photo = isPdf ? null : proof;
  return (
    <>
      <FileViewer
        name={isPdf ? title : null}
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
        {isPdf ? <ProofPages url={proof.url} freshUrl={freshUrl} /> : null}
      </FileViewer>
      <PhotoViewer
        photos={
          photo
            ? [{ id: photo.entryId, label: WORDS.proof, original: photo.url }]
            : []
        }
        openId={photo?.entryId ?? null}
        onShow={() => undefined}
        onClose={onClose}
        title={title}
        label={title}
        refresh={freshUrl}
        // No row marks itself: the focus goes back to what was pressed.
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

/** A PDF's pages, read again from a new link when asked to try again. */
function ProofPages({
  url,
  freshUrl,
}: {
  url: string;
  freshUrl: () => Promise<string | null>;
}) {
  const [link, setLink] = useState({ url, attempt: 0 });
  const retry = async () => {
    const fresh = await freshUrl().catch(() => null);
    setLink((was) => ({ url: fresh ?? was.url, attempt: was.attempt + 1 }));
  };
  return (
    <PdfFile
      key={link.attempt}
      url={link.url}
      title={WORDS.proof}
      onRetry={() => void retry()}
      freshUrl={freshUrl}
      from="service"
      fillsWindow
    />
  );
}
