"use client";

import { useState, type ReactNode } from "react";
import { describeLoadFailure } from "@repo/hooks/error-copy";
import { MINUTES_EMPTY_COPY, NEW_ACTION_LABELS } from "@repo/validation";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NestedError, NestedOffline } from "@/components/shared/nested-states";
import { InlineNote, InlineNoteAction } from "@/components/shared/inline-note";
import { SearchGlyph } from "@/components/documents/resources-glyphs";
import { FOCUS_RING_OFFSET } from "@/components/ui/focus";
import { DocumentRow } from "@/components/documents/document-row";
import type { DocumentRefile } from "@/components/documents/document-refile";
import type { ChapterDocument } from "@/components/documents/document-types";
import { DateRangeDialog } from "@/components/documents/date-range-dialog";
import { ActiveFilterChips, FilterMenu } from "@/components/shared/filter-menu";
import {
  dateFilterLabel,
  isActiveDateFilter,
  type DocumentFilters,
  type DocumentSort,
  type FileKind,
  type LibraryDocument,
} from "@repo/hooks/document-library";
import { documentFilterRows } from "@repo/hooks/document-filter-rows";
import type { FilterRowOption } from "@repo/hooks/filter-rows";
import { SectionLabel } from "@/components/shared/section-label";
import {
  dashboardToolbarSearchClassName,
  dashboardToolbarSearchGlyphClassName,
  denseListClassName,
} from "@/components/shared/table-controls";
import type { SubscriptionGate } from "@/components/shared/subscription-gate";
import type { DocumentMarks } from "@/components/documents/use-document-marks";
import { useKeepFocus } from "@/components/documents/use-keep-focus";
import { DocumentRowsSkeleton } from "@/components/documents/documents-skeleton";
import { MoreRowsSentinel } from "@/components/shared/more-rows-sentinel";
import { useRenderWindow } from "@repo/hooks/use-render-window";

export type DocumentListState =
  "offline" | "loading" | "error" | "empty" | "ready";

export function DocumentList({
  listState,
  loadError,
  visible,
  total,
  filtering,
  activeFolder,
  search,
  setSearch,
  deferredSearch,
  filters,
  semesterKnown,
  setFilters,
  uploaders,
  kinds,
  sort,
  setSort,
  onClearFilters,
  onRetry,
  gate,
  deletingIds,
  onOpen,
  onDelete,
  onShowAllFiles,
  onUpload,
  minutesOnly = false,
  onNewMinutes,
  marks,
  onHoldRow,
  isLimited,
  canSetAccess,
  canUploadVersion,
  onSetAccess,
  refile,
  folderPicker,
  folderLine,
  folderHue,
  revealId = null,
}: {
  listState: DocumentListState;
  /** The failed read behind `listState === "error"`, for its wording. */
  loadError?: unknown;
  /** The rows to draw: folder, search, filters and order applied. */
  visible: LibraryDocument<ChapterDocument>[];
  /** Documents in the open folder before search and filters, for "4 of 10". */
  total: number;
  /** A search or filter is narrowing the list. */
  filtering: boolean;
  activeFolder: string | null;
  search: string;
  setSearch: (search: string) => void;
  deferredSearch: string;
  filters: DocumentFilters;
  /** The chapter's semester archives have loaded. */
  semesterKnown: boolean;
  /** Applies what changes over the latest filters. */
  setFilters: (patch: Partial<DocumentFilters>) => void;
  uploaders: readonly FilterRowOption[];
  /** The File type choices: groups some document is in (`kindOptions`). */
  kinds: readonly { value: FileKind; label: string }[];
  sort: DocumentSort;
  setSort: (sort: DocumentSort) => void;
  /** Clears the search and every filter, leaving the folder and the order. */
  onClearFilters: () => void;
  onRetry: () => void;
  gate: SubscriptionGate;
  deletingIds: ReadonlySet<string>;
  /** Opens a document in the viewer (#3849). */
  onOpen: (doc: ChapterDocument) => void;
  onDelete: (doc: ChapterDocument) => void;
  /** Leaves the folder for "All files". */
  onShowAllFiles: () => void;
  /** Opens the upload panel; absent for a viewer who can't upload. */
  onUpload?: () => void;
  /**
   * The Minutes filter alone is on (where `/meetings` lands, #5949): an empty
   * list there says no minutes are filed yet, not that a filter missed.
   */
  minutesOnly?: boolean;
  /** Opens New minutes, for whoever records them (#5949). */
  onNewMinutes?: () => void;
  /** Pins and the member's own stars (#3934). */
  marks: DocumentMarks;
  /**
   * Keeps a row listed under the Pinned or Starred filter while its own mark
   * changes (#4290), so it doesn't vanish with focus on its Star.
   */
  onHoldRow?: (id: string) => void;
  /** Not everyone can see this file (#3642 piece 1): it draws a lock. */
  isLimited?: (doc: ChapterDocument) => boolean;
  /** The member may set who can see this file. */
  canSetAccess?: (doc: ChapterDocument) => boolean;
  /** The member may upload a new version of this file (#6055). */
  canUploadVersion?: (doc: ChapterDocument) => boolean;
  /** Opens Who can see for a file. */
  onSetAccess?: (doc: ChapterDocument) => void;
  /**
   * Rename and Move to folder (#5563): who may do which to a file, and what
   * opens each question. Absent rows get neither.
   */
  refile?: DocumentRefile;
  /**
   * The folder control the page draws at the toolbar's start where the page
   * is too narrow for its folder rail (#5576).
   */
  folderPicker?: ReactNode;
  /**
   * Under the toolbar: a synced Google Drive folder's state line and its ⋯
   * (`drive-folder-line.tsx`), when the folder on screen is one.
   */
  folderLine?: ReactNode;
  /** The hue a file's tile wears, by its folder (#5576). */
  folderHue: (folder: string | null) => string;
  /**
   * The document the viewer is showing, whose row is drawn wherever it sits
   * so closing the viewer can hand focus back to it (#6088).
   */
  revealId?: string | null;
}) {
  // Starring a file inside a folder or a search moves its row to the head of
  // the list; this keeps focus on the Star that moved it (#3934).
  const { rootRef, remember } = useKeepFocus<HTMLElement>();
  // A page of rows at a time (#6088), the next drawn as the reader nears
  // the end; a new folder, search, filter or order starts over.
  // The row whose Star or Pin was just pressed stays drawn wherever its new
  // place is, so `useKeepFocus` finds it; the viewer's document likewise.
  const [markedRowId, setMarkedRowId] = useState<string | null>(null);
  // Date added's Custom range… asks for its dates in a dialog (#6272).
  const [rangeOpen, setRangeOpen] = useState(false);
  const custom = filters.date?.preset === "custom" ? filters.date : null;
  /*
    The rows phone Documents draws (`documentFilterRows`), Folder left to the
    rail, in the one `FilterMenu` every web list filters with (#6272,
    `components.md` § 13 Filter bar).
  */
  const filterRows = documentFilterRows({
    folder: null,
    uploader: {
      options: uploaders,
      value: filters.uploader,
      onChange: (uploader) => setFilters({ uploader }),
    },
    date: {
      value: filters.date?.preset ?? null,
      semesterKnown,
      onChange: (preset) =>
        setFilters({ date: preset ? { preset } : null }),
      custom: {
        label:
          custom && isActiveDateFilter(custom) ? dateFilterLabel(custom) : null,
        onPick: () => setRangeOpen(true),
      },
    },
    kind: {
      options: kinds,
      value: filters.kind,
      onChange: (kind) => setFilters({ kind }),
    },
    marks: {
      value: filters.marks,
      onChange: (marks) => setFilters({ marks }),
    },
    sort: { value: sort, onChange: setSort },
  });
  const rowWindow = useRenderWindow(
    visible,
    JSON.stringify([activeFolder, deferredSearch, filters, sort]),
    {
      reveal: ({ doc }) => doc.id === markedRowId || doc.id === revealId,
    },
  );
  return (
    // Its own container (#4022): the rows break on the list's width, which
    // the folder rail and, beside chat, the chat panel both take from.
    <section
      ref={rootRef}
      aria-labelledby="doc-list-label"
      className="@container"
    >
      {/*
        One toolbar row, not a card header: the list's own name and count
        on the left, its search on the right, sitting directly on the page
        surface. `1f` pin 2.
      */}
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        {/*
          The count renders only once there is one to state. A placeholder
          character would put a stray non-breaking space in the
          accessibility tree, and "0 documents." while the query is still
          in flight is a claim about the library rather than a description
          of it — the state below already says what is happening.
        */}
        <SectionLabel
          id="doc-list-label"
          count={
            listState === "ready"
              ? filtering
                ? `${visible.length} of ${total}`
                : `${visible.length} document${visible.length === 1 ? "" : "s"}`
              : null
          }
        >
          {activeFolder === null
            ? "All documents"
            : activeFolder === ""
              ? "Uncategorized documents"
              : activeFolder}
        </SectionLabel>
        {/*
          `type="search"`, not `type="text"`: it gets the browser's own
          clear affordance and the correct role, so no hand-rolled X button
          is owed. The visible <Label> is `sr-only` rather than absent — a
          placeholder is not an accessible name.

          Icon placement follows the dashboard's existing search inputs
          (`events-page.tsx`, `alumni-directory.tsx`): the shared glyph at a
          glyph class sized against the toolbar field. The wrapper carries the
          spacing so the icon offset never has to compensate for it.
        */}
        {/*
          One line (#5576): the folder (where the page has no room for its
          rail), the search, and the one Filter menu holding everything that
          narrows or orders the list (#6272), as Google Drive and Dropbox keep
          theirs, so the files start right under it. What's on shows as chips
          under it.
        */}
        <div className="flex w-full items-center gap-2 @md:w-auto">
          {folderPicker}
          <div className="relative min-w-0 flex-1 @md:w-64 @md:flex-none">
            <Label htmlFor="doc-search" className="sr-only">
              Search documents
            </Label>
            <SearchGlyph className={dashboardToolbarSearchGlyphClassName} />
            <Input
              id="doc-search"
              type="search"
              className={dashboardToolbarSearchClassName}
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Search titles, people, folders"
            />
          </div>
          <FilterMenu filters={filterRows} thing="documents" />
        </div>
      </div>
      <div className="empty:hidden pt-2">
        <ActiveFilterChips filters={filterRows} />
      </div>
      <DateRangeDialog
        open={rangeOpen}
        range={custom}
        onApply={(range) =>
          setFilters({ date: { preset: "custom", ...range } })
        }
        onClose={() => setRangeOpen(false)}
      />
      {folderLine}
      {/*
        Above the rows and whatever state replaces them, as backwork's is: a
        search that finds nothing past the cap is exactly when it matters.
      */}
      {/*
        Stars that couldn't be read would otherwise just vanish (#3934): the
        list drops them into the rest and every Star reads off.
      */}
      {marks.starsFailed && (listState === "ready" || listState === "empty") ? (
        <p className="pt-2 text-caption text-muted-foreground" role="status">
          Couldn&apos;t load your stars.{" "}
          <button
            type="button"
            className={`underline ${FOCUS_RING_OFFSET}`}
            onClick={marks.retryStars}
          >
            Try again
          </button>
        </p>
      ) : null}
      <div className="pt-2">
        {/*
          Still the nested variants even though the card they were chosen
          for is gone. They paint no fill of their own, and the page is now
          `--background` rather than `--card` — so the whole-screen variants
          would paint a `--card` block where nothing else on the page has
          one, reintroducing by the back door the card this lane deleted.
          `components.md` §10 is about the 1.00:1 composite; the reason they
          are right here is the flatter one, that these states sit inside a
          region rather than replacing the screen.
        */}
        {listState === "offline" ? (
          <NestedOffline
            sole
            title="Documents unavailable offline"
            description="Reconnect to browse the chapter library and download files."
            onRetry={onRetry}
          />
        ) : listState === "loading" ? (
          <DocumentRowsSkeleton />
        ) : listState === "error" ? (
          <NestedError
            sole
            title="Couldn't load documents"
            description={describeLoadFailure(loadError)}
            onRetry={onRetry}
          />
        ) : listState === "empty" ? (
          /*
            One line where the rows go, not a card (empty-states plan rule
            7). A search that matched nothing is not an empty library, and
            offering "upload some files" to a member who mistyped a title
            answers a question they did not ask, so a miss offers only the
            way back. An empty library or folder offers its first upload to
            someone who can, here where the first row will land; the whole
            page is a drop target too.
          */
          minutesOnly ? (
            /*
              The Minutes filter alone, where `/meetings` and a minutes
              page's back link land (#5949): a chapter that has posted none
              has nothing filtered out, so the line says what goes here and,
              to whoever records minutes, how to start them.
            */
            <InlineNote>
              {`${MINUTES_EMPTY_COPY.title}. ${MINUTES_EMPTY_COPY.body}`}
              {onNewMinutes ? (
                <>
                  {" "}
                  <InlineNoteAction onClick={onNewMinutes}>
                    {NEW_ACTION_LABELS.newMinutes}
                  </InlineNoteAction>
                </>
              ) : null}
            </InlineNote>
          ) : filtering ? (
            <InlineNote>
              {activeFolder === null ? (
                <>
                  {deferredSearch
                    ? `No documents match “${deferredSearch}”.`
                    : "No documents match these filters."}{" "}
                  <InlineNoteAction onClick={onClearFilters}>
                    Clear filters
                  </InlineNoteAction>
                </>
              ) : (
                <>
                  {activeFolder === ""
                    ? "No documents outside a folder match."
                    : `Nothing in ${activeFolder} matches.`}{" "}
                  <InlineNoteAction onClick={onShowAllFiles}>
                    Search all files
                  </InlineNoteAction>
                </>
              )}
            </InlineNote>
          ) : (
            <InlineNote>
              {activeFolder === null
                ? "No documents yet."
                : activeFolder === ""
                  ? "Every document is in a folder."
                  : `Nothing in ${activeFolder} yet.`}
              {onUpload ? (
                <>
                  {" "}
                  <InlineNoteAction onClick={onUpload} {...gate.controlProps()}>
                    Upload a file
                  </InlineNoteAction>{" "}
                  or drop one anywhere on this page.
                </>
              ) : null}
            </InlineNote>
          )
        ) : (
          /*
            `divide-border/70` dilutes `--border` to 1.169:1 on a card
            against the token's 1.253:1, and neither clears the 3:1
            non-text floor — `components.md` §2: "a hairline's alpha is
            not a free parameter". Chapter Ops found five of these; this
            is the sixth.
          */
          /*
            The board's list grammar (`4d`): a top hairline per row and
            nothing else — no card, no zebra, no per-row fill. The recipe,
            and the reason its hairline is undiluted, now live on
            `denseListClassName`; the Directory lane extracted them when it
            became the third and fourth copy of the same string.
          */
          <>
            <ul className={denseListClassName}>
              {rowWindow.shown.map(({ doc, uploader }) => {
                const props = {
                  doc,
                  uploader,
                  hue: folderHue(doc.folder),
                  gate,
                  deleting: deletingIds.has(doc.id),
                  starred: marks.isStarred({ kind: "document", id: doc.id }),
                  pinBusy: marks.pinBusy,
                  onOpen,
                  onDelete,
                  onToggleStar: (row: ChapterDocument) => {
                    onHoldRow?.(row.id);
                    setMarkedRowId(row.id);
                    remember(`star:${row.id}`);
                    marks.toggleStar(
                      { kind: "document", id: row.id },
                      row.title,
                    );
                  },
                  onTogglePin: (row: ChapterDocument) => {
                    onHoldRow?.(row.id);
                    setMarkedRowId(row.id);
                    remember(`pin:${row.id}`);
                    void marks.setPinned(
                      { kind: "document", id: row.id },
                      row.title,
                      !row.pinned_at,
                    );
                  },
                  limited: isLimited?.(doc) ?? false,
                  onSetAccess:
                    onSetAccess && canSetAccess?.(doc)
                      ? onSetAccess
                      : undefined,
                  canUploadVersion: canUploadVersion?.(doc) ?? false,
                  onRename:
                    refile && refile.canRename(doc)
                      ? refile.onRename
                      : undefined,
                  onMove:
                    refile && refile.canMove(doc) ? refile.onMove : undefined,
                };
                return <DocumentRow key={doc.id} {...props} />;
              })}
            </ul>
            {rowWindow.hasMore ? (
              <MoreRowsSentinel
                key={rowWindow.shown.length}
                onReach={rowWindow.showMore}
              />
            ) : null}
          </>
        )}
      </div>
    </section>
  );
}
