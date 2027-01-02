/**
 * A chapter's folders as Google has them, and who reaches each (#6598): a
 * folder passes its people on to the folders inside it, until one is limited,
 * which only the people added on it can open. The plan
 * (`drive-access-plan.ts`) changes a copy as it goes, and the review
 * (`drive-access-review.ts`) reads one.
 */
import {
  GOOGLE_DRIVE_ROLES,
  type GoogleDriveAccessEntry,
  type GoogleDriveRole,
} from '../adapters/google-drive.interface';
import { mailboxName, mailboxOf, type DriveWant } from './drive-access';

/** A folder Frapp keeps, with who should open it. */
export interface DriveFolderPlan {
  /** Its id in Drive. */
  id: string;
  /** The folder it sits in, or null for the connected folder. */
  parentId: string | null;
  want: ReadonlyMap<string, DriveWant>;
}

/** Who can open a folder now: its own entries, and the top one's from above. */
export interface DriveFolderNow {
  limited: boolean;
  entries: readonly GoogleDriveAccessEntry[];
  /** The accounts on it that Frapp added itself. */
  added: readonly string[];
}

export interface DriveTreeInput {
  /** Parents before the folders inside them, the connected folder first. */
  folders: readonly DriveFolderPlan[];
  now: ReadonlyMap<string, DriveFolderNow>;
  /** Frapp's own address in Drive, which must keep every folder. */
  frappEmail: string;
  /** Folders Google refused a change to: left as they are for now. */
  stuck?: ReadonlySet<string>;
}

/** How much a role allows, 1 for a Viewer and up; 0 is nothing. */
export const driveRank = (role: GoogleDriveRole): number =>
  GOOGLE_DRIVE_ROLES.indexOf(role) + 1;

/** An entry on the folder itself. */
interface DriveTreeEntry {
  rank: number;
  /** Google listed it, so it can be changed rather than added. */
  listed: boolean;
  type: GoogleDriveAccessEntry['type'];
}

export interface DriveTreeFolder {
  id: string;
  parent: DriveTreeFolder | null;
  children: DriveTreeFolder[];
  limited: boolean;
  /** Who is on the folder itself, by account. */
  direct: Map<string, DriveTreeEntry>;
  want: ReadonlyMap<string, DriveWant>;
  /** The accounts on it that Frapp added itself. */
  added: ReadonlySet<string>;
  stuck: boolean;
}

export class DriveTree {
  /** In the order they were given: parents first. */
  readonly folders: DriveTreeFolder[] = [];
  /** Folders that left the connected one, and what Frapp last knew of them. */
  readonly former: DriveTreeFolder[] = [];
  /** Who reaches the connected folder from above it in Drive. */
  readonly fromAbove = new Map<string, number>();
  /**
   * Who always keeps every folder, by account, with their address: Frapp,
   * which couldn't put a mistake right without it, and the account that owns
   * the connected folder, whose Drive this is.
   */
  readonly keepers = new Map<string, string>();

  constructor({ folders, now, frappEmail, stuck }: DriveTreeInput) {
    const byId = new Map<string, DriveTreeFolder>();
    for (const { id, parentId, want } of folders) {
      const read = now.get(id);
      if (!read) throw new Error('A folder was planned before it was read');
      const parent = parentId === null ? null : byId.get(parentId);
      if (parent === undefined || (parent === null && byId.size > 0)) {
        throw new Error('A folder was planned before the one it sits in');
      }
      const folder = treeFolder(id, read, want, parent, stuck);
      byId.set(id, folder);
      this.folders.push(folder);
      if (parent) parent.children.push(folder);
      else this.readTop(read, now, frappEmail);
    }
    for (const [id, read] of now) {
      if (byId.has(id)) continue;
      this.former.push(treeFolder(id, read, new Map(), null, stuck));
    }
  }

  private readTop(
    top: DriveFolderNow,
    now: DriveTreeInput['now'],
    frappEmail: string,
  ): void {
    const frapp = mailboxOf(frappEmail);
    const isFrapp = ({ type, address }: GoogleDriveAccessEntry) =>
      type === 'user' && address !== null && mailboxOf(address) === frapp;
    for (const entry of top.entries) {
      if (entry.inherited) {
        const rank = driveRank(entry.role);
        if (rank > (this.fromAbove.get(entry.id) ?? 0)) {
          this.fromAbove.set(entry.id, rank);
        }
      }
      if (entry.type !== 'user' || !entry.address || isFrapp(entry)) continue;
      if (entry.role === 'owner') this.keepers.set(entry.id, entry.address);
    }
    // Looked for on every folder: the connected one may let Frapp in by a link
    // or a group, and only a folder inside it name Frapp.
    let account = mailboxName(frapp);
    for (const { entries } of now.values()) {
      account = entries.find(isFrapp)?.id ?? account;
    }
    this.keepers.set(account, frappEmail);
  }

  /**
   * Whether an entry is Frapp's to change: never a keeper's, and never an owner
   * or a shared drive's manager, whom Google keeps whatever a folder says.
   */
  managed(account: string, rank: number): boolean {
    return rank <= driveRank('writer') && !this.keepers.has(account);
  }

  /** What the account can do in the folder now, 0 for nothing. */
  reach(folder: DriveTreeFolder, account: string): number {
    let best = 0;
    let at: DriveTreeFolder | null = folder;
    while (at) {
      best = Math.max(best, at.direct.get(account)?.rank ?? 0);
      if (at.limited) return best;
      at = at.parent;
    }
    return Math.max(best, this.fromAbove.get(account) ?? 0);
  }

  /** Every account with any way into the folder. */
  reaching(folder: DriveTreeFolder): Set<string> {
    const out = new Set<string>();
    let at: DriveTreeFolder | null = folder;
    while (at) {
      for (const account of at.direct.keys()) out.add(account);
      if (at.limited) return out;
      at = at.parent;
    }
    for (const account of this.fromAbove.keys()) out.add(account);
    return out;
  }

  /** The folder and every one below it that would pass on someone added to it. */
  passesTo(folder: DriveTreeFolder): DriveTreeFolder[] {
    const out = [folder];
    for (const next of out) {
      for (const child of next.children) if (!child.limited) out.push(child);
    }
    return out;
  }
}

function treeFolder(
  id: string,
  read: DriveFolderNow,
  want: ReadonlyMap<string, DriveWant>,
  parent: DriveTreeFolder | null,
  stuck: ReadonlySet<string> | undefined,
): DriveTreeFolder {
  const direct = new Map<string, DriveTreeEntry>();
  for (const entry of read.entries) {
    if (entry.inherited) continue;
    const rank = driveRank(entry.role);
    if (rank <= (direct.get(entry.id)?.rank ?? 0)) continue;
    direct.set(entry.id, { rank, listed: true, type: entry.type });
  }
  return {
    id,
    parent,
    children: [],
    limited: read.limited,
    direct,
    want,
    added: new Set(read.added),
    stuck: stuck?.has(id) ?? false,
  };
}

/** What the account should be able to do in the folder, 0 for nothing. */
export function driveWanted(folder: DriveTreeFolder, account: string): number {
  const want = folder.want.get(account);
  return want ? driveRank(want.role) : 0;
}
