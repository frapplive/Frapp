import { SYSTEM_SENDER_ID } from '#domain/constants/chat';
import type { IChatMessageRepository } from '#domain/repositories/chat.repository.interface';
import type { IRushCandidateRepository } from '#domain/repositories/rush-candidate.repository.interface';
import {
  InterestFormCardService,
  interestFormCardContent,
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
      phone: '555-0100',
    }),
  };
  const messages = {
    insertIdempotent: jest.fn().mockResolvedValue('inserted'),
  };
  const settings = {
    cardChannelCheck: jest.fn().mockResolvedValue({
      status: 'postable',
      channel: { id: 'chan-rush', name: 'rush' },
      readerIds: ['user-z', 'user-a'],
    }),
    claimCardChannelWarning: jest.fn().mockResolvedValue(true),
    releaseCardChannelWarning: jest.fn().mockResolvedValue(undefined),
  };
  const service = new InterestFormCardService(
    candidates as unknown as IRushCandidateRepository,
    messages as unknown as IChatMessageRepository,
    settings as unknown as RushSettingsService,
  );
  return { service, candidates, messages, settings };
}

describe('InterestFormCardService (#5985)', () => {
  it('posts the rush card as the system, marked from the interest form, with the name and stage only', async () => {
    const { service, messages } = setup();
    await expect(service.post(CHAPTER, 'cand-1')).resolves.toEqual({
      status: 'posted',
    });
    expect(messages.insertIdempotent).toHaveBeenCalledWith({
      channel_id: 'chan-rush',
      // Frapp's, not a member's: no member's face on it, no post list or
      // mute to refuse it, and no member's authority behind its text.
      sender_id: SYSTEM_SENDER_ID,
      type: 'TEXT',
      kind: 'rush',
      content: 'Alex Smith filled in the interest form',
      payload: {
        candidate_id: 'cand-1',
        display_name: 'Alex Smith',
        stage: 'new',
        bid_status: 'none',
        created_at: '2026-12-21T12:00:00.000Z',
        from_interest_form: true,
      },
      client_message_id: interestFormCardKey('cand-1'),
    });
    expect(
      JSON.stringify(messages.insertIdempotent.mock.calls[0][0]),
    ).not.toContain('555-0100');
  });

  it('never lets the PNM-typed name form a mention', async () => {
    const { service, messages, candidates } = setup();
    candidates.findById.mockResolvedValue({
      id: 'cand-1',
      display_name: '@everyone @Sam',
      stage: 'new',
      created_at: '2026-12-21T12:00:00.000Z',
    });
    await service.post(CHAPTER, 'cand-1');
    const { content } = messages.insertIdempotent.mock.calls[0][0];
    expect(content).not.toContain('@');
    expect(content).toBe(
      '\uFF20everyone \uFF20Sam filled in the interest form',
    );
    expect(interestFormCardContent('a@b')).toBe(
      'a\uFF20b filled in the interest form',
    );
  });

  it('keys the card on the prospect, so a repeat submission posts no second card', () => {
    expect(interestFormCardKey('cand-1')).toBe('interest-form:cand-1');
  });

  it('posts nothing with no channel', async () => {
    const { service, messages, settings } = setup();
    settings.cardChannelCheck.mockResolvedValue({ status: 'none' });
    await expect(service.post(CHAPTER, 'cand-1')).resolves.toEqual({
      status: 'none',
    });
    expect(messages.insertIdempotent).not.toHaveBeenCalled();
  });

  it("posts nothing to a channel that isn't private enough, and claims nothing itself", async () => {
    const { service, messages, settings } = setup();
    settings.cardChannelCheck.mockResolvedValue({
      status: 'not_private',
      channel: { id: 'chan-open', name: 'general' },
    });
    await expect(service.post(CHAPTER, 'cand-1')).resolves.toEqual({
      status: 'not_private',
      channelId: 'chan-open',
      channelName: 'general',
    });
    expect(messages.insertIdempotent).not.toHaveBeenCalled();
    expect(settings.claimCardChannelWarning).not.toHaveBeenCalled();
  });

  it('posts nothing when the candidate is gone', async () => {
    const { service, messages, candidates } = setup();
    candidates.findById.mockResolvedValue(null);
    await expect(service.post(CHAPTER, 'cand-1')).resolves.toEqual({
      status: 'none',
    });
    expect(messages.insertIdempotent).not.toHaveBeenCalled();
  });
});
