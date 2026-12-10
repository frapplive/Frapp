import {
  useCallback,
  useDeferredValue,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  AccessibilityInfo,
  Alert,
  Linking,
  Pressable,
  StyleSheet,
  Text,
  View,
} from "react-native";
import type { BottomSheetModal } from "@gorhom/bottom-sheet";
import { useLocalSearchParams, useRouter } from "expo-router";
import {
  useActiveChapterId,
  useDeleteDocument,
  useDocumentDownloadUrl,
  useDocumentFolders,
  useDocumentLibrary,
  useMarkFilterHold,
  useDocuments,
  useDocumentStars,
  useReplaceDocumentFile,
  useRequestDocumentVersionUploadUrl,
  useViewerUserId,
  useGoogleDriveStatus,
  useMemberDisplayNames,
  useSetDocumentPin,
  useSetDocumentStar,
  useUpdateDocument,
  usePermissionList,
  useSemesters,
} from "@repo/hooks";
import {
  DELETE_DOCUMENT_BODY,
  DELETE_DOCUMENT_LABEL,
  deleteDocumentTitle,
  documentFolderHues,
  driveLink,
  isDriveCopy,
  isMinutesDocument,
  limitedDocumentCheck,
  mayMoveDocument,
  mayRenameDocument,
  mayUploadNewVersion,
  markedItems,
  MOVE_DOCUMENT_TITLE,
  moveAccessNote,
  NO_FOLDER_LABEL,
  NO_MARK_FILTER,
  tierRows,
  type DocumentMarkFilter,
  type DocumentSort,
  type FileKind,
} from "@repo/hooks/document-library";
import { nearScrollEnd, useRenderWindow } from "@repo/hooks/use-render-window";
import {
  ScreenScrollWatchProvider,
  type ScreenScroll,
} from "@/lib/floating-chrome";
import {
  buildFolderTree,
  liftMarkedFolders,
  type FolderTreeNode,
} from "@repo/hooks/document-folder-tree";
import {
  documentFilterRows,
  type DocumentDatePreset,
} from "@repo/hooks/document-filter-rows";
import {
  clearFilters as clearFilterRows,
  filtersOn,
} from "@repo/hooks/filter-rows";
import { describeLoadFailure, errorCopy } from "@repo/hooks/error-copy";
import { SignetTokens } from "@repo/theme/signet";
import { can, SECTION_NAMES } from "@repo/validation";
import { ScreenShell } from "@/components/screen-shell";
import { useRefetchAll } from "@/components/pull-to-refresh";
import { BACK_TO_YOU } from "@/components/back-row";
import {
  UploadDocumentSheet,
  type PendingDocumentUpload,
} from "@/components/documents/upload-document-sheet";
import { Chip, SearchField } from "@/components/filter-chips";
import { ActiveFilterChips, FilterSheet } from "@/components/filter-sheet";
import {
  DocumentActionsSheet,
  type DocumentActionsTarget,
} from "@/components/documents/document-actions-sheet";
import {
  LIMITED_LABEL,
  LimitedMark,
} from "@/components/documents/limited-mark";
import { MarkedCards } from "@/components/documents/marked-cards";
import { DocumentMarks } from "@/components/documents/document-marks";
import { DriveFolderRow } from "@/components/documents/drive-folder-row";
import { MoreGlyph, SlidersGlyph } from "@/components/control-glyphs";
import { OptionSheet } from "@/components/option-sheet";
import { confirmAlert } from "@/lib/minutes/meetings-on";
import { RenameDocumentSheet } from "@/components/documents/rename-document-sheet";
import {
  ListRow,
  ListRowSkeleton,
  ListSection,
  SectionHeader,
} from "@/components/list-section";
import { InlineNote } from "@/components/inline-note";
import { useMinutesEmptyState } from "@/components/minutes/minutes-empty-state";
import { ErrorState, SkeletonRegion } from "@/components/state-block";
import {
  LEAD_TILE_GLYPH,
  LeadTile,
  LeadTileSkeleton,
} from "@/components/lead-tile";
import { DocumentsGlyph, MinutesGlyph } from "@/components/more/more-glyphs";
import {
  DOCUMENTS_TYPE_PARAM,
  MINUTES_TYPE_PARAM_VALUE,
} from "@repo/validation";
import {
  MINUTES_SPOKEN_KIND,
  documentActionsHint,
  documentMeta,
  documentOpenHint,
  selectDocumentFolders,
  selectDocuments,
  type MobileDocument,
} from "@/lib/more/documents";
import { shareDocumentFile } from "@/lib/more/document-file";
import {
  canPickFiles,
  pickDocumentFile,
  pickDocumentPhoto,
  uploadDocumentVersion,
} from "@/lib/more/document-upload";
import { firstParam } from "@/lib/route-params";
import { arrivedByLink, documentsHandoff } from "@/lib/links/link-arrival";
import { useLinkHandoff } from "@/lib/links/link-handoff";
import { typeRole, useFrappTheme } from "@/lib/theme";

/**
 * s12 — Documents (`canvas-screens.dc.html:427`).
 *
 * ## No `NoChapterState` here, unlike its siblings
 *
 * `useDocuments` and `useDocumentFolders` are deliberately not gated on a
 * resolved `chapterId`: the route resolves the chapter from the request header,
 * and `ChapterGuard` auto-resolves a single-membership member server-side. So a
 * member with one chapter gets their real library even when the mobile client
 * has no `active_chapter_id` claim to read (no membership on the token yet,
 * or a hook-off incident — #805 itself is closed). Rendering "no chapter
 * selected" over that would contradict the library sitting under it, and
 * point at a picker that would not change the outcome. A member who genuinely
 * has no resolvable chapter gets a `400` instead, which the error state covers.
 *
 * ## Pinned and starred (#3934)
 *
 * Canvas draws PINNED above the list. An officer's pin is `pinned_at` on a
 * folder or a document, and each member's stars come from
 * `GET /v1/documents/stars` (`spec/behavior/chapter-docs.md` § Pinned and
 * starred). On All with no search or filter, PINNED and then STARRED cards
 * (`components/documents/marked-cards.tsx`) sit above the list, folders and
 * files together, as web's cards do. Anywhere else the same tiers lead the
 * list, and the filter sheet's Folder row lists pinned, then starred, then
 * the rest. A long press on a card or a row, or the ⋯ on an open folder's
 * heading, opens the actions sheet (`components/documents/document-actions-sheet.tsx`): Star for
 * everyone, Pin for the chapter for `chapter_docs:manage`.
 *
 * ## Upload, for whoever may
 *
 * The floating create button (Upload document) opens the s21 sheet
 * (`components/documents/upload-document-sheet.tsx`, #3399). Canvas draws an
 * upload glyph at the far end of the `‹ More` row; it moved to the thumb's
 * reach on 2026-11-05 (`spec/ui/mobile/patterns.md` § Create actions). It is
 * drawn only for a viewer who holds `chapter_docs:upload`, the permission both
 * upload routes carry, as web's `<Can permission="chapter_docs:upload">` does:
 * by default that is the President alone (`DEFAULT_SYSTEM_ROLES`), so most
 * members never see a control the server would refuse them. `can` reads the
 * owner's `*` the way the server's guard does. While the permission read is
 * loading the button is absent, which fails closed.
 *
 * s21 takes a file from Files (PDF, Office, text) or a photo, in a store build
 * that has `expo-document-picker` (#3401), and a photo alone in one before it.
 *
 * ## Search, filters and sort, as web's (#3938)
 *
 * The screen reads the chapter's whole library once (`GET /v1/documents`
 * with no `search` or `folder`) and runs web's library logic over it
 * (`@repo/hooks/document-library`, the module `/documents` imports): the
 * folder, then a typo-tolerant search over title, description,
 * uploader, folder and type, the Uploaded by and Date added filters, and the
 * order, Name A–Z by default as on web. A File type filter (PDF, Word,
 * Slides, Spreadsheet, Image, Other) reads each file's declared type or its
 * stored extension, and search finds those words too. Pinned and Starred
 * (#4290) keep marked files, either when both are on. All of it is local, so a
 * keystroke or a pick re-ranks what is in hand, offline too. Web's custom date range is
 * not offered: a phone date picker is a native module that waits for a store
 * build.
 *
 * One Filters chip beside the search opens one sheet (`FilterSheet`,
 * #5569, from Paul's screen-by-screen critique: two chip rows that ran off
 * the edge, four sheets and a List | Grid switch before the first file). It
 * lists Folder, then web's Filter menu in its order and words, built once in
 * `@repo/hooks/document-filter-rows`: Uploaded by, Date added, File type,
 * Pinned and starred, then Sort apart. What is on shows as removable chips
 * under the search (`ActiveFilterChips`), and the list's heading names the
 * folder it is in, as Files and Google Drive keep theirs behind one control.
 * Until then each filter was its own chip in a row under a row of folder
 * chips (#5278), and the order its own sheet over the list; before that, a
 * "Sort & filter" chip opened a panel of five chip rows. The List | Grid
 * switch (#4175) went with them: the rows carry what the tiles did.
 *
 * ## Delete, for whoever may
 *
 * A viewer holding `chapter_docs:manage` (the guard on `DELETE
 * /v1/documents/{id}`) deletes a document from its row's actions sheet (a
 * long press, or the row's named screen-reader action; Star and Pin share
 * the sheet since #3934), then confirms in a system alert, as Invited's
 * Revoke and chat's channel actions do. The row shows
 * its spinner while the request runs and takes no second press.
 *
 * ## Opening a document
 *
 * A tap downloads the file and hands it to the system share sheet, where the
 * member saves it to Files or opens it in an app that reads it (#4409,
 * `lib/more/document-file.ts`). It used to open the inline `downloadUrl` in
 * the in-app browser, the one place a member's upload was served as a page.
 * The row's spinner runs from the tap until the sheet closes, and a file that
 * lands after the member has left s12 presents nothing.
 *
 * There is no separate download endpoint: `GET /v1/documents/{id}` returns the
 * document with a freshly signed `downloadUrl`. That read runs through a
 * *mutation* (`useDocumentDownloadUrl`) rather than a query, so a tap that
 * failed once reaches the network again on the next tap instead of replaying a
 * cached error — and the expiring URL never enters the cache. Note the key is
 * **`downloadUrl`**: there is no case-transforming interceptor anywhere in the
 * stack, and reading `download_url` is what left the two web call sites opening
 * `undefined` until #1040. `selectDownloadUrl` (`@repo/hooks`) accepts both
 * spellings and is the only place either appears *for a document download*.
 * Chat attachments are a different endpoint whose key genuinely is
 * `download_url` — do not converge them.
 *
 * ## Minutes, filed here (#5949)
 *
 * A meeting's posted minutes are filed in the library as a row with no file
 * (`spec/behavior/chapter-docs.md`), under "Minutes" or "Minutes / <series>",
 * so this screen is where a member finds them: the Minutes list it replaced
 * now forwards here on the Minutes file type (`/documents?type=minutes`,
 * read once into the Type filter, as web's `/documents?type=minutes`). A
 * minutes row wears the minutes glyph, reads the day the meeting met, its
 * folder and what the minutes hold (web's `documentFacts`, same words and
 * order), and a tap opens the minutes screen, never the share sheet. Its
 * long press offers Star and Pin; no Delete, since minutes are deleted as
 * minutes, from their own screen. The screen is titled Resources, as web's
 * page and the You row are (`SECTION_NAMES.resources`).
 */
export default function DocumentsRoute() {
  // A link to Documents, or to its Minutes view, from outside the app opens
  // the new Resources (on its Minutes folder for `type=minutes`) for an
  // account whose preview switch answers on, as Calendar's old routes do
  // (3C13, #7305; `lib/links/link-handoff.ts`). The app's own pushes (You's
  // row, a meeting's way back, `/minutes` opened in the app) never carry the
  // mark, so they keep today's screen.
  const params = useLocalSearchParams<{
    [DOCUMENTS_TYPE_PARAM]?: string | string[];
    from?: string | string[];
  }>();
  const held = useLinkHandoff(
    documentsHandoff(params[DOCUMENTS_TYPE_PARAM]),
    arrivedByLink(params.from),
  );
  return held ? null : <DocumentsScreen />;
}

function DocumentsScreen() {
  const { tokens } = useFrappTheme();
  const styles = createStyles(tokens);
  const router = useRouter();
  // `type=minutes` opens on the Minutes file type (#5949): where `/minutes`
  // and a meeting's minutes' way back land. Read once; the filter is the
  // member's after.
  const params = useLocalSearchParams<{
    [DOCUMENTS_TYPE_PARAM]?: string | string[];
  }>();
  const openOnMinutes =
    firstParam(params[DOCUMENTS_TYPE_PARAM]) === MINUTES_TYPE_PARAM_VALUE;

  // The folder the list is narrowed to, held with the chapter it was picked
  // in, as `pendingFor` is, so a chapter switch opens the new one on All.
  const [folderPick, setFolderPick] = useState<{
    chapterId: string | null;
    name: string | null;
  }>({ chapterId: null, name: null });
  const [search, setSearch] = useState("");
  const [openingId, setOpeningId] = useState<string | null>(null);
  const [openFailed, setOpenFailed] = useState(false);
  // The upload the sheet closed on, drawn as the list's first row until the
  // filed document arrives in the list's order (`UploadDocumentSheet` §
  // "Upload closes the sheet at once").
  // Held with the chapter it was sent from, so a chapter switch (which mounts
  // a new sheet) doesn't show the last chapter's upload in this one's list.
  const [pendingFor, setPendingFor] = useState<{
    chapterId: string | null;
    upload: PendingDocumentUpload | null;
  }>({ chapterId: null, upload: null });
  const uploadSheetRef = useRef<BottomSheetModal>(null);
  const canUpload = can("chapter_docs:upload", usePermissionList());
  const chapterId = useActiveChapterId();
  const folder =
    folderPick.chapterId === (chapterId ?? null) ? folderPick.name : null;
  const setFolder = (name: string | null) =>
    setFolderPick({ chapterId: chapterId ?? null, name });
  const pendingUpload =
    pendingFor.chapterId === (chapterId ?? null) ? pendingFor.upload : null;
  const setPendingUpload = (
    next:
      | PendingDocumentUpload
      | null
      | ((
          current: PendingDocumentUpload | null,
        ) => PendingDocumentUpload | null),
  ) =>
    setPendingFor((prev) => {
      const current =
        prev.chapterId === (chapterId ?? null) ? prev.upload : null;
      return {
        chapterId: chapterId ?? null,
        upload: typeof next === "function" ? next(current) : next,
      };
    });

  // Deferred, so a long library re-ranks behind the keystroke rather than
  // ahead of it, as web's does.
  const deferredSearch = useDeferredValue(search.trim());
  const [sort, setSort] = useState<DocumentSort>("name");
  const [pickedUploader, setPickedUploader] = useState<string | null>(null);
  const [datePreset, setDatePreset] = useState<DocumentDatePreset | null>(null);
  const [kind, setKind] = useState<FileKind | null>(() =>
    openOnMinutes ? "minutes" : null,
  );
  // Pinned and Starred (#4290), each on or off; both on shows either.
  const [markFilter, setMarkFilter] =
    useState<DocumentMarkFilter>(NO_MARK_FILTER);
  // A file starred or pinned from the sheet while one of them is on stays in
  // the list until the filter changes, rather than vanishing (#4290).
  const { held, hold } = useMarkFilterHold(markFilter);
  // The one filter sheet (#5569): folder, filters and order together.
  const filterSheetRef = useRef<BottomSheetModal>(null);
  const [deletingIds, setDeletingIds] = useState<ReadonlySet<string>>(
    () => new Set(),
  );
  // Deleted here and gone from the list at once: `useDeleteDocument`'s
  // invalidation re-reads the library without the mutation awaiting it, so
  // the row would otherwise sit there, pressable, until the re-read lands.
  const [removedIds, setRemovedIds] = useState<ReadonlySet<string>>(
    () => new Set(),
  );
  // Held with the chapter it failed in, as `pendingFor` is.
  const [deleteFailure, setDeleteFailure] = useState<{
    chapterId: string | null;
    message: string;
  } | null>(null);
  const canManage = can("chapter_docs:manage", usePermissionList());
  // The empty Minutes view's New minutes (#6281); its sheets stay mounted with
  // the screen, below, so a row arriving mid-flow doesn't take them away.
  const minutesEmpty = useMinutesEmptyState();
  // A folder's long press, spoken: Star, and Pin for an officer.
  const folderHint = canManage ? "Star or pin" : "Star or unstar";

  // Pins and stars (#3934). A star moves on the tap and settles on the
  // server's answer (`useSetDocumentStar`); a pin moves once the server has it.
  const starsQuery = useDocumentStars();
  const setStar = useSetDocumentStar();
  const setPin = useSetDocumentPin();
  const actionsSheetRef = useRef<BottomSheetModal>(null);
  const [actionsTarget, setActionsTarget] =
    useState<DocumentActionsTarget | null>(null);
  // Held with the chapter it failed in, as `deleteFailure` is.
  const [markFailure, setMarkFailure] = useState<{
    chapterId: string | null;
    message: string;
  } | null>(null);
  // A new version of a file (#6055): each row a version is going onto spins
  // while it uploads, as `deletingIds` does, and each file's failure is held
  // with its chapter, so one upload starting or landing never clears
  // another's.
  const viewerId = useViewerUserId();
  const requestVersionUpload = useRequestDocumentVersionUploadUrl();
  const replaceFile = useReplaceDocumentFile();
  const [versioningIds, setVersioningIds] = useState<ReadonlySet<string>>(
    () => new Set(),
  );
  const [versionFailures, setVersionFailures] = useState<
    ReadonlyMap<string, { chapterId: string | null; message: string }>
  >(() => new Map());
  const starredFolders = useMemo(
    () => new Set(starsQuery.data?.folder_ids ?? []),
    [starsQuery.data],
  );
  const starredDocuments = useMemo(
    () => new Set(starsQuery.data?.document_ids ?? []),
    [starsQuery.data],
  );

  const foldersQuery = useDocumentFolders();
  const documentsQuery = useDocuments({ minutes: true });
  const openDocument = useDocumentDownloadUrl();
  const deleteDocument = useDeleteDocument();
  const refresh = useRefetchAll([foldersQuery, documentsQuery, starsQuery]);

  const folders = useMemo(
    () => selectDocumentFolders(foldersQuery.data),
    [foldersQuery.data],
  );
  // The Google Drive folder's row (officers), as on web: over a folder sync
  // made, or at the top of Documents for the connected folder itself when
  // its list leaves this officer out or the first pass hasn't made it yet,
  // so Disconnect never depends on seeing the folder.
  const driveConnection = useGoogleDriveStatus({ enabled: canManage }).data
    ?.connection;
  // Each row's tile wears its folder's hue, as web's rows do (#5576,
  // `documentFolderHues`): a hue names a folder, never a state.
  const folderHue = useMemo(
    () => documentFolderHues(folders.map((entry) => entry.name)),
    [folders],
  );
  // A lock on a file not everyone can see (#5216), by web's rule.
  const isLimited = useMemo(
    () =>
      limitedDocumentCheck(foldersQuery.data === undefined ? null : folders),
    [foldersQuery.data, folders],
  );
  const documents = useMemo(
    () =>
      selectDocuments(documentsQuery.data).filter(
        (doc) => !removedIds.has(doc.id),
      ),
    [documentsQuery.data, removedIds],
  );
  const filters = useMemo(
    () => ({
      uploader: pickedUploader,
      date: datePreset === null ? null : { preset: datePreset },
      kind,
      marks: markFilter,
    }),
    [pickedUploader, datePreset, kind, markFilter],
  );
  // Web's own hook (#3938): uploader names and the kept-pick rule, the
  // semester window, the ticking clock, the folder, then search, filters and
  // order.
  const {
    visible,
    uploaders,
    kinds,
    filters: applied,
    semesterKnown,
    filtering,
  } = useDocumentLibrary({
    documents,
    folder,
    search: deferredSearch,
    filters,
    sort,
    namesById: useMemberDisplayNames().byId,
    semesters: useSemesters().data,
    starred: starredDocuments,
    keep: held,
  });
  // On All with no search or filter the tiers are cards above the list, and
  // the list keeps its order; anywhere else they lead the list (#3934).
  const showCards = folder === null && !filtering && deferredSearch === "";
  // The tiers and the cards come from the builders web's `/documents` uses
  // too (`@repo/hooks/document-library`), so the two apps can't disagree.
  const rows = useMemo(
    () => (showCards ? visible : tierRows(visible, starredDocuments)),
    [visible, showCards, starredDocuments],
  );
  // A page of rows at a time (#6088): mounting one per file before the
  // screen painted is what kept a chapter with a few hundred on a blank
  // list. The next page is drawn as the reader nears the end of the shell's
  // scroll, and a new folder, search, filter or order starts over.
  const listKey = JSON.stringify([folder, deferredSearch, sort, filters]);
  const rowWindow = useRenderWindow(rows, listKey);
  const { showMore } = rowWindow;
  // One page per growth of the content: the scroll reports every 16 ms, and
  // several reports before the new rows lay out would add several pages.
  // Forgotten with each new list, whose first page may lay out at the very
  // height the last growth was asked at, and would then never grow.
  const grownAt = useRef(-1);
  useEffect(() => {
    grownAt.current = -1;
  }, [listKey]);
  const watchScroll = useCallback(
    (scroll: ScreenScroll) => {
      if (scroll.content === grownAt.current || !nearScrollEnd(scroll)) return;
      grownAt.current = scroll.content;
      showMore();
    },
    [showMore],
  );
  const cards = useMemo(
    () =>
      markedItems({
        folders,
        library: documents,
        shown: visible.map((row) => row.doc),
        starredFolders,
        starredDocuments,
      }),
    [documents, folders, visible, starredFolders, starredDocuments],
  );
  /*
    The folders as a tree (#5337), the way web's rail draws them
    (`document-folder-tree.ts`): pinned, then starred, then the rest (#3934),
    each folder followed by those under it. The Folder row of the filter
    sheet lists them in that order by their whole name ("Rush / 2024"), so a
    deep folder reads where it lives and its search finds any part of the
    path (#5569: the chip row that stepped through the tree is gone).
  */
  const folderOptions = useMemo(() => {
    const tiers = liftMarkedFolders(
      buildFolderTree(folders),
      (entry) => !!entry.pinned_at,
      (entry) => starredFolders.has(entry.id),
    );
    const flat: { value: string; label: string }[] = [];
    const walk = (nodes: FolderTreeNode<(typeof folders)[number]>[]) => {
      for (const node of nodes) {
        flat.push({ value: node.folder.name, label: node.folder.name });
        walk(node.children);
      }
    };
    walk([...tiers.pinned, ...tiers.starred, ...tiers.rest]);
    // A folder renamed, deleted or hidden while it is open stays a choice,
    // as a kept uploader or type does, so its chip names it and takes it off
    // rather than reading "Folder: " or vanishing with the list narrowed.
    if (folder !== null && !flat.some((option) => option.value === folder)) {
      flat.push({ value: folder, label: folder });
    }
    return flat;
  }, [folders, starredFolders, folder]);
  const folderNames = useMemo(
    () => new Set(folders.map((entry) => entry.name)),
    [folders],
  );
  // The folder the list is narrowed to, for its heading's ⋯ (Star and Pin).
  const openFolder = folder
    ? (folders.find((entry) => entry.name === folder) ?? null)
    : null;

  const markFailed =
    markFailure && markFailure.chapterId === (chapterId ?? null)
      ? markFailure.message
      : null;

  // The sheet presents once its target is set, so a press only sets state.
  // Each press makes a new target object, so the same row twice reopens it.
  function openActions(target: DocumentActionsTarget) {
    setActionsTarget(target);
  }
  useEffect(() => {
    if (actionsTarget) actionsSheetRef.current?.present();
  }, [actionsTarget]);

  function folderTarget(entry: {
    id: string;
    name: string;
    pinned_at?: string | null;
  }) {
    return {
      kind: "folder" as const,
      id: entry.id,
      name: entry.name,
      pinned: !!entry.pinned_at,
      starred: starredFolders.has(entry.id),
    };
  }

  // What a file's long press holds, spoken (#5563): the sheet's own rows.
  function documentHint(doc: MobileDocument): string {
    const target = documentTarget(doc);
    return documentActionsHint({
      canPin: canManage,
      canRename: !!target.canRename,
      canMove: !!target.canMove,
      canDelete: canManage && !target.fromDrive && !target.minutes,
    });
  }

  function documentTarget(doc: MobileDocument) {
    return {
      kind: "document" as const,
      id: doc.id,
      name: doc.title,
      pinned: !!doc.pinned_at,
      starred: starredDocuments.has(doc.id),
      fromDrive: isDriveCopy(doc),
      driveUrl: driveLink(doc),
      minutes: isMinutesDocument(doc),
      canUploadVersion: mayUploadNewVersion(doc, viewerId, {
        uploads: canUpload,
        manages: canManage,
      }),
      canRename: mayRenameDocument(doc, viewerId, { manages: canManage }),
      canMove: mayMoveDocument(doc, viewerId, {
        manages: canManage,
        folders: foldersQuery.data === undefined ? null : folders,
      }),
      folder: doc.folder ?? null,
    };
  }

  /*
    Rename and Move to folder (#5563), from a file's long-press sheet. Rename
    is its own sheet, mounted per file so it opens on that file's name; Move
    is the folder pick, an option sheet whose pick moves the file at once, as
    the Files app's Move does. A refusal comes back in the server's words.
  */
  const updateDocument = useUpdateDocument();
  const [renameTarget, setRenameTarget] =
    useState<DocumentActionsTarget | null>(null);
  const [moveTarget, setMoveTarget] = useState<DocumentActionsTarget | null>(
    null,
  );
  const moveSheetRef = useRef<BottomSheetModal>(null);
  useEffect(() => {
    if (moveTarget) moveSheetRef.current?.present();
  }, [moveTarget]);
  const moveOptions = useMemo(
    () => [
      { value: null, label: NO_FOLDER_LABEL },
      ...folders.map((entry) => ({ value: entry.name, label: entry.name })),
    ],
    [folders],
  );

  async function moveDocument(
    target: DocumentActionsTarget,
    to: string | null,
  ) {
    const from = target.folder ?? null;
    if (to === from) return;
    // Said before the move, as the spec asks: who sees it changes with its
    // folder's list (`spec/behavior/chapter-docs.md` § Rename and move).
    const doc = documents.find((row) => row.id === target.id);
    const note = doc ? moveAccessNote(doc, folders, from, to) : null;
    if (
      note &&
      !(await confirmAlert({
        title: `Move to ${to ?? NO_FOLDER_LABEL}?`,
        body: note,
        confirmLabel: "Move",
      }))
    ) {
      return;
    }
    try {
      await updateDocument.mutateAsync({ id: target.id, folder: to });
      AccessibilityInfo.announceForAccessibility(
        `Moved “${target.name}” to ${to ?? NO_FOLDER_LABEL.toLowerCase()}.`,
      );
    } catch (caught) {
      Alert.alert(
        "Couldn't move the file",
        errorCopy(caught, "Try again in a moment.", {
          serverWritesForMembers: true,
        }),
      );
    }
  }

  /**
   * Upload a new version (#6055): the system file picker (Photos on a build
   * without it), then the picked file goes onto this same document, which
   * keeps its name, folder, who can see it, pin and stars.
   */
  async function uploadVersion(target: DocumentActionsTarget) {
    const failedIn = chapterId ?? null;
    const setFailure = (message: string | null) =>
      setVersionFailures((current) => {
        const next = new Map(current);
        if (message === null) next.delete(target.id);
        else next.set(target.id, { chapterId: failedIn, message });
        return next;
      });
    setFailure(null);
    const picked = canPickFiles()
      ? await pickDocumentFile()
      : await pickDocumentPhoto();
    if (picked.status === "cancelled") return;
    if (picked.status === "refused") {
      setFailure(picked.reason);
      return;
    }
    setVersioningIds((current) => new Set(current).add(target.id));
    const result = await uploadDocumentVersion(picked.image, {
      requestUploadUrl: ({ filename, content_type, size_bytes }) =>
        requestVersionUpload.mutateAsync({
          id: target.id,
          filename,
          content_type,
          size_bytes,
        }),
      replace: (body) => replaceFile.mutateAsync({ id: target.id, ...body }),
    });
    setVersioningIds((current) => {
      const next = new Set(current);
      next.delete(target.id);
      return next;
    });
    if (result.status === "uploaded") {
      AccessibilityInfo.announceForAccessibility(
        `A new version of “${target.name}” is in the library.`,
      );
      return;
    }
    setFailure(
      `Couldn't upload a new version of “${target.name}”. ${result.reason}`,
    );
  }

  // `mutateAsync`, not `mutate` with per-call callbacks: TanStack runs a
  // `mutate` call's own `onError` only for the latest call on the hook, so a
  // star that failed while a second was in flight would fail silently.
  async function toggleStar(target: DocumentActionsTarget) {
    setMarkFailure(null);
    const next = !target.starred;
    if (target.kind === "document") hold(target.id);
    try {
      await setStar.mutateAsync({
        target: { kind: target.kind, id: target.id },
        starred: next,
      });
      AccessibilityInfo.announceForAccessibility(
        next ? `Starred “${target.name}”.` : `Unstarred “${target.name}”.`,
      );
    } catch (caught) {
      setMarkFailure({
        chapterId: chapterId ?? null,
        message: errorCopy(
          caught,
          `Couldn't ${next ? "star" : "unstar"} “${target.name}”. Try again in a moment.`,
        ),
      });
    }
  }

  async function togglePin(target: DocumentActionsTarget) {
    setMarkFailure(null);
    const next = !target.pinned;
    if (target.kind === "document") hold(target.id);
    try {
      await setPin.mutateAsync({
        target: { kind: target.kind, id: target.id },
        pinned: next,
      });
      AccessibilityInfo.announceForAccessibility(
        next
          ? `Pinned “${target.name}” for the chapter.`
          : `Unpinned “${target.name}”.`,
      );
    } catch (caught) {
      setMarkFailure({
        chapterId: chapterId ?? null,
        message: errorCopy(
          caught,
          `Couldn't ${next ? "pin" : "unpin"} “${target.name}”. Try again in a moment.`,
        ),
      });
    }
  }

  const uploader = applied.uploader;
  const deleteFailed =
    deleteFailure && deleteFailure.chapterId === (chapterId ?? null)
      ? deleteFailure.message
      : null;
  const versionFailed = [...versionFailures].filter(
    ([, failure]) => failure.chapterId === (chapterId ?? null),
  );

  // The empty state's way out (web's Clear filters): the search too, and
  // the folder stays, as web's does. Read off the sheet's rows, so a row
  // added there is cleared here too.
  function clearFilters() {
    setSearch("");
    clearFilterRows(narrowing);
  }

  // The latest tap's number, and whether a share sheet is already up.
  const latestOpen = useRef(0);
  const presenting = useRef(false);
  // Leaving s12 (back pops it) supersedes any tap still downloading, so its
  // sheet never comes up over the screen the member went to.
  useEffect(
    () => () => {
      latestOpen.current += 1;
    },
    [],
  );

  async function open(doc: MobileDocument) {
    // A meeting's minutes have no file (#5949): the row opens the minutes,
    // and never reaches the download or the share sheet.
    if (isMinutesDocument(doc)) {
      // It supersedes a file still downloading, whose sheet would otherwise
      // come up over the minutes.
      latestOpen.current += 1;
      setOpeningId(null);
      router.push({
        pathname: "/minutes-details",
        params: { id: doc.meeting_id },
      });
      return;
    }
    const id = doc.id;
    // One sheet at a time: iOS rejects a second presentation while one is
    // showing, which is a rejection worth not provoking rather than reporting.
    if (presenting.current) return;
    // Before that, the latest tap wins. A tap on another row while one is
    // still fetching its signed URL or downloading its file moves the spinner
    // to that row, and the earlier row's file is dropped when it lands rather
    // than presented over the document the member asked for since.
    const tap = ++latestOpen.current;
    const isLatest = () => tap === latestOpen.current;
    let presented = false;
    setOpenFailed(false);
    setOpeningId(id);
    try {
      const payload = await openDocument.mutateAsync(id);
      if (!isLatest()) return;
      const shared = await shareDocumentFile(id, payload, () => {
        if (!isLatest() || presenting.current) return false;
        presented = true;
        presenting.current = true;
        return true;
      });
      if (!shared && isLatest()) setOpenFailed(true);
    } catch {
      if (isLatest()) setOpenFailed(true);
    } finally {
      if (presented) presenting.current = false;
      if (isLatest()) setOpeningId(null);
    }
  }

  // Filed: the pending row holds until the list has re-read, so the document
  // arrives as the row goes instead of a beat later. A later upload's row is left alone.
  function uploaded(title: string) {
    AccessibilityInfo.announceForAccessibility(`“${title}” is in the library.`);
    const filed = pendingUpload;
    void documentsQuery.refetch().finally(() => {
      setPendingUpload((current) =>
        current === filed || current?.title === title ? null : current,
      );
    });
  }

  function confirmDelete(id: string, title: string) {
    Alert.alert(
      deleteDocumentTitle(title),
      DELETE_DOCUMENT_BODY,
      [
        { text: "Cancel", style: "cancel" },
        {
          text: DELETE_DOCUMENT_LABEL,
          style: "destructive",
          onPress: () => void remove(id, title),
        },
      ],
      { cancelable: true },
    );
  }

  async function remove(id: string, title: string) {
    setDeleteFailure(null);
    setDeletingIds((current) => new Set(current).add(id));
    try {
      await deleteDocument.mutateAsync(id);
      setRemovedIds((current) => new Set(current).add(id));
      AccessibilityInfo.announceForAccessibility(`“${title}” was deleted.`);
    } catch (caught) {
      // A refusal that names its reason (a read-only chapter, a file already
      // gone) says it; anything else is worth another try.
      setDeleteFailure({
        chapterId: chapterId ?? null,
        message: errorCopy(
          caught,
          `Couldn't delete “${title}”. Try again in a moment.`,
        ),
      });
    } finally {
      setDeletingIds((current) => {
        const next = new Set(current);
        next.delete(id);
        return next;
      });
    }
  }

  // The upload in flight, or the one that failed, heading the list. Same two
  // lines as a document row; when it files, the row goes and the document
  // takes its place in the chosen order (Name A–Z by default, so usually not
  // the top). "Uploading…" is the quiet caption, no spinner. A failure says
  // so in the destructive hue and reopens the sheet, which kept the draft.
  const pendingRow = pendingUpload ? (
    <ListRow
      key="pending-upload"
      // The file's tile, neutral until it is filed into its folder.
      leading={
        <LeadTile on="card">
          <DocumentsGlyph
            color={tokens.color.text.mutedForeground}
            size={LEAD_TILE_GLYPH}
          />
        </LeadTile>
      }
      label={pendingUpload.title}
      description={
        pendingUpload.failed ? "Didn't upload. Tap to try again." : "Uploading…"
      }
      descriptionTone={pendingUpload.failed ? "destructive" : "default"}
      accessibilityHint={pendingUpload.failed ?? undefined}
      onPress={
        pendingUpload.failed
          ? () => uploadSheetRef.current?.present()
          : undefined
      }
    />
  ) : null;

  function renderList() {
    if (documentsQuery.isPending) {
      // Document rows in the list's own section: a tile, a title and its
      // meta line.
      return (
        <SkeletonRegion label="Loading chapter documents">
          <ListSection>
            {Array.from({ length: 4 }, (_, index) => (
              <ListRowSkeleton
                key={index}
                index={index}
                description
                leading={<LeadTileSkeleton size="row" />}
              />
            ))}
          </ListSection>
        </SkeletonRegion>
      );
    }
    if (documentsQuery.isError && documentsQuery.data === undefined) {
      return (
        <ErrorState
          title="Couldn't load documents"
          body={describeLoadFailure(documentsQuery.error)}
          onRetry={() => void documentsQuery.refetch()}
          isRetrying={documentsQuery.isFetching}
        />
      );
    }
    if (rows.length === 0 && !pendingRow) {
      // Empty-states plan rule 7: one line where the rows would be. A search
      // or filter that matched nothing says so and offers the way out: inside
      // a folder, widening to every folder (the search and filters
      // stay); otherwise clearing them, as web's Clear filters does.
      // Uploading lives on the screen's + (writing.md § Chapter Documents).
      // The Minutes filter alone, where the Minutes screen and a minutes
      // page's back land (#5949): a chapter with none filed has nothing
      // filtered out, so it says what will be filed here and, to a member
      // who records minutes, offers the +'s New minutes (#6281).
      if (
        kind === "minutes" &&
        !folder &&
        !deferredSearch &&
        narrowing.length === 1
      ) {
        return minutesEmpty.emptyState;
      }
      if (filtering) {
        const what = deferredSearch ? `“${deferredSearch}”` : "these filters";
        return folder ? (
          <InlineNote
            action={{
              label: "Search all files",
              onPress: () => setFolder(null),
            }}
          >
            {`Nothing in ${folder} matches ${what}.`}
          </InlineNote>
        ) : (
          <InlineNote
            action={{
              label:
                deferredSearch && narrowing.length === 0
                  ? "Clear search"
                  : "Clear filters",
              onPress: clearFilters,
            }}
          >
            {`No documents match ${what}.`}
          </InlineNote>
        );
      }
      return (
        <InlineNote>
          {folder ? `Nothing in ${folder} yet.` : "No documents yet."}
          {canUpload ? " Tap + to upload one." : null}
        </InlineNote>
      );
    }
    return (
      <ListSection>
        {pendingRow}
        {rowWindow.shown.map((row) => (
          <ListRow
            key={row.doc.id}
            leading={
              <DocumentTile doc={row.doc} hue={folderHue(row.doc.folder)} />
            }
            label={row.doc.title}
            description={documentMeta(row)}
            accessibilityHint={documentOpenHint(row.doc)}
            // Only the row being opened, or deleted, shows it. The others
            // stay as they are and take a tap, which moves the spinner to
            // them (`open`).
            busy={
              row.doc.id === openingId ||
              versioningIds.has(row.doc.id) ||
              deletingIds.has(row.doc.id)
            }
            onPress={() => void open(row.doc)}
            // Star for everyone; Pin and Delete for `chapter_docs:manage`
            // (#3934). The row's pin or star shows in its label's tail.
            onLongPress={() => openActions(documentTarget(row.doc))}
            longPressLabel={documentHint(row.doc)}
            trailing={
              <DocumentMarks
                limited={isLimited(row.doc)}
                fromDrive={isDriveCopy(row.doc)}
                pinned={!!row.doc.pinned_at}
                starred={starredDocuments.has(row.doc.id)}
              />
            }
            accessibilityValue={
              [
                isMinutesDocument(row.doc) ? MINUTES_SPOKEN_KIND : null,
                isLimited(row.doc) ? LIMITED_LABEL : null,
                row.doc.pinned_at ? "Pinned for the chapter" : null,
                starredDocuments.has(row.doc.id) ? "Starred" : null,
              ]
                .filter(Boolean)
                .join(", ") || undefined
            }
          />
        ))}
      </ListSection>
    );
  }

  /*
    One Filters chip beside the search, opening one sheet (#5569, Paul's
    critique of two clipped chip rows and four sheets): Folder, then web's
    Filters menu in its order and words (`documentFilterRows`), Sort apart,
    as Files and Google Drive keep theirs behind one control. What is on
    shows as removable chips under the search.
  */
  const filterRows = documentFilterRows({
    folder: { options: folderOptions, value: folder, onChange: setFolder },
    uploader: {
      options: uploaders,
      value: uploader,
      onChange: setPickedUploader,
    },
    date: { value: datePreset, semesterKnown, onChange: setDatePreset },
    kind: { options: kinds, value: kind, onChange: setKind },
    marks: { value: markFilter, onChange: setMarkFilter },
    sort: { value: sort, onChange: setSort },
  });
  const filterCount = filtersOn(filterRows).length;
  // The filters that narrow the list beyond its folder, for the empty state.
  const narrowing = filtersOn(filterRows).filter((row) => row.key !== "folder");
  const listTitle = folder ?? "All documents";
  const listCount = documentsQuery.isSuccess
    ? `${visible.length} ${visible.length === 1 ? "document" : "documents"}`
    : null;

  return (
    <ScreenScrollWatchProvider value={watchScroll}>
      <ScreenShell
        back={BACK_TO_YOU}
        refresh={refresh}
        createAction={
          canUpload
            ? {
                label: "Upload document",
                hint: "Opens a sheet to upload a file or a photo to the library.",
                onPress: () => uploadSheetRef.current?.present(),
              }
            : undefined
        }
        title={SECTION_NAMES.resources}
      >
        <View style={styles.searchLine}>
          <View style={styles.searchField}>
            <SearchField
              value={search}
              onChangeText={setSearch}
              placeholder="Search documents"
              accessibilityLabel="Search documents"
              searchGlyph
            />
          </View>
          <Chip
            accessibilityRole="button"
            accessibilityState={{}}
            accessibilityLabel={
              filterCount > 0 ? `Filters, ${filterCount} on` : "Filters"
            }
            accessibilityHint="Opens the folder, filters and order."
            label={filterCount > 0 ? `Filters · ${filterCount}` : "Filters"}
            mark={
              <SlidersGlyph
                color={
                  filterCount > 0
                    ? tokens.color.text.foreground
                    : tokens.color.text.mutedForeground
                }
                size={14}
              />
            }
            on={filterCount > 0}
            quiet
            onPress={() => filterSheetRef.current?.present()}
          />
        </View>
        <ActiveFilterChips filters={filterRows} />

        {openFailed ? (
          <Text style={styles.errorNote}>
            That document couldn&apos;t be opened. Try again in a moment.
          </Text>
        ) : null}
        {starsQuery.isError ? (
          <Text accessibilityLiveRegion="polite" style={styles.errorNote}>
            Couldn&apos;t load your stars. Pull down to try again.
          </Text>
        ) : null}
        {markFailed ? (
          <Text accessibilityLiveRegion="polite" style={styles.errorNote}>
            {markFailed}
          </Text>
        ) : null}
        {deleteFailed ? (
          <Text accessibilityLiveRegion="polite" style={styles.errorNote}>
            {deleteFailed}
          </Text>
        ) : null}
        {versionFailed.map(([id, failure]) => (
          <Text
            key={id}
            accessibilityLiveRegion="polite"
            style={styles.errorNote}
          >
            {failure.message}
          </Text>
        ))}

        {showCards &&
        !documentsQuery.isPending &&
        !(documentsQuery.isError && documentsQuery.data === undefined) ? (
          <MarkedCards
            pinned={cards.pinned}
            starred={cards.starred}
            folderNames={folderNames}
            isStarred={(item) =>
              item.kind === "folder"
                ? starredFolders.has(item.folder.id)
                : starredDocuments.has(item.doc.id)
            }
            isLimited={(item) =>
              item.kind === "folder"
                ? !!item.folder.who_can_see
                : isLimited(item.doc)
            }
            openingId={openingId}
            deletingIds={deletingIds}
            actionsLabel={(item) =>
              item.kind === "folder" ? folderHint : documentHint(item.doc)
            }
            onOpenFolder={setFolder}
            onOpenDocument={(doc) => void open(doc)}
            onActions={(item) =>
              openActions(
                item.kind === "folder"
                  ? folderTarget(item.folder)
                  : documentTarget(item.doc),
              )
            }
          />
        ) : null}

        {canManage ? (
          <DriveFolderRow
            folder={
              folder
                ? folders.find((entry) => entry.name === folder)
                : driveConnection &&
                    !folders.some(
                      (entry) =>
                        entry.drive_folder_id === driveConnection.folder_id,
                    )
                  ? {
                      name: driveConnection.folder_name,
                      drive_folder_id: driveConnection.folder_id,
                    }
                  : undefined
            }
          />
        ) : null}
        {/*
          The list's heading names what it holds, as web's does: All
          documents, or the folder it is narrowed to, with the count. Inside a
          folder its ⋯ opens the folder's Star and Pin, which the folder chips'
          long press held until #5569.
        */}
        <View style={styles.listHeader}>
          {/* Shrinks, so a long synced path wraps and the ⋯ stays on screen. */}
          <View style={styles.listTitle}>
            <SectionHeader count={listCount}>{listTitle}</SectionHeader>
          </View>
          {openFolder?.who_can_see ? (
            // The lock the folder's chip wore (#5216), said aloud here.
            <View
              accessible
              accessibilityLabel={LIMITED_LABEL}
              style={styles.headingMark}
            >
              <LimitedMark color={tokens.color.text.mutedForeground} />
            </View>
          ) : null}
          {openFolder ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`${openFolder.name} actions`}
              accessibilityHint={folderHint}
              hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
              onPress={() => openActions(folderTarget(openFolder))}
              style={({ pressed }) => (pressed ? styles.pressed : null)}
            >
              <MoreGlyph color={tokens.color.text.mutedForeground} size={20} />
            </Pressable>
          ) : null}
        </View>
        {renderList()}

        <FilterSheet
          ref={filterSheetRef}
          title="Filter documents"
          filters={filterRows}
          showLabel={`Show ${visible.length} ${visible.length === 1 ? "document" : "documents"}`}
        />

        <DocumentActionsSheet
          ref={actionsSheetRef}
          target={actionsTarget}
          canManage={canManage}
          onToggleStar={(target) => void toggleStar(target)}
          onTogglePin={(target) => void togglePin(target)}
          onDelete={(target) => confirmDelete(target.id, target.name)}
          onUploadVersion={(target) => void uploadVersion(target)}
          onRename={setRenameTarget}
          onMove={setMoveTarget}
          // The Drive app when it's installed (its links are universal
          // links), the browser otherwise.
          onOpenInDrive={(url) =>
            void Linking.openURL(url).catch(() =>
              Alert.alert("Couldn't open Google Drive."),
            )
          }
        />

        <OptionSheet
          ref={moveSheetRef}
          title={MOVE_DOCUMENT_TITLE}
          options={moveOptions}
          selected={moveTarget?.folder ?? null}
          searchPlaceholder="Find a folder"
          onSelect={(value) => {
            if (moveTarget) void moveDocument(moveTarget, value);
          }}
          onDismiss={() => setMoveTarget(null)}
        />
        {renameTarget ? (
          <RenameDocumentSheet
            key={renameTarget.id}
            name={renameTarget.name}
            onSubmit={async (title) => {
              await updateDocument.mutateAsync({ id: renameTarget.id, title });
            }}
            onClosed={() => setRenameTarget(null)}
          />
        ) : null}

        {canUpload ? (
          <UploadDocumentSheet
            // A new sheet per chapter: a kept draft belongs to the chapter it
            // was started in, and a retry the sheet holds after a failed
            // confirm names a path minted under the chapter it was sent from.
            key={chapterId ?? "no-chapter"}
            ref={uploadSheetRef}
            folders={folders}
            initialFolder={folder}
            onUploaded={uploaded}
            onPending={setPendingUpload}
            // Kept past this screen (#4593): going back and coming here again
            // opens Upload on the draft left in it.
            keptDraft="documents-upload"
          />
        ) : null}
        {minutesEmpty.sheets}
      </ScreenShell>
    </ScreenScrollWatchProvider>
  );
}

/**
 * A row's tile in its folder's hue, as web's rows lead (#5576): the file
 * glyph on a file, the minutes glyph on a meeting's minutes (#5949), so a row
 * that opens a record reads apart from one that opens a file before its line
 * is read. Decoration to a screen reader, which hears the row's value.
 */
function DocumentTile({ doc, hue }: { doc: MobileDocument; hue: string }) {
  const Glyph = isMinutesDocument(doc) ? MinutesGlyph : DocumentsGlyph;
  return (
    <LeadTile on="card" hue={hue}>
      <Glyph color={hue} size={LEAD_TILE_GLYPH} />
    </LeadTile>
  );
}

function createStyles(tokens: SignetTokens) {
  return StyleSheet.create({
    // The search takes the line; the Filters chip keeps its own width.
    searchLine: {
      flexDirection: "row",
      alignItems: "center",
      gap: tokens.spacing.sm,
    },
    searchField: {
      flex: 1,
    },
    // The ⋯ on the heading's line, at its end.
    listHeader: {
      flexDirection: "row",
      alignItems: "flex-end",
      gap: tokens.spacing.sm,
    },
    listTitle: {
      flex: 1,
      minWidth: 0,
    },
    headingMark: {
      paddingBottom: tokens.spacing.xs,
    },
    pressed: {
      opacity: 0.7,
    },
    errorNote: {
      ...typeRole(tokens.typography.role.caption),
      color: tokens.color.semantic.destructive,
      paddingHorizontal: tokens.spacing.xs,
    },
  });
}
