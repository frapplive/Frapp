"use client";

import { useState } from "react";
import { useGetServiceProofUrl } from "@repo/hooks";
import {
  SERVICE_HISTORY_WORDS as WORDS,
  proofUrlOf,
} from "@repo/hooks/points-tools";
import { CONTROL_WORDS, PHOTOS_COPY } from "@repo/validation";
import { IconButton } from "@repo/ui/web/icon-button";
import { PhotoViewer } from "@repo/ui/web/photo-viewer";
import { errorToast } from "@repo/ui/web/toast";
import { Viewer, ViewerClose } from "@repo/ui/web/viewer";
import { downloadBlob } from "../download";
import { PdfFile } from "../resources/file-view";

/** A proof as it is shown: whose entry, and the link that opens it. */
export type ServiceProof = { entryId: string; url: string };

/** The proof a list has open, and how it opens one. */
export function useServiceProof() {
  const [proof, setProof] = useState<ServiceProof | null>(null);
  return {
    proof,
    open: (url: string, entryId: string) => setProof({ entryId, url }),
    close: () => setProof(null),
  };
}

/** What kind of file it is, from the name it is stored under. */
const extensionOf = (url: string) =>
  new URL(url).pathname.split(".").at(-1)?.toLowerCase() ?? "";

/**
 * The link is served inline, so following it would leave the page: the bytes
 * are fetched and saved.
 */
async function download(url: string): Promise<void> {
  try {
    const response = await fetch(url);
    if (!response.ok) throw new Error(String(response.status));
    downloadBlob(await response.blob(), `proof.${extensionOf(url)}`);
  } catch {
    errorToast({ line: WORDS.proofFailed });
  }
}

/**
 * A service entry's proof, large over the page: a photo in the viewer every
 * photo opens in, or a PDF's pages.
 */
export function ServiceProofViewer({
  proof,
  title,
  onClose,
}: {
  /** The proof shown, or null while the viewer is closed. */
  proof: ServiceProof | null;
  /** Whose it is. */
  title: string;
  onClose: () => void;
}) {
  const sign = useGetServiceProofUrl();
  const pdf = proof !== null && extensionOf(proof.url) === "pdf";
  const freshUrl = async () =>
    proof && proofUrlOf(await sign.mutateAsync(proof.entryId));
  const save = {
    symbol: "download" as const,
    label: PHOTOS_COPY.download,
    onPress: () => void (proof && download(proof.url)),
  };
  return (
    <>
      <PhotoViewer
        photos={
          proof && !pdf
            ? [{ id: proof.entryId, label: WORDS.proof, original: proof.url }]
            : []
        }
        openId={proof && !pdf ? proof.entryId : null}
        onShow={() => undefined}
        onClose={onClose}
        title={title}
        // No row marks itself: the focus goes back to what was pressed.
        tileAttribute="data-service-proof"
        refresh={freshUrl}
        actions={[save]}
      />
      <Viewer open={pdf} onClose={onClose} label={title}>
        <header
          data-viewer-chrome
          className="fr:flex fr:h-pane-header fr:shrink-0 fr:items-center fr:gap-3 fr:pr-3.5 fr:pl-5"
        >
          <span className="fr:min-w-0 fr:flex-1 fr:truncate fr:text-body fr:font-semibold fr:text-text">
            {title}
          </span>
          <IconButton
            symbol={save.symbol}
            label={save.label}
            onClick={save.onPress}
          />
          <ViewerClose asChild>
            <IconButton symbol="close" label={CONTROL_WORDS.close} />
          </ViewerClose>
        </header>
        {/* A press beside a page is part of reading it, never a close. */}
        <div
          data-viewer-hold
          className="fr:flex fr:min-h-0 fr:flex-1 fr:flex-col"
        >
          {proof && pdf ? (
            <ProofPages proof={proof} freshUrl={freshUrl} />
          ) : null}
        </div>
      </Viewer>
    </>
  );
}

/** A PDF's pages, read again from a new link when asked to try again. */
function ProofPages({
  proof,
  freshUrl,
}: {
  proof: ServiceProof;
  freshUrl: () => Promise<string | null>;
}) {
  const [link, setLink] = useState({ url: proof.url, attempt: 0 });
  return (
    <PdfFile
      key={link.attempt}
      url={link.url}
      title={WORDS.proof}
      onRetry={() =>
        void freshUrl()
          .catch(() => null)
          .then((url) =>
            setLink((was) => ({
              url: url ?? was.url,
              attempt: was.attempt + 1,
            })),
          )
      }
      freshUrl={freshUrl}
      from="service"
      fillsWindow
    />
  );
}
