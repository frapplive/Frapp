import { codeOf, statusOf } from "@repo/api-sdk";
import {
  countBoxes,
  joinBoxes,
  type Box,
  type BoxesByPage,
  type FoundBox,
} from "@repo/redact/geometry";
import {
  BACKWORK_UNSURE_KEYS,
  MAX_BACKWORK_DRAFT_BATCH,
  MAX_BACKWORK_NAME_PAGES,
  MAX_BACKWORK_SORT_FILES,
  MAX_BACKWORK_SORT_PATH,
  MAX_BACKWORK_SORT_TEXT,
  MAX_BACKWORK_UPLOAD_BATCH,
  MAX_BACKWORK_UPLOAD_BYTES,
  MAX_BACKWORK_UPLOAD_LABEL,
  backworkAsksCopy,
  mimeForUploadFile,
  type BackworkUnsureKey,
} from "@repo/validation";
import type { BackworkCourseFields } from "./backwork-fields";
import { guessFromPath } from "./backwork-file-name";
import { MemberFacingError, errorCopy } from "./error-copy";
import { signedUploadTimeoutMs } from "./put-signed-upload";
import { waitOutRateLimit } from "./rate-limit-waits";
import { createBatcher } from "./upload-batcher";
import { within } from "./upload-stall";
import type { BackworkDraft, BackworkDraftFields } from "./use-backwork";

/**
 * Backwork's upload (`spec/behavior/backwork.md` § Sorting an upload): a
 * folder of files read on the uploader's device, sorted by Frapp Intelligence,
 * their names covered, and each saved as a draft only they can see. One of
 * these holds everything on the Upload page, on web and on the phone, and
 * outlives the page.
 *
 * Nothing here draws or touches a file. Reading, covering and sending bytes is
 * the `device`'s, which web and the phone each have their own of.
 */

/** A file as its device holds it. */
export type BackworkFile = {
  name: string;
  /** Its folders and name, as they were on the device. */
  path: string;
  size: number;
  /** The type Backwork's allowlist gives it, never the browser's. */
  contentType: string;
};

export type BackworkRead = {
  hash: string;
  /** Each page, or null for a file whose pages can't be covered here. */
  pages: { width: number; height: number; chars: number }[] | null;
  found: Record<number, FoundBox[]>;
  /** Its opening words, without the covered ones. */
  words: string;
  /** Its path without anyone's name. */
  path: string;
};

/** What goes up: bytes on web, a file on the phone. */
export type BackworkBody = { body: unknown; size: number; hash: string };

export type BackworkDevice<F extends BackworkFile> = {
  read(
    file: F,
    options: { maxWords: number; signal: AbortSignal },
  ): Promise<BackworkRead>;
  /** A page as a base64 JPEG, for a page that has no text. */
  picture(
    file: F,
    page: number,
    signal: AbortSignal,
  ): Promise<{ image: string; width: number; height: number }>;
  /** A new PDF with the boxes burned in. */
  cover(
    file: F,
    boxes: BoxesByPage,
    options: { smaller: boolean; signal: AbortSignal },
  ): Promise<BackworkBody>;
  original(file: F): Promise<unknown>;
  put(input: {
    signedUrl: string;
    body: unknown;
    contentType: string;
    signal: AbortSignal;
  }): Promise<void>;
  /** The stored file of a draft saved earlier, fetched when it is opened. */
  stored(draft: { id: string; name: string; contentType: string }): F;
  /** Nothing on the page shows this file any more. */
  forget(file: F): void;
};

type Ticket = { signedUrl: string; storagePath: string };

export type BackworkSave = BackworkDraftFields & {
  storage_path: string;
  file_hash: string;
  is_redacted: boolean;
  draft: true;
  pages_checked?: boolean;
};

type SaveResult = {
  storage_path: string;
  resource?: BackworkDraft;
  error?: string;
};

type PagePicture = {
  ref: string;
  image: string;
  width: number;
  height: number;
};

/** Where the names are on a page, each box as a share of it. */
type PageNames = {
  ref: string;
  boxes: Box[];
  sure: boolean;
  filled_in: boolean;
  heading: string | null;
};

type Answered<T> = T & {
  status: "ok" | "refused" | "unavailable" | "invalid_output";
};

/** The API, as the batch calls it. Each throws on anything but a 2xx. */
export type BackworkCalls = {
  links(
    files: { filename: string; content_type: string; size_bytes?: number }[],
  ): Promise<Ticket[]>;
  save(files: BackworkSave[]): Promise<SaveResult[]>;
  sort(body: {
    files: { ref: string; path: string; text?: string }[];
    course?: string;
  }): Promise<
    Answered<{
      files: {
        ref: string;
        fields: BackworkDraftFields;
        unsure: BackworkUnsureKey[];
      }[];
    }>
  >;
  findNames(pages: PagePicture[]): Promise<Answered<{ pages: PageNames[] }>>;
  edit(drafts: { id: string; fields: BackworkDraftFields }[]): Promise<unknown>;
  check(
    id: string,
    replacement?: {
      storage_path: string;
      file_hash: string;
      pages_checked: boolean;
    },
  ): Promise<unknown>;
  remove(id: string): Promise<unknown>;
  /** The drafts as the server has them now. */
  drafts(): Promise<BackworkDraft[]>;
};

export type BackworkBatchDeps<F extends BackworkFile> = {
  device: BackworkDevice<F>;
  calls: () => BackworkCalls;
  /** Throws once the batch's chapter or account isn't the one in use. */
  guard: () => void | Promise<void>;
  /** A change that didn't reach the server and was put back. */
  onChangeLost: (error: unknown) => void;
  /** Files were saved: read the drafts again, for `adopt`. */
  onSaved: () => void;
  sleep?: (ms: number) => Promise<void>;
};

type BackworkStage = "reading" | "sorting" | "saving" | "saved" | "failed";

/** One file on the page. */
export type BackworkItem<F extends BackworkFile = BackworkFile> = {
  id: string;
  file: F;
  stage: BackworkStage;
  /** Why it failed, in words to show. */
  reason: string | null;
  /** Trying again could work. */
  retryable: boolean;
  fields: BackworkDraftFields;
  /** The details among `fields` that are guesses. */
  unsure: readonly BackworkUnsureKey[];
  /** Names can be covered on it. */
  coverable: boolean;
  /** How many pages it has, or null until it is read. */
  pages: number | null;
  boxes: BoxesByPage;
  /** A page needs a person's eyes before it can be published. */
  look: boolean;
  /** The first page that does, when this page is the one that read it. */
  lookAt: number | null;
  /** Names are covered on the file as it is stored. */
  covered: boolean;
  /** Its covered copy is being made again. */
  covering: boolean;
  draftId: string | null;
  /** Why the last Publish left it behind. */
  refusal: string | null;
};

/** Whether the upload AI is there: `ask` waits for this member's own yes. */
export type BackworkSorting = "on" | "ask" | "off" | "failed";

/** A file Backwork doesn't take, turned away as it was added. */
export type BackworkTurnedAway = { id: string; name: string; reason: string };

export type BackworkBatchState<F extends BackworkFile = BackworkFile> = {
  items: readonly BackworkItem<F>[];
  turnedAway: readonly BackworkTurnedAway[];
  sorting: BackworkSorting;
  /** The files on their way, and how many are done; null when none are. */
  progress: { done: number; total: number } | null;
};

/** A file that will be turned down again however often it is sent. */
class Refused extends MemberFacingError {}

/** What the batch keeps about a file that no screen shows. */
type Behind = {
  read: BackworkRead | null;
  /** What a person set, which no guess replaces. */
  own: Set<keyof BackworkDraftFields | "boxes" | "look">;
  sorted: boolean;
  /** Scanned pages the AI has read, and whether it was sure of each. */
  seen: Map<number, { sure: boolean; filledIn: boolean }>;
  heading: string | null;
  /** The class the page was opened from when it was added. */
  course: string | null;
  /** What the server has, once it is a draft. */
  saved: {
    fields: BackworkDraftFields;
    unsure: readonly BackworkUnsureKey[];
    look: boolean;
    boxes: BoxesByPage;
  } | null;
  abort: AbortController;
};

/** Files read side by side. Each holds a whole PDF in memory. */
const READING = 3;
const COVERING = 2;
const UPLOADING = 6;
/** Pages drawn and read side by side: two calls' worth. */
const LOOKING = 2 * MAX_BACKWORK_NAME_PAGES;
/** Fewer characters than this on a page, and it is a picture of a page. */
const SCAN_CHARS = 20;
/** Pages of one scan that are read for names; past it a person looks. */
const MAX_PAGES_READ = 40;
/** Edits and boxes wait this long for the next one before they are sent. */
const EDIT_WAIT_MS = 400;
const COVER_WAIT_MS = 1_500;
const READ_MS = 120_000;

const coverMs = (pages: number) => 60_000 + pages * 20_000;

const FIELD_KEYS = [
  "title",
  "department_code",
  "course_number",
  "course_name",
  "professor_name",
  "year",
  "semester",
  "assignment_type",
  "assignment_number",
  "document_variant",
  "tags",
] as const satisfies readonly (keyof BackworkDraftFields)[];

/** The fields each unsure key stands for. */
export const UNSURE_FIELDS: Record<
  BackworkUnsureKey,
  readonly (keyof BackworkDraftFields)[]
> = {
  department_code: ["department_code", "course_number"],
  professor_name: ["professor_name"],
  semester: ["semester", "year"],
  assignment_type: ["assignment_type"],
  document_variant: ["document_variant"],
};

export class BackworkBatch<F extends BackworkFile = BackworkFile> {
  private items: BackworkItem<F>[] = [];
  private readonly behind = new Map<string, Behind>();
  private turnedAway: readonly BackworkTurnedAway[] = [];
  private sorting: BackworkSorting = "on";
  private readonly running = new Set<string>();
  /** Files started since the page last had none on their way. */
  private wave = 0;
  private state: BackworkBatchState<F>;
  private readonly listeners = new Set<() => void>();
  private nextId = 0;
  private stopped = false;
  /** Draft ids a list from the server has shown, so one that goes was removed. */
  private readonly listed = new Set<string>();
  /** Drafts removed or published here, which an older list may still name. */
  private readonly left = new Set<string>();

  private readonly reading = limit(READING);
  private readonly coveringTurn = limit(COVERING);
  private readonly uploading = limit(UPLOADING);
  private readonly looking = limit(LOOKING);
  private readonly link: { add: (file: LinkRequest) => Promise<Ticket> };
  private readonly save: {
    add: (file: BackworkSave) => Promise<SaveResult>;
  };
  private readonly names: {
    add: (page: PagePicture) => Promise<PageNames | null>;
  };
  private editTimer: ReturnType<typeof setTimeout> | null = null;
  private editing: Promise<void> = Promise.resolve();
  private readonly coverTimers = new Map<
    string,
    ReturnType<typeof setTimeout>
  >();
  private readonly coverRuns = new Map<string, Promise<void>>();
  /** Saved files whose kind changed, being looked through for names. */
  private readonly placing = new Map<string, Promise<void>>();

  constructor(private readonly deps: BackworkBatchDeps<F>) {
    this.state = this.view();
    this.link = createBatcher(
      (files: LinkRequest[]) =>
        this.patiently(() => this.deps.calls().links(files)),
      { max: MAX_BACKWORK_UPLOAD_BATCH, atOnce: 1 },
    );
    this.save = createBatcher((files: BackworkSave[]) => this.saveAll(files), {
      max: MAX_BACKWORK_UPLOAD_BATCH,
      waitMs: 1_000,
      atOnce: 1,
    });
    this.names = createBatcher((pages: PagePicture[]) => this.askNames(pages), {
      max: MAX_BACKWORK_NAME_PAGES,
      waitMs: 300,
    });
  }

  readonly subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  readonly getState = (): BackworkBatchState<F> => this.state;

  /** Files that would be lost with the page, and changes still on their way. */
  unsaved(): number {
    return this.items.filter((item) => {
      if (item.stage !== "saved") return item.stage !== "failed";
      return item.covering || this.changed(item);
    }).length;
  }

  /** Ends it: nothing more is read or sent. */
  stop(): void {
    this.stopped = true;
    for (const { abort } of this.behind.values()) abort.abort();
    for (const timer of this.coverTimers.values()) clearTimeout(timer);
    if (this.editTimer) clearTimeout(this.editTimer);
    for (const item of this.items) this.deps.device.forget(item.file);
    this.items = [];
    this.behind.clear();
    this.running.clear();
    this.publish();
  }

  add(
    files: readonly F[],
    course: BackworkCourseFields | null,
    turnedAway: readonly Omit<BackworkTurnedAway, "id">[] = [],
  ): void {
    if (this.stopped) return;
    this.turnedAway = [
      ...this.turnedAway,
      ...turnedAway.map((file) => ({ id: `file-${++this.nextId}`, ...file })),
    ];
    const added = files.map((file): BackworkItem<F> => {
      const id = `file-${++this.nextId}`;
      const guess = guessFromPath(file.path);
      this.behind.set(id, {
        read: null,
        own: new Set(),
        sorted: false,
        seen: new Map(),
        heading: null,
        course: course
          ? [course.department_code, course.course_number].join(" ").trim()
          : null,
        saved: null,
        abort: new AbortController(),
      });
      return {
        id,
        file,
        stage: "reading",
        reason: null,
        retryable: true,
        fields: {
          ...guess,
          ...(course?.department_code
            ? { department_code: course.department_code }
            : {}),
          ...(course?.course_number
            ? { course_number: course.course_number }
            : {}),
        },
        unsure: [],
        coverable: canCover(file.contentType),
        pages: null,
        boxes: {},
        look: false,
        lookAt: null,
        covered: false,
        covering: false,
        draftId: null,
        refusal: null,
      };
    });
    this.items = [...this.items, ...added];
    this.start(added.map((item) => item.id));
  }

  /**
   * The drafts as the server lists them: ones saved before this page was
   * opened join the files, and ones published or deleted elsewhere leave.
   */
  adopt(drafts: readonly BackworkDraft[]): void {
    if (this.stopped) return;
    const byDraft = new Map(
      this.items.flatMap((item) =>
        item.draftId ? [[item.draftId, item] as const] : [],
      ),
    );
    const there = new Set(drafts.map((draft) => draft.id));
    const gone = [...byDraft].filter(
      ([id]) => this.listed.has(id) && !there.has(id),
    );
    for (const id of there) this.listed.add(id);
    for (const [, item] of gone) this.drop(item.id);
    // One it doesn't know may be a save of its own not yet answered; the list
    // is read again once it is (`onSaved`).
    const saving = this.items.some((item) => item.stage === "saving");
    for (const draft of drafts) {
      const item = byDraft.get(draft.id);
      if (!item) {
        if (!saving && !this.left.has(draft.id)) {
          this.items = [...this.items, this.adopted(draft)];
        }
        continue;
      }
      // What this page has changed and not sent yet stays as it is here.
      const behind = this.behind.get(item.id)!;
      if (this.changed(item) || item.covering) continue;
      if (behind.saved && behind.saved.look !== item.look) continue;
      const saved = savedAs(draft);
      behind.saved = { ...saved, boxes: item.boxes };
      this.patch(item.id, {
        fields: saved.fields,
        unsure: saved.unsure,
        look: saved.look,
        covered: draft.is_redacted,
      });
    }
    this.publish();
  }

  private adopted(draft: BackworkDraft): BackworkItem<F> {
    const id = `draft-${draft.id}`;
    const name = draft.storage_path.split("/").pop() ?? "";
    const contentType = mimeForUploadFile("backwork", { name, type: "" }) ?? "";
    const saved = savedAs(draft);
    this.behind.set(id, {
      read: null,
      own: new Set(),
      sorted: false,
      seen: new Map(),
      heading: null,
      course: null,
      saved: { ...saved, boxes: {} },
      abort: new AbortController(),
    });
    return {
      id,
      file: this.deps.device.stored({ id: draft.id, name, contentType }),
      stage: "saved",
      reason: null,
      retryable: true,
      ...saved,
      coverable: canCover(contentType),
      pages: null,
      boxes: {},
      lookAt: null,
      covered: draft.is_redacted,
      covering: false,
      draftId: draft.id,
      refusal: null,
    };
  }

  /** Goes on from where it stopped. */
  retry(id: string): void {
    const item = this.item(id);
    if (!item || item.stage !== "failed") return;
    this.start([id]);
  }

  /**
   * Sets details on some files at once, and answers how to put them back.
   * `change` is asked per file, and null leaves that one alone.
   */
  edit(
    ids: readonly string[],
    change: (item: BackworkItem<F>) => Partial<BackworkDraftFields> | null,
  ): () => void {
    const before = new Map<
      string,
      { fields: BackworkDraftFields; unsure: BackworkUnsureKey[] }
    >();
    for (const id of ids) {
      const item = this.item(id);
      const fields = item && change(item);
      if (!item || !fields) continue;
      const keys = Object.keys(fields) as (keyof BackworkDraftFields)[];
      const answered = item.unsure.filter((key) =>
        UNSURE_FIELDS[key].some((field) => keys.includes(field)),
      );
      before.set(id, {
        fields: Object.fromEntries(
          keys.map((key) => [key, item.fields[key] ?? null]),
        ),
        unsure: answered,
      });
      const behind = this.behind.get(id)!;
      const wasGraded = backworkAsksCopy(item.fields.assignment_type);
      for (const key of keys) behind.own.add(key);
      this.patch(id, {
        fields: tidy({ ...item.fields, ...fields }),
        unsure: item.unsure.filter((key) => !answered.includes(key)),
        refusal: null,
      });
      this.followKind(id, wasGraded);
    }
    this.changedSoon();
    return () => {
      for (const [id, was] of before) {
        const item = this.item(id);
        if (!item) continue;
        this.patch(id, {
          fields: tidy({ ...item.fields, ...was.fields }),
          unsure: BACKWORK_UNSURE_KEYS.filter(
            (key) => was.unsure.includes(key) || item.unsure.includes(key),
          ),
        });
        this.followKind(id, backworkAsksCopy(item.fields.assignment_type));
      }
      this.changedSoon();
    };
  }

  /** The boxes on a file, as someone left them. */
  setBoxes(id: string, boxes: BoxesByPage): void {
    const item = this.item(id);
    if (!item) return;
    this.behind.get(id)!.own.add("boxes");
    this.patch(id, { boxes, refusal: null });
    this.coverSoon(id);
    this.publish();
  }

  /** Someone has looked at its pages and they are right. */
  looked(id: string): void {
    const item = this.item(id);
    if (!item?.look) return;
    this.behind.get(id)!.own.add("look");
    this.patch(id, { look: false, refusal: null });
    this.publish();
    if (item.stage !== "saved") return;
    if (this.coverTimers.has(id)) void this.coverNow(id);
    else if (!this.coverRuns.has(id)) void this.sendLooked(id);
  }

  remove(id: string): void {
    const item = this.item(id);
    if (!item) {
      this.turnedAway = this.turnedAway.filter((file) => file.id !== id);
      this.publish();
      return;
    }
    const { draftId } = item;
    this.drop(id);
    this.publish();
    if (!draftId) return;
    void (async () => {
      try {
        await this.deps.guard();
        await this.deps.calls().remove(draftId);
      } catch (error) {
        if (statusOf(error) === 404) return;
        this.left.delete(draftId);
        this.deps.onChangeLost(error);
        this.deps.onSaved();
      }
    })();
  }

  /** Published ones leave; the rest say why they stayed. */
  published(ids: readonly string[], stayed: ReadonlyMap<string, string>): void {
    for (const item of this.items) {
      if (!item.draftId) continue;
      if (ids.includes(item.draftId)) this.drop(item.id);
      const refusal = stayed.get(item.draftId);
      if (refusal) this.patch(item.id, { refusal });
    }
    this.publish();
  }

  /** Every change so far is with the server. */
  async settled(): Promise<void> {
    await Promise.all(this.placing.values());
    for (const id of [...this.coverTimers.keys()]) void this.coverNow(id);
    await Promise.all(this.coverRuns.values());
    if (this.editTimer) {
      clearTimeout(this.editTimer);
      this.editTimer = null;
      this.sendEdits();
    }
    await this.editing;
  }

  /** Sorts what is here again, once Frapp Intelligence is on or back. */
  sortAgain(): void {
    this.sorting = "on";
    const ids = this.items
      .filter(
        (item) =>
          !this.running.has(item.id) &&
          item.stage !== "failed" &&
          (this.behind.get(item.id)!.read || !item.fields.assignment_type),
      )
      .map((item) => item.id);
    for (const id of ids) this.behind.get(id)!.sorted = false;
    this.start(ids);
  }

  // The way through: read, sort, look for names, save.

  private start(ids: readonly string[]): void {
    if (ids.length === 0) {
      this.publish();
      return;
    }
    this.wave += ids.length;
    for (const id of ids) {
      this.running.add(id);
      const item = this.item(id)!;
      if (item.stage !== "saved") {
        this.patch(id, {
          stage: this.behind.get(id)!.read ? "sorting" : "reading",
          reason: null,
          refusal: null,
        });
      }
    }
    this.publish();
    void this.run(ids);
  }

  private async run(ids: readonly string[]): Promise<void> {
    await Promise.all(
      ids.map((id) =>
        this.step(id, () => this.reading(() => this.readFile(id))),
      ),
    );
    const read = ids.filter((id) => this.live(id));
    await Promise.all(read.map((id) => this.readHeading(id)));
    await Promise.all(
      chunks(read, MAX_BACKWORK_SORT_FILES).map((some) => this.sortFiles(some)),
    );
    await Promise.all(read.map((id) => this.step(id, () => this.place(id))));
    if (!this.stopped) this.deps.onSaved();
  }

  private async place(id: string): Promise<void> {
    await this.lookForNames(id);
    this.settle(id);
    await this.store(id);
    this.running.delete(id);
  }

  /** One file's failure is its own: the rest go on. */
  private async step(id: string, work: () => Promise<void>): Promise<void> {
    if (!this.live(id)) return;
    try {
      await work();
    } catch (error) {
      if (!this.item(id)) return;
      this.running.delete(id);
      if (this.item(id)!.stage === "saved") this.deps.onChangeLost(error);
      else {
        this.patch(id, {
          stage: "failed",
          reason: errorCopy(error, DIDNT_UPLOAD),
          retryable: !(error instanceof Refused),
        });
      }
    }
    this.publish();
  }

  /** Still wanted, and not failed. */
  private live(id: string): boolean {
    const item = this.item(id);
    return !!item && item.stage !== "failed" && !this.stopped;
  }

  private async readFile(id: string): Promise<void> {
    const behind = this.behind.get(id);
    const item = this.item(id);
    if (!behind || !item || behind.read) return;
    const read = await within(
      this.deps.device.read(item.file, {
        maxWords: MAX_BACKWORK_SORT_TEXT,
        signal: behind.abort.signal,
      }),
      READ_MS,
      "It couldn't be read.",
    );
    const now = this.item(id);
    if (!now) return;
    const pages = read.pages?.length ?? null;
    const coverable = read.pages !== null;
    if (now.stage === "saved") {
      behind.read = read;
      this.patch(id, { pages, coverable });
      return;
    }
    const twin = this.items.some(
      (other) =>
        other.id !== id && this.behind.get(other.id)?.read?.hash === read.hash,
    );
    if (twin) throw new Refused("It's already in this upload.");
    behind.read = read;
    // The name it came with may be a student's; the one the read gives isn't.
    const title = behind.own.has("title")
      ? now.fields.title
      : guessFromPath(read.path).title;
    this.patch(id, {
      stage: "sorting",
      pages,
      coverable,
      fields: tidy({ ...now.fields, title }),
      boxes: boxesOf(read.found),
    });
    this.publish();
  }

  /** A scan's first page says what it is, as a typed file's first words do. */
  private async readHeading(id: string): Promise<void> {
    const first = this.behind.get(id)?.read?.pages?.[0];
    if (!first || first.chars >= SCAN_CHARS) return;
    await this.readPages(id, [1]);
  }

  private async readPages(id: string, numbers: number[]): Promise<void> {
    await Promise.all(
      numbers
        .filter((number) => !this.behind.get(id)?.seen.has(number))
        .map((number) => this.looking(() => this.readPage(id, number))),
    );
  }

  /** Never throws: a page that wasn't read is one a person looks at. */
  private async readPage(id: string, number: number): Promise<void> {
    const behind = this.behind.get(id);
    const item = this.item(id);
    const size = behind?.read?.pages?.[number - 1];
    if (!behind?.read || !item || !size || this.sorting !== "on") return;
    let names: PageNames | null = null;
    try {
      const picture = await within(
        this.deps.device.picture(item.file, number, behind.abort.signal),
        READ_MS,
      );
      names = await this.names.add({ ref: `${id}:${number}`, ...picture });
    } catch (error) {
      // Only a shut door stops the pages after it.
      const shut = aiShut(error);
      if (shut) this.sorting = shut;
    }
    if (!names) return;
    behind.seen.set(number, { sure: names.sure, filledIn: names.filled_in });
    if (number === 1) behind.heading = names.heading;
    const found = names.boxes.map((box): FoundBox => ({
      x: box.x * size.width,
      y: box.y * size.height,
      width: box.width * size.width,
      height: box.height * size.height,
      why: "member",
    }));
    if (found.length === 0) return;
    // A name the page's text already gave is found twice.
    behind.read.found[number] = joinBoxes(
      behind.read.found[number] ?? [],
      found,
    );
    // On a file whose boxes someone changed; `settle` does the rest.
    const now = this.item(id);
    if (now && behind.own.has("boxes")) {
      this.patch(id, {
        boxes: {
          ...now.boxes,
          [number]: joinBoxes(now.boxes[number] ?? [], found.map(plainBox)),
        },
      });
    }
  }

  private async askNames(pages: PagePicture[]): Promise<(PageNames | null)[]> {
    const answer = await this.patiently(() =>
      this.deps.calls().findNames(pages),
    );
    const byRef = new Map(answer.pages.map((page) => [page.ref, page]));
    return pages.map(({ ref }) => byRef.get(ref) ?? null);
  }

  private async sortFiles(ids: readonly string[]): Promise<void> {
    const files = ids.flatMap((id) => {
      const behind = this.behind.get(id);
      if (!behind?.read || behind.sorted) return [];
      const text = behind.read.words || behind.heading || undefined;
      return [
        {
          ref: id,
          path: behind.read.path.slice(-MAX_BACKWORK_SORT_PATH),
          ...(text ? { text: text.slice(0, MAX_BACKWORK_SORT_TEXT) } : {}),
        },
      ];
    });
    if (files.length === 0 || this.sorting !== "on") return;
    const course = this.behind.get(files[0]!.ref)?.course;
    try {
      const answer = await this.patiently(() =>
        this.deps
          .calls()
          .sort({ files, ...(course ? { course: course.slice(0, 60) } : {}) }),
      );
      if (answer.files.length === 0) this.sorting = "failed";
      for (const { ref, fields, unsure } of answer.files) {
        const item = this.item(ref);
        const behind = this.behind.get(ref);
        if (!item || !behind) continue;
        behind.sorted = true;
        const theirs = (key: string) =>
          behind.own.has(key as keyof BackworkDraftFields);
        const given = Object.fromEntries(
          Object.entries(fields).filter(
            ([key, value]) => value != null && !theirs(key),
          ),
        );
        this.patch(ref, {
          fields: tidy({ ...item.fields, ...given }),
          unsure: unsure.filter((key) => !UNSURE_FIELDS[key].some(theirs)),
        });
      }
    } catch (error) {
      this.sorting = aiShut(error) ?? "failed";
    }
    this.publish();
  }

  /**
   * An exam, a quiz or homework may have a student's name written on it, which
   * no text says, so its first page and every scanned one are read for them.
   * A file nobody can place is treated as one of those.
   */
  private async lookForNames(id: string): Promise<void> {
    const item = this.item(id);
    const pages = this.behind.get(id)?.read?.pages;
    if (!item || !pages || !backworkAsksCopy(item.fields.assignment_type)) {
      return;
    }
    await this.readPages(id, pagesToRead(pages).slice(0, MAX_PAGES_READ));
  }

  /** What the pages say about the copy, the boxes that stay, and who looks. */
  private settle(id: string): void {
    const item = this.item(id);
    const behind = this.behind.get(id);
    if (!item || !behind?.read) return;
    const { read, seen, own } = behind;
    const graded = backworkAsksCopy(item.fields.assignment_type);
    const fields = { ...item.fields };
    let unsure = item.unsure;
    if (!own.has("document_variant")) {
      const filledIn = [...seen.values()].some((page) => page.filledIn);
      if (filledIn && fields.document_variant !== "Answer Key") {
        fields.document_variant = "Student Copy";
        unsure = unsure.filter((key) => key !== "document_variant");
      }
      if (
        !graded ||
        (fields.document_variant === "Student Copy" && !item.coverable)
      ) {
        delete fields.document_variant;
        unsure = unsure.filter((key) => key !== "document_variant");
      }
    }
    // A name line on someone's slides is part of the slide; a member's own
    // name is covered on anything.
    const boxes = own.has("boxes")
      ? item.boxes
      : boxesOf(read.found, (box) => graded || box.why === "member");
    const lookAt =
      graded && !own.has("look")
        ? pageToCheck(fields, boxes, read.pages, seen)
        : null;
    this.patch(id, { fields, unsure, boxes, look: lookAt !== null, lookAt });
  }

  private async store(id: string): Promise<void> {
    const item = this.item(id);
    if (!item) return;
    if (item.stage === "saved") {
      // Sorted again after it was saved: send what that changed.
      this.changedSoon();
      if (this.coverStale(id)) await this.coverNow(id);
      return;
    }
    this.patch(id, { stage: "saving" });
    this.publish();
    await this.deps.guard();
    const behind = this.behind.get(id);
    const sent = this.item(id);
    if (!behind || !sent) return;
    const cover = mustCover(sent);
    const stored = await this.upload(sent, cover);
    const { resource: draft, error } = await this.save.add({
      ...sent.fields,
      title: sent.fields.title || (cover ? "Untitled" : sent.file.name),
      ...(sent.unsure.length > 0 ? { unsure: [...sent.unsure] } : {}),
      ...stored,
      is_redacted: cover,
      draft: true,
      ...(sent.look ? { pages_checked: false } : {}),
    });
    if (!draft) throw error ? new Refused(error) : new Error(DIDNT_UPLOAD);
    behind.saved = {
      fields: sent.fields,
      unsure: sent.unsure,
      look: sent.look,
      boxes: sent.boxes,
    };
    const now = this.item(id);
    if (!now) {
      // Taken off the page while it was on its way.
      await this.deps.calls().remove(draft.id);
      return;
    }
    this.patch(id, { stage: "saved", draftId: draft.id, covered: cover });
    // Anything touched while it was on its way goes up after it.
    if (this.coverStale(id)) this.coverSoon(id);
    else void this.sendLooked(id);
    this.changedSoon();
  }

  /** A covered copy within the upload's cap, drawn smaller when it has to be. */
  private async coverFile(
    id: string,
    boxes: BoxesByPage,
  ): Promise<BackworkBody> {
    const { file, pages } = this.item(id)!;
    const { signal } = this.behind.get(id)!.abort;
    const draw = (smaller: boolean) =>
      this.coveringTurn(() =>
        within(
          this.deps.device.cover(file, boxes, { smaller, signal }),
          coverMs(pages ?? 50),
          "Its names couldn't be covered.",
        ),
      );
    let body = await draw(false);
    if (body.size > MAX_BACKWORK_UPLOAD_BYTES) body = await draw(true);
    if (body.size > MAX_BACKWORK_UPLOAD_BYTES) {
      throw new MemberFacingError(
        `It's over ${MAX_BACKWORK_UPLOAD_LABEL} once its names are covered. Split the PDF and try again.`,
      );
    }
    return body;
  }

  /** Stores the file, or its covered copy, and answers what to save it with. */
  private async upload(
    { id, file, fields, boxes }: BackworkItem<F>,
    cover: boolean,
  ): Promise<{ storage_path: string; file_hash: string }> {
    const contentType = cover ? "application/pdf" : file.contentType;
    const ticket = await this.link.add({
      filename: cover ? coveredFileName(fields.title) : file.name,
      content_type: contentType,
      // A covered copy's size is checked once it is made.
      ...(cover ? {} : { size_bytes: file.size }),
    });
    return this.uploading(async () => {
      const gone = this.behind.get(id)?.abort.signal;
      if (!gone || gone.aborted) throw new Error("Removed");
      const { body, size, hash } = cover
        ? await this.coverFile(id, boxes)
        : {
            body: await this.deps.device.original(file),
            size: file.size,
            hash: this.behind.get(id)!.read!.hash,
          };
      await this.deps.guard();
      const controller = new AbortController();
      const stop = () => controller.abort();
      gone.addEventListener("abort", stop, { once: true });
      try {
        await within(
          this.deps.device.put({
            signedUrl: ticket.signedUrl,
            body,
            contentType,
            signal: controller.signal,
          }),
          signedUploadTimeoutMs(size, UPLOADING),
        );
      } finally {
        gone.removeEventListener("abort", stop);
        stop();
      }
      return { storage_path: ticket.storagePath, file_hash: hash };
    });
  }

  private async saveAll(files: BackworkSave[]): Promise<SaveResult[]> {
    try {
      return await this.patiently(() => this.deps.calls().save(files));
    } catch (error) {
      if ((statusOf(error) ?? 500) < 500) throw error;
      // The answer was lost, and the save may not have been.
      const drafts = await this.deps.calls().drafts();
      return files.map(({ storage_path }) => ({
        storage_path,
        resource: drafts.find((draft) => draft.storage_path === storage_path),
      }));
    }
  }

  // What changed after it was saved.

  private changed(item: BackworkItem<F>): boolean {
    return Object.keys(this.changeOf(item) ?? {}).length > 0;
  }

  /** What the server doesn't have yet, as an edit sends it. */
  private changeOf(item: BackworkItem<F>): BackworkDraftFields | null {
    const saved = this.behind.get(item.id)?.saved;
    if (!saved || item.stage !== "saved") return null;
    const change: Record<string, unknown> = {};
    for (const key of FIELD_KEYS) {
      const value = item.fields[key] ?? null;
      if (JSON.stringify(value) !== JSON.stringify(saved.fields[key] ?? null)) {
        change[key] = value;
      }
    }
    if (
      Object.keys(change).length > 0 ||
      item.unsure.join() !== saved.unsure.join()
    ) {
      change.unsure = [...item.unsure];
    }
    return change as BackworkDraftFields;
  }

  private changedSoon(): void {
    this.publish();
    if (this.editTimer) clearTimeout(this.editTimer);
    this.editTimer = setTimeout(() => {
      this.editTimer = null;
      this.sendEdits();
    }, EDIT_WAIT_MS);
  }

  private sendEdits(): void {
    this.editing = this.editing.then(async () => {
      const edits = this.items.flatMap((item) => {
        const fields = this.changeOf(item);
        // A file becoming a Student copy is covered before it says it is one.
        if (!fields || this.coverStale(item.id)) return [];
        return Object.keys(fields).length > 0
          ? [{ item, id: item.draftId!, fields }]
          : [];
      });
      for (const some of chunks(edits, MAX_BACKWORK_DRAFT_BATCH)) {
        await this.sendSome(some);
      }
      this.publish();
    });
  }

  private async sendSome(
    edits: { item: BackworkItem<F>; id: string; fields: BackworkDraftFields }[],
  ): Promise<void> {
    try {
      await this.patiently(() =>
        this.deps.calls().edit(edits.map(({ id, fields }) => ({ id, fields }))),
      );
      for (const { item } of edits) {
        const saved = this.behind.get(item.id)?.saved;
        if (saved) {
          saved.fields = item.fields;
          saved.unsure = item.unsure;
        }
      }
    } catch (error) {
      for (const { item } of edits) {
        const now = this.item(item.id);
        const saved = this.behind.get(item.id)?.saved;
        // Edited again since: that one is sent next, with this one in it.
        if (!now || !saved || now.fields !== item.fields) continue;
        this.patch(item.id, { fields: saved.fields, unsure: saved.unsure });
      }
      this.deps.onChangeLost(error);
    }
  }

  /**
   * A file that turns out to be an exam, or not to be one, has its names
   * looked for again. One that only becomes a Student copy is covered.
   */
  private followKind(id: string, wasGraded: boolean): void {
    const item = this.item(id)!;
    const graded = backworkAsksCopy(item.fields.assignment_type);
    if (graded !== wasGraded && item.stage !== "failed") {
      // Still on its way in: that run settles it.
      if (!this.running.has(id)) this.placeAgain(id);
      return;
    }
    if (!graded && item.look) this.looked(id);
    if (this.coverStale(id)) this.coverSoon(id);
  }

  private placeAgain(id: string): void {
    const run = (this.placing.get(id) ?? Promise.resolve())
      .then(() =>
        this.step(id, async () => {
          await this.reading(() => this.readFile(id));
          await this.place(id);
        }),
      )
      .then(() => {
        if (this.placing.get(id) !== run) return;
        this.placing.delete(id);
        if (this.coverTimers.has(id) || this.coverRuns.has(id)) return;
        if (this.item(id)) this.patch(id, { covering: false });
        this.publish();
      });
    this.placing.set(id, run);
    this.patch(id, { covering: true });
  }

  /** The stored file isn't covered the way the page shows it. */
  private coverStale(id: string): boolean {
    const item = this.item(id);
    const saved = this.behind.get(id)?.saved;
    if (!item || !saved || !item.coverable) return false;
    return (
      (mustCover(item) && !item.covered) ||
      JSON.stringify(item.boxes) !== JSON.stringify(saved.boxes)
    );
  }

  private coverSoon(id: string): void {
    const item = this.item(id);
    if (item?.stage !== "saved") return;
    clearTimeout(this.coverTimers.get(id));
    this.patch(id, { covering: true });
    this.coverTimers.set(
      id,
      setTimeout(() => void this.coverNow(id), COVER_WAIT_MS),
    );
    this.publish();
  }

  /** Makes the stored file again. Sends nothing when it is already right. */
  private coverNow(id: string): Promise<void> {
    clearTimeout(this.coverTimers.get(id));
    this.coverTimers.delete(id);
    const before = this.coverRuns.get(id) ?? Promise.resolve();
    const run = before
      .then(() => this.coverAgain(id))
      .finally(() => {
        if (this.coverRuns.get(id) !== run) return;
        this.coverRuns.delete(id);
        if (!this.coverTimers.has(id) && !this.placing.has(id)) {
          this.patch(id, { covering: false });
        }
        this.changedSoon();
      });
    this.coverRuns.set(id, run);
    if (this.item(id)) this.patch(id, { covering: true });
    this.publish();
    return run;
  }

  private async coverAgain(id: string): Promise<void> {
    if (!this.coverStale(id)) return this.sendLooked(id);
    const item = this.item(id)!;
    const { boxes, look, draftId } = item;
    const behind = this.behind.get(id)!;
    try {
      await this.deps.guard();
      const stored = await this.upload(item, true);
      await this.patiently(() =>
        this.deps.calls().check(draftId!, {
          ...stored,
          pages_checked: !look,
        }),
      );
      Object.assign(behind.saved!, { boxes, look });
      if (!this.item(id)) return;
      this.patch(id, { covered: true });
      await this.sendLooked(id);
    } catch (error) {
      const now = this.item(id);
      if (!now) return;
      // Put back: what is shown has to be what would be published.
      const saved = behind.saved!;
      this.patch(id, {
        boxes: saved.boxes,
        fields:
          now.fields.document_variant === "Student Copy"
            ? tidy({
                ...now.fields,
                document_variant: saved.fields.document_variant,
              })
            : now.fields,
      });
      this.deps.onChangeLost(error);
    }
  }

  /** Tells the server someone looked, if it hasn't been told. */
  private async sendLooked(id: string): Promise<void> {
    const item = this.item(id);
    const saved = this.behind.get(id)?.saved;
    if (!item?.draftId || item.look || !saved?.look) return;
    try {
      await this.deps.guard();
      await this.patiently(() => this.deps.calls().check(item.draftId!));
      saved.look = false;
    } catch (error) {
      if (!this.item(id)) return;
      this.patch(id, { look: true });
      this.publish();
      this.deps.onChangeLost(error);
    }
  }

  // Plumbing.

  private patiently<T>(call: () => Promise<T>): Promise<T> {
    return waitOutRateLimit(call, {
      sleep: this.deps.sleep,
      beforeEach: this.deps.guard,
    });
  }

  private item(id: string): BackworkItem<F> | undefined {
    return this.items.find((item) => item.id === id);
  }

  private patch(id: string, change: Partial<BackworkItem<F>>): void {
    this.items = this.items.map((item) =>
      item.id === id ? { ...item, ...change } : item,
    );
  }

  private drop(id: string): void {
    const item = this.item(id);
    if (!item) return;
    if (item.draftId) this.left.add(item.draftId);
    this.behind.get(id)?.abort.abort();
    clearTimeout(this.coverTimers.get(id));
    this.coverTimers.delete(id);
    this.behind.delete(id);
    this.running.delete(id);
    this.items = this.items.filter((other) => other.id !== id);
    this.deps.device.forget(item.file);
  }

  private view(): BackworkBatchState<F> {
    const running = this.running.size;
    if (running === 0) this.wave = 0;
    return {
      items: this.items,
      turnedAway: this.turnedAway,
      sorting: this.sorting,
      progress:
        running === 0 ? null : { done: this.wave - running, total: this.wave },
    };
  }

  private publish(): void {
    this.state = this.view();
    for (const listener of this.listeners) listener();
  }
}

type LinkRequest = Parameters<BackworkCalls["links"]>[0][number];

const DIDNT_UPLOAD = "It didn't upload.";

/** A door that stays shut until a person opens it, or null for a stumble. */
function aiShut(error: unknown): "ask" | "off" | null {
  if (codeOf(error) === "ai.consent.required") return "ask";
  const status = statusOf(error);
  return status === 403 || status === 404 ? "off" : null;
}

/** PDFs and photos have pages to cover. */
const canCover = (contentType: string) =>
  contentType === "application/pdf" || contentType.startsWith("image/");

/** A Student copy is always covered, and so is anything with a box on it. */
const mustCover = (
  item: Pick<BackworkItem, "coverable" | "fields" | "boxes">,
) =>
  item.coverable &&
  (item.fields.document_variant === "Student Copy" ||
    countBoxes(item.boxes) > 0);

/**
 * What a covered file is stored as. Never the original file name, which for a
 * Student copy is often the student's own ("smithj_12345_Midterm.pdf").
 */
export function coveredFileName(title: string | null | undefined): string {
  const base = (title ?? "")
    .normalize("NFKD")
    .replace(/[^A-Za-z0-9 ._-]/g, "")
    .trim()
    .replace(/\s+/g, "-")
    .slice(0, 80)
    .replace(/^[.-]+|[.-]+$/g, "");
  return `${base || "backwork"}.pdf`;
}

/** The first page, where a name is written by hand, and every scanned one. */
const pagesToRead = (pages: NonNullable<BackworkRead["pages"]>): number[] =>
  pages.flatMap(({ chars }, at) =>
    at === 0 || chars < SCAN_CHARS ? [at + 1] : [],
  );

/**
 * The first page a name may still show on: a scan nobody read or the AI wasn't
 * sure of, and a Student copy's first when no name was found on any.
 */
function pageToCheck(
  fields: BackworkDraftFields,
  boxes: BoxesByPage,
  pages: BackworkRead["pages"],
  seen: Behind["seen"],
): number | null {
  if (!pages) return null;
  const at = pages.findIndex(({ chars }, index) => {
    const read = seen.get(index + 1);
    return read ? !read.sure : chars < SCAN_CHARS;
  });
  if (at >= 0) return at + 1;
  const bare =
    fields.document_variant === "Student Copy" && countBoxes(boxes) === 0;
  return bare ? 1 : null;
}

const plainBox = ({ x, y, width, height }: Box): Box => ({
  x,
  y,
  width,
  height,
});

function boxesOf(
  found: BackworkRead["found"],
  keep: (box: FoundBox) => boolean = () => true,
): BoxesByPage {
  return Object.fromEntries(
    Object.entries(found)
      .map(([page, boxes]) => [page, boxes.filter(keep).map(plainBox)] as const)
      .filter(([, boxes]) => boxes.length > 0),
  );
}

/** Without blanks, as a draft keeps its details. */
function tidy(fields: BackworkDraftFields): BackworkDraftFields {
  return Object.fromEntries(
    Object.entries(fields).filter(
      ([, value]) => value !== null && value !== undefined && value !== "",
    ),
  );
}

function savedAs({ draft_fields }: BackworkDraft): {
  fields: BackworkDraftFields;
  unsure: BackworkUnsureKey[];
  look: boolean;
} {
  const held = draft_fields ?? {};
  return {
    fields: tidy(Object.fromEntries(FIELD_KEYS.map((key) => [key, held[key]]))),
    unsure: BACKWORK_UNSURE_KEYS.filter((key) => held.unsure?.includes(key)),
    look: held.pages_unchecked === true,
  };
}

function chunks<T>(all: readonly T[], size: number): T[][] {
  return Array.from({ length: Math.ceil(all.length / size) }, (_, at) =>
    all.slice(at * size, (at + 1) * size),
  );
}

/** Runs at most `most` at once, the rest in the order they came. */
function limit(most: number): <T>(work: () => Promise<T>) => Promise<T> {
  let running = 0;
  const waiting: (() => void)[] = [];
  return async (work) => {
    if (running >= most) await new Promise<void>((go) => waiting.push(go));
    else running += 1;
    try {
      return await work();
    } finally {
      // The place goes straight to the next in line.
      const next = waiting.shift();
      if (next) next();
      else running -= 1;
    }
  };
}
