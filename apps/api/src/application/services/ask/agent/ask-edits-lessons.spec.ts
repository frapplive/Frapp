import type { AiSuggestionChange } from '#domain/entities/ai-suggestion.entity';
import type { AiSuggestionChangeWords } from '../../ai-suggestion-change-log.service';
import {
  AGENDA_ITEMS_CHANGE_FIELDS,
  EVENT_CHANGE_CHANGE_FIELDS,
} from '../../ai-suggestion-event-edit-kinds';
import { NEW_EVENT_CHANGE_FIELDS } from '../../ai-suggestion-new-event-kind';
import { POINTS_CHANGE_FIELDS } from '../../ai-suggestion-points-kind';
import { TASK_CHANGE_FIELDS } from '../../ai-suggestion-task-kind';
import { askAgentSystem } from './ask-agent-prompt';
import {
  ASK_EDITS_SOURCE_ID,
  ASK_EDITS_SOURCE_TITLE,
  FIELD_LABEL,
  askEditsKindsFor,
  askEditsSource,
} from './ask-edits-lessons';

const CHAPTER = '11111111-1111-4111-8111-111111111111';
const ASKER = '22222222-2222-4222-8222-222222222222';
const OTHER = '33333333-3333-4333-8333-333333333333';
const ROLE = '44444444-4444-4444-8444-444444444444';

let next = 0;
function row(over: Partial<AiSuggestionChange>): AiSuggestionChange {
  next += 1;
  return {
    suggestion_id: `00000000-0000-4000-8000-${String(next).padStart(12, '0')}`,
    chapter_id: CHAPTER,
    member_id: null,
    decided_by: OTHER,
    requested_for: OTHER,
    ask_id: null,
    kind: 'new_event',
    source_type: 'request',
    decision: 'accepted',
    via: 'form',
    fields: {},
    words_sealed: null,
    reason: null,
    decided_at: '2026-11-30T12:00:00Z',
    expires_at: '2027-02-28T12:00:00Z',
    ...over,
  };
}

describe('askEditsSource (Paul, 2026-12-01: learn per chapter, live)', () => {
  it('gives nothing when the chapter has no Ask cards in the record', () => {
    expect(askEditsSource([], new Map())).toBeNull();
    expect(askEditsSource([row({ kind: 'event' })], new Map())).toBeNull();
  });

  it("counts how the chapter's cards ended and what was changed, with no ids or words", () => {
    const narrowed = {
      optional_role_ids: { verdict: 'added', proposed: null, saved: [ROLE] },
      others_invited: { verdict: 'changed', proposed: true, saved: false },
      start_time: { verdict: 'changed', delta_minutes: 30 },
      name: { verdict: 'kept' },
    };
    const source = askEditsSource(
      [
        row({ fields: narrowed }),
        row({ fields: narrowed }),
        row({ fields: { name: { verdict: 'kept' } } }),
        row({ decision: 'dismissed', via: null, reason: 'wrong_details' }),
        row({ decision: 'expired', via: null, decided_by: null }),
        row({
          kind: 'task',
          via: 'card',
          fields: {
            assignee_ids: { verdict: 'changed', guessed: true },
            title: { verdict: 'kept' },
          },
        }),
      ],
      new Map(),
    );
    expect(source).not.toBeNull();
    expect(source!.id).toBe(ASK_EDITS_SOURCE_ID);
    expect(source!.title).toBe(ASK_EDITS_SOURCE_TITLE);
    expect(source!.text).toContain(
      '- Event cards: 3 confirmed, 1 dismissed, 1 left to expire. Members changed the start time on 2 of 3, by 30 minutes on average; who is invited on 2 of 3 (narrowed it on 2). Dismissed as wrong details (1).',
    );
    expect(source!.text).toContain(
      '- Task cards: 1 confirmed. Members changed who it is for on 1 of 1 (replaced the guessed person on 1).',
    );
    // Codes only for the chapter: no ids reach the model.
    expect(source!.text).not.toContain(ROLE);
    expect(source!.text).not.toContain('asked');
  });

  it("names every field a card kind's change log compares", () => {
    const fields = [
      ...Object.keys(NEW_EVENT_CHANGE_FIELDS),
      ...Object.keys(TASK_CHANGE_FIELDS),
      ...Object.keys(POINTS_CHANGE_FIELDS),
      ...Object.keys(AGENDA_ITEMS_CHANGE_FIELDS),
      ...Object.keys(EVENT_CHANGE_CHANGE_FIELDS),
    ];
    expect(fields.filter((name) => !FIELD_LABEL[name])).toEqual([]);
  });

  it('shows only the kinds of card the member may be offered', () => {
    expect([...askEditsKindsFor(['create_task', 'read_tasks'])]).toEqual([
      'task',
    ]);
    expect(askEditsKindsFor(['read_tasks']).size).toBe(0);
  });

  it('keeps no words for a card linked to a task the chapter already had', () => {
    const linked = row({
      kind: 'task',
      decided_by: ASKER,
      requested_for: ASKER,
      fields: { title: { verdict: 'changed' } },
    });
    const source = askEditsSource(
      [linked],
      new Map<string, AiSuggestionChangeWords>([
        [
          linked.suggestion_id,
          {
            request: 'dues reminder',
            proposed: { title: 'Remind' },
            saved: {},
          },
        ],
      ]),
    );
    expect(source!.text).toContain(
      '- You asked "dues reminder". You said the chapter already had this as a task.',
    );
  });

  it('says which way the invite moved, from list sizes when everyone else stayed as it was', () => {
    const source = askEditsSource(
      [
        row({
          fields: {
            excluded_role_ids: {
              verdict: 'added',
              proposed: null,
              saved: [ROLE],
            },
          },
        }),
        row({
          fields: {
            optional_role_ids: {
              verdict: 'changed',
              proposed: [ROLE],
              saved: [ROLE, OTHER],
            },
          },
        }),
        row({
          fields: {
            required_role_ids: {
              verdict: 'changed',
              proposed: [ROLE],
              saved: [OTHER],
            },
          },
        }),
      ],
      new Map(),
    );
    expect(source!.text).toContain(
      'Members changed who is invited on 3 of 3 (narrowed it on 1, widened it on 1).',
    );
  });

  it("gives the asker's own changes in their words, and only the rows it is handed opened", () => {
    const mine = row({
      kind: 'task',
      via: 'card',
      decided_by: ASKER,
      requested_for: ASKER,
      fields: {
        title: { verdict: 'changed' },
        due_date: { verdict: 'changed', delta_minutes: 2 * 24 * 60 },
      },
    });
    const dismissed = row({
      kind: 'task',
      decision: 'dismissed',
      via: null,
      reason: 'not_a_task',
      decided_by: ASKER,
      requested_for: ASKER,
    });
    const someoneElses = row({ kind: 'task', via: 'card' });
    const source = askEditsSource(
      [mine, dismissed, someoneElses],
      new Map<string, AiSuggestionChangeWords>([
        [
          mine.suggestion_id,
          {
            request: 'make a task for the\nhouse corp reimbursements',
            proposed: { title: 'Send items to Mark', description: null },
            saved: {
              title: 'Send reimbursements to the house corp treasurer',
              description: null,
            },
          },
        ],
        [
          dismissed.suggestion_id,
          {
            request: 'tasks from the cabinet minutes',
            proposed: { title: 'Discussed the budget' },
            saved: {},
          },
        ],
      ]),
    );
    expect(source!.text).toContain(
      'Cards prepared for the member asking now, and what they changed, newest first:',
    );
    expect(source!.text).toContain(
      '- You asked "make a task for the house corp reimbursements". You changed the title from "Send items to Mark" to "Send reimbursements to the house corp treasurer". You also changed the due day.',
    );
    expect(source!.text).toContain(
      '- You asked "tasks from the cabinet minutes". You dismissed the task card "Discussed the budget" as not wanted.',
    );
  });
});

describe('askAgentSystem and the edits block', () => {
  const DAYS = { yesterday: 'Sunday', today: 'Monday', tomorrow: 'Tuesday' };

  it('reads the block only when cards are offered and the block is there', () => {
    const line = `A block titled "${ASK_EDITS_SOURCE_TITLE}"`;
    expect(
      askAgentSystem(DAYS, {
        asker: true,
        from: false,
        cards: true,
        edits: true,
      }),
    ).toContain(line);
    expect(
      askAgentSystem(DAYS, { asker: true, from: false, cards: true }),
    ).not.toContain(line);
    expect(
      askAgentSystem(DAYS, { asker: true, from: false, edits: true }),
    ).not.toContain(line);
  });
});
