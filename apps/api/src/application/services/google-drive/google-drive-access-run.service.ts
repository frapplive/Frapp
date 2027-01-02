import { Inject, Injectable, Logger } from '@nestjs/common';
import {
  GOOGLE_DRIVE_API,
  GoogleDriveApiError,
  isNoGoogleAccount,
  type GoogleDriveFolderAccess,
  type IGoogleDriveApi,
} from '#domain/adapters/google-drive.interface';
import type {
  ChapterDriveAccess,
  ChapterDriveAccessAccount,
  ChapterDriveAccessFolder,
  ChapterDriveAccessProblem,
} from '#domain/entities/chapter-drive-access.entity';
import { ServerError } from '#domain/errors/domain-error';
import {
  CHAPTER_DRIVE_REPOSITORY,
  type IChapterDriveRepository,
} from '#domain/repositories/chapter-drive.repository.interface';
import {
  CHAPTER_DRIVE_ACCESS_REPOSITORY,
  type IChapterDriveAccessRepository,
} from '#domain/repositories/chapter-drive-access.repository.interface';
import { driveAccountNames, mailboxOf } from '#domain/utils/drive-access';
import {
  planDriveAccess,
  type DriveAccessPlan,
  type DriveAccessStep,
} from '#domain/utils/drive-access-plan';
import { reportCaughtFailure } from '../../../infrastructure/observability/report-caught-failure';
import { record } from '../../../infrastructure/observability/rows';
import {
  GoogleDriveAccessInputsService,
  planFolders,
  type DriveAccessInputs,
} from './google-drive-access-inputs.service';

/**
 * How long a claimed chapter is this replica's, from its last change or read.
 * Well over one call to Google, which gives up after 10 seconds.
 */
export const DRIVE_ACCESS_LEASE_SECONDS = 180;
/** A run gives the chapter back after this, and the next tick carries on. */
const RUN_MS = 4 * 60_000;
/** Folders read at once. */
const READS_AT_ONCE = 4;
/** How often a run that is only reading renews its lease. */
const RENEW_READING_MS = 5_000;
/** How often a run that is changing counts the folders left. */
const COUNT_LEFT_MS = 10_000;
/** Folders in a row Google breaks on before the run leaves it alone. */
const GIVE_UP_AFTER = 3;
/** Someone who left and can still open a folder after this long is an incident. */
const LEAVERS_ALERT_MS = 15 * 60_000;

/**
 * How a run ended: every folder matching or a review ready (`done`), out of
 * time (`more`), access turned off (`off`), the chapter another replica's now
 * (`lost`), or what stopped it.
 */
export type DriveAccessOutcome =
  'done' | 'more' | 'off' | 'lost' | ChapterDriveAccessProblem;

/** Stops a run, for the reason it is given back with. */
class Stop extends Error {
  constructor(
    readonly outcome: DriveAccessOutcome,
    readonly cause?: unknown,
  ) {
    super(`Drive access run stopped: ${outcome}`);
  }
}

/** One claimed chapter while its run lasts. */
interface Run {
  chapterId: string;
  /** The connected folder. */
  topId: string;
  claimed: ChapterDriveAccess;
  lease: string;
  /** What the chapter's row said when `inputs` were read, or about to be. */
  revision: number;
  inputs: DriveAccessInputs;
  /** The Drive ids of the folders in `inputs`. */
  kept: ReadonlySet<string>;
  accounts: Map<string, ChapterDriveAccessAccount>;
  /** Who can open each folder, as last read or changed. */
  now: Map<string, ChapterDriveAccessFolder>;
  /** Folders Google no longer shows Frapp, until the copy catches up. */
  gone: Set<string>;
  /** Folders left as they are for the rest of this run. */
  stuck: Map<string, 'refused' | 'broken'>;
  /** The copy can't see the connected folder, and says when it can again. */
  copyTells: boolean;
  /** Changes in a row that broke rather than being refused. */
  broken: number;
  /** Changes made, for the run's own row. */
  changes: number;
  progress: { folders_total: number; folders_left: number };
  startedAt: number;
  renewedAt: number;
  countedAt: number;
}

/**
 * Makes one chapter's Google Drive match who sees each folder in Frapp (#6598;
 * `spec/behavior/chapter-docs.md` § Access in Google Drive), or for a review,
 * reads the folders and changes nothing.
 *
 * It reads what it hasn't read lately, works out every change left
 * (`planDriveAccess`) and makes them one at a time: Google takes one change to
 * a folder at a time, and stopping after any of them is safe. Before each, it
 * renews its lease and checks that nothing changed in Frapp since the change
 * was worked out, so a role taken away while a run is going counts from the next
 * change on.
 */
@Injectable()
export class GoogleDriveAccessRunService {
  private readonly logger = new Logger(GoogleDriveAccessRunService.name);

  /** Set once the process starts shutting down. */
  private stopping = false;

  /** The clock. A spec replaces it. */
  now: () => Date = () => new Date();

  constructor(
    @Inject(GOOGLE_DRIVE_API) private readonly drive: IGoogleDriveApi,
    @Inject(CHAPTER_DRIVE_REPOSITORY)
    private readonly connections: IChapterDriveRepository,
    @Inject(CHAPTER_DRIVE_ACCESS_REPOSITORY)
    private readonly access: IChapterDriveAccessRepository,
    private readonly inputs: GoogleDriveAccessInputsService,
  ) {}

  isAvailable(): boolean {
    return this.drive.isConfigured();
  }

  /** Each run ends after the change it is making, and another replica takes it. */
  stop(): void {
    this.stopping = true;
  }

  async process(claimed: ChapterDriveAccess): Promise<DriveAccessOutcome> {
    const { chapter_id: chapterId, folder_id: topId } = claimed;
    const lease = claimed.lease_token;
    if (!lease) {
      throw new ServerError('A Drive access run needs a claimed chapter');
    }
    const connection = await this.connections.findAny(chapterId);
    const unanswered =
      claimed.state === 'review' &&
      Date.parse(claimed.check_due_at) <= this.now().getTime();
    if (
      !connection ||
      connection.status === 'disconnecting' ||
      connection.folder_id !== topId ||
      unanswered
    ) {
      await this.access.end(chapterId, lease);
      return 'off';
    }
    const startedAt = this.now().getTime();
    const run: Run = {
      chapterId,
      topId,
      claimed,
      lease,
      revision: claimed.revision,
      inputs: { documents: [], unplaced: 0, seers: [], parts: [] },
      kept: new Set(),
      accounts: new Map(),
      now: new Map(),
      gone: new Set(),
      stuck: new Map(),
      copyTells: connection.status === 'no_access',
      broken: 0,
      changes: 0,
      progress: {
        folders_total: claimed.folders_total,
        folders_left: claimed.folders_left,
      },
      startedAt,
      renewedAt: startedAt,
      countedAt: 0,
    };
    let outcome: DriveAccessOutcome;
    let cause: unknown;
    try {
      if (run.copyTells) throw new Stop('no_access');
      await this.start(run);
      outcome = await this.follow(run);
    } catch (error) {
      // Anything that isn't Google's is ours, such as the database away. It is
      // written back too, so the chapter isn't tried again every minute.
      outcome = error instanceof Stop ? error.outcome : 'google';
      cause = error instanceof Stop ? error.cause : error;
      if (!(error instanceof Stop) && !(await this.stillOurs(run))) {
        outcome = 'lost';
      }
    }
    record('drive-access', {
      outcome,
      review: claimed.state === 'review',
      folders: run.progress.folders_total,
      changes: run.changes,
      stuck: run.stuck.size,
    });
    if (outcome !== 'off' && outcome !== 'lost') {
      await this.tidyAccounts(run);
      await this.giveBack(run, outcome, cause);
    }
    return outcome;
  }

  /** Who could open each folder when the last run read or changed it. */
  private async start(run: Run): Promise<void> {
    for (const folder of await this.access.findFolders(run.chapterId)) {
      run.now.set(folder.drive_folder_id, folder);
    }
  }

  private async follow(run: Run): Promise<DriveAccessOutcome> {
    for (;;) {
      const [inputs, accounts] = await Promise.all([
        this.inputs.load({ chapter_id: run.chapterId, folder_id: run.topId }),
        this.access.findAccounts(run.chapterId),
      ]);
      run.inputs = inputs;
      run.kept = new Set(inputs.documents.map((each) => each.drive_folder_id));
      run.accounts = new Map(accounts.map((each) => [each.email, each]));
      const { documents, seers, unplaced } = run.inputs;
      // Who should open a folder nobody can place yet isn't known, and neither
      // is who should open those above it with nothing to compare them to.
      if (documents.length === 0 || unplaced > 0) return this.waitForCopy(run);
      if (!seers.some((seer) => seer.emails.length > 0)) return 'nobody';
      run.progress.folders_total = documents.length;
      await this.read(run);
      if (run.claimed.state === 'review') {
        return run.gone.size > 0 ? this.waitForCopy(run) : 'done';
      }
      const plan = await this.change(run);
      if (!plan) continue;
      if (plan.someone) await this.letGo(run);
      if ([...run.stuck.values()].includes('broken')) return 'google';
      if (run.stuck.size > 0) return 'folder';
      if (run.gone.size > 0) return this.waitForCopy(run);
      return plan.someone ? 'done' : 'nobody';
    }
  }

  /** The copy is behind Drive: it goes again now, and this after it. */
  private async waitForCopy(run: Run): Promise<'waiting'> {
    await this.connections.markDue(run.chapterId, this.now());
    return 'waiting';
  }

  // Reading ------------------------------------------------------------------

  /** Reads every folder whose last reading is too old, the connected one first. */
  private async read(run: Run): Promise<void> {
    const since = Date.parse(run.claimed.read_since);
    // Folders the copy dropped are read too: Frapp added people there.
    const queue = [...new Set([...run.kept, ...run.now.keys()])].filter(
      (id) => {
        const read = run.now.get(id);
        return (
          !run.gone.has(id) && !(read && Date.parse(read.read_at) >= since)
        );
      },
    );
    const review = run.claimed.state === 'review';
    const left = () => queue.filter((id) => run.kept.has(id)).length;
    const readNext = async (): Promise<void> => {
      for (let id = queue.shift(); id; id = queue.shift()) {
        this.stopWhenTimeIsUp(run);
        if (this.now().getTime() - run.renewedAt >= RENEW_READING_MS) {
          if (review) run.progress.folders_left = left();
          await this.renew(run);
        }
        await this.readFolder(run, id);
      }
    };
    if (queue[0] === run.topId) {
      await this.readFolder(run, queue.shift()!);
      if (review) {
        run.progress.folders_left = left();
        await this.renew(run);
      }
    }
    // One failure empties the queue, so the others end after the call they are
    // in instead of reading on behind a run that has stopped.
    const settled = await Promise.allSettled(
      Array.from({ length: READS_AT_ONCE }, () =>
        readNext().catch((error: unknown) => {
          queue.length = 0;
          throw error;
        }),
      ),
    );
    const failed = settled.find((each) => each.status === 'rejected');
    if (failed) throw failed.reason;
    if (review) run.progress.folders_left = 0;
  }

  /** Reads one folder and keeps what it says, or that it is gone. */
  private async readFolder(run: Run, id: string): Promise<void> {
    let found: GoogleDriveFolderAccess;
    try {
      found = await this.drive.readAccess(id);
    } catch (error) {
      if (!isKind(error, 'not_found')) throw error;
      if (id === run.topId) {
        // The copy finds out too, and Settings says it.
        await this.connections.markDue(run.chapterId, this.now());
        throw new Stop('no_access');
      }
      await this.dropFolder(run, id);
      return;
    }
    if (id === run.topId) {
      if (found.trashed) throw new Stop('no_access');
      if (found.inSharedDrive) throw new Stop('shared_drive');
      if (!found.canShare) throw new Stop('make_editor');
    }
    if (found.trashed || (!run.kept.has(id) && !found.canShare)) {
      await this.dropFolder(run, id);
      return;
    }
    if (!found.canShare) {
      // Google doesn't say who can open it, so what was known stays.
      run.stuck.set(id, 'refused');
      found.entries = run.now.get(id)?.entries ?? [];
    }
    await this.keep(run, id, found.limited, found.entries);
  }

  private async keep(
    run: Run,
    id: string,
    limited: boolean,
    entries: GoogleDriveFolderAccess['entries'],
  ): Promise<void> {
    const added = new Set(run.now.get(id)?.added);
    const own = entries.filter((each) => !each.inherited);
    const folder: ChapterDriveAccessFolder = {
      chapter_id: run.chapterId,
      drive_folder_id: id,
      limited,
      entries: id === run.topId ? entries : own,
      added: own.map((each) => each.id).filter((each) => added.has(each)),
      read_at: this.now().toISOString(),
    };
    run.now.set(id, folder);
    await this.access.saveFolder(folder);
  }

  /** Deleted, in the trash, or no longer Frapp's to read or change. */
  private async dropFolder(run: Run, id: string): Promise<void> {
    run.now.delete(id);
    if (run.kept.has(id)) run.gone.add(id);
    await this.access.deleteFolder(run.chapterId, id);
  }

  /** Folders that left the connected one, once Frapp's people are off them. */
  private async letGo(run: Run): Promise<void> {
    for (const id of [...run.now.keys()]) {
      if (!run.kept.has(id) && !run.stuck.has(id))
        await this.dropFolder(run, id);
    }
  }

  // Changing -----------------------------------------------------------------

  /**
   * Makes every change left, and answers the plan it ended on. Null when Frapp
   * changed meanwhile and it starts over.
   */
  private async change(run: Run): Promise<DriveAccessPlan | null> {
    for (;;) {
      const plan = this.plan(run, new Set(run.stuck.keys()));
      let again = false;
      for (const step of plan.steps) {
        this.stopWhenTimeIsUp(run);
        if (this.now().getTime() - run.countedAt >= COUNT_LEFT_MS) {
          run.progress.folders_left = this.plan(run).foldersLeft;
          run.countedAt = this.now().getTime();
        }
        const revision = await this.renew(run);
        if (revision !== run.revision) {
          run.revision = revision;
          return null;
        }
        const asPlanned = await this.make(run, step);
        // The first account Google takes is what the rest was waiting for.
        if (asPlanned && plan.someone) continue;
        again = true;
        break;
      }
      if (!again) return plan;
    }
  }

  /** What is left to change, as Drive was last read or changed. */
  private plan(run: Run, stuck?: ReadonlySet<string>): DriveAccessPlan {
    const entries = [...run.now.values()].flatMap((folder) => folder.entries);
    const names = driveAccountNames(
      [...run.accounts.values()],
      entries,
      this.now(),
    );
    const cutOff = insideGone(run);
    const documents = run.inputs.documents.filter(
      (each) => !cutOff.has(each.drive_folder_id),
    );
    return planDriveAccess({
      folders: planFolders({ documents, seers: run.inputs.seers }, names),
      now: new Map([...run.now].filter(([id]) => !cutOff.has(id))),
      frappEmail: this.frappEmail(),
      stuck,
    });
  }

  /** Makes one change. False when what follows has to be worked out again. */
  private async make(run: Run, step: DriveAccessStep): Promise<boolean> {
    const id = step.folderId;
    const folder = run.now.get(id)!;
    let asPlanned = true;
    try {
      switch (step.kind) {
        case 'give': {
          const { email, role } = step;
          const account = await this.drive.giveAccess(id, email, role);
          asPlanned = await this.learnAccount(run, email, account);
          // On it already, under another address: Google keeps the higher of
          // the two roles, and it may be the one that owns the folder.
          if (folder.entries.some((e) => e.id === account && !e.inherited)) {
            await this.readFolder(run, id);
            run.broken = 0;
            run.changes += 1;
            return false;
          }
          folder.entries = [
            ...folder.entries,
            {
              id: account,
              type: 'user',
              role,
              address: email,
              inherited: false,
            },
          ];
          folder.added = [...folder.added, account];
          break;
        }
        case 'change':
          await this.drive.changeAccess(id, step.account, step.role);
          folder.entries = folder.entries.map((entry) =>
            entry.id === step.account && !entry.inherited
              ? { ...entry, role: step.role }
              : entry,
          );
          break;
        case 'take':
          await this.drive.takeAccess(id, step.account);
          folder.entries = folder.entries.filter(
            (entry) => entry.id !== step.account || entry.inherited,
          );
          folder.added = folder.added.filter((each) => each !== step.account);
          break;
        case 'limit':
        case 'open': {
          const limited = step.kind === 'limit';
          // A limited folder is closed to whoever isn't on it, Frapp too, and
          // opening one lets in whoever is above it. So who that is is looked
          // at once more first.
          const sure = limited
            ? await this.unchanged(run, id)
            : await this.unchangedAbove(run, id);
          if (!sure) return false;
          await this.drive.setLimited(id, limited);
          // What follows counts on it, so it is read back.
          const read = await this.drive.readAccess(id);
          if (read.limited !== limited) run.stuck.set(id, 'refused');
          await this.keep(run, id, read.limited, read.entries);
          run.broken = 0;
          run.changes += 1;
          return read.limited === limited;
        }
      }
    } catch (error) {
      await this.refused(run, step, error);
      return false;
    }
    run.broken = 0;
    run.changes += 1;
    await this.access.saveFolder(folder);
    return asPlanned;
  }

  /** Whether the folder is still as it was last read. */
  private async unchanged(run: Run, id: string): Promise<boolean> {
    const before = asRead(run.now.get(id));
    await this.readFolder(run, id);
    return !run.stuck.has(id) && asRead(run.now.get(id)) === before;
  }

  /** The same of the folders that pass people on to it, read by this run. */
  private async unchangedAbove(run: Run, id: string): Promise<boolean> {
    const parents = new Map(
      run.inputs.documents.map((each) => [
        each.drive_folder_id,
        each.drive_parent_id,
      ]),
    );
    let at = id;
    do {
      // The connected folder's own reading says who reaches it from above.
      if (at !== run.topId) at = parents.get(at)!;
      const readAt = Date.parse(run.now.get(at)!.read_at);
      if (readAt < run.startedAt && !(await this.unchanged(run, at))) {
        return false;
      }
    } while (at !== run.topId && !run.now.get(at)!.limited);
    return true;
  }

  /**
   * Keeps Google's id for an address. False when that account was already on a
   * folder under another address, which the plan took for someone else.
   */
  private async learnAccount(
    run: Run,
    email: string,
    permissionId: string,
  ): Promise<boolean> {
    const mailbox = mailboxOf(email);
    if (run.accounts.get(mailbox)?.permission_id === permissionId) return true;
    const account: ChapterDriveAccessAccount = {
      chapter_id: run.chapterId,
      email: mailbox,
      permission_id: permissionId,
      refused_at: null,
    };
    run.accounts.set(mailbox, account);
    await this.access.saveAccount(account);
    return ![...run.now.values()].some((folder) =>
      folder.entries.some(
        (entry) =>
          entry.id === permissionId &&
          (!entry.address || mailboxOf(entry.address) !== mailbox),
      ),
    );
  }

  /**
   * Forgets whoever left, once they are on no folder any more, and that Google
   * refused an address it lists by now.
   */
  private async tidyAccounts(run: Run): Promise<void> {
    // Nothing was read, so who left isn't known.
    if (run.inputs.documents.length === 0) return;
    const needed = new Set(
      run.inputs.seers.flatMap((seer) => seer.emails.map(mailboxOf)),
    );
    const listed = new Map(
      [...run.now.values()]
        .flatMap((folder) => folder.entries)
        .filter((entry) => entry.type === 'user' && entry.address)
        .map((entry) => [mailboxOf(entry.address!), entry.id]),
    );
    for (const account of run.accounts.values()) {
      const { email, permission_id, refused_at } = account;
      const id = listed.get(email);
      if (!needed.has(email) && !isOnSomething(run, permission_id)) {
        await this.access.forgetAccount(run.chapterId, email);
      } else if (refused_at && id) {
        await this.access.saveAccount({
          ...account,
          permission_id: id,
          refused_at: null,
        });
      }
    }
  }

  /** Google won't share with this address, which doesn't hold up the others. */
  private async setAside(run: Run, email: string): Promise<void> {
    const account: ChapterDriveAccessAccount = {
      chapter_id: run.chapterId,
      email: mailboxOf(email),
      permission_id: null,
      refused_at: this.now().toISOString(),
    };
    run.accounts.set(account.email, account);
    await this.access.saveAccount(account);
  }

  /** Google didn't make a change: why decides what the rest of the run does. */
  private async refused(
    run: Run,
    step: DriveAccessStep,
    error: unknown,
  ): Promise<void> {
    const id = step.folderId;
    if (!(error instanceof GoogleDriveApiError)) throw error;
    if (error.kind === 'rate_limited') throw error;
    // An account that is on some folder is one Google takes, so what it
    // refused is this folder. Frapp's own is never the trouble either.
    const byAddress =
      step.kind === 'give' &&
      !isOnSomething(run, step.account) &&
      mailboxOf(step.email) !== mailboxOf(this.frappEmail());
    if (byAddress && isNoGoogleAccount(error)) {
      await this.setAside(run, step.email);
      return;
    }
    const refusal =
      error.kind === 'not_found' ||
      error.kind === 'forbidden' ||
      error.status === 400;
    if (!refusal) {
      // It may have gone through all the same, so the folder is read again
      // next time rather than trusted.
      run.stuck.set(id, 'broken');
      const folder = run.now.get(id)!;
      await this.access.saveFolder({
        ...folder,
        added:
          step.kind === 'give' ? [...folder.added, step.account] : folder.added,
        read_at: new Date(0).toISOString(),
      });
      run.broken += 1;
      if (run.broken >= GIVE_UP_AFTER) throw error;
      return;
    }
    this.report('google-drive-access-refused', 'warning', error, step.kind);
    run.broken = 0;
    const before = run.now.get(id)!.entries;
    await this.readFolder(run, id);
    const folder = run.now.get(id);
    if (!folder) return;
    // Someone took the entry off in Drive first: only the plan was behind.
    if (step.kind === 'take' || step.kind === 'change') {
      const had = (entries: typeof before) =>
        entries.some((each) => each.id === step.account && !each.inherited);
      if (had(before) && !had(folder.entries)) return;
    }
    if (!run.kept.has(id)) {
      await this.dropFolder(run, id);
      return;
    }
    // Frapp may still change who opens the folder, so it is the address.
    if (byAddress && !run.stuck.has(id)) {
      await this.setAside(run, step.email);
      return;
    }
    run.stuck.set(id, 'refused');
    // Frapp may have been made a Viewer, which would refuse every folder.
    if (id !== run.topId) await this.readFolder(run, run.topId);
  }

  // Keeping the lease, and giving it back --------------------------------------

  private stopWhenTimeIsUp(run: Run): void {
    if (this.stopping || this.now().getTime() >= run.startedAt + RUN_MS) {
      throw new Stop('more');
    }
  }

  /** The chapter's revision now, with the lease renewed. */
  private async renew(run: Run): Promise<number> {
    const now = this.now();
    const revision = await this.access.renew(
      run.chapterId,
      run.lease,
      new Date(now.getTime() + DRIVE_ACCESS_LEASE_SECONDS * 1000),
      run.progress,
    );
    if (revision === null) throw new Stop('lost');
    run.renewedAt = now.getTime();
    return revision;
  }

  /**
   * Whether the chapter is still this run's. Turned off in the middle of a
   * change, its row is gone, and keeping what the change did fails.
   */
  private async stillOurs(run: Run): Promise<boolean> {
    try {
      await this.renew(run);
      return true;
    } catch (error) {
      return !(error instanceof Stop);
    }
  }

  private async giveBack(
    run: Run,
    outcome: Exclude<DriveAccessOutcome, 'off' | 'lost'>,
    cause: unknown,
  ): Promise<void> {
    const now = this.now();
    if (outcome === 'done' || outcome === 'more') {
      const done = outcome === 'done';
      await this.access.finish(run.chapterId, run.lease, run.revision, {
        ...run.progress,
        ...(done ? { folders_left: 0, checked_at: now.toISOString() } : {}),
        due_at: done ? null : now.toISOString(),
        problem: null,
        problem_folder_id: null,
        problem_since: null,
      });
      return;
    }
    if (cause !== undefined) {
      const ours = !(cause instanceof GoogleDriveApiError);
      const level = ours ? 'error' : 'warning';
      this.report('google-drive-access-run', level, cause, outcome);
    }
    const since = run.claimed.problem_since ?? now.toISOString();
    const age = now.getTime() - Date.parse(since);
    const left = this.whatIsLeft(run);
    if (left) run.progress.folders_left = left.foldersLeft;
    const leavers = left !== null && left.leaving > 0;
    if (leavers && age >= LEAVERS_ALERT_MS) {
      reportCaughtFailure(this.logger, {
        level: 'error',
        site: 'google-drive-access-leavers',
        message: `People who left chapter ${run.chapterId} can still open folders in its Google Drive: ${outcome}`,
        tags: { reason: outcome },
      });
    }
    const refused = [...run.stuck].find(([, why]) => why === 'refused');
    await this.access.finish(run.chapterId, run.lease, run.revision, {
      ...run.progress,
      due_at: run.copyTells ? null : nextTry(outcome, now, age, leavers),
      problem: outcome,
      problem_folder_id: outcome === 'folder' ? (refused?.[0] ?? null) : null,
      problem_since: since,
    });
  }

  /** What a run that stopped early didn't get to; null when it never read all. */
  private whatIsLeft(run: Run): DriveAccessPlan | null {
    const { documents, unplaced } = run.inputs;
    const readAll = documents.every(
      ({ drive_folder_id: id }) => run.gone.has(id) || run.now.has(id),
    );
    if (run.claimed.state !== 'on' || documents.length === 0) return null;
    return unplaced === 0 && readAll ? this.plan(run) : null;
  }

  private frappEmail(): string {
    return this.drive.serviceAccountEmail() ?? '';
  }

  /** Only Google's reason leaves here: never an address, a name or an id. */
  private report(
    site: string,
    level: 'warning' | 'error',
    error: unknown,
    doing: string,
  ): void {
    reportCaughtFailure(this.logger, {
      level,
      site,
      message: `Google Drive access: ${doing} didn't go through`,
      error,
      tags: {
        doing,
        ...(error instanceof GoogleDriveApiError
          ? { google_reason: error.reason, google_kind: error.kind }
          : {}),
      },
    });
  }
}

function isKind(error: unknown, kind: GoogleDriveApiError['kind']): boolean {
  return error instanceof GoogleDriveApiError && error.kind === kind;
}

/** Whether the account is on any folder, as last read or changed. */
const isOnSomething = (run: Run, account: string | null): boolean =>
  [...run.now.values()].some(({ entries }) =>
    entries.some((each) => each.id === account),
  );

/** What a reading said, to compare two by. */
const asRead = (folder: ChapterDriveAccessFolder | undefined): string =>
  [
    `limited ${folder?.limited}`,
    ...(folder?.entries ?? []).map(
      ({ id, role, inherited }) => `${id} ${role} ${inherited}`,
    ),
  ]
    .sort()
    .join();

/** The folders gone from Drive with every folder inside them: parents first. */
function insideGone({ gone, inputs }: Run): Set<string> {
  const out = new Set(gone);
  for (const { drive_folder_id, drive_parent_id } of inputs.documents) {
    if (drive_parent_id && out.has(drive_parent_id)) out.add(drive_folder_id);
  }
  return out;
}

/**
 * When a chapter with a problem is looked at again: after 2 minutes, then 10,
 * then every hour, and never later than 10 minutes while someone who left can
 * still open a folder. A Google sign-in or a role's email marks the chapter, so
 * `nobody` isn't asked about here.
 */
function nextTry(
  problem: ChapterDriveAccessProblem,
  now: Date,
  age: number,
  leavers: boolean,
): string | null {
  if (problem === 'nobody') return null;
  const minutes =
    age < 10 * 60_000 ? 2 : age < 60 * 60_000 || leavers ? 10 : 60;
  return new Date(now.getTime() + minutes * 60_000).toISOString();
}
