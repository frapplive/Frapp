import type { ChapterDocumentFolder } from '#domain/entities/chapter-document.entity';
import type { ChapterGroup } from '#domain/entities/chapter-group.entity';
import type { Member } from '#domain/entities/member.entity';
import type { RoleEmail } from '#domain/entities/role-email.entity';
import type { Role, RoleTier } from '#domain/entities/role.entity';
import type { IChapterDocumentFolderRepository } from '#domain/repositories/chapter-document-folder.repository.interface';
import type { IChapterDriveAccessRepository } from '#domain/repositories/chapter-drive-access.repository.interface';
import type { IChapterGroupRepository } from '#domain/repositories/chapter-group.repository.interface';
import type { IChapterRepository } from '#domain/repositories/chapter.repository.interface';
import type { IMemberRepository } from '#domain/repositories/member.repository.interface';
import type { IRoleEmailRepository } from '#domain/repositories/role-email.repository.interface';
import type { IRoleTierRepository } from '#domain/repositories/role-tier.repository.interface';
import type { IRoleRepository } from '#domain/repositories/role.repository.interface';
import { driveRoleOn } from '#domain/utils/drive-access';
import { createAuditLogServiceMock } from '#test/helpers/audit-log.mock';
import { memberFixture, roleFixture } from '#test/helpers/entity-fixtures';
import type { ChapterAuditLogService } from '../chapter-audit-log.service';
import { RbacService } from '../rbac.service';
import {
  GoogleDriveAccessInputsService,
  planFolders,
} from './google-drive-access-inputs.service';

const CONNECTION = { chapter_id: 'ch-1', folder_id: 'top' };

const folder = (
  id: string,
  drive_parent_id: string | null,
  who_can_see: string[] | null = null,
  drive_folder_id: string | null = id,
): ChapterDocumentFolder =>
  ({
    id: `doc-${id}`,
    chapter_id: 'ch-1',
    name: id,
    who_can_see,
    can_edit: [],
    can_manage: [],
    drive_folder_id,
    drive_parent_id,
  }) as unknown as ChapterDocumentFolder;

const tier = (id: string, position: number): RoleTier =>
  ({ id, chapter_id: 'ch-1', position, name: id }) as RoleTier;

describe('GoogleDriveAccessInputsService', () => {
  let folders: ChapterDocumentFolder[];
  let members: Member[];
  let roles: Role[];
  let tiers: RoleTier[];
  let groups: ChapterGroup[];
  let emails: Pick<RoleEmail, 'role_id' | 'email'>[];
  let accounts: { user_id: string; email: string }[];
  let inClass: string[];
  let service: GoogleDriveAccessInputsService;

  beforeEach(() => {
    folders = [folder('top', null)];
    roles = [
      roleFixture({
        id: 'everyone',
        name: 'Brothers',
        system_key: 'EVERYONE',
        permissions: ['members:view'],
      }),
      roleFixture({ id: 'chair', name: 'Chair', tier_id: 'chairs' }),
      roleFixture({
        id: 'treasurer',
        name: 'Treasurer',
        tier_id: 'exec',
        color: '#123456',
        permissions: ['chapter_docs:manage'],
      }),
      roleFixture({
        id: 'president',
        name: 'President',
        tier_id: 'exec',
        permissions: ['*'],
      }),
    ];
    tiers = [tier('exec', 1), tier('chairs', 2)];
    members = [
      memberFixture({ user_id: 'tom', role_ids: ['treasurer', 'everyone'] }),
      memberFixture({ user_id: 'ann', role_ids: ['everyone'] }),
    ];
    groups = [
      { id: 'fall', kind: 'pledge_class', name: 'Fall 2026', color: null },
      { id: 'year', kind: 'class_year', name: '2028', color: null },
    ] as ChapterGroup[];
    inClass = ['ann'];
    emails = [];
    accounts = [
      { user_id: 'tom', email: 'tom@gmail.com' },
      { user_id: 'tom', email: 'tom@school.test' },
    ];

    const roleRepo = {
      findByChapter: async () => roles,
    } as unknown as IRoleRepository;
    const tierRepo = {
      findByChapter: async () => tiers,
    } as unknown as IRoleTierRepository;
    const groupRepo = {
      findByChapter: async () => groups,
      findMemberships: async () =>
        inClass.map((user_id) => ({
          chapter_id: 'ch-1',
          group_id: 'fall',
          user_id,
          kind: 'pledge_class',
        })),
    } as unknown as IChapterGroupRepository;
    service = new GoogleDriveAccessInputsService(
      {
        findByChapter: async () => folders,
      } as unknown as IChapterDocumentFolderRepository,
      roleRepo,
      tierRepo,
      groupRepo,
      { findByChapter: async () => emails } as unknown as IRoleEmailRepository,
      {
        findGoogleAccounts: async () => accounts,
      } as unknown as IChapterDriveAccessRepository,
      new RbacService(
        roleRepo,
        { findByChapter: async () => members } as unknown as IMemberRepository,
        {} as IChapterRepository,
        tierRepo,
        createAuditLogServiceMock() as unknown as ChapterAuditLogService,
        groupRepo,
      ),
    );
  });

  const seerOf = async (
    who: { userId: string } | { roleId: string },
  ): Promise<
    Awaited<ReturnType<GoogleDriveAccessInputsService['load']>>['seers'][number]
  > => {
    const { seers } = await service.load(CONNECTION);
    return seers.find((seer) =>
      'userId' in who
        ? seer.userId === who.userId
        : seer.userId === null && seer.roleId === who.roleId,
    )!;
  };

  describe('folders', () => {
    it('puts each folder after the one it sits in, the connected one first', async () => {
      folders = [
        folder('receipts', 'finance'),
        folder('finance', 'top'),
        folder('exec', 'top'),
        folder('top', null),
      ];

      const { documents, unplaced } = await service.load(CONNECTION);

      expect(documents.map((each) => each.drive_folder_id)).toEqual([
        'top',
        'finance',
        'exec',
        'receipts',
      ]);
      expect(unplaced).toBe(0);
    });

    it('leaves out folders made in Frapp', async () => {
      folders.push(folder('made here', null, null, null));

      const { documents, unplaced } = await service.load(CONNECTION);

      expect(documents).toHaveLength(1);
      expect(unplaced).toBe(0);
    });

    it('counts, and never plans, a folder whose place isn’t known yet, and those in it', async () => {
      folders.push(
        folder('synced before', null),
        folder('inside it', 'synced before'),
        folder('moved out', 'somewhere else'),
      );

      const { documents, unplaced } = await service.load(CONNECTION);

      expect(documents.map((each) => each.drive_folder_id)).toEqual(['top']);
      expect(unplaced).toBe(3);
    });

    it('has nothing to plan before the connected folder is copied', async () => {
      folders = [folder('finance', 'top')];

      await expect(service.load(CONNECTION)).resolves.toMatchObject({
        documents: [],
        unplaced: 1,
      });
    });

    it('plans who should open each, the connected one with nothing above it', async () => {
      folders = [
        // A folder Drive once had it in says nothing about what Frapp keeps.
        folder('top', 'above'),
        folder('finance', 'top', ['role:treasurer']),
      ];
      const inputs = await service.load(CONNECTION);

      const plan = planFolders(inputs, (email) => email);

      expect(
        plan.map(({ id, parentId, want }) => [id, parentId, [...want.keys()]]),
      ).toEqual([
        ['top', null, ['tom@gmail.com', 'tom@school.test']],
        ['finance', 'top', ['tom@gmail.com', 'tom@school.test']],
      ]);
    });
  });

  describe('members', () => {
    it('come with every Google account of theirs, or none', async () => {
      await expect(seerOf({ userId: 'tom' })).resolves.toMatchObject({
        emails: ['tom@gmail.com', 'tom@school.test'],
      });
      await expect(seerOf({ userId: 'ann' })).resolves.toMatchObject({
        emails: [],
      });
    });

    it('see what Documents shows them, by role, tier and pledge class', async () => {
      const can = async (userId: string, list: string[]) =>
        driveRoleOn(
          { who_can_see: list, can_edit: [], can_manage: [] },
          await seerOf({ userId }),
        );

      // Manage documents edits whatever its holder sees.
      await expect(can('tom', ['role:treasurer'])).resolves.toBe('writer');
      await expect(can('tom', ['tier:exec'])).resolves.toBe('writer');
      await expect(can('tom', ['group:fall'])).resolves.toBeNull();
      await expect(can('ann', ['group:fall'])).resolves.toBe('reader');
      await expect(can('ann', ['tier:exec'])).resolves.toBeNull();
    });

    it('go by their office, and by nothing when they only hold Everyone', async () => {
      await expect(seerOf({ userId: 'tom' })).resolves.toMatchObject({
        roleName: 'Treasurer',
      });
      await expect(seerOf({ userId: 'ann' })).resolves.toMatchObject({
        roleName: null,
      });
    });
  });

  describe('a role’s email', () => {
    it('sees what a holder of that role and Everyone sees, and nothing more', async () => {
      emails = [{ role_id: 'treasurer', email: 'money@school.test' }];

      const seer = await seerOf({ roleId: 'treasurer' });

      expect(seer).toMatchObject({
        userId: null,
        roleName: 'Treasurer',
        emails: ['money@school.test'],
        manage: true,
      });
      expect([...seer.holder.entries].sort()).toEqual([
        'role:everyone',
        'role:treasurer',
        'tier:exec',
      ]);
      // The role itself doesn't open Documents; Everyone does.
      expect(seer.holder.holdsMembersView).toBe(true);
      expect(seer.holder.wildcard).toBe(false);
    });

    it('passes every list for the President’s', async () => {
      emails = [{ role_id: 'president', email: 'president@school.test' }];

      await expect(seerOf({ roleId: 'president' })).resolves.toMatchObject({
        manage: true,
        holder: { wildcard: true },
      });
    });

    it('gives nothing for a role that is gone', async () => {
      emails = [{ role_id: 'deleted', email: 'old@school.test' }];

      const { seers } = await service.load(CONNECTION);

      expect(seers.map((seer) => seer.userId)).toEqual(['tom', 'ann']);
    });
  });

  it('lists the roles by rank, then the pledge classes, then everyone', async () => {
    const { parts } = await service.load(CONNECTION);

    expect(parts.map(({ kind, name }) => [kind, name])).toEqual([
      ['role', 'President'],
      ['role', 'Treasurer'],
      ['role', 'Chair'],
      ['group', 'Fall 2026'],
      // By the chapter's own name for it.
      ['everyone', 'Brothers'],
    ]);
    expect(parts[0]).toMatchObject({ wildcard: true, manage: true });
    expect(parts[1]).toMatchObject({
      color: '#123456',
      tierId: 'exec',
      wildcard: false,
      manage: true,
    });
    expect(parts[2]).toMatchObject({ manage: false });
  });
});
