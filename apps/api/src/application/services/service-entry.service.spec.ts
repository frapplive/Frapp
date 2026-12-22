import * as caughtFailure from '../../infrastructure/observability/report-caught-failure';
import { Test, TestingModule } from '@nestjs/testing';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import { CreateKeyTakenError } from '#domain/repositories/create-key-taken.error';
import {
  MAX_UPLOAD_BYTES,
  SERVICE_RECEIPT_REQUIRED_MESSAGE,
} from '@repo/validation';
import {
  PROOF_PATH_TAKEN_MESSAGE,
  ServiceEntryService,
} from './service-entry.service';
import { SERVICE_ENTRY_REPOSITORY } from '#domain/repositories/service-entry.repository.interface';
import type { IServiceEntryRepository } from '#domain/repositories/service-entry.repository.interface';
import type { ServiceEntry } from '#domain/entities/service-entry.entity';
import type { User } from '#domain/entities/user.entity';
import {
  STORAGE_PROVIDER,
  type IStorageProvider,
} from '#domain/adapters/storage.interface';
import {
  CLEAN_PHOTO,
  downloadsGeotaggedPhoto,
} from '#test/helpers/geotagged-photo.fixture';
import { NotificationService } from './notification.service';
import { RbacService } from './rbac.service';
import {
  ChapterWorkflowsService,
  WORKFLOW_HOURS_RECEIPT,
} from './chapter-workflows.service';
import { ChapterServiceConfigService } from './chapter-service-config.service';
import { ChatService } from './chat.service';
import { USER_REPOSITORY } from '#domain/repositories/user.repository.interface';
import type { IUserRepository } from '#domain/repositories/user.repository.interface';

/**
 * The receipt-policy refusal, pinned to its wire body. Mobile s20 asks for a
 * photo when it sees this code, and an installed build keeps matching the
 * literal it shipped with, so the code is spelled out here rather than read
 * from `@repo/validation`: renaming the constant's value must fail this.
 */
async function expectReceiptRequired(pending: Promise<unknown>) {
  const error: unknown = await pending.then(
    () => undefined,
    (thrown: unknown) => thrown,
  );
  expect(error).toBeInstanceOf(BadRequestException);
  expect((error as BadRequestException).getResponse()).toEqual({
    code: 'service_entry.receipt_required',
    message: SERVICE_RECEIPT_REQUIRED_MESSAGE,
  });
}

describe('ServiceEntryService', () => {
  let service: ServiceEntryService;
  let mockServiceEntryRepo: jest.Mocked<IServiceEntryRepository>;
  let mockStorageProvider: jest.Mocked<IStorageProvider>;
  let mockNotificationService: jest.Mocked<
    Pick<NotificationService, 'notifyUser' | 'notifyChapter' | 'notifyMembers'>
  >;
  let mockRbac: jest.Mocked<Pick<RbacService, 'findUserIdsWithPermissions'>>;
  let mockChapterWorkflows: jest.Mocked<
    Pick<ChapterWorkflowsService, 'getWorkflow'>
  >;
  let mockChapterServiceConfig: jest.Mocked<
    Pick<ChapterServiceConfigService, 'getMinutesPerPoint'>
  >;
  let mockChatService: jest.Mocked<Pick<ChatService, 'sendMessage'>>;
  let mockUserRepo: jest.Mocked<Pick<IUserRepository, 'findByIds'>>;

  const receiptWorkflow = (enabled: boolean) => ({
    key: WORKFLOW_HOURS_RECEIPT,
    enabled,
    threshold: null,
  });

  const baseEntry: ServiceEntry = {
    id: 'se-1',
    chapter_id: 'ch-1',
    user_id: 'user-1',
    date: '2026-02-26',
    duration_minutes: 60,
    description: 'Community cleanup',
    proof_path: null,
    status: 'PENDING',
    reviewed_by: null,
    review_comment: null,
    points_awarded: false,
    awarded_points: null,
    created_at: '2026-02-26T10:00:00.000Z',
  };

  beforeEach(async () => {
    mockServiceEntryRepo = {
      findById: jest.fn(),
      findByClientMessageId: jest.fn().mockResolvedValue(null),
      findByIds: jest.fn(),
      findByChapterFiltered: jest.fn(),
      findPendingWithMemberNames: jest.fn(),
      leaderboard: jest.fn(),
      create: jest.fn(),
      findByProofPath: jest.fn().mockResolvedValue(null),
      countByProofPath: jest.fn().mockResolvedValue(0),
      rejectIfPending: jest.fn(),
      approveAtomic: jest.fn(),
      deleteIfPending: jest.fn(),
    };

    mockStorageProvider = {
      getSignedUploadUrl: jest.fn().mockResolvedValue('https://signed-upload'),
      getSignedDownloadUrl: jest
        .fn()
        .mockResolvedValue('https://signed-download'),
      getSignedInlineAndAttachmentUrls: jest.fn(),
      getSignedDownloadUrls: jest.fn().mockResolvedValue({}),
      uploadFile: jest.fn().mockResolvedValue(undefined),
      downloadFile: jest.fn().mockResolvedValue(null),
      deleteFile: jest.fn().mockResolvedValue(undefined),
      deleteFiles: jest.fn().mockResolvedValue(undefined),
      listFiles: jest.fn().mockResolvedValue([]),
      listObjects: jest.fn().mockResolvedValue([]),
      statObject: jest.fn(),
      listFolders: jest.fn().mockResolvedValue([]),
    };

    mockNotificationService = {
      notifyUser: jest.fn().mockResolvedValue(undefined),
      notifyChapter: jest.fn().mockResolvedValue(undefined),
      notifyMembers: jest.fn().mockResolvedValue(undefined),
    };

    // Default: nobody else approves hours, so the base create cases send no
    // logged-hours notice; its own cases name the approvers.
    mockRbac = {
      findUserIdsWithPermissions: jest.fn().mockResolvedValue([]),
    };

    // Default: the receipt workflow is disabled so the base create cases
    // exercise the no-policy path; enforcement cases override per test.
    mockChapterWorkflows = {
      getWorkflow: jest.fn().mockResolvedValue(receiptWorkflow(false)),
    };

    // Default: the pre-existing hardcoded rate, so every approval case that
    // predates configurable rates keeps asserting the same point math.
    mockChapterServiceConfig = {
      getMinutesPerPoint: jest.fn().mockResolvedValue(60),
    };

    mockUserRepo = {
      findByIds: jest.fn().mockResolvedValue([]),
    };

    mockChatService = {
      sendMessage: jest.fn().mockResolvedValue({
        message: { id: 'msg-1' },
        deduplicated: false,
      }),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        ServiceEntryService,
        { provide: SERVICE_ENTRY_REPOSITORY, useValue: mockServiceEntryRepo },
        { provide: STORAGE_PROVIDER, useValue: mockStorageProvider },
        { provide: NotificationService, useValue: mockNotificationService },
        { provide: ChapterWorkflowsService, useValue: mockChapterWorkflows },
        {
          provide: ChapterServiceConfigService,
          useValue: mockChapterServiceConfig,
        },
        { provide: USER_REPOSITORY, useValue: mockUserRepo },
        { provide: ChatService, useValue: mockChatService },
        { provide: RbacService, useValue: mockRbac },
      ],
    }).compile();

    service = module.get(ServiceEntryService);
  });

  describe('findById', () => {
    it('should return entry when found', async () => {
      mockServiceEntryRepo.findById.mockResolvedValue(baseEntry);

      const result = await service.findById('se-1', 'ch-1');

      expect(mockServiceEntryRepo.findById).toHaveBeenCalledWith(
        'se-1',
        'ch-1',
      );
      expect(result).toEqual(baseEntry);
    });

    it('should throw NotFoundException when entry does not exist', async () => {
      mockServiceEntryRepo.findById.mockResolvedValue(null);

      await expect(service.findById('se-1', 'ch-1')).rejects.toThrow(
        NotFoundException,
      );
      await expect(service.findById('se-1', 'ch-1')).rejects.toThrow(
        'Service entry not found',
      );
    });
  });

  describe('create with an idempotency key (#3984)', () => {
    const KEY = '33333333-3333-4333-8333-333333333333';
    const keyedCreate = () =>
      service.create({
        chapter_id: 'ch-1',
        user_id: 'user-1',
        date: '2026-02-26',
        duration_minutes: 60,
        description: 'Community cleanup',
        client_message_id: KEY,
      });

    it('writes the key on the entry it makes', async () => {
      mockServiceEntryRepo.create.mockResolvedValue(baseEntry);

      await keyedCreate();

      expect(mockServiceEntryRepo.create).toHaveBeenCalledWith(
        expect.objectContaining({ client_message_id: KEY }),
      );
    });

    it('answers a repeat with the entry it made, writing, telling and posting nothing', async () => {
      const made = { ...baseEntry, client_message_id: KEY };
      mockServiceEntryRepo.findByClientMessageId.mockResolvedValue(made);

      await expect(
        service.create({
          chapter_id: 'ch-1',
          user_id: 'user-1',
          date: '2026-02-26',
          duration_minutes: 60,
          description: 'Community cleanup',
          client_message_id: KEY,
          channel_id: 'channel-1',
        }),
      ).resolves.toEqual(made);
      expect(mockServiceEntryRepo.create).not.toHaveBeenCalled();
      expect(mockNotificationService.notifyMembers).not.toHaveBeenCalled();
      expect(mockChatService.sendMessage).not.toHaveBeenCalled();
    });

    it('answers a repeat even after the chapter started requiring a receipt', async () => {
      const made = { ...baseEntry, client_message_id: KEY };
      mockServiceEntryRepo.findByClientMessageId.mockResolvedValue(made);
      mockChapterWorkflows.getWorkflow.mockResolvedValue(receiptWorkflow(true));

      await expect(keyedCreate()).resolves.toEqual(made);
    });

    it("refuses a key on another member's entry with a 409", async () => {
      mockServiceEntryRepo.findByClientMessageId.mockResolvedValue({
        ...baseEntry,
        user_id: 'someone-else',
        client_message_id: KEY,
      });

      await expect(keyedCreate()).rejects.toThrow(ConflictException);
      expect(mockServiceEntryRepo.create).not.toHaveBeenCalled();
    });

    it('answers the loser of a race for one key with the winner, telling nobody', async () => {
      const made = { ...baseEntry, id: 'se-winner', client_message_id: KEY };
      mockServiceEntryRepo.findByClientMessageId
        .mockResolvedValueOnce(null)
        .mockResolvedValueOnce(made);
      mockServiceEntryRepo.create.mockRejectedValue(
        new CreateKeyTakenError('service_entries', 'ch-1', KEY),
      );

      await expect(keyedCreate()).resolves.toEqual(made);
      expect(mockNotificationService.notifyMembers).not.toHaveBeenCalled();
    });
  });

  describe('create', () => {
    it('should create entry with PENDING status', async () => {
      mockServiceEntryRepo.create.mockResolvedValue(baseEntry);

      const result = await service.create({
        chapter_id: 'ch-1',
        user_id: 'user-1',
        date: '2026-02-26',
        duration_minutes: 60,
        description: 'Community cleanup',
      });

      expect(mockServiceEntryRepo.create).toHaveBeenCalledWith({
        // Minted by the service, so it can tell its own insert from an entry
        // the repository handed back.
        id: expect.stringMatching(/^[0-9a-f-]{36}$/),
        chapter_id: 'ch-1',
        user_id: 'user-1',
        date: '2026-02-26',
        duration_minutes: 60,
        description: 'Community cleanup',
        proof_path: null,
        status: 'PENDING',
        reviewed_by: null,
        review_comment: null,
        points_awarded: false,
      });
      expect(result).toEqual(baseEntry);
    });

    it('should create entry with a valid uploaded proof_path', async () => {
      const proofPath = 'chapters/ch-1/service/user-1/proof-1/proof.pdf';
      const withProof = { ...baseEntry, proof_path: proofPath };
      mockServiceEntryRepo.create.mockResolvedValue(withProof);
      mockStorageProvider.listFiles.mockResolvedValue([proofPath]);

      await service.create({
        chapter_id: 'ch-1',
        user_id: 'user-1',
        date: '2026-02-26',
        duration_minutes: 30,
        description: 'Volunteer work',
        proof_path: proofPath,
      });

      expect(mockStorageProvider.listFiles).toHaveBeenCalledWith(
        'service',
        'chapters/ch-1/service/user-1/proof-1',
      );
      expect(mockServiceEntryRepo.create).toHaveBeenCalledWith(
        expect.objectContaining({ proof_path: proofPath }),
      );
    });

    describe('a proof photo carrying its location (#6470)', () => {
      const photoPath = 'chapters/ch-1/service/user-1/proof-1/proof.jpg';
      const input = {
        chapter_id: 'ch-1',
        user_id: 'user-1',
        date: '2026-02-26',
        duration_minutes: 30,
        description: 'Volunteer work',
        proof_path: photoPath,
      };

      beforeEach(() => {
        mockStorageProvider.listFiles.mockResolvedValue([photoPath]);
        mockStorageProvider.downloadFile = downloadsGeotaggedPhoto();
      });

      it('is stripped in the service bucket before the entry is created', async () => {
        mockServiceEntryRepo.create.mockResolvedValue({
          ...baseEntry,
          proof_path: photoPath,
        });

        await service.create(input);

        expect(mockStorageProvider.uploadFile).toHaveBeenCalledWith(
          'service',
          photoPath,
          CLEAN_PHOTO,
          'image/jpeg',
        );
        expect(
          mockStorageProvider.uploadFile.mock.invocationCallOrder[0],
        ).toBeLessThan(mockServiceEntryRepo.create.mock.invocationCallOrder[0]);
      });

      it('is not rewritten again for a resend whose entry already holds it', async () => {
        const saved = { ...baseEntry, proof_path: photoPath };
        mockServiceEntryRepo.findByProofPath.mockResolvedValue(saved);

        await expect(service.create(input)).resolves.toEqual(saved);
        expect(mockStorageProvider.downloadFile).not.toHaveBeenCalled();
        expect(mockStorageProvider.uploadFile).not.toHaveBeenCalled();
      });
    });

    it('should not touch storage when no proof_path is provided', async () => {
      mockServiceEntryRepo.create.mockResolvedValue(baseEntry);

      await service.create({
        chapter_id: 'ch-1',
        user_id: 'user-1',
        date: '2026-02-26',
        duration_minutes: 60,
        description: 'Community cleanup',
      });

      expect(mockStorageProvider.listFiles).not.toHaveBeenCalled();
    });

    it('should reject a proof_path outside the chapter service-proof prefix', async () => {
      for (const proofPath of [
        'chapters/ch-2/service/proof-1/proof.pdf',
        'chapters/ch-1/documents/doc-1/proof.pdf',
        'https://example.com/proof.pdf',
        'service/proof.pdf',
      ]) {
        await expect(
          service.create({
            chapter_id: 'ch-1',
            user_id: 'user-1',
            date: '2026-02-26',
            duration_minutes: 60,
            description: 'Test',
            proof_path: proofPath,
          }),
        ).rejects.toThrow(
          'proof_path must be a proof file you uploaded in this chapter',
        );
      }
      expect(mockServiceEntryRepo.create).not.toHaveBeenCalled();
      expect(mockStorageProvider.listFiles).not.toHaveBeenCalled();
    });

    // #4550: the path must have been minted for this member. One minted for
    // another member, uploaded but not yet on an entry (so the holder check
    // below can't see it), is refused before storage is even listed.
    it("should reject another member's uploaded proof_path", async () => {
      mockStorageProvider.listFiles.mockResolvedValue([
        'chapters/ch-1/service/user-2/proof-1/proof.pdf',
      ]);

      await expect(
        service.create({
          chapter_id: 'ch-1',
          user_id: 'user-1',
          date: '2026-02-26',
          duration_minutes: 60,
          description: 'Test',
          proof_path: 'chapters/ch-1/service/user-2/proof-1/proof.pdf',
        }),
      ).rejects.toThrow(
        'proof_path must be a proof file you uploaded in this chapter',
      );
      expect(mockServiceEntryRepo.create).not.toHaveBeenCalled();
      expect(mockStorageProvider.listFiles).not.toHaveBeenCalled();
    });

    // Paths minted before #4550 sat straight under the chapter folder with no
    // owner in them, so a new create can't tell whose they are and refuses
    // them; entries that already hold one keep working.
    it('should reject an ownerless proof_path from before uploads were per member', async () => {
      // Uploaded, so only the member-folder check can refuse it.
      mockStorageProvider.listFiles.mockResolvedValue([
        'chapters/ch-1/service/proof-1/proof.pdf',
      ]);

      await expect(
        service.create({
          chapter_id: 'ch-1',
          user_id: 'user-1',
          date: '2026-02-26',
          duration_minutes: 60,
          description: 'Test',
          proof_path: 'chapters/ch-1/service/proof-1/proof.pdf',
        }),
      ).rejects.toThrow(
        'proof_path must be a proof file you uploaded in this chapter',
      );
      expect(mockServiceEntryRepo.create).not.toHaveBeenCalled();
      expect(mockStorageProvider.listFiles).not.toHaveBeenCalled();
    });

    // A create that saved with an ownerless path before #4550 and lost its
    // answer: the resend finds the member's own entry before the folder
    // check, so it gets that entry back rather than a 400 and a second entry.
    it("answers a resend of an ownerless path on the member's own entry with that entry", async () => {
      const legacyPath = 'chapters/ch-1/service/proof-1/proof.pdf';
      const saved = { ...baseEntry, proof_path: legacyPath };
      mockServiceEntryRepo.findByProofPath.mockResolvedValue(saved);

      await expect(
        service.create({
          chapter_id: 'ch-1',
          user_id: 'user-1',
          date: '2026-02-26',
          duration_minutes: 60,
          description: 'Community cleanup',
          proof_path: legacyPath,
        }),
      ).resolves.toEqual(saved);
      expect(mockStorageProvider.listFiles).not.toHaveBeenCalled();
      expect(mockServiceEntryRepo.create).not.toHaveBeenCalled();
    });

    it('should accept an uppercase user id by matching the lowercased folder', async () => {
      const proofPath = 'chapters/ch-1/service/user-a/proof-1/proof.pdf';
      mockServiceEntryRepo.create.mockResolvedValue({
        ...baseEntry,
        user_id: 'USER-A',
        proof_path: proofPath,
      });
      mockStorageProvider.listFiles.mockResolvedValue([proofPath]);

      await service.create({
        chapter_id: 'ch-1',
        user_id: 'USER-A',
        date: '2026-02-26',
        duration_minutes: 60,
        description: 'Test',
        proof_path: proofPath,
      });

      expect(mockServiceEntryRepo.create).toHaveBeenCalledWith(
        expect.objectContaining({ proof_path: proofPath }),
      );
    });

    it('should reject a proof_path that traverses out of the prefix', async () => {
      for (const proofPath of [
        'chapters/ch-1/service/user-1/../../ch-2/service/proof-1/proof.pdf',
        'chapters/ch-1/service/user-1/../user-2/proof-1/proof.pdf',
        'chapters/ch-1/service/user-1/./proof.pdf',
        'chapters/ch-1/service/user-1//proof.pdf',
        'chapters/ch-1/service/user-1/',
      ]) {
        await expect(
          service.create({
            chapter_id: 'ch-1',
            user_id: 'user-1',
            date: '2026-02-26',
            duration_minutes: 60,
            description: 'Test',
            proof_path: proofPath,
          }),
        ).rejects.toThrow(BadRequestException);
      }
      expect(mockServiceEntryRepo.create).not.toHaveBeenCalled();
      expect(mockStorageProvider.listFiles).not.toHaveBeenCalled();
    });

    it('should reject a proof_path whose object was never uploaded', async () => {
      mockStorageProvider.listFiles.mockResolvedValue([]);

      await expect(
        service.create({
          chapter_id: 'ch-1',
          user_id: 'user-1',
          date: '2026-02-26',
          duration_minutes: 60,
          description: 'Test',
          proof_path: 'chapters/ch-1/service/user-1/proof-1/proof.pdf',
        }),
      ).rejects.toThrow('proof_path does not reference an uploaded proof file');
      expect(mockServiceEntryRepo.create).not.toHaveBeenCalled();
    });

    it('should throw BadRequestException for invalid date', async () => {
      await expect(
        service.create({
          chapter_id: 'ch-1',
          user_id: 'user-1',
          date: 'invalid-date',
          duration_minutes: 60,
          description: 'Test',
        }),
      ).rejects.toThrow(BadRequestException);
      await expect(
        service.create({
          chapter_id: 'ch-1',
          user_id: 'user-1',
          date: 'invalid-date',
          duration_minutes: 60,
          description: 'Test',
        }),
      ).rejects.toThrow('date must be a valid ISO date');
      expect(mockServiceEntryRepo.create).not.toHaveBeenCalled();
    });

    it('should throw BadRequestException for invalid duration_minutes', async () => {
      await expect(
        service.create({
          chapter_id: 'ch-1',
          user_id: 'user-1',
          date: '2026-02-26',
          duration_minutes: 0,
          description: 'Test',
        }),
      ).rejects.toThrow(BadRequestException);
      await expect(
        service.create({
          chapter_id: 'ch-1',
          user_id: 'user-1',
          date: '2026-02-26',
          duration_minutes: -1,
          description: 'Test',
        }),
      ).rejects.toThrow('duration_minutes must be a positive integer');
      expect(mockServiceEntryRepo.create).not.toHaveBeenCalled();
    });

    it('should reject a proof-less submission when wf_hours_receipt is enabled', async () => {
      mockChapterWorkflows.getWorkflow.mockResolvedValue(receiptWorkflow(true));

      await expect(
        service.create({
          chapter_id: 'ch-1',
          user_id: 'user-1',
          date: '2026-02-26',
          duration_minutes: 60,
          description: 'Community cleanup',
        }),
      ).rejects.toThrow(BadRequestException);
      await expectReceiptRequired(
        service.create({
          chapter_id: 'ch-1',
          user_id: 'user-1',
          date: '2026-02-26',
          duration_minutes: 60,
          description: 'Community cleanup',
        }),
      );
      expect(mockChapterWorkflows.getWorkflow).toHaveBeenCalledWith(
        'ch-1',
        WORKFLOW_HOURS_RECEIPT,
      );
      expect(mockServiceEntryRepo.create).not.toHaveBeenCalled();
    });

    it('should accept a submission with proof when wf_hours_receipt is enabled', async () => {
      mockChapterWorkflows.getWorkflow.mockResolvedValue(receiptWorkflow(true));
      const withProof = {
        ...baseEntry,
        proof_path: 'chapters/ch-1/service/user-1/se-1/proof.pdf',
      };
      mockServiceEntryRepo.create.mockResolvedValue(withProof);
      mockStorageProvider.listFiles.mockResolvedValue([
        'chapters/ch-1/service/user-1/se-1/proof.pdf',
      ]);

      await service.create({
        chapter_id: 'ch-1',
        user_id: 'user-1',
        date: '2026-02-26',
        duration_minutes: 60,
        description: 'Community cleanup',
        proof_path: 'chapters/ch-1/service/user-1/se-1/proof.pdf',
      });

      expect(mockServiceEntryRepo.create).toHaveBeenCalledWith(
        expect.objectContaining({
          proof_path: 'chapters/ch-1/service/user-1/se-1/proof.pdf',
        }),
      );
      // Proof satisfies the policy regardless of the toggle, so the lookup
      // is skipped entirely on this path.
      expect(mockChapterWorkflows.getWorkflow).not.toHaveBeenCalled();
    });

    describe('telling the members who approve hours', () => {
      const input = {
        chapter_id: 'ch-1',
        user_id: 'user-1',
        date: '2026-02-26',
        duration_minutes: 120,
        description: 'Community cleanup',
      };

      beforeEach(() => {
        // The insert landed: the entry comes back under the id it was sent.
        mockServiceEntryRepo.create.mockImplementation((data) =>
          Promise.resolve({
            ...baseEntry,
            duration_minutes: 120,
            id: data.id as string,
          }),
        );
        mockUserRepo.findByIds.mockResolvedValue([
          { id: 'user-1', display_name: 'Luke Anders' } as User,
        ]);
      });

      it('sends every approver but the member a row that names the entry it asks about', async () => {
        mockRbac.findUserIdsWithPermissions.mockResolvedValue([
          'officer-1',
          'user-1',
          'officer-2',
        ]);

        const { id: entryId } = await service.create(input);

        expect(mockRbac.findUserIdsWithPermissions).toHaveBeenCalledWith(
          'ch-1',
          ['service:approve'],
        );
        expect(mockNotificationService.notifyMembers).toHaveBeenCalledTimes(1);
        expect(mockNotificationService.notifyMembers).toHaveBeenCalledWith(
          'ch-1',
          ['officer-1', 'officer-2'],
          {
            title: 'Luke Anders logged 2 service hours',
            // The year is added once the entry's is not this one.
            body: expect.stringMatching(
              /^Community cleanup · Thursday, February 26(, 2026)?$/,
            ),
            priority: 'NORMAL',
            category: 'service',
            data: {
              target: { screen: 'activity', view: 'hours', entryId },
              action: { type: 'service_hours', entryId, userId: 'user-1' },
            },
          },
        );
      });

      it('does not tell them again when a racing create already saved the entry', async () => {
        // Two creates for one receipt both got past the lookup; the
        // repository answers the loser with the winner's entry.
        mockRbac.findUserIdsWithPermissions.mockResolvedValue(['officer-1']);
        mockServiceEntryRepo.create.mockResolvedValue({
          ...baseEntry,
          id: 'the-winners-entry',
        });

        await expect(service.create(input)).resolves.toMatchObject({
          id: 'the-winners-entry',
        });
        expect(mockNotificationService.notifyMembers).not.toHaveBeenCalled();
      });

      it('sends the notice without the name when the name cannot be read', async () => {
        mockRbac.findUserIdsWithPermissions.mockResolvedValue(['officer-1']);
        mockUserRepo.findByIds.mockRejectedValue(new Error('down'));

        await service.create(input);

        expect(mockNotificationService.notifyMembers).toHaveBeenCalledWith(
          'ch-1',
          ['officer-1'],
          expect.objectContaining({
            title: 'A member logged 2 service hours',
          }),
        );
      });

      it('sends nothing when the member is the only one who approves hours', async () => {
        mockRbac.findUserIdsWithPermissions.mockResolvedValue(['user-1']);

        await service.create(input);

        expect(mockNotificationService.notifyMembers).not.toHaveBeenCalled();
      });

      it('does not tell them again for a resend answered with its saved entry', async () => {
        const proofPath = 'chapters/ch-1/service/user-1/se-1/proof.pdf';
        mockRbac.findUserIdsWithPermissions.mockResolvedValue(['officer-1']);
        mockServiceEntryRepo.findByProofPath.mockResolvedValue({
          ...baseEntry,
          proof_path: proofPath,
        });

        await service.create({ ...input, proof_path: proofPath });

        expect(mockNotificationService.notifyMembers).not.toHaveBeenCalled();
      });

      it('saves the entry and reports it when the notice fails', async () => {
        const report = jest
          .spyOn(caughtFailure, 'reportCaughtFailure')
          .mockImplementation(() => undefined);
        mockRbac.findUserIdsWithPermissions.mockResolvedValue(['officer-1']);
        mockNotificationService.notifyMembers.mockRejectedValue(
          new Error('down'),
        );

        await expect(service.create(input)).resolves.toMatchObject({
          description: 'Community cleanup',
        });
        expect(report).toHaveBeenCalledWith(
          expect.anything(),
          expect.objectContaining({ site: 'service-entry-logged-notify' }),
        );
        report.mockRestore();
      });
    });

    describe('a proof file already on an entry', () => {
      const proofPath = 'chapters/ch-1/service/user-1/se-1/proof.pdf';
      const saved: ServiceEntry = { ...baseEntry, proof_path: proofPath };
      const resend = {
        chapter_id: 'ch-1',
        user_id: 'user-1',
        date: '2026-02-26',
        duration_minutes: 60,
        description: 'Community cleanup',
        proof_path: proofPath,
      };

      beforeEach(() => {
        mockStorageProvider.listFiles.mockResolvedValue([proofPath]);
      });

      // A member on a flaky connection: the create saved, its answer was
      // lost, and the web retry or the phone's resend sends the same path.
      it('answers the same member with the entry already saved, not a second one', async () => {
        mockServiceEntryRepo.findByProofPath.mockResolvedValue(saved);

        await expect(service.create(resend)).resolves.toEqual(saved);
        expect(mockServiceEntryRepo.findByProofPath).toHaveBeenCalledWith(
          'ch-1',
          proofPath,
        );
        expect(mockServiceEntryRepo.create).not.toHaveBeenCalled();
      });

      it('keeps the saved entry when the resend changed a field', async () => {
        mockServiceEntryRepo.findByProofPath.mockResolvedValue(saved);

        await expect(
          service.create({ ...resend, duration_minutes: 90 }),
        ).resolves.toEqual(saved);
        expect(mockServiceEntryRepo.create).not.toHaveBeenCalled();
      });

      it("asks for a resend's chat card again, which chat dedupes", async () => {
        mockServiceEntryRepo.findByProofPath.mockResolvedValue(saved);

        const result = await service.create({
          ...resend,
          channel_id: 'channel-1',
          client_message_id: 'cmid-1',
        });

        expect(result).toEqual({ ...saved, card_posted: true });
        expect(mockChatService.sendMessage).toHaveBeenCalledWith(
          expect.objectContaining({
            client_message_id: 'cmid-1',
            payload: expect.objectContaining({ entry_id: 'se-1' }),
          }),
        );
      });

      // 400, not 409: shipped phones drop a held path only on a 400.
      it("refuses another member's proof file with a 400", async () => {
        mockServiceEntryRepo.findByProofPath.mockResolvedValue({
          ...saved,
          user_id: 'user-2',
        });

        const attempt = service.create(resend);
        await expect(attempt).rejects.toThrow(BadRequestException);
        await expect(attempt).rejects.toThrow(PROOF_PATH_TAKEN_MESSAGE);
        expect(mockServiceEntryRepo.create).not.toHaveBeenCalled();
      });

      // Two creates raced past the lookup; the unique index stopped the
      // second, and the repository handed back the entry that won.
      it('answers a lost insert race with the winning entry when it is the same member', async () => {
        mockServiceEntryRepo.create.mockResolvedValue(saved);

        await expect(service.create(resend)).resolves.toEqual(saved);
      });

      it("refuses a lost insert race to another member's entry", async () => {
        mockServiceEntryRepo.create.mockResolvedValue({
          ...saved,
          user_id: 'user-2',
        });

        await expect(service.create(resend)).rejects.toThrow(
          PROOF_PATH_TAKEN_MESSAGE,
        );
        expect(mockChatService.sendMessage).not.toHaveBeenCalled();
      });
    });

    it('should reject whitespace-only proof when wf_hours_receipt is enabled', async () => {
      mockChapterWorkflows.getWorkflow.mockResolvedValue(receiptWorkflow(true));

      await expectReceiptRequired(
        service.create({
          chapter_id: 'ch-1',
          user_id: 'user-1',
          date: '2026-02-26',
          duration_minutes: 60,
          description: 'Community cleanup',
          proof_path: '   ',
        }),
      );
      expect(mockServiceEntryRepo.create).not.toHaveBeenCalled();
    });

    it('should store trimmed proof', async () => {
      mockServiceEntryRepo.create.mockResolvedValue(baseEntry);
      mockStorageProvider.listFiles.mockResolvedValue([
        'chapters/ch-1/service/user-1/se-1/proof.pdf',
      ]);

      await service.create({
        chapter_id: 'ch-1',
        user_id: 'user-1',
        date: '2026-02-26',
        duration_minutes: 60,
        description: 'Community cleanup',
        proof_path: '  chapters/ch-1/service/user-1/se-1/proof.pdf  ',
      });

      expect(mockServiceEntryRepo.create).toHaveBeenCalledWith(
        expect.objectContaining({
          proof_path: 'chapters/ch-1/service/user-1/se-1/proof.pdf',
        }),
      );
    });

    it('should normalize whitespace-only proof to null when the workflow is disabled', async () => {
      mockChapterWorkflows.getWorkflow.mockResolvedValue(
        receiptWorkflow(false),
      );
      mockServiceEntryRepo.create.mockResolvedValue(baseEntry);

      await service.create({
        chapter_id: 'ch-1',
        user_id: 'user-1',
        date: '2026-02-26',
        duration_minutes: 60,
        description: 'Community cleanup',
        proof_path: '   ',
      });

      expect(mockServiceEntryRepo.create).toHaveBeenCalledWith(
        expect.objectContaining({ proof_path: null }),
      );
    });

    it('should accept a proof-less submission when wf_hours_receipt is disabled', async () => {
      mockChapterWorkflows.getWorkflow.mockResolvedValue(
        receiptWorkflow(false),
      );
      mockServiceEntryRepo.create.mockResolvedValue(baseEntry);

      await service.create({
        chapter_id: 'ch-1',
        user_id: 'user-1',
        date: '2026-02-26',
        duration_minutes: 60,
        description: 'Community cleanup',
      });

      expect(mockServiceEntryRepo.create).toHaveBeenCalledWith(
        expect.objectContaining({ proof_path: null }),
      );
    });

    it('should throw BadRequestException for empty description', async () => {
      await expect(
        service.create({
          chapter_id: 'ch-1',
          user_id: 'user-1',
          date: '2026-02-26',
          duration_minutes: 60,
          description: '',
        }),
      ).rejects.toThrow(BadRequestException);
      await expect(
        service.create({
          chapter_id: 'ch-1',
          user_id: 'user-1',
          date: '2026-02-26',
          duration_minutes: 60,
          description: '   ',
        }),
      ).rejects.toThrow('description is required');
      expect(mockServiceEntryRepo.create).not.toHaveBeenCalled();
    });

    it('posts a server-originated hours card when channel + client_message_id are set', async () => {
      mockServiceEntryRepo.create.mockResolvedValue(baseEntry);
      mockUserRepo.findByIds.mockResolvedValue([
        {
          id: 'user-1',
          display_name: 'Alice Member',
        } as User,
      ]);

      await service.create({
        chapter_id: 'ch-1',
        user_id: 'user-1',
        date: '2026-02-26',
        duration_minutes: 60,
        description: 'Community cleanup',
        channel_id: 'channel-1',
        client_message_id: 'cmid-1',
      });

      expect(mockChatService.sendMessage).toHaveBeenCalledWith(
        expect.objectContaining({
          chapter_id: 'ch-1',
          channel_id: 'channel-1',
          sender_id: 'user-1',
          kind: 'hours',
          system_originated: true,
          client_message_id: 'cmid-1',
          payload: expect.objectContaining({
            entry_id: 'se-1',
            user_name: 'Alice Member',
            duration_minutes: 60,
            description: 'Community cleanup',
            date: '2026-02-26',
            status: 'PENDING',
          }),
        }),
      );
    });

    it('names a member with no display name by id prefix on the hours card (#2765)', async () => {
      mockServiceEntryRepo.create.mockResolvedValue(baseEntry);
      mockUserRepo.findByIds.mockResolvedValue([
        { id: 'user-1', display_name: '' } as User,
      ]);

      await service.create({
        chapter_id: 'ch-1',
        user_id: 'user-1',
        date: '2026-02-26',
        duration_minutes: 60,
        description: 'Community cleanup',
        channel_id: 'channel-1',
        client_message_id: 'cmid-1',
      });

      expect(mockChatService.sendMessage).toHaveBeenCalledWith(
        expect.objectContaining({
          payload: expect.objectContaining({ user_name: 'Member user-1' }),
        }),
      );
    });

    it('does not post a card for a dashboard create (no channel)', async () => {
      mockServiceEntryRepo.create.mockResolvedValue(baseEntry);

      await service.create({
        chapter_id: 'ch-1',
        user_id: 'user-1',
        date: '2026-02-26',
        duration_minutes: 60,
        description: 'Community cleanup',
      });

      expect(mockChatService.sendMessage).not.toHaveBeenCalled();
    });

    it('does not post a card when receipt policy rejects the create', async () => {
      mockChapterWorkflows.getWorkflow.mockResolvedValue(receiptWorkflow(true));

      await expect(
        service.create({
          chapter_id: 'ch-1',
          user_id: 'user-1',
          date: '2026-02-26',
          duration_minutes: 60,
          description: 'Community cleanup',
          channel_id: 'channel-1',
          client_message_id: 'cmid-1',
        }),
      ).rejects.toThrow(BadRequestException);

      expect(mockServiceEntryRepo.create).not.toHaveBeenCalled();
      expect(mockChatService.sendMessage).not.toHaveBeenCalled();
    });

    describe('card_posted', () => {
      const chatInput = {
        chapter_id: 'ch-1',
        user_id: 'user-1',
        date: '2026-02-26',
        duration_minutes: 60,
        description: 'Community cleanup',
        channel_id: 'channel-1',
        client_message_id: 'cmid-1',
      };

      it('reports card_posted: true when the card posts', async () => {
        mockServiceEntryRepo.create.mockResolvedValue(baseEntry);
        mockUserRepo.findByIds.mockResolvedValue([
          {
            id: 'user-1',
            display_name: 'Alice Member',
          } as User,
        ]);

        const result = await service.create(chatInput);

        expect(result).toEqual({ ...baseEntry, card_posted: true });
      });

      it('reports card_posted: false when the card post throws without rolling back', async () => {
        mockServiceEntryRepo.create.mockResolvedValue(baseEntry);
        mockChatService.sendMessage.mockRejectedValue(new Error('chat down'));

        const result = await service.create(chatInput);

        expect(result).toEqual({ ...baseEntry, card_posted: false });
        expect(mockServiceEntryRepo.create).toHaveBeenCalledTimes(1);
      });

      it('omits card_posted entirely for a dashboard create', async () => {
        mockServiceEntryRepo.create.mockResolvedValue(baseEntry);

        const result = await service.create({
          chapter_id: 'ch-1',
          user_id: 'user-1',
          date: '2026-02-26',
          duration_minutes: 60,
          description: 'Community cleanup',
        });

        expect(result).toEqual(baseEntry);
        expect('card_posted' in result).toBe(false);
        expect(mockChatService.sendMessage).not.toHaveBeenCalled();
      });

      it('omits card_posted when only one half of the chat context is given', async () => {
        mockServiceEntryRepo.create.mockResolvedValue(baseEntry);

        const result = await service.create({
          chapter_id: 'ch-1',
          user_id: 'user-1',
          date: '2026-02-26',
          duration_minutes: 60,
          description: 'Community cleanup',
          channel_id: 'channel-1',
        });

        expect(result).toEqual(baseEntry);
        expect('card_posted' in result).toBe(false);
        expect(mockChatService.sendMessage).not.toHaveBeenCalled();
      });
    });
  });

  describe('requestProofUploadUrl', () => {
    it("should return a signed URL in the uploader's own folder of the chapter service-proof prefix", async () => {
      const result = await service.requestProofUploadUrl({
        chapterId: 'ch-1',
        userId: 'user-1',
        filename: 'receipt.pdf',
        contentType: 'application/pdf',
      });

      expect(result.signedUrl).toBe('https://signed-upload');
      expect(result.storagePath).toMatch(
        /^chapters\/ch-1\/service\/user-1\/[0-9a-f-]{36}\/receipt\.pdf$/,
      );
      expect(result.storagePath).toContain(result.proofId);
      expect(mockStorageProvider.getSignedUploadUrl).toHaveBeenCalledWith(
        'service',
        result.storagePath,
        'application/pdf',
      );
    });

    it('should strip directory components from the filename', async () => {
      const result = await service.requestProofUploadUrl({
        chapterId: 'ch-1',
        userId: 'user-1',
        filename: '../../x.pdf',
        contentType: 'application/pdf',
      });

      expect(result.storagePath).toMatch(
        /^chapters\/ch-1\/service\/user-1\/[0-9a-f-]{36}\/x\.pdf$/,
      );
    });

    it('should squash storage-unsafe filename characters to underscores', async () => {
      const result = await service.requestProofUploadUrl({
        chapterId: 'ch-1',
        userId: 'user-1',
        filename: 'Résumé #3 50%.pdf',
        contentType: 'application/pdf',
      });

      expect(result.storagePath).toMatch(
        /^chapters\/ch-1\/service\/user-1\/[0-9a-f-]{36}\/R_sum_ _3 50_\.pdf$/,
      );
    });

    it('should mint a lowercase chapter prefix for a non-canonical chapterId', async () => {
      const result = await service.requestProofUploadUrl({
        chapterId: 'CH-1',
        userId: 'USER-1',
        filename: 'proof.pdf',
        contentType: 'application/pdf',
      });

      expect(result.storagePath).toMatch(/^chapters\/ch-1\/service\/user-1\//);
    });

    it('should reject a disallowed file extension', async () => {
      await expect(
        service.requestProofUploadUrl({
          chapterId: 'ch-1',
          userId: 'user-1',
          filename: 'malware.exe',
          contentType: 'application/pdf',
        }),
      ).rejects.toThrow('File extension is not allowed');
      expect(mockStorageProvider.getSignedUploadUrl).not.toHaveBeenCalled();
    });

    it('should reject a disallowed content type', async () => {
      await expect(
        service.requestProofUploadUrl({
          chapterId: 'ch-1',
          userId: 'user-1',
          filename: 'proof.pdf',
          contentType: 'application/zip',
        }),
      ).rejects.toThrow('Content type "application/zip" is not allowed');
      expect(mockStorageProvider.getSignedUploadUrl).not.toHaveBeenCalled();
    });

    it('should accept a declared size at exactly the upload ceiling', async () => {
      const result = await service.requestProofUploadUrl({
        chapterId: 'ch-1',
        userId: 'user-1',
        filename: 'receipt.pdf',
        contentType: 'application/pdf',
        sizeBytes: MAX_UPLOAD_BYTES,
      });

      expect(result.signedUrl).toBe('https://signed-upload');
    });

    it('should reject a declared size one byte over the upload ceiling', async () => {
      await expect(
        service.requestProofUploadUrl({
          chapterId: 'ch-1',
          userId: 'user-1',
          filename: 'receipt.pdf',
          contentType: 'application/pdf',
          sizeBytes: MAX_UPLOAD_BYTES + 1,
        }),
      ).rejects.toThrow(BadRequestException);
      expect(mockStorageProvider.getSignedUploadUrl).not.toHaveBeenCalled();
    });
  });

  describe('getProofDownloadUrl', () => {
    const proofEntry: ServiceEntry = {
      ...baseEntry,
      proof_path: 'chapters/ch-1/service/proof-1/proof.pdf',
    };

    it('should return a signed download URL for the entry owner', async () => {
      mockServiceEntryRepo.findById.mockResolvedValue(proofEntry);

      const result = await service.getProofDownloadUrl(
        'se-1',
        'ch-1',
        'user-1',
        false,
      );

      expect(result).toEqual({ url: 'https://signed-download' });
      expect(mockStorageProvider.getSignedDownloadUrl).toHaveBeenCalledWith(
        'service',
        'chapters/ch-1/service/proof-1/proof.pdf',
      );
    });

    it('should return a signed download URL for an admin reviewer', async () => {
      mockServiceEntryRepo.findById.mockResolvedValue(proofEntry);

      const result = await service.getProofDownloadUrl(
        'se-1',
        'ch-1',
        'admin-1',
        true,
      );

      expect(result).toEqual({ url: 'https://signed-download' });
    });

    it('should throw ForbiddenException for another member', async () => {
      mockServiceEntryRepo.findById.mockResolvedValue(proofEntry);

      await expect(
        service.getProofDownloadUrl('se-1', 'ch-1', 'user-2', false),
      ).rejects.toThrow(ForbiddenException);
      expect(mockStorageProvider.getSignedDownloadUrl).not.toHaveBeenCalled();
    });

    it('should throw NotFoundException when the entry has no proof', async () => {
      mockServiceEntryRepo.findById.mockResolvedValue(baseEntry);

      await expect(
        service.getProofDownloadUrl('se-1', 'ch-1', 'user-1', false),
      ).rejects.toThrow('Service entry has no proof file');
    });

    it('should never sign a legacy proof_path outside the chapter prefix', async () => {
      for (const proofPath of [
        'https://example.com/proof.pdf',
        'chapters/ch-2/service/proof-1/proof.pdf',
      ]) {
        mockServiceEntryRepo.findById.mockResolvedValue({
          ...baseEntry,
          proof_path: proofPath,
        });

        await expect(
          service.getProofDownloadUrl('se-1', 'ch-1', 'user-1', false),
        ).rejects.toThrow('Proof file is not available for download');
      }
      expect(mockStorageProvider.getSignedDownloadUrl).not.toHaveBeenCalled();
    });

    it('should return 404 when the proof object no longer exists in storage', async () => {
      mockServiceEntryRepo.findById.mockResolvedValue(proofEntry);
      mockStorageProvider.getSignedDownloadUrl.mockRejectedValue(
        new Error('Object not found'),
      );

      await expect(
        service.getProofDownloadUrl('se-1', 'ch-1', 'user-1', false),
      ).rejects.toThrow(NotFoundException);
      await expect(
        service.getProofDownloadUrl('se-1', 'ch-1', 'user-1', false),
      ).rejects.toThrow('Proof file is not available for download');
    });

    it('should propagate non-missing-object storage failures unchanged', async () => {
      mockServiceEntryRepo.findById.mockResolvedValue(proofEntry);
      mockStorageProvider.getSignedDownloadUrl.mockRejectedValue(
        new Error('Service unavailable'),
      );

      await expect(
        service.getProofDownloadUrl('se-1', 'ch-1', 'user-1', false),
      ).rejects.toThrow('Service unavailable');
    });
  });

  describe('approve', () => {
    it('approves when the member notice fails, and reports it (#4096)', async () => {
      mockServiceEntryRepo.findById.mockResolvedValue(baseEntry);
      mockServiceEntryRepo.approveAtomic.mockResolvedValue({
        ...baseEntry,
        status: 'APPROVED' as const,
      });
      mockNotificationService.notifyUser.mockRejectedValueOnce(
        new Error('notifications insert failed'),
      );
      const reported = jest.spyOn(caughtFailure, 'reportCaughtFailure');

      await expect(
        service.approve('se-1', 'ch-1', 'admin-1', null),
      ).resolves.toMatchObject({ status: 'APPROVED' });
      expect(reported).toHaveBeenCalledWith(
        expect.anything(),
        expect.objectContaining({
          level: 'warning',
          site: 'service-entry-approved-notify',
        }),
      );
      reported.mockRestore();
    });

    it('should approve entry and award points in a single atomic call', async () => {
      const approved = {
        ...baseEntry,
        status: 'APPROVED' as const,
        reviewed_by: 'admin-1',
        review_comment: null,
        points_awarded: true,
        awarded_points: 1,
      };
      mockServiceEntryRepo.findById.mockResolvedValue(baseEntry);
      mockServiceEntryRepo.approveAtomic.mockResolvedValue(approved);

      const result = await service.approve('se-1', 'ch-1', 'admin-1', null);

      // Approval + ledger insert happen together inside the RPC (1 point for
      // 60 minutes); the service must not perform a separate non-atomic update.
      expect(mockServiceEntryRepo.approveAtomic).toHaveBeenCalledWith(
        'se-1',
        'ch-1',
        'admin-1',
        null,
        1,
      );
      expect(mockServiceEntryRepo.rejectIfPending).not.toHaveBeenCalled();
      expect(result).toEqual(approved);
    });

    it('should pass the computed multi-point award for longer duration', async () => {
      const longEntry = { ...baseEntry, duration_minutes: 120 };
      const approved = {
        ...longEntry,
        status: 'APPROVED' as const,
        reviewed_by: 'admin-1',
        points_awarded: true,
      };
      mockServiceEntryRepo.findById.mockResolvedValue(longEntry);
      mockServiceEntryRepo.approveAtomic.mockResolvedValue(approved);

      await service.approve('se-1', 'ch-1', 'admin-1', null);

      expect(mockServiceEntryRepo.approveAtomic).toHaveBeenCalledWith(
        'se-1',
        'ch-1',
        'admin-1',
        null,
        2,
      );
    });

    it('should approve with zero points when duration is below the rate', async () => {
      const shortEntry = { ...baseEntry, duration_minutes: 30 };
      const approved = {
        ...shortEntry,
        status: 'APPROVED' as const,
        reviewed_by: 'admin-1',
        points_awarded: false,
        awarded_points: 0,
      };
      mockServiceEntryRepo.findById.mockResolvedValue(shortEntry);
      mockServiceEntryRepo.approveAtomic.mockResolvedValue(approved);

      const result = await service.approve('se-1', 'ch-1', 'admin-1', null);

      expect(mockServiceEntryRepo.approveAtomic).toHaveBeenCalledWith(
        'se-1',
        'ch-1',
        'admin-1',
        null,
        0,
      );
      expect(result).toEqual(approved);
    });

    it('should forward the review comment to the atomic approval', async () => {
      const approved = {
        ...baseEntry,
        status: 'APPROVED' as const,
        reviewed_by: 'admin-1',
        review_comment: 'Verified at the shelter',
        points_awarded: true,
      };
      mockServiceEntryRepo.findById.mockResolvedValue(baseEntry);
      mockServiceEntryRepo.approveAtomic.mockResolvedValue(approved);

      await service.approve(
        'se-1',
        'ch-1',
        'admin-1',
        'Verified at the shelter',
      );

      expect(mockServiceEntryRepo.approveAtomic).toHaveBeenCalledWith(
        'se-1',
        'ch-1',
        'admin-1',
        'Verified at the shelter',
        1,
      );
    });

    it('should refuse a self-approval and never reach the atomic RPC', async () => {
      // The submitter and the reviewer are the same member, so approving would
      // move their own SERVICE balance with no second party — `points.md`'s
      // "No self-award" rule (#1338). The refusal must happen before
      // `approveAtomic`, so no ledger row can exist even transiently.
      mockServiceEntryRepo.findById.mockResolvedValue(baseEntry);

      await expect(
        service.approve('se-1', 'ch-1', 'user-1', null),
      ).rejects.toThrow(ForbiddenException);
      await expect(
        service.approve('se-1', 'ch-1', 'user-1', null),
      ).rejects.toThrow('Admins cannot approve their own service entries');
      expect(mockServiceEntryRepo.approveAtomic).not.toHaveBeenCalled();
      expect(mockServiceEntryRepo.rejectIfPending).not.toHaveBeenCalled();
      expect(mockNotificationService.notifyUser).not.toHaveBeenCalled();
    });

    it('should refuse a self-approval before the status guard, not after', async () => {
      // Ordering proof, matching `TaskCompletionService.confirmCompletion` (#1056): which
      // refusal a caller sees must not depend on what state their own entry
      // happens to be in. An already-APPROVED self-owned entry still reports the
      // authorization failure, not 'Only PENDING entries can be approved'.
      const approvedEntry = { ...baseEntry, status: 'APPROVED' as const };
      mockServiceEntryRepo.findById.mockResolvedValue(approvedEntry);

      await expect(
        service.approve('se-1', 'ch-1', 'user-1', null),
      ).rejects.toThrow(ForbiddenException);
      await expect(
        service.approve('se-1', 'ch-1', 'user-1', null),
      ).rejects.toThrow('Admins cannot approve their own service entries');
      expect(mockServiceEntryRepo.approveAtomic).not.toHaveBeenCalled();
    });

    it('should refuse a self-approval even when the entry would award zero points', async () => {
      // The control is authorization, not accounting, so it must not depend on
      // the chapter-configurable rate: a sub-rate entry (30 min at 60 min/point
      // floors to 0 points, approving with no ledger row) is refused just the
      // same. Asserting the rate is never read pins the guard above the lookup,
      // so lowering `minutes_per_point` in Settings can never change who may
      // authorise an award.
      const shortEntry = { ...baseEntry, duration_minutes: 30 };
      mockServiceEntryRepo.findById.mockResolvedValue(shortEntry);

      await expect(
        service.approve('se-1', 'ch-1', 'user-1', null),
      ).rejects.toThrow('Admins cannot approve their own service entries');
      expect(
        mockChapterServiceConfig.getMinutesPerPoint,
      ).not.toHaveBeenCalled();
      expect(mockServiceEntryRepo.approveAtomic).not.toHaveBeenCalled();
    });

    it('should still allow a different admin to approve the entry', async () => {
      // The guard keys on the submitter, not on holding the permission: an
      // approver who is not the earner is unaffected.
      const approved = {
        ...baseEntry,
        status: 'APPROVED' as const,
        reviewed_by: 'admin-2',
        points_awarded: true,
      };
      mockServiceEntryRepo.findById.mockResolvedValue(baseEntry);
      mockServiceEntryRepo.approveAtomic.mockResolvedValue(approved);

      const result = await service.approve('se-1', 'ch-1', 'admin-2', null);

      expect(mockServiceEntryRepo.approveAtomic).toHaveBeenCalledWith(
        'se-1',
        'ch-1',
        'admin-2',
        null,
        1,
      );
      expect(result).toEqual(approved);
    });

    it('should throw BadRequestException when entry is not PENDING', async () => {
      const approvedEntry = { ...baseEntry, status: 'APPROVED' as const };
      mockServiceEntryRepo.findById.mockResolvedValue(approvedEntry);

      await expect(
        service.approve('se-1', 'ch-1', 'admin-1', null),
      ).rejects.toThrow(BadRequestException);
      await expect(
        service.approve('se-1', 'ch-1', 'admin-1', null),
      ).rejects.toThrow('Only PENDING entries can be approved');
      expect(mockServiceEntryRepo.approveAtomic).not.toHaveBeenCalled();
    });

    it('should throw BadRequestException when points already awarded (data consistency)', async () => {
      const alreadyAwarded = {
        ...baseEntry,
        status: 'PENDING' as const,
        points_awarded: true,
      };
      mockServiceEntryRepo.findById.mockResolvedValue(alreadyAwarded);

      await expect(
        service.approve('se-1', 'ch-1', 'admin-1', null),
      ).rejects.toThrow(BadRequestException);
      await expect(
        service.approve('se-1', 'ch-1', 'admin-1', null),
      ).rejects.toThrow('Points already awarded for this entry');
      expect(mockServiceEntryRepo.approveAtomic).not.toHaveBeenCalled();
    });

    it('should throw BadRequestException when a concurrent approval won the race (RPC no-op)', async () => {
      // Fast-path guards pass on a stale read, but the compare-and-set RPC
      // updates zero rows because another approval already flipped the entry —
      // the at-most-once guarantee. No notification is sent for the loser.
      mockServiceEntryRepo.findById.mockResolvedValue(baseEntry);
      mockServiceEntryRepo.approveAtomic.mockResolvedValue(null);

      await expect(
        service.approve('se-1', 'ch-1', 'admin-1', null),
      ).rejects.toThrow(BadRequestException);
      await expect(
        service.approve('se-1', 'ch-1', 'admin-1', null),
      ).rejects.toThrow(
        'Service entry approval failed — entry is no longer eligible or points were already awarded',
      );
      expect(mockNotificationService.notifyUser).not.toHaveBeenCalled();
    });

    it('should propagate atomic-approval failures without notifying (transaction rolled back)', async () => {
      // The point award and status flip commit or roll back together inside the
      // RPC; if it errors, the service surfaces the failure rather than reporting
      // a partial success.
      mockServiceEntryRepo.findById.mockResolvedValue(baseEntry);
      mockServiceEntryRepo.approveAtomic.mockRejectedValue(
        new Error('db transaction failed'),
      );

      await expect(
        service.approve('se-1', 'ch-1', 'admin-1', null),
      ).rejects.toThrow('db transaction failed');
      expect(mockNotificationService.notifyUser).not.toHaveBeenCalled();
    });
  });

  describe('approve — chapter-configurable rate', () => {
    const approvedFor = (entry: ServiceEntry) => ({
      ...entry,
      status: 'APPROVED' as const,
      reviewed_by: 'admin-1',
      review_comment: null,
      points_awarded: true,
    });

    it('awards on the chapter rate, not the 60-minute default', async () => {
      // 90 minutes at 30 min/point = 3 points; the old hardcoded rate would
      // have awarded 1.
      const entry = { ...baseEntry, duration_minutes: 90 };
      mockChapterServiceConfig.getMinutesPerPoint.mockResolvedValue(30);
      mockServiceEntryRepo.findById.mockResolvedValue(entry);
      mockServiceEntryRepo.approveAtomic.mockResolvedValue(approvedFor(entry));

      await service.approve('se-1', 'ch-1', 'admin-1', null);

      expect(mockChapterServiceConfig.getMinutesPerPoint).toHaveBeenCalledWith(
        'ch-1',
      );
      expect(mockServiceEntryRepo.approveAtomic).toHaveBeenCalledWith(
        'se-1',
        'ch-1',
        'admin-1',
        null,
        3,
      );
    });

    it('floors sub-rate durations to zero points and still approves', async () => {
      // 45 minutes at 60 min/point rounds down to no ledger row, per the spec's
      // "Sub-rate durations approve with no ledger row".
      const entry = { ...baseEntry, duration_minutes: 45 };
      mockChapterServiceConfig.getMinutesPerPoint.mockResolvedValue(60);
      mockServiceEntryRepo.findById.mockResolvedValue(entry);
      mockServiceEntryRepo.approveAtomic.mockResolvedValue({
        ...approvedFor(entry),
        points_awarded: false,
      });

      const result = await service.approve('se-1', 'ch-1', 'admin-1', null);

      expect(mockServiceEntryRepo.approveAtomic).toHaveBeenCalledWith(
        'se-1',
        'ch-1',
        'admin-1',
        null,
        0,
      );
      expect(result.status).toBe('APPROVED');
    });

    it('keeps the award idempotent — an already-awarded entry never reaches the RPC', async () => {
      // The rate lookup must not weaken the existing guard: a second approval
      // is rejected before any points are recomputed.
      mockChapterServiceConfig.getMinutesPerPoint.mockResolvedValue(15);
      mockServiceEntryRepo.findById.mockResolvedValue({
        ...baseEntry,
        points_awarded: true,
      });

      await expect(
        service.approve('se-1', 'ch-1', 'admin-1', null),
      ).rejects.toThrow('Points already awarded for this entry');
      expect(mockServiceEntryRepo.approveAtomic).not.toHaveBeenCalled();
    });
  });

  describe('findByChapterFiltered', () => {
    it('passes status, date range, and member through to the repository', async () => {
      mockServiceEntryRepo.findByChapterFiltered.mockResolvedValue([baseEntry]);

      const result = await service.findByChapterFiltered('ch-1', {
        status: 'PENDING',
        startDate: '2026-01-01',
        endDate: '2026-05-31',
        userId: 'user-1',
      });

      expect(mockServiceEntryRepo.findByChapterFiltered).toHaveBeenCalledWith(
        'ch-1',
        {
          status: 'PENDING',
          startDate: '2026-01-01',
          endDate: '2026-05-31',
          userId: 'user-1',
        },
      );
      expect(result).toEqual([baseEntry]);
    });

    it('rejects an inverted date range instead of silently returning nothing', async () => {
      await expect(
        service.findByChapterFiltered('ch-1', {
          startDate: '2026-05-31',
          endDate: '2026-01-01',
        }),
      ).rejects.toThrow('start_date must not be after end_date');
      expect(mockServiceEntryRepo.findByChapterFiltered).not.toHaveBeenCalled();
    });

    it.each([
      ['unparseable text', 'not-a-date'],
      // `new Date('2026-02-30')` silently rolls to March 2, but the `date`
      // column rejects it — without the round-trip check this reached
      // PostgREST and came back a 500.
      ['a nonexistent calendar day', '2026-02-30'],
      ['an unpadded legacy spelling', '2026-3-1'],
      ['a full timestamp', '2026-03-01T00:00:00Z'],
    ])('rejects %s', async (_label, startDate) => {
      await expect(
        service.findByChapterFiltered('ch-1', { startDate }),
      ).rejects.toThrow('start_date must be a valid YYYY-MM-DD date');
      expect(mockServiceEntryRepo.findByChapterFiltered).not.toHaveBeenCalled();
    });

    it('accepts a same-day range (both bounds inclusive)', async () => {
      mockServiceEntryRepo.findByChapterFiltered.mockResolvedValue([]);

      await service.findByChapterFiltered('ch-1', {
        startDate: '2026-03-01',
        endDate: '2026-03-01',
      });

      expect(mockServiceEntryRepo.findByChapterFiltered).toHaveBeenCalled();
    });
  });

  describe('getPointsRate', () => {
    it('reports the rate through the same lookup approve uses', async () => {
      mockChapterServiceConfig.getMinutesPerPoint.mockResolvedValue(45);

      await expect(service.getPointsRate('ch-1')).resolves.toEqual({
        minutes_per_point: 45,
      });
      expect(mockChapterServiceConfig.getMinutesPerPoint).toHaveBeenCalledWith(
        'ch-1',
      );
    });
  });

  describe('leaderboard', () => {
    const row = {
      user_id: 'user-1',
      member_name: 'Alex Rivera',
      total_minutes: 240,
      entry_count: 3,
    };

    it('returns the aggregated ranking for an all-time window', async () => {
      mockServiceEntryRepo.leaderboard.mockResolvedValue([row]);

      const result = await service.leaderboard('ch-1');

      expect(mockServiceEntryRepo.leaderboard).toHaveBeenCalledWith('ch-1', {});
      expect(result).toEqual([row]);
    });

    it('forwards an explicit date window', async () => {
      mockServiceEntryRepo.leaderboard.mockResolvedValue([]);

      await service.leaderboard('ch-1', {
        startDate: '2026-01-01',
        endDate: '2026-05-31',
      });

      expect(mockServiceEntryRepo.leaderboard).toHaveBeenCalledWith('ch-1', {
        startDate: '2026-01-01',
        endDate: '2026-05-31',
      });
    });

    it('rejects an inverted date range', async () => {
      await expect(
        service.leaderboard('ch-1', {
          startDate: '2026-06-01',
          endDate: '2026-01-01',
        }),
      ).rejects.toThrow('start_date must not be after end_date');
      expect(mockServiceEntryRepo.leaderboard).not.toHaveBeenCalled();
    });
  });

  describe('reject', () => {
    it('rejects when the member notice fails, and reports it (#4096)', async () => {
      mockServiceEntryRepo.findById.mockResolvedValue(baseEntry);
      mockServiceEntryRepo.rejectIfPending.mockResolvedValue({
        ...baseEntry,
        status: 'REJECTED' as const,
      });
      mockNotificationService.notifyUser.mockRejectedValueOnce(
        new Error('notifications insert failed'),
      );
      const reported = jest.spyOn(caughtFailure, 'reportCaughtFailure');

      await expect(
        service.reject('se-1', 'ch-1', 'admin-1', null),
      ).resolves.toMatchObject({ status: 'REJECTED' });
      expect(reported).toHaveBeenCalledWith(
        expect.anything(),
        expect.objectContaining({
          level: 'warning',
          site: 'service-entry-rejected-notify',
        }),
      );
      reported.mockRestore();
    });

    it('should reject entry without creating point transaction', async () => {
      const rejected = {
        ...baseEntry,
        status: 'REJECTED' as const,
        reviewed_by: 'admin-1',
        review_comment: 'Insufficient proof',
      };
      mockServiceEntryRepo.findById.mockResolvedValue(baseEntry);
      mockServiceEntryRepo.rejectIfPending.mockResolvedValue(rejected);

      const result = await service.reject(
        'se-1',
        'ch-1',
        'admin-1',
        'Insufficient proof',
      );

      expect(mockServiceEntryRepo.approveAtomic).not.toHaveBeenCalled();
      expect(mockServiceEntryRepo.rejectIfPending).toHaveBeenCalledWith(
        'se-1',
        'ch-1',
        'admin-1',
        'Insufficient proof',
      );
      expect(result).toEqual(rejected);
    });

    it('should throw BadRequestException when entry is not PENDING', async () => {
      const rejectedEntry = { ...baseEntry, status: 'REJECTED' as const };
      mockServiceEntryRepo.findById.mockResolvedValue(rejectedEntry);

      await expect(
        service.reject('se-1', 'ch-1', 'admin-1', null),
      ).rejects.toThrow(BadRequestException);
      await expect(
        service.reject('se-1', 'ch-1', 'admin-1', null),
      ).rejects.toThrow('Only PENDING entries can be rejected');
    });

    it('refuses when an approval lands between the read and the write', async () => {
      // The read still sees PENDING; the conditional write finds the entry
      // already approved and changes nothing.
      mockServiceEntryRepo.findById.mockResolvedValue(baseEntry);
      mockServiceEntryRepo.rejectIfPending.mockResolvedValue(null);

      await expect(
        service.reject('se-1', 'ch-1', 'admin-1', null),
      ).rejects.toThrow('Only PENDING entries can be rejected');
      expect(mockNotificationService.notifyUser).not.toHaveBeenCalled();
    });
  });

  describe('delete', () => {
    const proofPath = 'chapters/ch-1/service/proof-1/proof.pdf';

    it('should allow member to delete own PENDING entry', async () => {
      mockServiceEntryRepo.findById.mockResolvedValue(baseEntry);
      mockServiceEntryRepo.deleteIfPending.mockResolvedValue(baseEntry);

      await service.delete('se-1', 'ch-1', 'user-1', false);

      expect(mockServiceEntryRepo.deleteIfPending).toHaveBeenCalledWith(
        'se-1',
        'ch-1',
      );
      expect(mockStorageProvider.deleteFile).not.toHaveBeenCalled();
    });

    it('should purge the proof object after deleting an entry with proof', async () => {
      const entry = { ...baseEntry, proof_path: proofPath };
      mockServiceEntryRepo.findById.mockResolvedValue(entry);
      mockServiceEntryRepo.deleteIfPending.mockResolvedValue(entry);

      await service.delete('se-1', 'ch-1', 'user-1', false);

      expect(mockServiceEntryRepo.countByProofPath).toHaveBeenCalledWith(
        'ch-1',
        proofPath,
      );
      expect(mockStorageProvider.deleteFile).toHaveBeenCalledWith(
        'service',
        proofPath,
      );
      // The row goes first, so a lost race never costs another entry its file.
      expect(
        mockServiceEntryRepo.deleteIfPending.mock.invocationCallOrder[0],
      ).toBeLessThan(
        mockStorageProvider.deleteFile.mock.invocationCallOrder[0],
      );
    });

    it('keeps a proof object another entry still points at', async () => {
      const entry = { ...baseEntry, proof_path: proofPath };
      mockServiceEntryRepo.findById.mockResolvedValue(entry);
      mockServiceEntryRepo.deleteIfPending.mockResolvedValue(entry);
      mockServiceEntryRepo.countByProofPath.mockResolvedValue(1);

      await service.delete('se-1', 'ch-1', 'user-1', false);

      expect(mockStorageProvider.deleteFile).not.toHaveBeenCalled();
    });

    it('still deletes the entry when storage refuses, and reports it', async () => {
      const entry = { ...baseEntry, proof_path: proofPath };
      mockServiceEntryRepo.findById.mockResolvedValue(entry);
      mockServiceEntryRepo.deleteIfPending.mockResolvedValue(entry);
      mockStorageProvider.deleteFile.mockRejectedValueOnce(
        new Error('storage down'),
      );
      const reported = jest.spyOn(caughtFailure, 'reportCaughtFailure');

      await expect(
        service.delete('se-1', 'ch-1', 'user-1', false),
      ).resolves.toBeUndefined();
      expect(reported).toHaveBeenCalledWith(
        expect.anything(),
        expect.objectContaining({ site: 'service-entry-proof-delete' }),
      );
      reported.mockRestore();
    });

    it('should not touch storage when deleting an entry with a legacy proof path', async () => {
      const entry = {
        ...baseEntry,
        proof_path: 'https://example.com/proof.pdf',
      };
      mockServiceEntryRepo.findById.mockResolvedValue(entry);
      mockServiceEntryRepo.deleteIfPending.mockResolvedValue(entry);

      await service.delete('se-1', 'ch-1', 'user-1', false);

      expect(mockStorageProvider.deleteFile).not.toHaveBeenCalled();
      expect(mockServiceEntryRepo.deleteIfPending).toHaveBeenCalledWith(
        'se-1',
        'ch-1',
      );
    });

    it('should allow admin to delete any PENDING entry', async () => {
      mockServiceEntryRepo.findById.mockResolvedValue(baseEntry);
      mockServiceEntryRepo.deleteIfPending.mockResolvedValue(baseEntry);

      await service.delete('se-1', 'ch-1', 'admin-1', true);

      expect(mockServiceEntryRepo.deleteIfPending).toHaveBeenCalledWith(
        'se-1',
        'ch-1',
      );
    });

    it('should throw ForbiddenException when member tries to delete another user entry', async () => {
      mockServiceEntryRepo.findById.mockResolvedValue(baseEntry);

      await expect(
        service.delete('se-1', 'ch-1', 'other-user', false),
      ).rejects.toThrow(ForbiddenException);
      await expect(
        service.delete('se-1', 'ch-1', 'other-user', false),
      ).rejects.toThrow('You can only delete your own service entries');
      expect(mockServiceEntryRepo.deleteIfPending).not.toHaveBeenCalled();
    });

    it('should throw BadRequestException when entry is not PENDING', async () => {
      const approvedEntry = { ...baseEntry, status: 'APPROVED' as const };
      mockServiceEntryRepo.findById.mockResolvedValue(approvedEntry);

      await expect(
        service.delete('se-1', 'ch-1', 'user-1', false),
      ).rejects.toThrow(BadRequestException);
      await expect(
        service.delete('se-1', 'ch-1', 'user-1', false),
      ).rejects.toThrow('Only PENDING entries can be deleted');
      expect(mockServiceEntryRepo.deleteIfPending).not.toHaveBeenCalled();
    });

    it('keeps the receipt when an approval lands between the read and the delete', async () => {
      mockServiceEntryRepo.findById.mockResolvedValue({
        ...baseEntry,
        proof_path: proofPath,
      });
      mockServiceEntryRepo.deleteIfPending.mockResolvedValue(null);

      await expect(
        service.delete('se-1', 'ch-1', 'user-1', false),
      ).rejects.toThrow('Only PENDING entries can be deleted');
      expect(mockStorageProvider.deleteFile).not.toHaveBeenCalled();
    });
  });

  describe('notifications', () => {
    it('should notify user when service hours are approved', async () => {
      const approved = {
        ...baseEntry,
        status: 'APPROVED' as const,
        reviewed_by: 'admin-1',
        points_awarded: true,
      };
      mockServiceEntryRepo.findById.mockResolvedValue(baseEntry);
      mockServiceEntryRepo.approveAtomic.mockResolvedValue(approved);

      await service.approve('se-1', 'ch-1', 'admin-1', null);

      expect(mockNotificationService.notifyUser).toHaveBeenCalledWith(
        'user-1',
        'ch-1',
        expect.objectContaining({
          title: 'Service Hours Approved',
          priority: 'NORMAL',
          category: 'service',
        }),
      );
    });

    it('should notify user when service hours are rejected', async () => {
      const rejected = {
        ...baseEntry,
        status: 'REJECTED' as const,
        reviewed_by: 'admin-1',
        review_comment: 'Insufficient proof',
      };
      mockServiceEntryRepo.findById.mockResolvedValue(baseEntry);
      mockServiceEntryRepo.rejectIfPending.mockResolvedValue(rejected);

      await service.reject('se-1', 'ch-1', 'admin-1', 'Insufficient proof');

      expect(mockNotificationService.notifyUser).toHaveBeenCalledWith(
        'user-1',
        'ch-1',
        expect.objectContaining({
          title: 'Service Hours Rejected',
          priority: 'NORMAL',
          category: 'service',
        }),
      );
    });

    // #578: the review comment used to be persisted but dropped from the
    // push body, unlike a task's rejection copy which already includes it.
    it('includes the admin review comment in the rejection notification body', async () => {
      const rejected = {
        ...baseEntry,
        status: 'REJECTED' as const,
        reviewed_by: 'admin-1',
        review_comment: 'Insufficient proof',
      };
      mockServiceEntryRepo.findById.mockResolvedValue(baseEntry);
      mockServiceEntryRepo.rejectIfPending.mockResolvedValue(rejected);

      await service.reject('se-1', 'ch-1', 'admin-1', 'Insufficient proof');

      expect(mockNotificationService.notifyUser).toHaveBeenCalledWith(
        'user-1',
        'ch-1',
        expect.objectContaining({
          body: `Your service entry "${baseEntry.description}" has been rejected: Insufficient proof`,
        }),
      );
    });

    it('falls back to the generic rejection body when no comment was given', async () => {
      const rejected = {
        ...baseEntry,
        status: 'REJECTED' as const,
        reviewed_by: 'admin-1',
        review_comment: null,
      };
      mockServiceEntryRepo.findById.mockResolvedValue(baseEntry);
      mockServiceEntryRepo.rejectIfPending.mockResolvedValue(rejected);

      await service.reject('se-1', 'ch-1', 'admin-1', null);

      expect(mockNotificationService.notifyUser).toHaveBeenCalledWith(
        'user-1',
        'ch-1',
        expect.objectContaining({
          body: `Your service entry "${baseEntry.description}" has been rejected`,
        }),
      );
    });
  });
});
