import { Inject, Injectable } from '@nestjs/common';
import {
  CHAPTER_DRIVE_ACCESS_REPOSITORY,
  type IChapterDriveAccessRepository,
} from '#domain/repositories/chapter-drive-access.repository.interface';
import {
  MEMBER_REPOSITORY,
  type IMemberRepository,
} from '#domain/repositories/member.repository.interface';
import {
  ROLE_EMAIL_REPOSITORY,
  type IRoleEmailRepository,
} from '#domain/repositories/role-email.repository.interface';

/** What Resources has to know about a chapter's Drive access. */
export interface DriveFollowing {
  /** Who opens the connected folder's files in Drive follows Frapp. */
  drive_follows: boolean;
  /** The member has no Google account Frapp could give that access to. */
  link_google: boolean;
}

/**
 * Whether a chapter's Google Drive follows Frapp, for Documents (#6598;
 * `spec/behavior/chapter-docs.md` § Access in Google Drive). Turning it on and
 * off is `GoogleDriveAccessService`'s, which itself reads Documents.
 */
@Injectable()
export class DriveFollowingService {
  constructor(
    @Inject(CHAPTER_DRIVE_ACCESS_REPOSITORY)
    private readonly access: IChapterDriveAccessRepository,
    @Inject(MEMBER_REPOSITORY) private readonly members: IMemberRepository,
    @Inject(ROLE_EMAIL_REPOSITORY)
    private readonly roleEmails: IRoleEmailRepository,
  ) {}

  async follows(chapterId: string): Promise<boolean> {
    return (await this.access.find(chapterId))?.state === 'on';
  }

  async forMember(chapterId: string, userId: string): Promise<DriveFollowing> {
    if (!(await this.follows(chapterId))) {
      return { drive_follows: false, link_google: false };
    }
    const [accounts, emails, member] = await Promise.all([
      this.access.findGoogleAccounts(chapterId),
      this.roleEmails.findByChapter(chapterId),
      this.members.findByUserAndChapter(userId, chapterId),
    ]);
    // An officer whose role keeps an email opens its folders with that.
    const held = new Set(member?.role_ids);
    return {
      drive_follows: true,
      link_google:
        !accounts.some(({ user_id }) => user_id === userId) &&
        !emails.some(({ role_id }) => held.has(role_id)),
    };
  }
}
