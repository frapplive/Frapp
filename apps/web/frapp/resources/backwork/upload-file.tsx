"use client";

import { useEffect, useState } from "react";
import {
  BACKWORK_DETAIL_WORDS,
  BACKWORK_UPLOAD_WORDS as W,
  RESOURCES_WORDS,
  useBackworkDraftPreview,
  type BackworkPill,
  type BackworkUploadRow,
  type useBackworkUpload,
} from "@repo/hooks";
import {
  hasBackworkPages,
  type BackworkBatch,
} from "@repo/hooks/backwork-batch";
import { moreLabel, officeFileType } from "@repo/validation";
import { Button } from "@repo/ui/web/button";
import { EmptyLine } from "@repo/ui/web/empty-line";
import { ErrorCard } from "@repo/ui/web/error-card";
import { TextField } from "@repo/ui/web/field";
import { MoreMenu, type MenuEntry } from "@repo/ui/web/menu";
import { Picker, type PickerSize } from "@repo/ui/web/picker";
import {
  type WebBackworkDevice,
  type WebBackworkFile,
} from "@/lib/backwork-upload/device";
import { AskMarkdown } from "../../ask/ask-markdown";
import { readPageSizes, type OpenPdf } from "../../ui/pdf";
import { FileSkeleton, PdfFile, PdfPages } from "../file-view";
import { PageBoxes } from "./page-boxes";

export type Upload = ReturnType<typeof useBackworkUpload<WebBackworkFile>>;
export type UploadRow = BackworkUploadRow<WebBackworkFile>;

/** One detail of a file, or of a run of them. */
export function DetailPill({
  pill: { detail, onPick, ...pill },
  size = "small",
}: {
  pill: BackworkPill;
  size?: PickerSize;
}) {
  const { label, add, search } = BACKWORK_DETAIL_WORDS[detail];
  return (
    <Picker
      {...pill}
      label={label}
      placeholder={add}
      search={search}
      size={size}
      onChange={onPick}
    />
  );
}

/** The open file: its own details, over its pages. */
export function UploadFile({
  row,
  upload,
  batch,
  device,
  beside,
  onLooked,
  removal,
}: {
  row: UploadRow;
  upload: Upload;
  batch: BackworkBatch<WebBackworkFile>;
  device: WebBackworkDevice;
  /** Whether the list, with what it says for all, is beside it. */
  beside: boolean;
  onLooked: () => void;
  removal: MenuEntry;
}) {
  const { item } = row;
  const { id, file, fields } = item;
  return (
    <div className="fr:flex fr:min-h-0 fr:flex-1 fr:flex-col fr:gap-2">
      <div className="fr:flex fr:shrink-0 fr:flex-wrap fr:items-center fr:gap-2 fr:px-pane-pad">
        <div className="fr:min-w-menu fr:flex-1">
          <TextField
            aria-label={W.titleField}
            size="base"
            value={fields.title ?? ""}
            onChange={(event) => {
              const title = event.target.value;
              batch.edit([id], () => ({ title }));
            }}
          />
        </div>
        {upload.fileDetails(item, { beside }).map((detail) => (
          <DetailPill
            key={detail}
            size="base"
            pill={upload.filePill(
              item,
              detail,
              row.doubts.find((doubt) => doubt.detail === detail)?.value,
            )}
          />
        ))}
        {row.page ? (
          <Button label={W.looksRight} symbol="check" onClick={onLooked} />
        ) : null}
        <MoreMenu label={moreLabel(row.title)} entries={[removal]} />
      </div>
      {hasBackworkPages(file) ? (
        item.coverable ? (
          <Pages key={id} row={row} batch={batch} device={device} />
        ) : (
          <NoPreview />
        )
      ) : officeFileType({ storage_path: file.name }) ? (
        <OfficePages key={id} draftId={item.draftId} title={row.title} />
      ) : (
        <Words key={id} file={file} device={device} />
      )}
    </div>
  );
}

const NoPreview = () => (
  <div className="fr:px-pane-pad">
    <EmptyLine line={W.cantShow} />
  </div>
);

/** Runs `load` once, and again when it is asked to. */
function useLoaded<T>(load: () => Promise<{ value: T; close?: () => void }>) {
  const [state, setState] = useState<
    { value: T } | { error: unknown } | "loading"
  >("loading");
  const [attempt, setAttempt] = useState(0);
  const [loading] = useState(() => load);
  useEffect(() => {
    let left = false;
    let close: (() => void) | undefined;
    loading().then(
      (loaded) => {
        if (left) loaded.close?.();
        else {
          close = loaded.close;
          setState({ value: loaded.value });
        }
      },
      (error: unknown) => {
        if (!left) setState({ error });
      },
    );
    return () => {
      left = true;
      close?.();
    };
  }, [loading, attempt]);
  return {
    state,
    retry: () => {
      setState("loading");
      setAttempt((now) => now + 1);
    },
  };
}

const CantShow = ({ error, retry }: { error: unknown; retry: () => void }) => (
  <div className="fr:px-pane-pad">
    <ErrorCard
      title={RESOURCES_WORDS.cantShowFile}
      error={error}
      onRetry={retry}
    />
  </div>
);

/** A PDF or a photo, with the names covered on it. */
function Pages({
  row: { item, title },
  batch,
  device,
}: {
  row: UploadRow;
  batch: BackworkBatch<WebBackworkFile>;
  device: WebBackworkDevice;
}) {
  const { id, file, boxes, lookAt } = item;
  const { state, retry } = useLoaded<OpenPdf>(async () => {
    const { doc, close } = await device.open(file);
    try {
      return { value: { doc, sizes: await readPageSizes(doc) }, close };
    } catch (error) {
      close();
      throw error;
    }
  });
  if (state === "loading") return <FileSkeleton />;
  if ("error" in state) return <CantShow error={state.error} retry={retry} />;
  return (
    <PdfPages
      pdf={state.value}
      title={title}
      startAt={lookAt}
      over={(page, size) => (
        <PageBoxes
          size={size}
          boxes={boxes[page] ?? []}
          onChange={(changed) =>
            batch.setBoxes(id, { ...boxes, [page]: changed })
          }
        />
      )}
    />
  );
}

/** A Word, Excel or PowerPoint file, as the PDF the server makes of it. */
function OfficePages({
  draftId,
  title,
}: {
  /** Null until it is saved: the copy is made from the stored file. */
  draftId: string | null;
  title: string;
}) {
  const preview = useBackworkDraftPreview(draftId ?? "", {
    enabled: draftId !== null,
  });
  const [attempt, setAttempt] = useState(0);
  const { data } = preview;
  const again = () =>
    void preview.refetch().then(() => setAttempt(attempt + 1));
  if (preview.isError) return <CantShow error={preview.error} retry={again} />;
  if (data?.state === "ready" && data.url) {
    return (
      <PdfFile
        key={attempt}
        url={data.url}
        title={title}
        from="backwork"
        onRetry={again}
        freshUrl={async () => (await preview.refetch()).data?.url ?? null}
      />
    );
  }
  if (data?.state === "failed") return <CantShow error={null} retry={again} />;
  if (data?.state === "none") return <NoPreview />;
  return <FileSkeleton />;
}

/** Only so much of a long one is laid out: it is here to be recognised. */
const MAX_SHOWN_CHARS = 100_000;

/** Notes and other files that are only text. */
function Words({
  file,
  device,
}: {
  file: WebBackworkFile;
  device: WebBackworkDevice;
}) {
  const { state, retry } = useLoaded(async () => ({
    value: (await device.text(file)).slice(0, MAX_SHOWN_CHARS),
  }));
  if (state === "loading") return <FileSkeleton />;
  if ("error" in state) return <CantShow error={state.error} retry={retry} />;
  return (
    <div className="fr:min-h-0 fr:flex-1 fr:overflow-y-auto fr:px-pane-pad fr:pb-6">
      <div className="fr:mx-auto fr:max-w-pane-narrow fr:rounded-group fr:bg-raised fr:p-6 fr:text-body fr:break-words">
        {/\.(md|markdown)$/i.test(file.name) ? (
          <AskMarkdown
            text={state.value}
            citations={[]}
            entities={[]}
            sources={[]}
            marker={() => null}
          />
        ) : (
          <p className="fr:m-0 fr:whitespace-pre-wrap">{state.value}</p>
        )}
      </div>
    </div>
  );
}
