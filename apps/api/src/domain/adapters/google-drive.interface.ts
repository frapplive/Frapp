/**
 * The Google side of a chapter's connected Drive folder (#5157): a service
 * account that reaches what a chapter shared with it and nothing else, only the
 * calls Frapp makes. Files are read, never changed. What it writes is who can
 * open a folder (#6598), and only for a chapter that turned that on.
 */
export const GOOGLE_DRIVE_API = 'GOOGLE_DRIVE_API';

export const GOOGLE_DRIVE_FOLDER_MIME = 'application/vnd.google-apps.folder';

/** A file or folder in Drive, as a listing reads it. */
export interface GoogleDriveItem {
  id: string;
  name: string;
  mimeType: string;
  /** RFC 3339. */
  modifiedTime: string;
  /** Bytes, for a stored file; null for a Google Doc, Sheet, Slides and folders. */
  size: number | null;
  /** The item's page in Drive. */
  webViewLink: string | null;
  /**
   * The item's Description in Drive, for the connect check's code (#5185).
   * Only `getItem` asks Google for it: a listing's items always carry null.
   */
  description?: string | null;
  /**
   * The folders that hold it, as far as the service account can see them.
   * Only `getItem` asks Google for them: a listing's items always carry [].
   */
  parents?: string[];
  /**
   * Who has access, by permission id, as far as Google shows them to the
   * service account. `anyoneWithLink` or `anyone` means anyone with the link
   * can open it (#5434). Only `getItem` asks for them; empty when Google
   * doesn't say.
   */
  permissionIds?: string[];
  /**
   * Whether whoever read it may edit it. Only `getItemAs` asks: what the
   * service account reads is never its to edit.
   */
  canEdit?: boolean;
  /**
   * Whether whoever read it may share it, which an editor can't always do: a
   * My Drive owner can turn off sharing for editors, and in a shared drive
   * only Managers (and Content managers, where the drive allows it) share a
   * folder. Only `getItemAs` asks; absent when Google doesn't say.
   */
  canShare?: boolean;
  /** The shared drive that holds it; absent in someone's My Drive. Only `getItemAs` asks. */
  driveId?: string | null;
  /** In the owner's trash. Only `getItem` asks; a listing leaves trash out. */
  trashed?: boolean;
  /**
   * The key a link must carry to open the file for someone without direct
   * access (Google's 2021 link-sharing update), or null when it needs none.
   * Only `getItem` asks.
   */
  resourceKey?: string | null;
}

/**
 * The permission ids Drive gives "anyone with the link" and "public on the
 * web" (#5434): a file carrying one is open to whoever has its link.
 */
export const GOOGLE_DRIVE_LINK_PERMISSION_IDS: ReadonlySet<string> = new Set([
  'anyoneWithLink',
  'anyone',
]);

/** What a permission lets its holder do, lowest first. */
export const GOOGLE_DRIVE_ROLES = [
  'reader',
  'commenter',
  'writer',
  'fileOrganizer',
  'organizer',
  'owner',
] as const;
export type GoogleDriveRole = (typeof GOOGLE_DRIVE_ROLES)[number];

/** One way into a folder, as Google lists it. */
export interface GoogleDriveAccessEntry {
  /** Google's id for the account or group, the same on every folder. */
  id: string;
  /** `anyone` is anyone with the link, or anyone at all. */
  type: 'user' | 'group' | 'domain' | 'anyone';
  role: GoogleDriveRole;
  /** The account's or group's address, or the domain; null for `anyone`. */
  address: string | null;
  /**
   * Comes from a folder above rather than this one. On a folder with limited
   * access it opens nothing.
   */
  inherited: boolean;
}

/** Who can open a folder, and what Frapp may change about that. */
export interface GoogleDriveFolderAccess {
  /** Google's limited access: only people added on the folder itself open it. */
  limited: boolean;
  /** Whether Frapp may add and remove people. */
  canShare: boolean;
  /** Whether Frapp may turn limited access on and off. */
  canLimit: boolean;
  /** In a shared drive rather than someone's My Drive. */
  inSharedDrive: boolean;
  trashed: boolean;
  entries: GoogleDriveAccessEntry[];
}

export type GoogleDriveErrorKind =
  /** The item is gone, or was never shared with the service account (404). */
  | 'not_found'
  /** Google refused this item (403 that isn't a rate limit). */
  | 'forbidden'
  /** A quota or rate limit (403 rate limits, 429). */
  | 'rate_limited'
  /** The file is larger than Google exports, or than Frapp takes. */
  | 'too_large'
  /** Anything else: a 5xx, a timeout, a network failure, a 400. */
  | 'failed';

export class GoogleDriveApiError extends Error {
  constructor(
    readonly kind: GoogleDriveErrorKind,
    readonly status: number | null,
    /** Google's own short reason, never a token or a body. */
    readonly reason: string,
  ) {
    super(`Google Drive: ${kind}${status ? ` (${status})` : ''}: ${reason}`);
    this.name = 'GoogleDriveApiError';
  }

  /** Whether the item is gone, or was never Frapp's to open. */
  get outOfReach(): boolean {
    return this.kind === 'not_found' || this.kind === 'forbidden';
  }
}

export interface IGoogleDriveApi {
  /** Whether a Drive service account is configured, with or without a key file. */
  isConfigured(): boolean;
  /** The address a chapter shares its folder with, or null when unconfigured. */
  serviceAccountEmail(): string | null;
  /**
   * A short code only this server can make for `subject`, keyed by
   * `GOOGLE_DRIVE_PROOF_SECRET` (or a key file's private key when that is
   * unset), or null when unconfigured. Connecting
   * asks for it in the folder (#5185): only someone who can edit the folder
   * can put it there.
   */
  proofCode(subject: string): string | null;
  /**
   * One item by id, with its Description, parents and permission ids.
   * `resourceKey` is the `resourcekey` some older link-shared files need.
   */
  getItem(id: string, resourceKey?: string | null): Promise<GoogleDriveItem>;
  /**
   * A folder's children, not trashed. Every one of them, or it throws: what a
   * listing leaves out looks deleted.
   */
  listChildren(folderId: string): Promise<GoogleDriveItem[]>;
  /** A stored file's bytes; refuses past `maxBytes` with `too_large`. */
  download(
    fileId: string,
    maxBytes: number,
    resourceKey?: string | null,
  ): Promise<Uint8Array>;
  /** A Google Doc, Sheet or Slides exported as `mimeType`. */
  exportAs(
    fileId: string,
    mimeType: string,
    maxBytes: number,
    resourceKey?: string | null,
  ): Promise<Uint8Array>;

  /**
   * What an access token from a member's own Google sign-in is for: the
   * OAuth client it was issued to and its scopes, from Google's tokeninfo.
   * Null when Google says it is not a live token.
   */
  userTokenInfo(
    accessToken: string,
  ): Promise<{ clientId: string; scopes: string[] } | null>;
  /** One item read as the member whose token this is, with `canEdit`. */
  getItemAs(accessToken: string, id: string): Promise<GoogleDriveItem>;
  /**
   * Shares an item with the service account as an Editor, as the member whose
   * token this is, without Google's email. Returns the permission's id.
   * Editor, because a Viewer can't change who opens the folder (#6598).
   */
  shareWithServiceAccount(accessToken: string, id: string): Promise<string>;
  /** Takes back a permission `shareWithServiceAccount` made. */
  unshare(accessToken: string, id: string, permissionId: string): Promise<void>;

  // Who can open a folder (#6598), as the service account. Google takes one
  // change to a folder at a time, so a caller never runs two at once.

  /** Who can open a folder now. */
  readAccess(folderId: string): Promise<GoogleDriveFolderAccess>;
  /**
   * Adds an account to a folder without Google's email, and answers Google's
   * id for it. An address with no Google account is refused as
   * `cannotInviteNonGoogleUser` ({@link isNoGoogleAccount}).
   */
  giveAccess(
    folderId: string,
    email: string,
    role: 'reader' | 'writer',
  ): Promise<string>;
  /** Changes what an account already on the folder may do there. */
  changeAccess(
    folderId: string,
    permissionId: string,
    role: 'reader' | 'writer',
  ): Promise<void>;
  /**
   * Takes an account or a link off the folder. Google answers `not_found` for
   * one that is already gone, for one that comes from a folder above, and for a
   * folder Frapp can't see any more, so the caller reads the folder to tell.
   */
  takeAccess(folderId: string, permissionId: string): Promise<void>;
  /** Turns the folder's limited access on or off. */
  setLimited(folderId: string, limited: boolean): Promise<void>;
}

/** Google's answer for an address that is nobody's Google account. */
export function isNoGoogleAccount(error: unknown): boolean {
  return (
    error instanceof GoogleDriveApiError &&
    error.reason === 'cannotInviteNonGoogleUser'
  );
}
