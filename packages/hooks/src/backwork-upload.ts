import {
  backworkCourseCode,
  backworkTerm,
  isUnredactedStudentCopy,
} from "@repo/validation";
import type { BackworkDraft } from "./use-backwork";

/**
 * Backwork's bulk upload in the new look (3C13, #7305; board
 * P3HBackworkUpload): the files with a state each, the one in hand described
 * beside them, and Publish greyed until something can be published. The
 * behaviour is today's (`spec/behavior/backwork.md` § PDF Redaction, § Drafts
 * and the Review Table, § AI Fill); this module holds its words and how a
 * row reads, so they are tested apart from the page.
 */

export const BACKWORK_UPLOAD_WORDS = {
  title: "Upload backwork",
  back: "Backwork",
  files: "Files",
  /** "5 · 1 ready" (the board's count). */
  fileCount: (total: number, ready: number) =>
    `${total.toLocaleString("en-US")} · ${ready.toLocaleString("en-US")} ready`,
  addFiles: "Add files",
  addFolder: "Add a folder",
  dropHere: "Drop files or folders here",
  dropLine:
    "Each one is described, then saved as a draft only you can see. Names are blacked out on a PDF on this device before anything uploads.",
  chooseFiles: "Choose files",
  /** A queue item's state, as its row's meta line and symbol's word. */
  loading: "Loading",
  needsDetails: "Needs its details",
  uploading: "Uploading",
  saving: "Saving",
  couldntUpload: "Couldn't upload.",
  /** A failed file's status mark; the reason stays on its line. */
  uploadFailed: "Upload failed",
  /** A file that isn't a PDF failed after Upload closed, so its row is gone (#7835). */
  otherFailedOffPage: "A backwork file didn't upload. Drop it on Upload again.",
  couldntOpen: "Couldn't open it",
  tryAgain: "Try again",
  remove: "Remove from upload",
  skip: "Skip",
  saveAndNext: "Save and next",
  saveTheRest: "Save all the rest",
  saveTheRestLine:
    "Saves this and every document left with the boxes found for it and these details. Each one waits for you to check its pages.",
  savingTheRest: (left: number) =>
    `Saving the rest: ${left.toLocaleString("en-US")} left`,
  savingTheRestLine:
    "Each is boxed where names and IDs were found and saved as a draft only you can see.",
  stoppedAt: (name: string) => `Stopped at ${name}`,
  skipAndGoOn: "Skip it and go on",
  stop: "Stop and open them one by one",
  allCaughtUp: "All caught up",
  allCaughtUpLine: "Check the drafts and publish them, or add more files.",
  finishing: "Finishing the last uploads",
  finishingLine: "You can add more files while these finish.",
  /**
   * A file that isn't a PDF (#7835): it can't be boxed in the browser, so
   * it is saved as it is, a draft that can't be a Student copy, as today's
   * one-file upload files it.
   */
  notPdfMeta: "Saved as it is, without boxes",
  notPdfRefused: (reason: "type" | "size", limit: string) =>
    reason === "size"
      ? `Over ${limit}, the most Backwork takes`
      : "Unsupported file type",
  /** What happens to the file, under the details. */
  flattens:
    "This copy is flattened on this device with the boxes burned in, and only that is uploaded, named after the title. The title starts as the file's name, so make sure it doesn't name a student.",
  asIs: "Uploads as it is. Add a box or mark it a Student copy to flatten it.",
  /** The editor. */
  pages: "Pages",
  pageOf: (page: number, pages: number) => `Page ${page} of ${pages}`,
  previousPage: "Previous page",
  nextPage: "Next page",
  undo: "Undo",
  deleteBox: "Delete box",
  copyBoxes: "Copy boxes to every page",
  pageImage: (page: number) => `Page ${page}`,
  overlay:
    "Drag to cover a name or ID. Select a box to move, resize or delete it.",
  pageFailed: "This page couldn't be shown.",
  loadingPdf: "Loading the PDF",
  searching: "Looking for names and IDs to box",
  boxCount: (total: number, onPage: number) =>
    total === 0
      ? "No boxes yet. Drag over a name, student ID or anything else to hide."
      : `${total} ${total === 1 ? "box" : "boxes"} in this document, ${onPage} on this page.`,
  /** The details, as the board names them. */
  titleField: "Title",
  department: "Department",
  courseNumber: "Course number",
  professor: "Professor",
  semester: "Semester",
  year: "Year",
  kind: "Kind",
  number: "Number",
  copy: "Copy",
  tags: "Tags",
  tagsHint: "Comma separated",
  none: "None",
  pick: "Pick",
  /** A draft, open beside the list. */
  aiFilled: (label: string) => `${label}, filled in by AI`,
  redactedLine: "Names blacked out on your device",
  asIsLine: "Uploaded as it is",
  readingFile: "Reading the file",
  unreadable: "Couldn't read this file. Fill it in by hand.",
  checkPages: "Check pages",
  checkPagesTitle: (label: string) => `Check pages: ${label}`,
  checkPagesLine: (redacted: boolean) =>
    `${
      redacted
        ? "This is the file as your chapter would get it, with the suggested boxes already burned in."
        : "No names or IDs were found to box, so this is your original file."
    } Page through it and box any name, ID or signature that still shows.`,
  checkAdded: (added: number, redacted: boolean) =>
    added === 0
      ? redacted
        ? "Nothing to add? It's ready for the AI fill and to publish."
        : "Nothing to add? It's ready to publish as it is."
      : `${added} new ${added === 1 ? "box" : "boxes"}. The file is flattened again on this device before it's saved.`,
  looksRight: "Looks right",
  saveBoxes: "Save boxes",
  cancel: "Cancel",
  close: "Close",
  deleteDraft: "Delete draft",
  cantOpenDraft: "Couldn't open this draft's file. Close it and try again.",
  /** Select mode over the drafts, to set one field on several. */
  select: "Select",
  doneSelecting: "Done",
  selectDraft: (label: string) => `Select ${label}`,
  selected: (count: number) => `${count.toLocaleString("en-US")} selected`,
  setFor: "Set for selected",
  setField: "Field",
  setValue: "To",
  blankClears: "Blank clears it",
  apply: "Apply",
  /** Publish, in the header (the board's "Publish 5 documents"). */
  publish: (count: number) =>
    count === 0
      ? "Publish"
      : `Publish ${count.toLocaleString("en-US")} ${count === 1 ? "document" : "documents"}`,
  publishSelected: (count: number) =>
    `Publish ${count.toLocaleString("en-US")} selected`,
  nothingToPublish: "No saved documents",
  checkFirst: "Drafts not checked",
  pickCopyFirst: "Copy not picked",
  draftsOnlyYou: (count: number) =>
    `${count.toLocaleString("en-US")} ${count === 1 ? "draft" : "drafts"}. Only you can see ${count === 1 ? "it" : "them"} until you publish.`,
  aiConsent:
    "Turn on Frapp Intelligence to have drafts filled in from their pages.",
  aiChapterOff:
    "Frapp Intelligence is off for your chapter, so drafts aren't filled in for you.",
  aiFilling: (count: number) =>
    `Filling in ${count === 1 ? "1 draft" : `${count.toLocaleString("en-US")} drafts`} from ${count === 1 ? "its" : "their"} pages. Check what it fills before you publish.`,
  aiMarked:
    "Fields marked \u201cfilled in by AI\u201d were read from the file. Check them before you publish.",
  uncheckedLine: (count: number) =>
    count === 1
      ? "1 draft was saved without opening it. Check its pages before it's filled in or published."
      : `${count.toLocaleString("en-US")} drafts were saved without opening them. Check their pages before they're filled in or published.`,
  cantLoadDrafts: "Your drafts didn't load",
  /** Asked before a chapter switch or sign-out drops what isn't uploaded. */
  dropTitle: "Drop documents that aren't uploaded?",
  dropSwitch: "Switch chapters",
  dropSignOut: "Sign out",
  cantCheckRole: "Couldn't check whether you can upload backwork",
  noChapter: "Pick a chapter to upload backwork to it.",
  noRole: "Your role can't upload backwork. Ask an officer who manages roles.",
} as const;

/** How a queue item's row reads: its line and its symbol. */
export type BackworkUploadRowState = {
  meta: string;
  symbol: "done" | "waiting" | "absent";
};

/**
 * A file not yet saved, by the queue's status (`lib/bulk-upload/queue.ts`):
 * the board's "Needs its details", "Uploading" and "Couldn't upload. Try it
 * again.", with a clock while it waits and a cross when it failed.
 */
export function queueRowState(
  status:
    | "queued"
    | "preparing"
    | "ready"
    | "waiting"
    | "finishing"
    | "done"
    | "failed",
  failedStage: "prepare" | "finish" | null | undefined,
): BackworkUploadRowState {
  switch (status) {
    case "queued":
    case "preparing":
      return { meta: BACKWORK_UPLOAD_WORDS.loading, symbol: "waiting" };
    case "ready":
      return { meta: BACKWORK_UPLOAD_WORDS.needsDetails, symbol: "waiting" };
    case "waiting":
    case "finishing":
      return { meta: BACKWORK_UPLOAD_WORDS.uploading, symbol: "waiting" };
    case "done":
      return { meta: BACKWORK_UPLOAD_WORDS.saving, symbol: "done" };
    case "failed":
      return {
        meta:
          failedStage === "finish"
            ? BACKWORK_UPLOAD_WORDS.uploadFailed
            : BACKWORK_UPLOAD_WORDS.couldntOpen,
        symbol: "absent",
      };
  }
}

/**
 * A saved draft's line: its course, type and number, and term (the board's
 * "Chemistry 101 · Exam 2 · Fall 2025"), or "Needs its details" while it has
 * none of them.
 */
export function draftRowMeta(draft: BackworkDraft): string {
  const f = draft.draft_fields ?? {};
  const course = backworkCourseCode(
    f.department_code ?? null,
    f.course_number ?? null,
  );
  const type = f.assignment_type
    ? f.assignment_number != null
      ? `${f.assignment_type} ${f.assignment_number}`
      : f.assignment_type
    : null;
  const term = backworkTerm({
    semester: f.semester ?? null,
    year: f.year ?? null,
  });
  const line = [course, type, term].filter(Boolean).join(" · ");
  return line || BACKWORK_UPLOAD_WORDS.needsDetails;
}

/**
 * Whether a draft waits for its copy to be picked before it can be published:
 * one uploaded as it is (a file that isn't a PDF, #7835) with no copy yet.
 * A blank copy could be an unmarked Student copy, filed unredacted, so it is
 * never published as one; today's one-file sheet refused it the same way
 * (#3509). Publishing leaves it out, as it does a draft whose pages wait.
 */
export function draftNeedsCopy(draft: BackworkDraft): boolean {
  return !draft.is_redacted && !draft.draft_fields?.document_variant;
}

/**
 * A draft's state: ready to publish, waiting for its page check (#5252), or
 * held by why it can't be published (`failure` is the reason its last
 * publish was refused). `word` is the row's line; `mark` is its status
 * symbol's hover word, which names the state and leaves the why to the line
 * (spec/ui/design-system/frapp-ui.md § HoverWord).
 */
export function draftRowState(
  draft: BackworkDraft,
  failure: string | null,
): { symbol: "done" | "waiting" | "absent"; word: string; mark: string } {
  if (draft.draft_fields?.pages_unchecked) {
    return {
      symbol: "waiting",
      word: "Check its pages before you publish it.",
      mark: "Pages not checked",
    };
  }
  if (draftNeedsCopy(draft)) {
    const word = BACKWORK_UPLOAD_WORDS.pickCopyFirst;
    return { symbol: "waiting", word, mark: word };
  }
  const blocker =
    failure ??
    (isUnredactedStudentCopy(
      draft.draft_fields?.document_variant,
      draft.is_redacted,
    )
      ? "Uploaded as-is, so it can't be a Student copy."
      : null);
  if (blocker)
    return { symbol: "absent", word: blocker, mark: "Can't publish" };
  return { symbol: "done", word: "Ready to publish", mark: "Ready to publish" };
}

/**
 * Why Publish can't be pressed, or null: nothing saved yet, or every draft
 * still waits for its page check.
 */
export function publishUnmet(
  draftCount: number,
  publishable: number,
): string | null {
  if (draftCount === 0) return BACKWORK_UPLOAD_WORDS.nothingToPublish;
  if (publishable === 0) return BACKWORK_UPLOAD_WORDS.checkFirst;
  return null;
}
