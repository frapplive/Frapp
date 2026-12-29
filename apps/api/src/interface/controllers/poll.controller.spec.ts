import { TestingModule } from '@nestjs/testing';
import { createUnguardedTestingModule } from '#test/helpers/guard-stubs.factory';
import { PollController } from './poll.controller';
import { PollService } from '../../application/services/poll.service';
import { RbacService } from '../../application/services/rbac.service';
import { VoteDto } from '../dtos/poll.dto';
import { PERMISSIONS_KEY } from '../decorators/permissions.decorator';
import { SystemPermissions } from '#domain/constants/permissions';

describe('PollController', () => {
  let controller: PollController;
  let pollService: jest.Mocked<PollService>;
  let rbacService: { memberHasAnyPermission: jest.Mock };

  beforeEach(async () => {
    pollService = {
      vote: jest.fn(),
      close: jest.fn(),
      getPoll: jest.fn(),
    } as any;
    rbacService = {
      memberHasAnyPermission: jest.fn().mockResolvedValue(false),
    };

    const module: TestingModule = await createUnguardedTestingModule({
      controllers: [PollController],
      providers: [
        { provide: PollService, useValue: pollService },
        { provide: RbacService, useValue: rbacService },
      ],
    }).compile();

    controller = module.get<PollController>(PollController);
  });

  it('should be defined', () => {
    expect(controller).toBeDefined();
  });

  describe('vote', () => {
    it('should cast a vote with an array of option indexes', async () => {
      const messageId = 'msg-123';
      const chapterId = 'chapter-123';
      const userId = 'user-123';
      const dto: VoteDto = { option_indexes: [0, 2] };

      pollService.vote.mockResolvedValue(undefined);

      const result = await controller.vote(messageId, chapterId, userId, dto);

      expect(pollService.vote).toHaveBeenCalledWith(
        messageId,
        userId,
        chapterId,
        [0, 2],
      );
      expect(result).toEqual({ success: true });
    });
  });

  describe('close', () => {
    it('should close a poll', async () => {
      const messageId = 'msg-123';
      const chapterId = 'chapter-123';
      const userId = 'user-123';
      const expectedMessage = { id: messageId } as any;

      pollService.close.mockResolvedValue(expectedMessage);

      const result = await controller.close(messageId, chapterId, userId, {
        polls: true,
      });

      expect(pollService.close).toHaveBeenCalledWith(
        messageId,
        userId,
        chapterId,
        { polls: true },
        expect.any(Function),
      );
      expect(result).toEqual(expectedMessage);
      // Lazy: nothing is looked up unless the service asks.
      expect(rbacService.memberHasAnyPermission).not.toHaveBeenCalled();
    });

    it('tells the service whether the caller holds channels:manage (#4046)', async () => {
      rbacService.memberHasAnyPermission.mockResolvedValue(true);
      pollService.close.mockResolvedValue({ id: 'msg-123' } as any);

      await controller.close('msg-123', 'chapter-123', 'user-123', null);
      const canModerate = pollService.close.mock.calls.at(0)?.[4];

      await expect(canModerate?.()).resolves.toBe(true);
      expect(rbacService.memberHasAnyPermission).toHaveBeenCalledWith(
        'chapter-123',
        'user-123',
        [SystemPermissions.CHANNELS_MANAGE],
      );
    });

    it('requires only MEMBERS_VIEW, as voting does: the creator needs no polls:create (#4046)', () => {
      const handlerPermissions = Reflect.getMetadata(
        PERMISSIONS_KEY,
        controller.close,
      );
      expect(handlerPermissions).toEqual([SystemPermissions.MEMBERS_VIEW]);
    });
  });

  describe('getPoll', () => {
    it('should get a poll with results', async () => {
      const messageId = 'msg-123';
      const chapterId = 'chapter-123';
      const userId = 'user-123';
      const expectedPoll = { id: messageId, results: [] } as any;

      pollService.getPoll.mockResolvedValue(expectedPoll);

      const result = await controller.getPoll(messageId, chapterId, userId);

      expect(pollService.getPoll).toHaveBeenCalledWith(
        messageId,
        chapterId,
        userId,
      );
      expect(result).toEqual(expectedPoll);
    });
  });
});
