import { isAllowedUploadMime, MAX_UPLOAD_BYTES } from '@repo/validation';
import {
  GOOGLE_DRIVE_FOLDER_MIME,
  GoogleDriveApiError,
  type GoogleDriveItem,
} from '#domain/adapters/google-drive.interface';
import { mapWithConcurrency } from '#domain/utils/map-with-concurrency';

/** Folders listed at once. */
const DRIVE_LISTS_AT_ONCE = 8;
/** Google's own types Frapp turns into files people can open anywhere. */
const EXPORTS: Record<string, { mime: string; extension: string }> = {
  'application/vnd.google-apps.document': {
    mime: 'application/pdf',
    extension: 'pdf',
  },
  'application/vnd.google-apps.presentation': {
    mime: 'application/pdf',
    extension: 'pdf',
  },
  'application/vnd.google-apps.spreadsheet': {
    mime: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    extension: 'xlsx',
  },
};
/** Extensions a title drops, the way an upload's title does. */
const TITLE_EXTENSION =
  /\.(pdf|docx?|xlsx?|pptx?|txt|csv|jpe?g|png|gif|webp|heic|heif)$/i;

/** One Drive folder the pass read: the connected one, or one below it. */
interface PlannedFolder {
  driveId: string;
  /** Null for the connected folder itself. */
  parentDriveId: string | null;
  /** Its name in Drive, cleaned. */
  name: string;
  /** Drive names from the connected folder down to this one, itself last. */
  path: string[];
}

/** One Drive file as Documents should hold it. */
export interface PlannedFile {
  item: GoogleDriveItem;
  /** The Drive folder it sits in, which names its Frapp folder. */
  folderDriveId: string;
  title: string;
  filename: string;
  contentType: string;
  /** Set for a Google Doc, Sheet or Slides, which are exported. */
  exportMime: string | null;
}

/** Everything under a connected folder, as Documents should hold it. */
export interface DriveTree {
  /** Every folder, parents before their children. */
  folders: PlannedFolder[];
  files: PlannedFile[];
  /** Files Documents can't take. */
  skipped: number;
  /**
   * The Drive ids of the folders Google wouldn't open. With any, a file that
   * isn't in `files` may still be in Drive, so the read can't say what left.
   */
  unopened: Set<string>;
  /** How many folders were left to the chapter that connected them first. */
  elsewhere: number;
}

/**
 * Reads a connected folder whole: every folder in it, however many and
 * however deep, and every file. Level by level, several folders at once.
 */
export async function readDriveTree(
  root: GoogleDriveItem,
  listChildren: (folderId: string) => Promise<GoogleDriveItem[]>,
  leave: {
    /** Folders other chapters connected first (#5185): never read into this one. */
    folders: ReadonlySet<string>;
    /**
     * Files the chapter added by their own link (#5434): already in
     * Documents, and the link's to keep, so the folder neither copies them a
     * second time nor counts them.
     */
    files: ReadonlySet<string>;
  },
): Promise<DriveTree> {
  const rootName = cleanName(root.name) || 'Google Drive';
  const top: PlannedFolder = {
    driveId: root.id,
    parentDriveId: null,
    name: rootName,
    path: [rootName],
  };
  const tree: DriveTree = {
    folders: [top],
    files: [],
    skipped: 0,
    unopened: new Set(),
    elsewhere: 0,
  };
  // An item in two places counts once, and a folder below itself ends there.
  const seen = new Set<string>([root.id]);

  for (let level = [top]; level.length > 0;) {
    const lists = await mapWithConcurrency(
      level,
      DRIVE_LISTS_AT_ONCE,
      async (folder) => {
        try {
          return await listChildren(folder.driveId);
        } catch (error) {
          // One folder deleted or unshared doesn't stop the rest. Only the
          // connected folder itself going says Frapp lost access.
          if (
            folder !== top &&
            error instanceof GoogleDriveApiError &&
            error.outOfReach
          ) {
            return null;
          }
          throw error;
        }
      },
    );
    const below: PlannedFolder[] = [];
    level.forEach((folder, index) => {
      const children = lists[index];
      if (children === null) {
        tree.unopened.add(folder.driveId);
        return;
      }
      for (const item of children) {
        if (seen.has(item.id)) continue;
        seen.add(item.id);
        if (item.mimeType === GOOGLE_DRIVE_FOLDER_MIME) {
          if (leave.folders.has(item.id)) {
            tree.elsewhere += 1;
            continue;
          }
          const name = cleanName(item.name) || 'Untitled folder';
          const found: PlannedFolder = {
            driveId: item.id,
            parentDriveId: folder.driveId,
            name,
            path: [...folder.path, name],
          };
          tree.folders.push(found);
          below.push(found);
          continue;
        }
        if (leave.files.has(item.id)) continue;
        const file = planFile(item, folder.driveId);
        if (file) tree.files.push(file);
        else tree.skipped += 1;
      }
    });
    level = below;
  }
  return tree;
}

/** A Drive file as Documents would hold it, or null when Documents can't. */
export function planFile(
  item: GoogleDriveItem,
  folderDriveId: string,
): PlannedFile | null {
  const name = cleanName(item.name);
  if (!item.id || !name) return null;
  const exported = EXPORTS[item.mimeType];
  if (exported) {
    return {
      item,
      folderDriveId,
      title: name,
      filename: `${name}.${exported.extension}`,
      contentType: exported.mime,
      exportMime: exported.mime,
    };
  }
  // Forms, shortcuts, drawings, sites and the rest of Google's own types have
  // no file to copy.
  if (item.mimeType.startsWith('application/vnd.google-apps.')) return null;
  if (!isAllowedUploadMime('document', item.mimeType)) return null;
  if (item.size !== null && item.size > MAX_UPLOAD_BYTES) return null;
  return {
    item,
    folderDriveId,
    title: name.replace(TITLE_EXTENSION, '') || name,
    filename: name,
    contentType: item.mimeType,
    exportMime: null,
  };
}

/** Drive allows names Frapp folders and titles don't: trim and cap them. */
function cleanName(name: string): string {
  return name.replace(/\s+/g, ' ').trim().slice(0, 200);
}
