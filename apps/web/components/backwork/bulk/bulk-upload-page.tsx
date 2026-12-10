"use client";

import Link from "next/link";
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  FastForward,
  Loader2,
  RotateCcw,
  Upload,
  X,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { PermissionsOfflineSurface } from "@/components/shared/async-states";
import { Can } from "@/components/shared/can";
import {
  SubscriptionNotice,
  useSubscriptionGate,
  type SubscriptionGate,
} from "@/components/shared/subscription-gate";
import { useChapterStore } from "@/lib/stores/chapter-store";
import { useAuthUserId } from "@/lib/auth/use-auth-user-id";
import { cn } from "@/lib/utils";
import type { BoxesByPage } from "@/lib/backwork-bulk/geometry";
import type { PagePreview } from "@/lib/backwork-bulk/pdf";
import type { ItemStatus, QueueItem } from "@/lib/bulk-upload/queue";
import { PdfRedactor } from "./pdf-redactor";
import { BulkDropZone } from "@/components/shared/bulk-drop-zone";
import { BulkFieldsForm } from "./bulk-fields";
import { mustFlatten } from "@/lib/backwork-bulk/finish";
import type { Prepared, Submission } from "@/lib/backwork-bulk/session";
import { useBulkWorkspace } from "@/lib/backwork-bulk/use-bulk-workspace";
import { InlineNote } from "@/components/shared/inline-note";
import { DraftsReview } from "./drafts-review";
import { suggestionNote, type BoxSuggestion } from "@/lib/backwork-bulk/suggest-boxes";

/**
 * Backwork bulk upload (#3499): drop PDFs or folders, redact and describe each
 * one, and keep going. Each document is saved as a draft only the uploader
 * sees, and the batch is checked and published from the table below the queue
 * (#5208). The queue (`lib/bulk-upload/queue.ts`) loads the next
 * documents while the person works on the current one, and flattens and
 * uploads finished ones behind them, so nobody waits between documents.
 *
 * Privacy: a Student Copy, or any document with a box on it, is flattened on
 * this device and only the flattened file is uploaded (`flattenPdf`). The
 * original bytes leave the browser only for a Blank Copy or Answer Key with no
 * boxes, which is the same file the single upload sheet already sends. Boxes
 * are suggested from each document's own text as it opens
 * (`useSuggestedBoxes`, `suggest-boxes.ts`), on this device.
 */
export function BulkUploadPage() {
  const activeChapterId = useChapterStore((s) => s.activeChapterId);
  // Keyed on the account too: a batch never carries over to whoever signs in
  // next in this tab (`session.ts`).
  const authUserId = useAuthUserId();
  if (!activeChapterId) {
    return (
      <div className="space-y-6">
        <InlineNote>Pick a chapter to upload backwork to it.</InlineNote>
      </div>
    );
  }
  return (
    <Can
      permission="backwork:upload"
      offlineFallback={(retry) => (
        <PermissionsOfflineSurface
          description="Reconnect to check whether you can upload backwork."
          onRetry={retry}
        />
      )}
      deniedFallback={
        <div className="space-y-6">
          <InlineNote>
            Your role can&apos;t upload backwork. Ask an officer who manages roles.
          </InlineNote>
        </div>
      }
    >
      {/* Waits for the account (a moment after mount) so the workspace mounts once. */}
      {authUserId ? (
        <BulkUploadWorkspace
          key={`${authUserId}:${activeChapterId}`}
          userId={authUserId}
          chapterId={activeChapterId}
        />
      ) : null}
    </Can>
  );
}

function BulkUploadWorkspace({ userId, chapterId }: { userId: string; chapterId: string }) {
  const gate = useSubscriptionGate();
  const {
    queue,
    snapshot,
    current,
    fields,
    setFields,
    boxes,
    setBoxes,
    suggestion,
    searched,
    savingRest,
    setSavingRest,
    savingStopped,
    saveRest,
    pending,
    addCollected,
    loadPreview,
    submitCurrent,
    counts,
  } = useBulkWorkspace({ userId, chapterId, allowed: gate.allowed });

  return (
    // A container (#4022): beside chat (#3779) the page is narrow while the
    // window is wide, so the three columns count the page's own width
    // (`@4xl`, 896px). The back link stays on the viewport's `sm`: it pairs
    // with the top bar, which is the window's.
    <div className="@container space-y-4">
      {/*
        From `sm` the top bar titles this "Backwork › Bulk upload" and its
        crumb links back. Below `sm` the bar hides the crumb, so the way back
        is here.
      */}
      <Button asChild variant="ghost" size="sm" className="-ml-2 sm:hidden">
        <Link href="/backwork">
          <ArrowLeft className="h-4 w-4" aria-hidden="true" /> Backwork
        </Link>
      </Button>
      <SubscriptionNotice gate={gate} feature="uploading backwork" />

      {snapshot.items.length === 0 ? (
        <BulkDropZone onFiles={addCollected} variant="large" />
      ) : (
        <div className="grid min-w-0 gap-4 @4xl:grid-cols-[240px_minmax(0,1fr)_320px]">
          <aside className="order-3 min-w-0 space-y-3 @4xl:order-1">
            <p className="text-caption font-semibold text-muted-foreground tabular-nums" aria-live="polite">
              {counts.done} of {counts.total} saved as drafts
              {counts.failed > 0 ? `, ${counts.failed} need attention` : ""}
            </p>
            <QueueList
              items={snapshot.items}
              currentId={snapshot.currentId}
              onRetry={(id) => queue.retry(id)}
              retryProps={gate.controlProps()}
              onRemove={(id) => queue.remove(id)}
            />
            <BulkDropZone onFiles={addCollected} />
            {counts.done > 0 ? (
              <Button type="button" variant="ghost" size="toolbar" onClick={() => queue.clearDone()}>
                Clear saved
              </Button>
            ) : null}
          </aside>

          <section className="order-1 min-w-0 @4xl:order-2" aria-label="Redact">
            {savingRest && current ? (
              <SavingRest
                left={snapshot.items.filter((it) => ["queued", "preparing", "ready"].includes(it.status)).length}
                stoppedOn={savingStopped ? current : null}
                onRetry={() => queue.retry(current.id)}
                onSkip={() => queue.remove(current.id)}
                onStop={() => setSavingRest(false)}
              />
            ) : current ? (
              <CurrentDocument item={current} suggestion={searched ? suggestion : null} boxes={boxes} onBoxes={setBoxes} loadPreview={loadPreview} onRetry={() => queue.retry(current.id)} onRemove={() => queue.remove(current.id)} />
            ) : (
              <AllCaughtUp finishing={pending} />
            )}
          </section>

          <section className="order-2 min-w-0 space-y-4 @4xl:order-3" aria-label="Details">
            <form
              className="space-y-4"
              onSubmit={(event) => {
                event.preventDefault();
                submitCurrent();
              }}
            >
              <BulkFieldsForm value={fields} onChange={setFields} disabled={!current || savingRest} />
              <p className="text-caption text-muted-foreground">
                {mustFlatten(fields, boxes)
                  ? "This copy is flattened on your device with the boxes burned in. Only the flattened file is uploaded, named after the title. The title starts as the file's name, so make sure it doesn't name a student."
                  : "Uploads as-is. Add a box or mark it a Student Copy to flatten it."}
              </p>
              <Button
                type="submit"
                className="w-full gap-2"
                {...gate.controlProps(!current || current.status !== "ready" || !searched || savingRest)}
              >
                <Upload className="h-4 w-4" /> Save and next
              </Button>
              {current && !savingRest ? (
                <div className="space-y-1">
                  <Button
                    type="button"
                    variant="secondary"
                    className="w-full gap-2"
                    onClick={saveRest}
                    {...gate.controlProps()}
                  >
                    <FastForward className="h-4 w-4" aria-hidden="true" /> Save all the rest
                  </Button>
                  <p className="text-caption text-muted-foreground">
                    Saves this and every document left with the boxes found for it, using these details. Each one
                    waits in the table below for you to check its pages before it&apos;s filled in or published.
                  </p>
                </div>
              ) : null}
            </form>
          </section>
        </div>
      )}

      <DraftsReview />
    </div>
  );
}

function CurrentDocument({
  item,
  suggestion,
  boxes,
  onBoxes,
  loadPreview,
  onRetry,
  onRemove,
}: {
  item: QueueItem<Prepared, Submission>;
  suggestion: BoxSuggestion | null;
  boxes: BoxesByPage;
  onBoxes: (next: BoxesByPage) => void;
  loadPreview: (page: number) => Promise<PagePreview>;
  onRetry: () => void;
  onRemove: () => void;
}) {
  return (
    <div className="space-y-3">
      <div className="flex min-w-0 items-center gap-2">
        <p className="min-w-0 flex-1 truncate text-label font-semibold text-foreground" title={item.file.name}>
          {item.file.name}
        </p>
        <Button type="button" variant="ghost" size="toolbar" onClick={onRemove} className="gap-1.5">
          <X className="h-4 w-4" /> Skip
        </Button>
      </div>
      {item.status === "failed" ? (
        <div role="alert" className="flex flex-wrap items-center gap-3 rounded-lg border border-destructive/45 bg-destructive-tint p-4 text-caption text-destructive-text">
          <AlertTriangle className="h-4 w-4 shrink-0" />
          <span className="min-w-0 flex-1">{item.error}</span>
          <Button type="button" variant="secondary" size="toolbar" onClick={onRetry} className="gap-1.5">
            <RotateCcw className="h-4 w-4" /> Try again
          </Button>
        </div>
      ) : item.prepared ? (
        <>
          <p className="text-caption text-muted-foreground" aria-live="polite">
            {suggestionNote(suggestion)}
          </p>
          {suggestion ? (
            <PdfRedactor
              key={item.id}
              pageCount={item.prepared.pageCount}
              loadPreview={loadPreview}
              boxes={boxes}
              onChange={onBoxes}
            />
          ) : (
            <PageLoading label="Looking for names and IDs to box" />
          )}
        </>
      ) : (
        <PageLoading label="Loading the PDF" />
      )}
    </div>
  );
}

/** The middle column while "Save the rest" works through the queue. */
function SavingRest({
  left,
  stoppedOn,
  onRetry,
  onSkip,
  onStop,
}: {
  /** Documents not saved yet. */
  left: number;
  /** A document that couldn't be opened, which holds up the rest. */
  stoppedOn: QueueItem<Prepared, Submission> | null;
  onRetry: () => void;
  onSkip: () => void;
  onStop: () => void;
}) {
  return (
    <div className="flex flex-col items-center gap-3 rounded-lg border border-border bg-card p-10 text-center">
      {stoppedOn ? (
        <>
          <AlertTriangle className="h-6 w-6 text-destructive-text" aria-hidden="true" />
          <p className="text-label font-semibold text-foreground">
            Stopped at {stoppedOn.file.name}
          </p>
          <p className="text-caption text-muted-foreground" role="alert">
            {stoppedOn.error}
          </p>
          <div className="flex flex-wrap justify-center gap-2">
            <Button type="button" variant="secondary" size="toolbar" onClick={onRetry} className="gap-1.5">
              <RotateCcw className="h-4 w-4" aria-hidden="true" /> Try again
            </Button>
            <Button type="button" variant="ghost" size="toolbar" onClick={onSkip}>
              Skip it and go on
            </Button>
          </div>
        </>
      ) : (
        <>
          <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" aria-hidden="true" />
          <p className="text-label font-semibold text-foreground tabular-nums" aria-live="polite">
            Saving the rest: {left} left
          </p>
          <p className="text-caption text-muted-foreground">
            Each is boxed where names and IDs were found and saved as a draft only you can see. Check its pages in
            the table below.
          </p>
        </>
      )}
      <Button type="button" variant="ghost" size="toolbar" onClick={onStop}>
        Stop and open them one by one
      </Button>
    </div>
  );
}

function PageLoading({ label }: { label: string }) {
  return (
    <div className="flex aspect-[8.5/11] w-full max-w-[860px] items-center justify-center rounded-lg border border-border bg-surface-1">
      <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" aria-label={label} />
    </div>
  );
}

function AllCaughtUp({ finishing }: { finishing: boolean }) {
  return (
    <div className="flex flex-col items-center gap-2 rounded-lg border border-border bg-card p-10 text-center">
      {finishing ? (
        <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
      ) : (
        <CheckCircle2 className="h-6 w-6 text-success" />
      )}
      <p className="text-label font-semibold text-foreground">
        {finishing ? "Finishing the last uploads" : "All caught up"}
      </p>
      <p className="text-caption text-muted-foreground">
        {finishing
          ? "You can add more PDFs while these finish."
          : "Check the drafts below and publish them, or drop more PDFs to keep going."}
      </p>
    </div>
  );
}

const STATUS_LABEL: Record<ItemStatus, string> = {
  queued: "Queued",
  preparing: "Loading",
  ready: "Ready",
  waiting: "Waiting",
  finishing: "Uploading",
  done: "Saved",
  failed: "Failed",
};

function QueueList({
  items,
  currentId,
  onRetry,
  retryProps,
  onRemove,
}: {
  items: readonly QueueItem<Prepared, Submission>[];
  currentId: string | null;
  onRetry: (id: string) => void;
  /** A finish retry is an upload, so the subscription gate covers it. */
  retryProps: ReturnType<SubscriptionGate["controlProps"]>;
  onRemove: (id: string) => void;
}) {
  return (
    <ol className="max-h-[50vh] space-y-1 overflow-y-auto pr-1" aria-label="Upload queue">
      {items.map((item) => (
        <li
          key={item.id}
          className={cn(
            "flex min-w-0 items-center gap-2 rounded-md px-2 py-1.5 text-caption",
            item.id === currentId ? "bg-accent-subtle text-foreground" : "text-muted-foreground",
          )}
        >
          <span className="min-w-0 flex-1 truncate" title={item.error ?? item.file.name}>
            {item.file.name}
          </span>
          <Badge
            variant={item.status === "failed" ? "destructive" : item.status === "done" ? "success" : "outline"}
            className="shrink-0"
          >
            {STATUS_LABEL[item.status]}
          </Badge>
          {item.status === "failed" && item.failedStage === "finish" ? (
            <button
              type="button"
              {...retryProps}
              className="shrink-0 font-semibold text-accent-text hover:underline disabled:cursor-not-allowed disabled:opacity-50 disabled:no-underline"
              onClick={() => onRetry(item.id)}
            >
              Retry
            </button>
          ) : null}
          {item.status !== "finishing" && item.status !== "done" ? (
            <button
              type="button"
              aria-label={`Remove ${item.file.name}`}
              className="shrink-0 text-muted-foreground hover:text-foreground"
              onClick={() => onRemove(item.id)}
            >
              <X className="h-3.5 w-3.5" />
            </button>
          ) : null}
        </li>
      ))}
    </ol>
  );
}

