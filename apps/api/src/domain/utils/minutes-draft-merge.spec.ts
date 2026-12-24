import {
  EMPTY_MEETING_CONTENT,
  MEETING_LIST_MAX_ITEMS,
  MEETING_TEXT_MAX_LENGTH,
  type MeetingContent,
  type MeetingDecision,
} from '@repo/validation';
import { draftUnder } from './minutes-draft-merge';

const minutes = (over: Partial<MeetingContent> = {}): MeetingContent => ({
  ...EMPTY_MEETING_CONTENT,
  ...over,
});
const decision = (text: string): MeetingDecision => ({ text, vote: null });

describe('a draft put into minutes', () => {
  it('fills empty minutes with the draft as it was written', () => {
    const draft = {
      tldr: 'The formal is booked.',
      discussion_log: 'Formal\n- Booked.',
      decisions: [decision('Book the formal.')],
    };
    expect(draftUnder(minutes(), draft)).toEqual(draft);
  });

  it('keeps every word someone wrote, with the draft under it', () => {
    const merged = draftUnder(
      minutes({
        tldr: 'Mine.',
        discussion_log: 'What I typed.\n',
        officer_reports: 'Untouched.',
      }),
      { tldr: 'Drafted.', summary: 'A summary.', discussion_log: 'Drafted.' },
    );
    expect(merged).toEqual({
      tldr: 'Mine.',
      summary: 'A summary.',
      discussion_log: 'What I typed.\n\nDrafted.',
    });
  });

  it('adds only the items a list doesn’t have yet, after its own', () => {
    const mine = { ...decision('Formal budget'), headline: 'Budget' };
    const merged = draftUnder(minutes({ decisions: [mine] }), {
      decisions: [decision('formal  budget.'), decision('New tables.')],
    });
    expect(merged.decisions).toEqual([mine, decision('New tables.')]);
  });

  it('writes the same draft once', () => {
    const draft = { summary: 'A summary.', decisions: [decision('One.')] };
    const once = minutes(draftUnder(minutes({ summary: 'Mine.' }), draft));
    expect(draftUnder(once, draft)).toEqual({
      summary: once.summary,
      decisions: once.decisions,
    });
  });

  it('never goes past what a section holds, and cuts at the end of a line', () => {
    const mine = 'a'.repeat(MEETING_TEXT_MAX_LENGTH - 20);
    const merged = draftUnder(
      minutes({
        discussion_log: mine,
        summary: 'b'.repeat(MEETING_TEXT_MAX_LENGTH),
        decisions: Array.from({ length: MEETING_LIST_MAX_ITEMS }, (_, i) =>
          decision(`Mine ${i}`),
        ),
      }),
      {
        discussion_log: 'First line.\nA second one, too long.',
        summary: 'Drafted.',
        decisions: [decision('Drafted.')],
      },
    );
    expect(merged.discussion_log).toBe(`${mine}\n\nFirst line.`);
    expect(merged.summary).toHaveLength(MEETING_TEXT_MAX_LENGTH);
    expect(merged.decisions).toHaveLength(MEETING_LIST_MAX_ITEMS);
    expect(merged.decisions?.at(-1)?.text).toBe('Mine 99');
  });
});
