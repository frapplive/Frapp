/**
 * The changes that make a chapter's Google Drive match who should open each
 * folder, in an order that is safe to stop anywhere (#6598;
 * `spec/behavior/chapter-docs.md` § Access in Google Drive). Pure.
 *
 * A folder in Drive can't refuse someone its parent lets in: it can only be
 * limited, which turns away everyone not added on it. So a folder narrower than
 * the one it sits in is limited, one as wide takes its people from there, and
 * one wider adds the rest itself.
 *
 * Three promises hold after every single change, whatever fails next:
 * - Frapp keeps every folder it has, or it couldn't put a mistake right.
 * - Nobody can open a folder they couldn't before and shouldn't. Before someone
 *   is added, every folder that would pass them on is checked.
 * - Nobody who should open a folder loses it on the way, so an account is added
 *   where it stays before it is taken off where it doesn't. Only a folder
 *   Google refuses to change breaks this one.
 *
 * Each change is worked out on a copy of Drive that already has the ones before
 * it, and `drive-access-plan.spec.ts` plays plans against a model of Google's
 * rules.
 */
import type { DriveRole, DriveWant } from './drive-access';
import {
  DriveTree,
  driveRank,
  driveWanted,
  type DriveTreeFolder,
  type DriveTreeInput,
} from './drive-access-tree';

/** One change to one folder. `account` is the name a want goes by. */
export type DriveAccessStep =
  | {
      kind: 'give';
      folderId: string;
      account: string;
      email: string;
      role: DriveRole;
    }
  | { kind: 'change'; folderId: string; account: string; role: DriveRole }
  | { kind: 'take'; folderId: string; account: string }
  | { kind: 'limit'; folderId: string }
  | { kind: 'open'; folderId: string };

export interface DriveAccessPlan {
  steps: DriveAccessStep[];
  /** How many of the first steps take off people who should open nothing. */
  leaving: number;
  /** How many folders someone wrongly can or can't open right now. */
  foldersLeft: number;
}

export function planDriveAccess(input: DriveTreeInput): DriveAccessPlan {
  const tree = new DriveTree(input);
  const foldersLeft = tree.folders.filter((f) => !matches(tree, f)).length;
  const steps: DriveAccessStep[] = [];

  const take = (folder: DriveTreeFolder, account: string) => {
    steps.push({ kind: 'take', folderId: folder.id, account });
    folder.direct.delete(account);
  };
  /** Lists the account on the folder, unless that lets it into one below. */
  const list = (folder: DriveTreeFolder, account: string, want: DriveWant) => {
    const rank = driveRank(want.role);
    const has = folder.direct.get(account);
    if (folder.stuck || (has?.rank ?? 0) >= rank) return;
    const letsIn = (below: DriveTreeFolder) =>
      driveWanted(below, account) < rank && tree.reach(below, account) < rank;
    if (!tree.keepers.has(account) && tree.passesTo(folder).some(letsIn)) {
      return;
    }
    const { role, email } = want;
    steps.push(
      has?.listed
        ? { kind: 'change', folderId: folder.id, account, role }
        : { kind: 'give', folderId: folder.id, account, email, role },
    );
    folder.direct.set(account, {
      rank,
      listed: has?.listed ?? false,
      type: 'user',
    });
  };

  // 1. People who should open nothing here any more: whoever left, and anyone
  // who was never a member. Nothing else waits on them and they wait on nothing.
  const wantedSomewhere = new Set(
    tree.folders.flatMap((folder) => [...folder.want.keys()]),
  );
  for (const folder of [...tree.folders, ...tree.former]) {
    if (folder.stuck) continue;
    for (const [account, { rank, type }] of [...folder.direct]) {
      if (type !== 'user' || !tree.managed(account, rank)) continue;
      if (!wantedSomewhere.has(account)) take(folder, account);
    }
  }
  const leaving = steps.length;

  // 2. Frapp itself, where only a link or a group lets it in: taking that off
  // would shut it out.
  for (const folder of tree.folders) {
    if (folder.parent && !folder.limited) continue;
    for (const [account, email] of tree.keepers) {
      if (tree.reach(folder, account) >= driveRank('writer')) continue;
      list(folder, account, { role: 'writer', email });
    }
  }

  // 3. Limit the folders narrower than the one they sit in, deepest first, each
  // once everyone who keeps it, and keeps a folder below it, is listed.
  for (const folder of [...tree.folders].reverse()) {
    if (folder.stuck || folder.limited || !mustLimit(tree, folder)) continue;
    for (const each of tree.passesTo(folder)) {
      for (const [account, want] of listedOn(tree, each, each === folder)) {
        list(each, account, want);
      }
    }
    steps.push({ kind: 'limit', folderId: folder.id });
    folder.limited = true;
  }

  // 4. Whoever has too much somewhere is first listed where they stay, and
  // everyone is before a link or a group goes, which may be their way in,
  const tooMuch = (folder: DriveTreeFolder) =>
    [...folder.direct].filter(
      ([account, { rank }]) =>
        tree.managed(account, rank) && rank > driveWanted(folder, account),
    );
  const going = tree.folders.flatMap(tooMuch);
  const moving = new Set(going.map(([account]) => account));
  const shared = going.some(([, { type }]) => type !== 'user');
  for (const folder of tree.folders) {
    for (const [account, want] of listedOn(tree, folder, folder.limited)) {
      if (shared || moving.has(account)) list(folder, account, want);
    }
  }
  // then lowered or taken off where they don't.
  for (const folder of tree.folders) {
    if (folder.stuck) continue;
    for (const [account, entry] of tooMuch(folder)) {
      const role = folder.want.get(account)?.role;
      if (role) {
        steps.push({ kind: 'change', folderId: folder.id, account, role });
        entry.rank = driveRank(role);
      } else {
        take(folder, account);
      }
    }
  }

  // 5. Folders as wide as the one they sit in take their people from there
  // again, once nobody comes with them who shouldn't.
  for (const folder of tree.folders) {
    if (folder.stuck || !folder.limited || mustLimit(tree, folder)) continue;
    if (!safeToOpen(tree, folder)) continue;
    steps.push({ kind: 'open', folderId: folder.id });
    folder.limited = false;
  }

  // 6. Everyone else who should open a folder, from the top down.
  for (const folder of tree.folders) {
    for (const [account, want] of listedOn(tree, folder, folder.limited)) {
      list(folder, account, want);
    }
  }
  return { steps, leaving, foldersLeft };
}

/** Whether someone would reach the folder from above with more than it allows. */
function mustLimit(tree: DriveTree, folder: DriveTreeFolder): boolean {
  const { parent } = folder;
  if (parent) {
    return [...parent.want.keys()].some(
      (account) =>
        !tree.keepers.has(account) &&
        driveWanted(parent, account) > driveWanted(folder, account),
    );
  }
  return [...tree.fromAbove].some(
    ([account, rank]) =>
      tree.managed(account, rank) && rank > driveWanted(folder, account),
  );
}

/**
 * The accounts the folder itself must list: everyone, when it is limited, and
 * otherwise whoever the folder above gives less.
 */
function* listedOn(
  tree: DriveTree,
  folder: DriveTreeFolder,
  limited: boolean,
): Generator<[account: string, want: DriveWant]> {
  if (limited) {
    for (const [account, email] of tree.keepers) {
      yield [account, { role: 'writer', email }];
    }
  }
  for (const [account, want] of folder.want) {
    if (tree.keepers.has(account)) continue;
    const above = folder.parent
      ? driveWanted(folder.parent, account)
      : (tree.fromAbove.get(account) ?? 0);
    if (limited || driveRank(want.role) > above) yield [account, want];
  }
}

/** Whether exactly the right people can open the folder now. */
function matches(tree: DriveTree, folder: DriveTreeFolder): boolean {
  for (const account of folder.want.keys()) {
    if (tree.keepers.has(account)) continue;
    if (tree.reach(folder, account) < driveWanted(folder, account)) {
      return false;
    }
  }
  for (const account of tree.reaching(folder)) {
    const rank = tree.reach(folder, account);
    if (tree.managed(account, rank) && rank > driveWanted(folder, account)) {
      return false;
    }
  }
  return true;
}

/** Whether opening a limited folder lets in nobody who shouldn't be. */
function safeToOpen(tree: DriveTree, folder: DriveTreeFolder): boolean {
  const { parent } = folder;
  const below = tree.passesTo(folder);
  const coming = parent ? tree.reaching(parent) : tree.fromAbove.keys();
  for (const account of coming) {
    const rank = parent
      ? tree.reach(parent, account)
      : (tree.fromAbove.get(account) ?? 0);
    if (!tree.managed(account, rank)) continue;
    if (below.some((each) => rank > driveWanted(each, account))) return false;
  }
  return true;
}
