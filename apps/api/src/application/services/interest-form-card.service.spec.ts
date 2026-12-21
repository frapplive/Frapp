import type { IRushCandidateRepository } from '#domain/repositories/rush-candidate.repository.interface';
import type { ChatService } from './chat.service';
import {
  InterestFormCardService,
  interestFormCardKey,
} from './interest-form-card.service';
import type { RushSettingsService } from './rush-settings.service';

const CHAPTER = 'chapter-1';

function setup() {
  const candidates = {
    findById: jest.fn().mockResolvedValue({
      id: 'cand-1',
      chapter_id: CHAPTER,
      display_name: 'Alex Smith',
      stage: 'new',
      created_at: '2026-12-21T12:00:00.000Z',
      pnm_id: 'pnm-1',
    }),
  };
  const chat = {
    sendMessage: jest
      .fn()
      .mockResolvedValue({ message: {}, deduplicated: false }),
  };
  const settings = {
    cardChannelCheck: jest.fn().mockResolvedValue({
      status: 'postable',
      channel: { id: 'chan-rush', name: 'rush' },
      readerIds: ['user-z', 'user-a', 'user-m'],
    }),
    claimCardChannelWarning: jest.fn().mockResolvedValue(true),
  };
  const service = new InterestFormCardService(
    candidates as unknown as IRushCandidateRepository,
    chat as unknown as ChatService,
    settings as unknown as RushSettingsService,
  );
  return { service, candidates, chat, settings };
}

describe('InterestFormCardService (#5985)', () => {
  it('posts the rush card, marked from the interest form, with the name and stage only', async () => {
    const { service, chat } = setup();
    await expect(service.post(CHAPTER, 'cand-1')).resolves.toEqual({
      status: 'posted',
    });
    expect(chat.sendMessage).toHaveBeenCalledWith({
      chapter_id: CHAPTER,
      channel_id: 'chan-rush',
      // The reader whose id sorts first, the same every time.
      sender_id: 'user-a',
      content: 'Alex Smith filled in the interest form',
      kind: 'rush',
      payload: {
        candidate_id: 'cand-1',
        display_name: 'Alex Smith',
        stage: 'new',
        bid_status: 'none',
        created_at: '2026-12-21T12:00:00.000Z',
        from_interest_form: true,
      },
      client_message_id: interestFormCardKey('cand-1'),
      system_originated: true,
    });
  });

  it('keys the card on the prospect, so a repeat submission posts no second card', () => {
    expect(interestFormCardKey('cand-1')).toBe('interest-form:cand-1');
  });

  it('posts nothing with no channel, and claims no warning', async () => {
    const { service, chat, settings } = setup();
    settings.cardChannelCheck.mockResolvedValue({ status: 'none' });
    await expect(service.post(CHAPTER, 'cand-1')).resolves.toEqual({
      status: 'none',
    });
    expect(chat.sendMessage).not.toHaveBeenCalled();
    expect(settings.claimCardChannelWarning).not.toHaveBeenCalled();
  });

  it("posts nothing to a channel that isn't private enough, and says whether this one warns", async () => {
    const { service, chat, settings } = setup();
    settings.cardChannelCheck.mockResolvedValue({
      status: 'not_private',
      channel: { id: 'chan-open', name: 'general' },
    });
    await expect(service.post(CHAPTER, 'cand-1')).resolves.toEqual({
      status: 'not_private',
      channelName: 'general',
      warn: true,
    });
    expect(settings.claimCardChannelWarning).toHaveBeenCalledWith(
      CHAPTER,
      'chan-open',
    );
    settings.claimCardChannelWarning.mockResolvedValue(false);
    await expect(service.post(CHAPTER, 'cand-1')).resolves.toMatchObject({
      warn: false,
    });
    expect(chat.sendMessage).not.toHaveBeenCalled();
  });

  it('posts nothing when the candidate is gone', async () => {
    const { service, chat, candidates } = setup();
    candidates.findById.mockResolvedValue(null);
    await expect(service.post(CHAPTER, 'cand-1')).resolves.toEqual({
      status: 'none',
    });
    expect(chat.sendMessage).not.toHaveBeenCalled();
  });
});
