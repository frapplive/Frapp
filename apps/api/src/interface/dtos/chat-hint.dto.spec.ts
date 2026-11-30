import type { AiSuggestion } from '#domain/entities/ai-suggestion.entity';
import { ChatHintResponseDto } from './chat-hint.dto';

/** A waiting new-event card, as the hint service returns one. */
function card(id: string, recurrence: string | null): AiSuggestion {
  return {
    id,
    kind: 'new_event',
    status: 'pending',
    source_type: 'request',
    source_id: 'user-1',
    batch_id: null,
    payload: {
      name: 'Cabinet Meeting',
      start_time: '2026-12-02T02:00:00.000Z',
      end_time: '2026-12-02T03:00:00.000Z',
      recurrence_rule: recurrence,
    },
    quote: null,
    edited: false,
    result_id: null,
    created_at: '2026-11-30T20:00:00.000Z',
    expires_at: '2026-12-01T20:00:00.000Z',
  } as unknown as AiSuggestion;
}

/** What the clients read: the weekly card has to reach the wire (#6300). */
describe('ChatHintResponseDto', () => {
  it('carries the weekly card beside the first', () => {
    const dto = ChatHintResponseDto.from({
      status: 'proposed',
      suggestion: card('s1', null),
      weekly: card('s2', 'RRULE:FREQ=WEEKLY'),
    });

    expect(dto.status).toBe('proposed');
    expect(dto.suggestion?.id).toBe('s1');
    expect(dto.weekly_suggestion?.id).toBe('s2');
    expect(dto.event).toBeNull();
  });

  it('sends no weekly card when there is none', () => {
    const dto = ChatHintResponseDto.from({
      status: 'proposed',
      suggestion: card('s1', null),
      weekly: null,
    });

    expect(dto.weekly_suggestion).toBeNull();
  });

  it('an event on the calendar, or nothing, carries no card', () => {
    const event = {
      id: 'e1',
      name: 'Cabinet Meeting',
      start_time: '2026-12-02T00:00:00.000Z',
      end_time: '2026-12-02T01:00:00.000Z',
    };

    expect(ChatHintResponseDto.from({ status: 'on_calendar', event })).toEqual({
      status: 'on_calendar',
      suggestion: null,
      weekly_suggestion: null,
      event,
    });
    expect(ChatHintResponseDto.from({ status: 'none' })).toEqual({
      status: 'none',
      suggestion: null,
      weekly_suggestion: null,
      event: null,
    });
  });
});
