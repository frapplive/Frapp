import { Test, TestingModule } from '@nestjs/testing';
import { RushService } from './rush.service';
import { RUSH_CANDIDATE_REPOSITORY } from '#domain/repositories/rush-candidate.repository.interface';
import type { IRushCandidateRepository } from '#domain/repositories/rush-candidate.repository.interface';
import { USER_REPOSITORY } from '#domain/repositories/user.repository.interface';
import type { IUserRepository } from '#domain/repositories/user.repository.interface';
import type { RushCandidate } from '#domain/entities/rush-candidate.entity';
import type { RushStage } from '#domain/entities/rush-pipeline.entity';
import { ChatSendService } from './chat-send.service';
import { RushMarkService } from './rush-mark.service';
import { RushPipelineService } from './rush-pipeline.service';
import { PG_UNIQUE_VIOLATION } from '#domain/constants/postgres-error-codes';
import {
  ConflictError,
  InvalidInputError,
  NotFoundError,
} from '#domain/errors/domain-error';

describe('RushService', () => {
  let service: RushService;
  let mockRushRepo: jest.Mocked<IRushCandidateRepository>;
  let mockUserRepo: jest.Mocked<Pick<IUserRepository, 'findByIds'>>;
  let mockChatService: jest.Mocked<Pick<ChatSendService, 'sendMessage'>>;
  let mockMarks: { giveBid: jest.Mock };
  let mockPipeline: jest.Mocked<
    Pick<RushPipelineService, 'stageForNewCandidate' | 'listStages'>
  >;

  const baseCandidate: RushCandidate = {
    id: 'cand-1',
    chapter_id: 'ch-1',
    display_name: 'Jane Doe',
    name_key: 'jane doe',
    user_id: null,
    stage: 'new',
    closed_reason: null,
    bid_status: 'none',
    bid_state: 'none',
    created_by: 'user-1',
    created_at: '2026-09-10T00:00:00.000Z',
  };

  beforeEach(async () => {
    mockRushRepo = {
      findById: jest.fn(),
      findByNameKey: jest.fn(),
      create: jest.fn(),
    };
    mockUserRepo = {
      findByIds: jest
        .fn()
        .mockResolvedValue([{ id: 'user-1', display_name: 'Alice Member' }]),
    };
    mockChatService = {
      sendMessage: jest.fn().mockResolvedValue({}),
    };

    mockMarks = { giveBid: jest.fn().mockResolvedValue(undefined) };
    mockPipeline = {
      stageForNewCandidate: jest.fn().mockResolvedValue('new'),
      listStages: jest
        .fn()
        .mockResolvedValue([
          { key: 'new', label: 'New' } as RushStage,
          { key: 'met', label: 'Met' } as RushStage,
        ]),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        RushService,
        { provide: RUSH_CANDIDATE_REPOSITORY, useValue: mockRushRepo },
        { provide: USER_REPOSITORY, useValue: mockUserRepo },
        { provide: ChatSendService, useValue: mockChatService },
        { provide: RushPipelineService, useValue: mockPipeline },
        { provide: RushMarkService, useValue: mockMarks },
      ],
    }).compile();

    service = module.get(RushService);
  });

  describe('create', () => {
    it("lands in the chapter's first visible New-category stage", async () => {
      mockPipeline.stageForNewCandidate.mockResolvedValue('s_lead');
      mockRushRepo.create.mockResolvedValue(baseCandidate);

      await service.create({
        chapter_id: 'ch-1',
        display_name: 'Jane Doe',
        created_by: 'user-1',
      });

      expect(mockPipeline.stageForNewCandidate).toHaveBeenCalledWith('ch-1');
      expect(mockRushRepo.create).toHaveBeenCalledWith(
        expect.objectContaining({ stage: 's_lead' }),
      );
    });

    it('trims the display name and persists stage new / bid none', async () => {
      mockRushRepo.create.mockResolvedValue(baseCandidate);

      const result = await service.create({
        chapter_id: 'ch-1',
        display_name: '  Jane Doe  ',
        created_by: 'user-1',
      });

      expect(mockRushRepo.create).toHaveBeenCalledWith({
        chapter_id: 'ch-1',
        display_name: 'Jane Doe',
        user_id: null,
        stage: 'new',
        closed_reason: null,
        bid_status: 'none',
        bid_state: 'none',
        created_by: 'user-1',
      });
      expect(result).toEqual(baseCandidate);
      expect('card_posted' in result).toBe(false);
    });

    it('rejects a blank name', async () => {
      await expect(
        service.create({
          chapter_id: 'ch-1',
          display_name: '   ',
          created_by: 'user-1',
        }),
      ).rejects.toBeInstanceOf(InvalidInputError);
      expect(mockRushRepo.create).not.toHaveBeenCalled();
    });

    it('maps a unique-name violation to ConflictError', async () => {
      mockRushRepo.create.mockRejectedValue({ code: PG_UNIQUE_VIOLATION });

      await expect(
        service.create({
          chapter_id: 'ch-1',
          display_name: 'Jane Doe',
          created_by: 'user-1',
        }),
      ).rejects.toBeInstanceOf(ConflictError);
    });

    describe('card_posted', () => {
      const chatInput = {
        chapter_id: 'ch-1',
        display_name: 'Jane Doe',
        created_by: 'user-1',
        channel_id: 'channel-1',
        client_message_id: 'cmid-1',
      };

      it('reports card_posted: true when the card posts', async () => {
        mockRushRepo.create.mockResolvedValue(baseCandidate);

        const result = await service.create(chatInput);

        expect(result).toEqual({ ...baseCandidate, card_posted: true });
        expect(mockChatService.sendMessage).toHaveBeenCalledWith(
          expect.objectContaining({
            kind: 'rush',
            system_originated: true,
            client_message_id: 'cmid-1',
            payload: expect.objectContaining({
              candidate_id: 'cand-1',
              display_name: 'Jane Doe',
              added_by_name: 'Alice Member',
            }),
          }),
        );
      });

      it('names an officer with no display name by id prefix on the card (#2765)', async () => {
        mockRushRepo.create.mockResolvedValue(baseCandidate);
        mockUserRepo.findByIds.mockResolvedValue([
          { id: 'user-1', display_name: '' },
        ] as never);

        await service.create(chatInput);

        expect(mockChatService.sendMessage).toHaveBeenCalledWith(
          expect.objectContaining({
            payload: expect.objectContaining({
              added_by_name: 'Member user-1',
            }),
          }),
        );
      });

      it('reports card_posted: false when the card post throws without rolling back', async () => {
        mockRushRepo.create.mockResolvedValue(baseCandidate);
        mockChatService.sendMessage.mockRejectedValue(new Error('chat down'));

        const result = await service.create(chatInput);

        expect(result).toEqual({ ...baseCandidate, card_posted: false });
        expect(mockRushRepo.create).toHaveBeenCalledTimes(1);
      });
    });
  });

  describe('bid', () => {
    it('marks the bid given, then answers the card view', async () => {
      mockRushRepo.findById.mockResolvedValue({
        ...baseCandidate,
        bid_status: 'extended',
        bid_state: 'extended',
      });

      const result = await service.bid('cand-1', 'ch-1', 'user-1');

      expect(mockMarks.giveBid).toHaveBeenCalledWith(
        'cand-1',
        'ch-1',
        'user-1',
      );
      expect(result.bid_status).toBe('extended');
      expect(result.bid_state).toBe('extended');
    });

    it('passes on a refusal', async () => {
      mockMarks.giveBid.mockRejectedValue(
        new ConflictError('They already joined.'),
      );
      await expect(
        service.bid('cand-1', 'ch-1', 'user-1'),
      ).rejects.toBeInstanceOf(ConflictError);
      expect(mockRushRepo.findById).not.toHaveBeenCalled();
    });
  });

  describe('findView', () => {
    // `viewer_has_voted` is false, never left out: phones up to 0.20 require
    // it, and true would draw "Voted".
    it('answers the candidate, with nothing of the one-tap vote', async () => {
      mockRushRepo.findById.mockResolvedValue(baseCandidate);

      await expect(service.findView('cand-1', 'ch-1')).resolves.toEqual({
        ...baseCandidate,
        viewer_has_voted: false,
      });
      expect(mockRushRepo.findById).toHaveBeenCalledWith('cand-1', 'ch-1');
    });

    it('404s when the candidate is missing', async () => {
      mockRushRepo.findById.mockResolvedValue(null);
      await expect(service.findView('missing', 'ch-1')).rejects.toBeInstanceOf(
        NotFoundError,
      );
    });
  });

  describe('findViewByName', () => {
    it('404s when the name is unknown', async () => {
      mockRushRepo.findByNameKey.mockResolvedValue([]);
      await expect(
        service.findViewByName('ch-1', 'Nobody'),
      ).rejects.toBeInstanceOf(NotFoundError);
    });

    it('reads the one prospect a name matches', async () => {
      mockRushRepo.findByNameKey.mockResolvedValue([baseCandidate]);
      await expect(
        service.findViewByName('ch-1', '  JANE doe '),
      ).resolves.toMatchObject({ id: baseCandidate.id });
      expect(mockRushRepo.findByNameKey).toHaveBeenCalledWith(
        'ch-1',
        'jane doe',
      );
    });

    it('409s, never picking one, when a name matches several; the matches are their own read', async () => {
      const second = {
        ...baseCandidate,
        id: 'cand-2',
        stage: 'met',
        created_at: '2026-11-20T00:00:00Z',
      };
      mockRushRepo.findByNameKey.mockResolvedValue([baseCandidate, second]);
      const refusal = await service
        .findViewByName('ch-1', baseCandidate.display_name)
        .catch((error: unknown) => error);
      expect(refusal).toBeInstanceOf(ConflictError);
      expect((refusal as ConflictError).getResponse()).toEqual({
        code: 'rush.several_match',
        message: 'Several prospects match',
      });

      await expect(
        service.findNameMatches('ch-1', ` ${baseCandidate.display_name} `),
      ).resolves.toEqual([
        {
          id: baseCandidate.id,
          display_name: baseCandidate.display_name,
          stage: baseCandidate.stage,
          stage_label: 'New',
          created_at: baseCandidate.created_at,
        },
        {
          id: 'cand-2',
          display_name: baseCandidate.display_name,
          stage: 'met',
          stage_label: 'Met',
          created_at: '2026-11-20T00:00:00Z',
        },
      ]);
    });

    it('rejects a blank name', async () => {
      await expect(
        service.findViewByName('ch-1', '   '),
      ).rejects.toBeInstanceOf(InvalidInputError);
      expect(mockRushRepo.findByNameKey).not.toHaveBeenCalled();
    });
  });
});
