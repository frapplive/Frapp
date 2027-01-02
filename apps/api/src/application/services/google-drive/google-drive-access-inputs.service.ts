import { Inject, Injectable } from '@nestjs/common';
import {
  groupKindOpensChannels,
  isEveryoneRole,
  sortRolesByRank,
  tierPositionsOf,
} from '@repo/validation';
import { SystemPermissions } from '#domain/constants/permissions';
import type { ChapterDocumentFolder } from '#domain/entities/chapter-document.entity';
import type { ChapterDriveConnection } from '#domain/entities/chapter-drive-connection.entity';
import type { Role } from '#domain/entities/role.entity';
import {
  CHAPTER_DOCUMENT_FOLDER_REPOSITORY,
  type IChapterDocumentFolderRepository,
} from '#domain/repositories/chapter-document-folder.repository.interface';
import {
  CHAPTER_DRIVE_ACCESS_REPOSITORY,
  type IChapterDriveAccessRepository,
} from '#domain/repositories/chapter-drive-access.repository.interface';
import {
  CHAPTER_GROUP_REPOSITORY,
  type IChapterGroupRepository,
} from '#domain/repositories/chapter-group.repository.interface';
import {
  ROLE_EMAIL_REPOSITORY,
  type IRoleEmailRepository,
} from '#domain/repositories/role-email.repository.interface';
import {
  ROLE_REPOSITORY,
  type IRoleRepository,
} from '#domain/repositories/role.repository.interface';
import {
  ROLE_TIER_REPOSITORY,
  type IRoleTierRepository,
} from '#domain/repositories/role-tier.repository.interface';
import { accessHolderFromRoles } from '#domain/utils/channel-access';
import {
  driveWantOn,
  type DriveAccountNames,
} from '#domain/utils/drive-access';
import type {
  DriveReviewDocumentFolder,
  DriveReviewPart,
  DriveReviewSeer,
} from '#domain/utils/drive-access-review';
import type { DriveFolderPlan } from '#domain/utils/drive-access-tree';
import { RbacService } from '../rbac.service';

/** A synced folder, and the synced folder it sits in. */
export type DriveAccessFolder = DriveReviewDocumentFolder & {
  drive_parent_id: string | null;
};

/** Frapp's side of a chapter's Drive access: its folders and who sees them. */
export interface DriveAccessInputs {
  /** Parents before the folders inside them, the connected folder first. */
  documents: DriveAccessFolder[];
  /**
   * Folders whose place the copy hasn't read yet, which can't be planned. Who
   * can open one depends on the folders above it.
   */
  unplaced: number;
  /** Members and roles' emails. */
  seers: DriveReviewSeer[];
  parts: DriveReviewPart[];
}

/**
 * Reads Frapp's side of a chapter's Drive access (#6598): what both the worker
 * and the officer's review work from, so the two can't disagree.
 */
@Injectable()
export class GoogleDriveAccessInputsService {
  constructor(
    @Inject(CHAPTER_DOCUMENT_FOLDER_REPOSITORY)
    private readonly folders: IChapterDocumentFolderRepository,
    @Inject(ROLE_REPOSITORY) private readonly roles: IRoleRepository,
    @Inject(ROLE_TIER_REPOSITORY) private readonly tiers: IRoleTierRepository,
    @Inject(CHAPTER_GROUP_REPOSITORY)
    private readonly groups: IChapterGroupRepository,
    @Inject(ROLE_EMAIL_REPOSITORY)
    private readonly roleEmails: IRoleEmailRepository,
    @Inject(CHAPTER_DRIVE_ACCESS_REPOSITORY)
    private readonly access: IChapterDriveAccessRepository,
    private readonly rbac: RbacService,
  ) {}

  async load(
    connection: Pick<ChapterDriveConnection, 'chapter_id' | 'folder_id'>,
  ): Promise<DriveAccessInputs> {
    const chapterId = connection.chapter_id;
    const [folders, members, accounts, emails, roles, tiers, groups] =
      await Promise.all([
        this.folders.findByChapter(chapterId),
        this.rbac.getChapterMemberAccess(chapterId, true, undefined, true),
        this.access.findGoogleAccounts(chapterId),
        this.roleEmails.findByChapter(chapterId),
        this.roles.findByChapter(chapterId),
        this.tiers.findByChapter(chapterId),
        this.groups.findByChapter(chapterId),
      ]);
    const emailsOf = new Map<string, string[]>();
    for (const { user_id, email } of accounts) {
      emailsOf.set(user_id, [...(emailsOf.get(user_id) ?? []), email]);
    }
    const everyone = roles.find(isEveryoneRole);
    const seers: DriveReviewSeer[] = members.map((member) => ({
      userId: member.user_id,
      roleId: null,
      roleName: member.top_role?.everyone
        ? null
        : (member.top_role?.title ?? member.top_role?.name ?? null),
      emails: emailsOf.get(member.user_id) ?? [],
      manage: mayManage(member.permissions),
      holder: member.channel_access,
    }));
    for (const { role_id, email } of emails) {
      const role = roles.find((each) => each.id === role_id);
      // Whoever holds the role holds Everyone too, so its email does.
      if (!role) continue;
      const held = [role, everyone].filter((each) => each !== undefined);
      seers.push({
        userId: null,
        roleId: role.id,
        roleName: role.name,
        emails: [email],
        manage: held.some((each) => mayManage(new Set(each.permissions))),
        holder: accessHolderFromRoles(held),
      });
    }
    return {
      ...placeFolders(folders, connection.folder_id),
      seers,
      parts: [
        ...sortRolesByRank(roles, tierPositionsOf(tiers))
          .filter((role) => !isEveryoneRole(role))
          .map(rolePart),
        ...groups
          .filter((group) => groupKindOpensChannels(group.kind))
          .map((group): DriveReviewPart => ({
            kind: 'group',
            id: group.id,
            name: group.name,
            color: group.color,
            tierId: null,
            wildcard: false,
            manage: false,
          })),
        {
          kind: 'everyone',
          id: null,
          name: everyone?.name ?? 'Everyone',
          color: null,
          tierId: null,
          wildcard: false,
          manage: false,
        },
      ],
    };
  }
}

/** Every folder with who should open it, by the names Google knows them by. */
export function planFolders(
  { documents, seers }: Pick<DriveAccessInputs, 'documents' | 'seers'>,
  nameOf: DriveAccountNames,
): DriveFolderPlan[] {
  return documents.map((folder, index) => ({
    id: folder.drive_folder_id,
    parentId: index === 0 ? null : folder.drive_parent_id,
    want: driveWantOn(folder, seers, nameOf),
  }));
}

const mayManage = (permissions: ReadonlySet<string>): boolean =>
  permissions.has(SystemPermissions.WILDCARD) ||
  permissions.has(SystemPermissions.CHAPTER_DOCS_MANAGE);

const rolePart = (role: Role): DriveReviewPart => ({
  kind: 'role',
  id: role.id,
  name: role.name,
  color: role.color,
  tierId: role.tier_id,
  wildcard: role.permissions.includes(SystemPermissions.WILDCARD),
  manage: mayManage(new Set(role.permissions)),
});

/** The synced folders from the connected one down, parents first. */
function placeFolders(
  folders: readonly ChapterDocumentFolder[],
  topId: string,
): Pick<DriveAccessInputs, 'documents' | 'unplaced'> {
  const inside = new Map<string | null, DriveAccessFolder[]>();
  const documents: DriveAccessFolder[] = [];
  let synced = 0;
  for (const folder of folders) {
    const { drive_folder_id } = folder;
    if (drive_folder_id === null) continue;
    synced += 1;
    const each = { ...folder, drive_folder_id };
    if (drive_folder_id === topId) documents.push(each);
    else {
      const beside = inside.get(folder.drive_parent_id);
      if (beside) beside.push(each);
      else inside.set(folder.drive_parent_id, [each]);
    }
  }
  for (const folder of documents) {
    documents.push(...(inside.get(folder.drive_folder_id) ?? []));
  }
  return { documents, unplaced: synced - documents.length };
}
