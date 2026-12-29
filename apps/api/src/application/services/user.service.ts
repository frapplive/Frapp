import { Inject, Injectable, Logger } from '@nestjs/common';
import {
  ACCOUNT_DELETED_MESSAGE,
  BLANK_NAME_REFUSAL,
  DISPLAY_NAME_MAX_LENGTH,
  fileExtension,
  isLaterReleaseNoteVersion,
  isValidBirthday,
  NAME_LOCK_COPY,
  REAL_NAME_COPY,
  realNamePartProblem,
  tidyNamePart,
  tooLongRefusal,
} from '@repo/validation';
import { USER_REPOSITORY } from '#domain/repositories/user.repository.interface';
import type { IUserRepository } from '#domain/repositories/user.repository.interface';
import {
  STORAGE_PROVIDER,
  type IStorageProvider,
} from '#domain/adapters/storage.interface';
import { User } from '#domain/entities/user.entity';
import {
  PROFILES_BUCKET,
  ownProfilePhotoPath,
  parseProfilePhotoPath,
  profileFolderPrefix,
} from '#domain/constants/storage';
import { ProfilePhotoUrlService } from './profile-photo-url.service';
import { DisplayNameLockService } from './display-name-lock.service';
import { teamAccountEmails } from '../../config/frapp-team-config';
import { logThrowable } from '../../infrastructure/observability/log-throwable';
import { reportCaughtFailure } from '../../infrastructure/observability/report-caught-failure';
import { assertUploadRequestAllowed } from './chapter-upload';
import { stripUploadedPhotoMetadata } from './uploaded-photo-metadata';
import {
  GoneError,
  InvalidInputError,
  NotAllowedError,
  NotFoundError,
} from '#domain/errors/domain-error';

/** The caller's own row, as `/v1/users/me` answers it. */
export type OwnProfile = User & {
  display_name_locked: boolean;
  /** One of the team's own accounts, which the phone never asks for a rating (#9409). */
  team_account: boolean;
};

/**
 * How old an unconfirmed upload in a member's folder must be before a photo
 * change deletes it. A day is far past any upload a device is still about to
 * confirm, so the delete can never race one.
 */
const STRAY_UPLOAD_AGE_MS = 24 * 60 * 60 * 1000;

/** Rounds of read-then-compare-and-set before {@link UserService.recordWhatsNewSeen} gives up. */
const WHATS_NEW_CAS_ATTEMPTS = 3;

@Injectable()
export class UserService {
  private readonly logger = new Logger(UserService.name);

  constructor(
    @Inject(USER_REPOSITORY) private readonly userRepo: IUserRepository,
    @Inject(STORAGE_PROVIDER)
    private readonly storageProvider: IStorageProvider,
    private readonly photoUrls: ProfilePhotoUrlService,
    private readonly nameLock: DisplayNameLockService,
  ) {}

  async findById(id: string): Promise<User> {
    const user = await this.userRepo.findById(id);
    if (!user) throw new NotFoundError('User not found');
    return user;
  }

  /**
   * The caller's own profile edit. A changed name is refused once it is
   * locked (#5801, #8209), and otherwise recorded in the audit log of each of
   * the member's chapters, so officers see every rename. Both name parts
   * sent while the account has never confirmed its name is setup's Your
   * room confirming it: `name_confirmed_at` is stamped, and from then on
   * only an officer changes it.
   */
  async update(id: string, data: Partial<User>): Promise<User> {
    const current = await this.requireLiveUser(id);
    // Judged on what was sent, before the stored part fills the other.
    const confirming = confirmsRealName(current, data);
    data = namePartsPatch(current, data);
    const patch: Partial<User> = birthdayPatch(current, data);
    const renamed =
      data.display_name !== undefined &&
      data.display_name !== current.display_name;
    if (renamed) {
      // The save that confirms the name is setup's own, so it passes the
      // lock an unconfirmed, settled member is under; nothing after it does.
      if (!confirming && (await this.nameLock.isLocked(current))) {
        throw new NotAllowedError(NAME_LOCK_COPY.refusal);
      }
      // Recorded before it is saved: a failed audit write refuses the rename
      // instead of saving one no chapter can see (#5801).
      await this.nameLock.recordRename(
        current,
        current.display_name,
        data.display_name as string,
      );
    }
    if (confirming) patch.name_confirmed_at = new Date().toISOString();
    return this.userRepo.update(id, patch);
  }

  /** {@link findById} with `avatar_url` made renderable, for the caller's own profile. */
  async findProfile(id: string): Promise<OwnProfile> {
    return this.ownProfile(await this.findById(id));
  }

  /**
   * The newest What's new entry any of the caller's devices has shown (#4043),
   * a `releaseNoteVersion`, or null when none has recorded one.
   */
  async whatsNewSeen(id: string): Promise<string | null> {
    return (await this.findById(id)).whats_new_seen_version ?? null;
  }

  /**
   * Record that one of the caller's devices showed What's new up to `version`.
   * Only ever moves forward: a device still on an older build, or a web
   * rollback, must not lower it, or a device that already showed the newer
   * entry's notes would see them pass for unread elsewhere. Answers with the
   * version the account holds afterwards.
   *
   * The write is a compare-and-set against the version just read, so two
   * devices writing at once can't lower it: the loser reads again and either
   * stops (the winner was newer) or tries once more.
   */
  async recordWhatsNewSeen(id: string, version: string): Promise<string> {
    let user = await this.requireLiveUser(id);
    for (let attempt = 0; attempt < WHATS_NEW_CAS_ATTEMPTS; attempt++) {
      const stored = user.whats_new_seen_version ?? null;
      if (!isLaterReleaseNoteVersion(version, stored)) return stored ?? version;
      if (await this.userRepo.compareAndSetWhatsNewSeen(id, stored, version)) {
        return version;
      }
      user = await this.requireLiveUser(id);
    }
    // Another device kept winning: what it wrote is at least as recent as a
    // read a moment ago, and losing here only costs one more open elsewhere.
    return user.whats_new_seen_version ?? version;
  }

  /**
   * The caller's own row as every `/v1/users/me` route answers it:
   * `avatar_url` made renderable (see {@link ProfilePhotoUrlService}), and
   * `display_name_locked`, which tells Profile to show the name read-only
   * (#5801, {@link DisplayNameLockService}).
   */
  async ownProfile(user: User): Promise<OwnProfile> {
    const [signed, locked] = await Promise.all([
      this.photoUrls.signRow(user, user.id),
      this.nameLockForDisplay(user),
    ]);
    return {
      ...signed,
      display_name_locked: locked,
      team_account: teamAccountEmails().includes(
        user.email.trim().toLowerCase(),
      ),
    };
  }

  /**
   * The lock as Profile and the name step show it. An unconfirmed name shows
   * editable even where `isLocked` holds: its one allowed save is the one
   * that confirms it, and a read-only box would leave the name step nothing
   * to send. A failed read shows the name editable rather than failing a route
   * whose write already landed; the rename itself is still checked when it
   * is sent.
   */
  private async nameLockForDisplay(user: User): Promise<boolean> {
    if (!user.name_confirmed_at) return false;
    try {
      return await this.nameLock.isLocked(user);
    } catch (error) {
      logThrowable(
        this.logger,
        'warn',
        `Could not read the name lock for user ${user.id}; showing the name editable`,
        error,
      );
      return false;
    }
  }

  /**
   * Mint a signed upload URL for a new profile photo.
   *
   * The key is server-minted and unique per request, not the member's
   * filename: signed uploads never overwrite, so re-using `photo.jpg` would
   * answer 409 on the second upload of a file with the same name. The
   * extension is kept because storage serves nothing else to type the object.
   */
  async requestAvatarUploadUrl(
    chapterId: string,
    userId: string,
    filename: string,
    contentType: string,
    sizeBytes?: number,
  ): Promise<{ signedUrl: string; storagePath: string }> {
    assertUploadRequestAllowed('image', { filename, contentType, sizeBytes });
    const ext = fileExtension(filename);

    const storagePath = `${profileFolderPrefix(chapterId, userId)}/${crypto.randomUUID()}.${ext}`;
    const signedUrl = await this.storageProvider.getSignedUploadUrl(
      PROFILES_BUCKET,
      storagePath,
      contentType,
    );
    return { signedUrl, storagePath };
  }

  /**
   * Make an uploaded object the caller's profile photo.
   *
   * The path must sit directly in the caller's own folder for the chapter the
   * request is scoped to, which is where `requestAvatarUploadUrl` puts it, and
   * the object must exist: a confirm with nothing behind it would otherwise
   * store a photo that renders broken on every surface.
   *
   * Then two kinds of object are deleted, best-effort:
   *
   * - the photo this one replaced, wherever it lives;
   * - uploads in this folder older than {@link STRAY_UPLOAD_AGE_MS} that were
   *   never confirmed.
   *
   * A younger unconfirmed upload is left alone, even though it is clutter,
   * because it can be another device's upload that is about to be confirmed.
   * Deleting it would fail that confirm, and when two confirms race, each
   * deleting the other's object would leave the photo pointing at nothing.
   *
   * Nothing serializes two confirms either, so the sweep never trusts the
   * `avatar_url` it read before writing. It re-reads the column after its own
   * write and spares whatever that holds: a retried confirm of the current
   * photo can land after another device's confirm and set the column back,
   * and deleting the "replaced" photo then would leave the member pointing at
   * a deleted object. `ChapterService` sweeps the logo folder the same way.
   *
   * The member's photo has already changed by the time the deletes run.
   * Whatever a failed delete leaves is still under the member's own folders,
   * which a chapter departure and an account deletion purge (#711); an upload
   * that lands after its member left the chapter is not yet covered (#2911).
   */
  async confirmAvatarUpload(
    chapterId: string,
    userId: string,
    storagePath: string,
  ): Promise<User> {
    const folder = profileFolderPrefix(chapterId, userId);
    const parsed = parseProfilePhotoPath(storagePath);
    if (!parsed || parsed.folder !== folder) {
      throw new InvalidInputError(
        'storage_path must be a photo in your own profile folder',
      );
    }

    const existing = await this.requireLiveUser(userId);
    const stored = await this.storageProvider.listObjects(
      PROFILES_BUCKET,
      folder,
    );
    if (!stored.some((object) => object.path === storagePath)) {
      throw new InvalidInputError(
        'No uploaded photo at storage_path. Upload it before confirming.',
      );
    }
    // Before the column points at it: no one sees the photo with the place
    // it was taken still in it (#6470).
    await stripUploadedPhotoMetadata(
      this.storageProvider,
      PROFILES_BUCKET,
      storagePath,
    );

    const user = await this.userRepo.update(userId, {
      avatar_url: storagePath,
    });

    let current: string | null;
    try {
      current = (await this.userRepo.findById(userId))?.avatar_url ?? null;
    } catch (error) {
      // Without knowing what is current, deleting anything could delete it.
      logThrowable(
        this.logger,
        'warn',
        `Skipped the profile photo sweep for user ${userId}: could not re-read avatar_url`,
        error,
      );
      return this.ownProfile(user);
    }
    const keep = new Set([storagePath, current]);
    const staleBefore = Date.now() - STRAY_UPLOAD_AGE_MS;
    const doomed = new Set(
      stored
        .filter(
          (object) =>
            !keep.has(object.path) &&
            object.createdAt !== null &&
            object.createdAt.getTime() < staleBefore,
        )
        .map((object) => object.path),
    );
    const previous = ownProfilePhotoPath(existing.avatar_url, userId);
    if (previous && !keep.has(previous)) doomed.add(previous);
    await this.deletePhotosQuietly(userId, [...doomed]);

    return this.ownProfile(user);
  }

  /** Clear the caller's profile photo and delete the object behind it. */
  async removeAvatar(userId: string): Promise<User> {
    const existing = await this.requireLiveUser(userId);
    if (!existing.avatar_url) return this.ownProfile(existing);

    const user = await this.userRepo.update(userId, { avatar_url: null });
    const previous = ownProfilePhotoPath(existing.avatar_url, userId);
    if (previous) await this.deletePhotosQuietly(userId, [previous]);
    return this.ownProfile(user);
  }

  /**
   * The user row, refusing a missing or tombstoned account.
   *
   * Tombstone guard: during account deletion there is a short window where
   * the auth account (and therefore the caller's token) still works after the
   * PII scrub. Without this check a profile edit landing in that window would
   * write PII back onto the anonymized row.
   */
  private async requireLiveUser(id: string): Promise<User> {
    const existing = await this.userRepo.findById(id);
    if (!existing) throw new NotFoundError('User not found');
    if (existing.deleted_at) {
      throw new GoneError(ACCOUNT_DELETED_MESSAGE);
    }
    return existing;
  }

  private async deletePhotosQuietly(
    userId: string,
    paths: string[],
  ): Promise<void> {
    if (paths.length === 0) return;
    try {
      await this.storageProvider.deleteFiles(PROFILES_BUCKET, paths);
    } catch (error) {
      reportCaughtFailure(this.logger, {
        level: 'error',
        site: 'profile-photo-delete-failed',
        message: `Could not delete ${paths.length} old profile photo(s) for user ${userId}`,
        error,
      });
    }
  }
}

/**
 * A profile save that sends `first_name` or `last_name` (2026-12-07) also
 * writes `display_name`, the two joined with a space, so the name every
 * surface shows and the parts never disagree. The part not sent is kept from
 * the stored row. Both parts are written, so the database's split trigger
 * (`users_keep_name_parts`) leaves them as the member chose them, a two-word
 * last name included. A name only re-split (the same words) is no rename:
 * when the joined name matches the stored one but for runs of spaces, the
 * stored `display_name` is kept, so the lock and the rename audit see no
 * change.
 */
function namePartsPatch(current: User, data: Partial<User>): Partial<User> {
  if (data.first_name === undefined && data.last_name === undefined) {
    return data;
  }
  // Runs of spaces inside a part collapse to one, as the database's split does.
  const first = tidyNamePart(data.first_name ?? current.first_name);
  const last = tidyNamePart(
    data.last_name !== undefined ? data.last_name : current.last_name,
  );
  if (!first) throw new InvalidInputError(BLANK_NAME_REFUSAL);
  const joined = last ? `${first} ${last}` : first;
  if ([...joined].length > DISPLAY_NAME_MAX_LENGTH) {
    throw new InvalidInputError(
      tooLongRefusal('your name', DISPLAY_NAME_MAX_LENGTH),
    );
  }
  const sameWords = tidyNamePart(current.display_name) === joined;
  return {
    ...data,
    first_name: first,
    last_name: last || null,
    display_name: sameWords ? current.display_name : joined,
  };
}

/**
 * Whether this save confirms the member's real name (#8209): the account has
 * never confirmed one, and the save sends both parts, as the name step
 * always does (Profile's form does too). A confirmation needs a last name;
 * the DTO has already held each part to the real-name rule
 * (`REAL_NAME_PART_PATTERN`). A save sending one part confirms nothing.
 */
function confirmsRealName(current: User, data: Partial<User>): boolean {
  if (current.name_confirmed_at) return false;
  if (data.first_name === undefined || data.last_name === undefined) {
    return false;
  }
  if (realNamePartProblem(data.last_name) !== null) {
    throw new InvalidInputError(REAL_NAME_COPY.lastNameRequired);
  }
  return realNamePartProblem(data.first_name) === null;
}

/**
 * `data` with its birthday fields checked against the stored row (#4959), or a
 * 400. The DTO has already bounded each number; this checks them together:
 *
 * - Month and day travel together. Null on both clears the birthday, and the
 *   year with it, since a year means nothing without the day.
 * - A year alone applies to the stored month and day, and needs them.
 * - The day must exist in the month (and 29 February needs a leap year when a
 *   year is given), the same rule as the `users_birthday_valid` check, so the
 *   member reads why instead of a database error.
 */
function birthdayPatch(current: User, data: Partial<User>): Partial<User> {
  const hasMonth = data.birthday_month !== undefined;
  const hasDay = data.birthday_day !== undefined;
  const hasYear = data.birthday_year !== undefined;
  if (!hasMonth && !hasDay && !hasYear) return data;
  if (hasMonth !== hasDay) {
    throw new InvalidInputError(
      'Send birthday_month and birthday_day together.',
    );
  }
  const month = hasMonth ? data.birthday_month : current.birthday_month;
  const day = hasDay ? data.birthday_day : current.birthday_day;
  if (month == null || day == null) {
    if (month != null || day != null) {
      throw new InvalidInputError(
        'Send birthday_month and birthday_day together.',
      );
    }
    if (hasYear && data.birthday_year != null) {
      throw new InvalidInputError('A birth year needs a month and day.');
    }
    return {
      ...data,
      birthday_month: null,
      birthday_day: null,
      birthday_year: null,
    };
  }
  const year = hasYear ? data.birthday_year : (current.birthday_year ?? null);
  if (!isValidBirthday(month, day, year)) {
    throw new InvalidInputError(
      'That birthday has a day its month does not have.',
    );
  }
  return data;
}
