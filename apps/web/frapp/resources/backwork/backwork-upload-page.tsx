"use client";

import {
  useEffect,
  useRef,
  useState,
  type DragEvent,
  type ReactNode,
} from "react";
import {
  BACKWORK_UPLOAD_WORDS as W,
  RESOURCES_WORDS,
  backworkCourseKey,
  backworkUploadCourse,
  backworkViewer,
  draftNeedsCopy,
  draftRowMeta,
  draftRowState,
  publishUnmet,
  queueRowState,
  useMyPermissions,
  type BackworkCourseFields,
  type BackworkDraft,
} from "@repo/hooks";
import { useAuthUserId } from "@/lib/auth/use-auth-user-id";
import { CHAT_ONLY_HOLD_WORD, acceptAttribute } from "@repo/validation";
import {
  collectFromDrop,
  collectFromList,
} from "@/lib/bulk-upload/collect-files";
import {
  DRAFT_COLUMNS,
  cellPatch,
  columnSpec,
  draftLabel,
  type DraftColumn,
} from "@/lib/backwork-bulk/drafts";
import type { Prepared, Submission } from "@/lib/backwork-bulk/session";
import { suggestionNote } from "@/lib/backwork-bulk/suggest-boxes";
import { useBulkWorkspace } from "@/lib/backwork-bulk/use-bulk-workspace";
import { useCheckPages } from "@/lib/backwork-bulk/use-check-pages";
import { useDraftsReview } from "@/lib/backwork-bulk/use-drafts-review";
import type { QueueItem } from "@/lib/bulk-upload/queue";
import { useChapterStore } from "@/lib/stores/chapter-store";
import { usePaidWriteHold } from "../../chat/chapter-modules";
import { PLACE_PATHS, shellPage } from "../../shell/pages";
import { useShellAccess } from "../../shell/use-shell-access";
import { placeBefore } from "../../shell/screen-history";
import { useAddress } from "../../shell/use-address";
import { Button } from "@repo/ui/web/button";
import { Checkbox } from "@repo/ui/web/checkbox";
import { Face } from "@repo/ui/web/face";
import { TextField } from "@repo/ui/web/field";
import { ContextMenu, MoreMenu, type MenuEntry } from "@repo/ui/web/menu";
import { useOwnPane } from "../../ui/pane-frame";
import { PaneHeader } from "../../ui/pane-header";
import { Pane, PaneBody } from "../../ui/pane";
import { Picker } from "@repo/ui/web/picker";
import { Group } from "@repo/ui/web/group";
import { Row } from "@repo/ui/web/row";
import { SectionHeader } from "@repo/ui/web/section-header";
import { LinkButton } from "@repo/ui/web/link-button";
import { useSearchParams } from "@repo/ui/web/page-move";
import { EmptyLine } from "@repo/ui/web/empty-line";
import { ErrorCard } from "@repo/ui/web/error-card";
import { Skeleton, SkeletonRow } from "@repo/ui/web/skeleton";
import { StatusSymbol } from "@repo/ui/web/word-mark";
import {
  BACKWORK_UPLOAD_PATH,
  BACKWORK_VIEW_PATH,
  backworkClassPath,
} from "./backwork-paths";
import { BoxEditor } from "./box-editor";
import { useOtherFiles, type OtherFile } from "./other-files";
import { DocumentFieldsForm, DraftFieldsForm } from "./upload-fields";

type Item = QueueItem<Prepared, Submission>;

/** Takes every file: PDFs go to the boxes, the rest are saved as they are. */
const keepAll = () => true;
type Workspace = ReturnType<typeof useBulkWorkspace>;
type Review = ReturnType<typeof useDraftsReview>;

/**
 * Backwork's bulk upload in the new look (3C13, #7305; board
 * P3HBackworkUpload, picked on Paul's handoff note 307): the files dropped
 * or chosen are one list, each with its state as a symbol (the word on
 * hover), and the one in hand is described in a pane beside it. Its pages
 * open under the list with the names found on them already boxed, so they
 * are checked before Save and next. Publish, in the header, says how many
 * it will publish and is greyed with the reason until one can be.
 *
 * The behaviour is today's, shared with today's page through
 * `lib/backwork-bulk/` (`spec/behavior/backwork.md` § PDF Redaction, § Drafts
 * and the Review Table, § AI Fill): every document is saved as a draft only
 * the uploader sees; Save all the rest saves the rest unopened, each then
 * waiting for its pages to be checked; a saved draft opens beside the list
 * to be corrected, where a field the AI filled carries its mark; Select
 * sets one field across several and publishes them. Comparable apps: Google
 * Drive's and Dropbox's upload panels (a row per file with its state), and
 * Google Photos' upload review (nothing is shared until you say so).
 */
export function BackworkUploadPage() {
  const chapterId = useChapterStore((s) => s.activeChapterId);
  // Keyed on the account too: a batch never carries over to whoever signs
  // in next in this tab (`session.ts`).
  const userId = useAuthUserId();
  const { access } = useShellAccess();
  const permissionsRead = useMyPermissions();
  const viewer = backworkViewer(access.permissions);
  const { closeTo } = useAddress();
  const page = shellPage(BACKWORK_UPLOAD_PATH);
  const params = useSearchParams();
  // The class it was opened from: filled in for what is added.
  const course = backworkUploadCourse((name) => params.get(name));
  const opener = useOpener(backworkCourseKey(course));
  const back = { to: opener.name, onBack: () => closeTo(opener.address) };

  let body: ReactNode = null;
  if (!chapterId) body = <EmptyLine line={W.noChapter} />;
  else if (!access.permissions && permissionsRead.isError) {
    // Offline or refused: say so with Try again, never an endless skeleton.
    body = (
      <ErrorCard
        title={W.cantCheckRole}
        error={permissionsRead.error}
        retrying={permissionsRead.isFetching}
        onRetry={() => void permissionsRead.refetch()}
      />
    );
  } else if (!access.permissions || !userId) {
    body = (
      <Skeleton label={W.title}>
        <SkeletonRow lead="thing" />
        <SkeletonRow lead="thing" />
      </Skeleton>
    );
  } else if (!viewer.uploads) body = <EmptyLine line={W.noRole} />;
  if (body || !chapterId || !userId) {
    return (
      <Pane>
        <PaneHeader title={page.title} back={back} />
        <PaneBody>{body}</PaneBody>
      </Pane>
    );
  }
  return (
    <UploadWorkspace
      key={`${userId}:${chapterId}`}
      userId={userId}
      chapterId={chapterId}
      course={course}
      back={back}
    />
  );
}

/**
 * Where it was opened from: a class, Resources' own page by the plus there,
 * or Backwork, which a link goes back to as well.
 */
function useOpener(classKey: string | null) {
  const [before] = useState(placeBefore);
  if (classKey) return { name: classKey, address: backworkClassPath(classKey) };
  return before === PLACE_PATHS.resources
    ? { name: RESOURCES_WORDS.resources, address: before }
    : { name: W.back, address: BACKWORK_VIEW_PATH };
}

function UploadWorkspace({
  userId,
  chapterId,
  course,
  back,
}: {
  userId: string;
  chapterId: string;
  /** The class it was opened from, or null. */
  course: BackworkCourseFields | null;
  back: { to: string; onBack: () => void };
}) {
  const { hold } = usePaidWriteHold();
  const ws = useBulkWorkspace({ userId, chapterId, allowed: !hold, course });
  const review = useDraftsReview(!hold);
  // Files that aren't PDFs, saved as they are (#7835).
  const others = useOtherFiles({ allowed: !hold, userId, chapterId, course });
  const add = (collected: Parameters<Workspace["addCollected"]>[0]) => {
    const pdfs = others.split(collected);
    // Only other files: they show as rows of their own, and the PDF queue's
    // "No PDFs added" would read as if nothing was taken.
    if (
      pdfs.files.length === 0 &&
      collected.files.length > 0 &&
      !pdfs.skipped &&
      !pdfs.unreadable
    ) {
      return;
    }
    ws.addCollected(pdfs);
  };
  // A saved draft opened beside the list, by id so it follows the cache.
  const [openId, setOpenId] = useState<string | null>(null);
  const [selecting, setSelecting] = useState(false);
  // Closing Check pages mid-save would leave an uploaded copy no draft
  // points at, so it stays until the save answers.
  const [checkSaving, setCheckSaving] = useState(false);
  const pickFiles = useRef<HTMLInputElement>(null);
  const pickFolder = useRef<HTMLInputElement>(null);
  useEffect(() => {
    // `webkitdirectory` isn't in React's attribute types.
    pickFolder.current?.setAttribute("webkitdirectory", "");
  }, []);

  const opened = review.drafts.find((draft) => draft.id === openId) ?? null;
  const queued = ws.snapshot.items.filter((item) => item.status !== "done");
  const total = queued.length + others.rows.length + review.drafts.length;
  const ready = review.drafts.filter(
    (draft) =>
      draftRowState(draft, review.failures.get(draft.id) ?? null).symbol ===
      "done",
  ).length;
  const selected = selecting ? review.liveSelected : [];
  // The selection's checked drafts while Select shows some picked, else
  // every draft whose pages are checked. A selection left from a refused
  // publish (`publishIds` keeps the refused ones picked) never narrows
  // Publish unseen: outside Select it is not shown, so it is not used.
  // A draft uploaded as it is with no copy picked waits too (#7835).
  const checked = review.drafts
    .filter(
      (draft) => !draft.draft_fields?.pages_unchecked && !draftNeedsCopy(draft),
    )
    .map((draft) => draft.id);
  const targets = selected.length > 0 ? review.publishTargets : checked;
  const stopSelecting = () => {
    setSelecting(false);
    review.setSelected(new Set());
  };

  const onDrop = (event: DragEvent) => {
    event.preventDefault();
    if (hold) return;
    // `collectFromDrop` takes the entries before its first await, while the
    // browser still holds them.
    void collectFromDrop(event.dataTransfer.items, keepAll).then(add, () =>
      ws.addCollected({ files: [], skipped: 0, unreadable: 1 }),
    );
  };
  const pickers = (
    <>
      <input
        ref={pickFiles}
        type="file"
        accept={acceptAttribute("document")}
        multiple
        hidden
        data-testid="backwork-file-input"
        onChange={(event) => {
          if (event.target.files) {
            add(collectFromList(Array.from(event.target.files), keepAll));
          }
          event.target.value = "";
        }}
      />
      <input
        ref={pickFolder}
        type="file"
        multiple
        hidden
        onChange={(event) => {
          if (event.target.files) {
            add(collectFromList(Array.from(event.target.files), keepAll));
          }
          event.target.value = "";
        }}
      />
    </>
  );

  const describing = review.checking
    ? null
    : selecting && selected.length > 0
      ? "selected"
      : (opened?.id ?? (ws.current ? "document" : null));
  // With no room beside it, the side's content joins the list's own pane.
  const single = useOwnPane(describing) !== "beside";
  const side = review.checking ? null : selecting && selected.length > 0 ? (
    <SelectedPane
      review={review}
      hold={hold}
      single={single}
      onDone={stopSelecting}
    />
  ) : opened ? (
    <DraftPane
      draft={opened}
      review={review}
      hold={hold}
      single={single}
      onClose={() => setOpenId(null)}
    />
  ) : ws.current ? (
    <DocumentPane ws={ws} hold={hold} single={single} />
  ) : null;

  const main = (
    <Pane
      // It fills beside the side pane too, so the row reaches the window's
      // right edge (#7636). In a narrow window the side's content joins this
      // pane under the list, so the list, the pages and Publish never leave
      // the screen.
      width="fill"
      onDragOver={(event) => event.preventDefault()}
      onDrop={onDrop}
    >
      <PaneHeader
        title={W.title}
        back={back}
        action={
          <Button
            label={
              selected.length > 0
                ? W.publishSelected(targets.length)
                : W.publish(targets.length)
            }
            track="backwork-upload-page: publish selected"
            variant="main"
            pending={review.publishing}
            unmet={hold ?? publishUnmet(review.drafts.length, targets.length)}
            onClick={() => void review.publishIds(targets)}
          />
        }
      />
      <PaneBody>
        {review.checking ? (
          <CheckPagesSection
            key={review.checking.id}
            draft={review.checking}
            saving={checkSaving}
            onSaving={setCheckSaving}
            onDone={() => review.setCheckingId(null)}
          />
        ) : total === 0 ? (
          <div className="fr:flex fr:flex-col fr:items-center fr:gap-3 fr:pt-16 fr:text-center">
            <h2 className="fr:m-0 fr:text-display">{W.dropHere}</h2>
            <p className="fr:m-0 fr:text-label fr:text-text-muted">
              {W.dropLine}
            </p>
            <div className="fr:flex fr:gap-2">
              <Button
                label={W.chooseFiles}
                variant="main"
                unmet={hold}
                onClick={() => pickFiles.current?.click()}
              />
              <Button
                label={W.addFolder}
                unmet={hold}
                onClick={() => pickFolder.current?.click()}
              />
            </div>
          </div>
        ) : (
          <>
            <DraftsLines review={review} />
            <section className="fr:flex fr:shrink-0 fr:flex-col fr:gap-1">
              <SectionHeader
                title={W.files}
                count={W.fileCount(total, ready)}
                action={
                  <div className="fr:flex fr:gap-4">
                    {review.drafts.length > 0 ? (
                      <LinkButton
                        label={selecting ? W.doneSelecting : W.select}
                        onClick={() => {
                          if (selecting) stopSelecting();
                          else {
                            review.setSelected(new Set());
                            setSelecting(true);
                          }
                        }}
                      />
                    ) : null}
                    <LinkButton
                      label={W.addFiles}
                      disabled={Boolean(hold)}
                      onClick={() => pickFiles.current?.click()}
                    />
                  </div>
                }
              />
              <Group>
                {queued.map((item) => (
                  <QueueRow
                    key={item.id}
                    item={item}
                    current={item.id === ws.snapshot.currentId && !opened}
                    ws={ws}
                    hold={hold}
                  />
                ))}
                {others.rows.map((row) => (
                  <OtherFileRow
                    key={row.id}
                    row={row}
                    others={others}
                    hold={hold}
                  />
                ))}
                {review.drafts.map((draft) => (
                  <DraftRow
                    key={draft.id}
                    draft={draft}
                    review={review}
                    hold={hold}
                    selecting={selecting}
                    current={draft.id === openId}
                    onOpen={() =>
                      setOpenId(draft.id === openId ? null : draft.id)
                    }
                  />
                ))}
              </Group>
            </section>
            {!opened && !selecting ? <InHand ws={ws} hold={hold} /> : null}
            {single ? side : null}
          </>
        )}
        {pickers}
      </PaneBody>
    </Pane>
  );

  return (
    <>
      {main}
      {single ? null : side}
    </>
  );
}

/** The AI fill's line and the unchecked drafts' line, over the list. */
function DraftsLines({ review }: { review: Review }) {
  const { autofill, drafts, unchecked } = review;
  const ai =
    autofill.stopped === "consent"
      ? W.aiConsent
      : autofill.stopped === "chapter_off"
        ? W.aiChapterOff
        : autofill.running.size > 0
          ? W.aiFilling(autofill.running.size)
          : drafts.some((draft) => draft.draft_fields?.ai_filled?.length)
            ? W.aiMarked
            : null;
  if (!ai && unchecked.length === 0 && drafts.length === 0) return null;
  return (
    <div
      className="fr:flex fr:shrink-0 fr:flex-col fr:gap-1 fr:text-label fr:text-text-muted"
      role="status"
    >
      {drafts.length > 0 ? (
        <p className="fr:m-0">{W.draftsOnlyYou(drafts.length)}</p>
      ) : null}
      {unchecked.length > 0 ? (
        <p className="fr:m-0">{W.uncheckedLine(unchecked.length)}</p>
      ) : null}
      {ai ? <p className="fr:m-0">{ai}</p> : null}
    </div>
  );
}

function FileFace({ name }: { name: string }) {
  return <Face name={name} shape="thing" size="medium" symbol="upload" />;
}

/** A row with its menu, right click and "..." (R4Menus' rule). */
function MenuRow({
  entries,
  title,
  children,
}: {
  entries: readonly MenuEntry[];
  title: string;
  children: (more: ReactNode) => ReactNode;
}) {
  const more =
    entries.length > 0 ? (
      <MoreMenu size="small" label={`More for ${title}`} entries={entries} />
    ) : null;
  const row = (
    <div className="fr:border-t fr:border-line fr:first:border-t-0">
      {children(more)}
    </div>
  );
  return entries.length > 0 ? (
    <ContextMenu entries={entries} label={`More for ${title}`}>
      {row}
    </ContextMenu>
  ) : (
    row
  );
}

/** A file not saved yet: loading, the one in hand, uploading, or failed. */
function QueueRow({
  item,
  current,
  ws,
  hold,
}: {
  item: Item;
  current: boolean;
  ws: Workspace;
  hold: string | null;
}) {
  const state = queueRowState(item.status, item.failedStage);
  const entries: MenuEntry[] = [];
  if (item.status === "failed") {
    // A retried upload is a paid write, greyed with the rest (`hold`).
    entries.push({
      label: W.tryAgain,
      icon: "retry",
      disabled: Boolean(hold),
      detail: hold ?? undefined,
      onSelect: () => ws.queue.retry(item.id),
    });
  }
  if (item.status !== "finishing" && item.status !== "done") {
    if (entries.length) entries.push("separator");
    entries.push({
      label: W.remove,
      icon: "close",
      danger: true,
      onSelect: () => ws.queue.remove(item.id),
    });
  }
  return (
    <MenuRow entries={entries} title={item.file.name}>
      {(more) => (
        <Row
          lead={<FileFace name={item.file.name} />}
          title={item.file.name}
          meta={
            item.status === "failed" ? (item.error ?? state.meta) : state.meta
          }
          current={current}
          trailing={
            <>
              <StatusSymbol status={state.symbol} word={state.meta} />
              {more}
            </>
          }
        />
      )}
    </MenuRow>
  );
}

/**
 * A file that isn't a PDF (#7835), while it is saved as it is, or once it
 * failed: Try again and Remove in its menu, as a PDF's row has them.
 */
function OtherFileRow({
  row,
  others,
  hold,
}: {
  row: OtherFile;
  others: ReturnType<typeof useOtherFiles>;
  hold: string | null;
}) {
  const failed = row.state === "failed";
  const word = failed ? (row.reason ?? W.couldntUpload) : W.uploading;
  const entries: MenuEntry[] = [];
  if (failed && row.retryable) {
    entries.push(
      {
        label: W.tryAgain,
        icon: "retry",
        disabled: Boolean(hold),
        detail: hold ?? undefined,
        onSelect: () => others.retry(row),
      },
      "separator",
    );
  }
  if (failed) {
    entries.push({
      label: W.remove,
      icon: "close",
      danger: true,
      onSelect: () => others.remove(row.id),
    });
  }
  return (
    <MenuRow entries={entries} title={row.file.name}>
      {(more) => (
        <Row
          lead={<FileFace name={row.file.name} />}
          title={row.file.name}
          meta={failed ? word : `${W.uploading} · ${W.notPdfMeta}`}
          trailing={
            <>
              <StatusSymbol
                status={failed ? "absent" : "waiting"}
                word={failed ? W.uploadFailed : W.uploading}
              />
              {more}
            </>
          }
        />
      )}
    </MenuRow>
  );
}

/** A saved draft: ready, waiting for its pages, or held by why. */
function DraftRow({
  draft,
  review,
  hold,
  selecting,
  current,
  onOpen,
}: {
  draft: BackworkDraft;
  review: Review;
  hold: string | null;
  selecting: boolean;
  current: boolean;
  onOpen: () => void;
}) {
  const label = draftLabel(draft);
  const state = draftRowState(draft, review.failures.get(draft.id) ?? null);
  const entries: MenuEntry[] = [];
  if (draft.draft_fields?.pages_unchecked) {
    entries.push({
      label: W.checkPages,
      icon: "scan",
      disabled: Boolean(hold) || review.busy,
      onSelect: () => review.setCheckingId(draft.id),
    });
    entries.push("separator");
  }
  entries.push({
    label: W.deleteDraft,
    icon: "delete",
    danger: true,
    // A chat only chapter's members still delete their own drafts (#8877).
    disabled: Boolean(hold) && hold !== CHAT_ONLY_HOLD_WORD,
    onSelect: () => void review.deleteDraft(draft),
  });
  return (
    <MenuRow entries={selecting ? [] : entries} title={label}>
      {(more) => (
        <Row
          lead={
            selecting ? (
              <Checkbox
                checked={review.selected.has(draft.id)}
                onCheckedChange={() => review.toggle(draft.id)}
              >
                <span className="fr:sr-only">{W.selectDraft(label)}</span>
              </Checkbox>
            ) : (
              <FileFace name={label} />
            )
          }
          title={label}
          // A draft that can't be published yet says why; one that can, what it is.
          meta={state.symbol === "done" ? draftRowMeta(draft) : state.word}
          current={current}
          onOpen={selecting ? () => review.toggle(draft.id) : onOpen}
          trailing={
            <>
              <StatusSymbol status={state.symbol} word={state.mark} />
              {more}
            </>
          }
        />
      )}
    </MenuRow>
  );
}

/**
 * The document in hand, under the list: what was found to box and its
 * pages in the editor, or why it couldn't be opened. While Save all the
 * rest runs, how many are left and Stop.
 */
function InHand({ ws, hold }: { ws: Workspace; hold: string | null }) {
  const { current } = ws;
  if (ws.savingRest && current) {
    const left = ws.snapshot.items.filter((it) =>
      ["queued", "preparing", "ready"].includes(it.status),
    ).length;
    return (
      <section className="fr:flex fr:shrink-0 fr:flex-col fr:gap-2">
        <SectionHeader title={W.pages} />
        {ws.savingStopped ? (
          <EmptyLine
            line={`${W.stoppedAt(current.file.name)}. ${current.error ?? ""}`}
            action={
              <>
                <LinkButton
                  label={W.tryAgain}
                  disabled={Boolean(hold)}
                  onClick={() => ws.queue.retry(current.id)}
                />
                <LinkButton
                  label={W.skipAndGoOn}
                  onClick={() => ws.queue.remove(current.id)}
                />
              </>
            }
          />
        ) : (
          <EmptyLine
            line={`${W.savingTheRest(left)}. ${W.savingTheRestLine}`}
          />
        )}
        <div>
          <Button
            label={W.stop}
            size="small"
            onClick={() => ws.setSavingRest(false)}
          />
        </div>
      </section>
    );
  }
  if (!current) {
    return (
      <EmptyLine
        line={
          ws.pending
            ? `${W.finishing}. ${W.finishingLine}`
            : `${W.allCaughtUp}. ${W.allCaughtUpLine}`
        }
      />
    );
  }
  return (
    <section
      className="fr:flex fr:shrink-0 fr:flex-col fr:gap-2"
      aria-label={W.pages}
    >
      <SectionHeader title={W.pages} count={current.file.name} />
      {current.status === "failed" ? (
        <EmptyLine
          line={current.error ?? W.couldntOpen}
          action={
            <>
              <LinkButton
                label={W.tryAgain}
                disabled={Boolean(hold)}
                onClick={() => ws.queue.retry(current.id)}
              />
              <LinkButton
                label={W.skip}
                onClick={() => ws.queue.remove(current.id)}
              />
            </>
          }
        />
      ) : current.prepared ? (
        <>
          <p
            className="fr:m-0 fr:text-label fr:text-text-muted"
            aria-live="polite"
          >
            {suggestionNote(ws.searched ? ws.suggestion : null)}
          </p>
          {ws.searched && ws.suggestion ? (
            <BoxEditor
              key={current.id}
              pageCount={current.prepared.pageCount}
              loadPreview={ws.loadPreview}
              boxes={ws.boxes}
              onChange={ws.setBoxes}
            />
          ) : (
            <PageWaiting label={W.searching} />
          )}
        </>
      ) : (
        <PageWaiting label={W.loadingPdf} />
      )}
    </section>
  );
}

function PageWaiting({ label }: { label: string }) {
  return (
    <div
      role="status"
      aria-label={label}
      className="fr:aspect-17/22 fr:w-full fr:rounded-tile fr:bg-fill-active"
    />
  );
}

/**
 * The side pane's frame: a pane beside the list, or in a narrow window a
 * section of the list's own pane, under the pages, with the same menu and
 * close.
 */
function SidePane({
  title,
  single,
  onClose,
  more,
  children,
}: {
  title: string;
  single: boolean;
  onClose?: () => void;
  more?: readonly MenuEntry[];
  children: ReactNode;
}) {
  if (single) {
    return (
      <section
        aria-label={title}
        className="fr:flex fr:shrink-0 fr:flex-col fr:gap-3 fr:border-t fr:border-line fr:pt-4"
      >
        <SectionHeader
          title={title}
          action={
            <div className="fr:flex fr:items-center fr:gap-3">
              {more ? (
                <MoreMenu
                  size="small"
                  label={`More for ${title}`}
                  entries={more}
                />
              ) : null}
              {onClose ? (
                <LinkButton label={W.close} onClick={onClose} />
              ) : null}
            </div>
          }
        />
        {children}
      </section>
    );
  }
  return (
    <Pane width="side" aria-label={title}>
      <PaneHeader compact title={title} more={more} onClose={onClose} />
      <PaneBody>{children}</PaneBody>
    </Pane>
  );
}

/** The document in hand, described: the board's right pane. */
function DocumentPane({
  ws,
  hold,
  single,
}: {
  ws: Workspace;
  hold: string | null;
  single: boolean;
}) {
  const { current } = ws;
  if (!current) return null;
  const canSave = current.status === "ready" && ws.searched && !ws.savingRest;
  return (
    <SidePane
      title={current.file.name}
      single={single}
      more={[
        {
          label: W.remove,
          icon: "close",
          danger: true,
          onSelect: () => ws.queue.remove(current.id),
        },
      ]}
    >
      <form
        className="fr:flex fr:flex-col fr:gap-4"
        onSubmit={(event) => {
          event.preventDefault();
          if (canSave && !hold) ws.submitCurrent();
        }}
      >
        <DocumentFieldsForm
          value={ws.fields}
          onChange={ws.setFields}
          disabled={ws.savingRest}
        />
        <p className="fr:m-0 fr:text-meta fr:text-text-muted">
          {ws.flatten ? W.flattens : W.asIs}
        </p>
        <div className="fr:flex fr:justify-end fr:gap-2">
          <Button
            label={W.skip}
            type="button"
            size="small"
            onClick={() => ws.queue.remove(current.id)}
          />
          <Button
            label={W.saveAndNext}
            type="submit"
            size="small"
            variant="main"
            unmet={hold ?? (canSave ? null : W.searching)}
          />
        </div>
        {!ws.savingRest ? (
          <div className="fr:flex fr:flex-col fr:items-end fr:gap-1 fr:text-right">
            <LinkButton
              label={W.saveTheRest}
              disabled={Boolean(hold)}
              onClick={() => {
                if (!hold) ws.saveRest();
              }}
            />
            <p className="fr:m-0 fr:text-meta fr:text-text-muted">
              {W.saveTheRestLine}
            </p>
          </div>
        ) : null}
      </form>
    </SidePane>
  );
}

/** A saved draft, open beside the list to be corrected. */
function DraftPane({
  draft,
  review,
  hold,
  single,
  onClose,
}: {
  draft: BackworkDraft;
  review: Review;
  hold: string | null;
  single: boolean;
  onClose: () => void;
}) {
  const label = draftLabel(draft);
  const state = draftRowState(draft, review.failures.get(draft.id) ?? null);
  const fill = review.autofill.running.has(draft.id)
    ? W.readingFile
    : draft.draft_fields?.ai_fill === "unreadable"
      ? W.unreadable
      : null;
  return (
    <SidePane
      title={label}
      single={single}
      onClose={onClose}
      more={[
        {
          label: W.deleteDraft,
          icon: "delete",
          danger: true,
          disabled: Boolean(hold),
          onSelect: () => {
            onClose();
            void review.deleteDraft(draft);
          },
        },
      ]}
    >
      <div className="fr:flex fr:flex-col fr:gap-1 fr:text-label fr:text-text-muted">
        <p className="fr:m-0">
          {draft.is_redacted ? W.redactedLine : W.asIsLine}
        </p>
        {fill ? (
          <p className="fr:m-0" role="status">
            {fill}
          </p>
        ) : null}
        {state.symbol !== "done" ? (
          <p className="fr:m-0" role="status">
            {state.word}
          </p>
        ) : null}
      </div>
      {draft.draft_fields?.pages_unchecked ? (
        <div>
          <Button
            label={W.checkPages}
            symbol="scan"
            size="small"
            unmet={hold ?? (review.busy ? W.saving : null)}
            onClick={() => review.setCheckingId(draft.id)}
          />
        </div>
      ) : null}
      <DraftFieldsForm
        draft={draft}
        disabled={Boolean(hold) || review.busy}
        onSave={(fields) => review.save([draft.id], fields)}
      />
    </SidePane>
  );
}

/** Several drafts picked: one field set across them, and Publish. */
function SelectedPane({
  review,
  hold,
  single,
  onDone,
}: {
  review: Review;
  hold: string | null;
  single: boolean;
  onDone: () => void;
}) {
  const [column, setColumn] = useState<DraftColumn>("semester");
  const [value, setValue] = useState("");
  const spec = columnSpec(column);
  const patch = cellPatch(column, value);
  const count = review.liveSelected.length;
  return (
    <SidePane title={W.selected(count)} single={single} onClose={onDone}>
      <form
        className="fr:flex fr:flex-col fr:gap-3"
        onSubmit={(event) => {
          event.preventDefault();
          if (patch && !hold) void review.save(review.liveSelected, patch);
        }}
      >
        <SectionHeader title={W.setFor} />
        <div className="fr:flex fr:items-center fr:justify-between fr:gap-4">
          <span className="fr:text-label fr:text-text-muted">{W.setField}</span>
          <Picker
            label={W.setField}
            value={column}
            onChange={(next) => {
              setColumn(next);
              setValue("");
            }}
            options={DRAFT_COLUMNS.filter((c) => c.key !== "title").map(
              (c) => ({
                value: c.key,
                label: c.label,
              }),
            )}
          />
        </div>
        <div className="fr:flex fr:items-center fr:justify-between fr:gap-4">
          <span className="fr:text-label fr:text-text-muted">{W.setValue}</span>
          {spec.kind === "choice" ? (
            <Picker
              label={`${spec.label}, ${W.setValue}`}
              value={value || "\u0000none"}
              onChange={(next) => setValue(next === "\u0000none" ? "" : next)}
              options={[
                { value: "\u0000none", label: W.none },
                ...(spec.choices ?? []).map((choice) => ({
                  value: choice,
                  label: choice,
                })),
              ]}
            />
          ) : (
            <TextField
              size="base"
              aria-label={`${spec.label}, ${W.setValue}`}
              value={value}
              placeholder={W.blankClears}
              inputMode={spec.kind === "int" ? "numeric" : undefined}
              onChange={(event) => setValue(event.target.value)}
            />
          )}
        </div>
        <div className="fr:flex fr:justify-end">
          <Button
            label={W.apply}
            type="submit"
            size="small"
            pending={review.busy}
            unmet={hold ?? (patch ? null : W.blankClears)}
          />
        </div>
      </form>
    </SidePane>
  );
}

/** Check pages (#5252), in the list's place while it is open. */
function CheckPagesSection({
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
  const check = useCheckPages({ draft, saving, onSaving, onDone });
  return (
    <section className="fr:flex fr:shrink-0 fr:flex-col fr:gap-3">
      <SectionHeader title={W.checkPagesTitle(draftLabel(draft))} />
      <p className="fr:m-0 fr:text-label fr:text-text-muted">
        {W.checkPagesLine(draft.is_redacted)}
      </p>
      {check.loaded.status === "ready" ? (
        <BoxEditor
          pageCount={check.loaded.doc.numPages}
          loadPreview={check.loadPreview}
          boxes={check.boxes}
          onChange={check.setBoxes}
        />
      ) : check.loaded.status === "failed" ? (
        <EmptyLine line={check.loaded.message || W.cantOpenDraft} />
      ) : (
        <PageWaiting label={W.loadingPdf} />
      )}
      <div className="fr:flex fr:flex-wrap fr:items-center fr:gap-3">
        <p
          className="fr:m-0 fr:flex-1 fr:text-meta fr:text-text-muted"
          aria-live="polite"
        >
          {W.checkAdded(check.added, draft.is_redacted)}
        </p>
        <Button
          label={W.cancel}
          size="small"
          disabled={saving}
          onClick={onDone}
        />
        <Button
          label={check.added === 0 ? W.looksRight : W.saveBoxes}
          size="small"
          variant="main"
          pending={saving}
          unmet={check.doc ? null : W.loadingPdf}
          onClick={() => void check.looksRight()}
        />
      </div>
    </section>
  );
}
