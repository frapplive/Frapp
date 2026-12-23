import {
  ASK_STREAM_VERSION,
  type AskAttachedShown,
  type AskStreamEvent,
} from '@repo/validation';
import type { ActOutcome } from '../act/act-tool';
import {
  AskConversationService,
  type AskConversationEvent,
  type AskConversationInput,
} from './ask-conversation.service';
import type { AskInput } from './ask.service';
import type { AskHistoryRead } from './ask-history-reads';

type AskAnswerShape = Extract<AskStreamEvent, { type: 'done' }>['answer'];

const NOW = new Date('2026-11-12T18:00:00.000Z');
const v = ASK_STREAM_VERSION;

const START: AskStreamEvent = { v, type: 'start', ask_id: 'a' };
const SEARCHING: AskStreamEvent = { v, type: 'status', step: 'searching' };
const READING: AskStreamEvent = { v, type: 'status', step: 'reading' };
const WRITING: AskStreamEvent = { v, type: 'status', step: 'writing' };
const DONE: AskStreamEvent = {
  v,
  type: 'done',
  answer: {
    status: 'answered',
    reason: null,
    text: 'Dana Reyes is the treasurer.',
    citations: [],
    sources: [],
    left_out_messages: 0,
    unverified_citations: 0,
    truncated: false,
    saved: false,
  },
};

const PROPOSED = {
  status: 'proposed',
  action: 'create_task',
  suggestion: { id: 'suggestion-1' },
  notes: [],
} as unknown as ActOutcome;

/** The turn ended in a card, in place of an answer. */
const CARD = { type: 'act', outcome: PROPOSED } as AskConversationEvent;

const input = (
  over: Partial<AskConversationInput> = {},
): AskConversationInput => ({
  chapterId: 'chapter-a',
  userId: 'user-1',
  question: 'Make a task for Jordan to book the bus',
  enabledModules: { tasks: true },
  timeZone: 'America/New_York',
  actions: true,
  ...over,
});

function build(options: {
  events?: AskConversationEvent[];
  saved?: { id: string; title: string } | null;
  authors?: string[];
  reads?: AskHistoryRead[];
  attached?: AskAttachedShown[];
}) {
  const askService = {
    ask: jest.fn(async function* (given: AskInput) {
      await Promise.resolve();
      for (const event of options.events ?? [
        START,
        SEARCHING,
        READING,
        WRITING,
        DONE,
      ]) {
        // As `AskService` does before a turn's last event: what was read.
        if (event.type === 'done' || event.type === 'act')
          given.onSourcesRead?.({
            authorIds: options.authors ?? [],
            reads: options.reads ?? [],
            ...(options.attached ? { attached: options.attached } : {}),
          });
        yield event;
      }
    }),
  };
  const history = {
    save: jest.fn(async () =>
      options.saved === undefined
        ? { id: 'chat-1', title: 'Make a task for Jordan to book the bus' }
        : options.saved,
    ),
  };
  const service = new AskConversationService(
    askService as never,
    history as never,
  );
  const run = async (over: Partial<AskConversationInput> = {}) => {
    const events: AskConversationEvent[] = [];
    for await (const event of service.converse(input(over), NOW)) {
      events.push(event);
    }
    return events;
  };
  return { run, askService, history };
}

const shown = (events: AskConversationEvent[]) =>
  events.map((event) => (event.type === 'status' ? event.step : event.type));

const askedWith = (askService: { ask: jest.Mock }, call = 0) =>
  (askService.ask.mock.calls as unknown as [AskInput][])[call][0];

describe('AskConversationService', () => {
  it('passes a client that only knows answers the turn with no cards offered', async () => {
    const { run, askService } = build({});
    const events = await run({ actions: false });
    expect(shown(events)).toEqual([
      'start',
      'searching',
      'reading',
      'writing',
      'done',
    ]);
    expect(askService.ask).toHaveBeenCalledTimes(1);
    expect(askedWith(askService).cards).toBeUndefined();
  });

  describe('a client that draws cards (#4899)', () => {
    it('runs one turn through the loop, which is offered the cards', async () => {
      const { run, askService } = build({});
      const events = await run();
      expect(askService.ask).toHaveBeenCalledTimes(1);
      // A build from before cards on an answer draws one, in place of it.
      expect(askedWith(askService).cards).toBe('one');
      expect(events).toEqual([START, SEARCHING, READING, WRITING, DONE]);
    });

    it('lets a client that draws cards on an answer have several', async () => {
      const { run, askService } = build({});
      await run({ answerCards: true });
      expect(askedWith(askService).cards).toBe('many');
    });

    it('passes on that the client draws ten cards and the event shapes (#6099)', async () => {
      const { run, askService } = build({});
      await run({ answerCards: true, cardShapes: true });
      await run({ answerCards: false, cardShapes: true });
      expect(askedWith(askService, 0).cardShapes).toBe(true);
      // Only with cards on the answer.
      expect(askedWith(askService, 1).cardShapes).toBe(false);
    });

    it('offers no card to a client that draws none, whatever else it sent', async () => {
      const { run, askService } = build({});
      await run({ actions: false, answerCards: true });
      expect(askedWith(askService).cards).toBeUndefined();
    });

    it('passes on the card the loop ended in', async () => {
      const { run } = build({ events: [START, SEARCHING, CARD] });
      expect(await run()).toEqual([START, SEARCHING, CARD]);
    });
  });

  describe('saving to History (#7363)', () => {
    it('saves nothing for a request that did not ask to', async () => {
      const { run, history } = build({});
      const events = await run();
      expect(history.save).not.toHaveBeenCalled();
      expect(shown(events)).not.toContain('conversation');
    });

    it('saves an answer with whose messages it read and every source it read, and names the chat just before done', async () => {
      const reads: AskHistoryRead[] = [
        { type: 'message', channel_id: 'ch-1', message_id: 'm-1' },
        { type: 'document', document_id: 'doc-1' },
        { type: 'tool', name: 'event_attendance' },
      ];
      const { run, history } = build({
        authors: ['author-1', 'author-2'],
        reads,
      });
      const events = await run({ save: { conversationId: null } });
      expect(shown(events).slice(-2)).toEqual(['conversation', 'done']);
      expect(events.at(-2)).toEqual({
        v,
        type: 'conversation',
        id: 'chat-1',
        title: 'Make a task for Jordan to book the bus',
      });
      expect(history.save).toHaveBeenCalledWith({
        owner: { userId: 'user-1', chapterId: 'chapter-a' },
        conversationId: null,
        leansOn: false,
        question: 'Make a task for Jordan to book the bus',
        outcome: { answer: (DONE as { answer: unknown }).answer },
        chatAuthorIds: ['author-1', 'author-2'],
        reads,
        now: NOW,
      });
    });

    it('saves a card by its suggestion, in the chat the client named', async () => {
      const { run, history } = build({ events: [START, SEARCHING, CARD] });
      const events = await run({ save: { conversationId: 'chat-9' } });
      expect(shown(events)).toEqual([
        'start',
        'searching',
        'conversation',
        'act',
      ]);
      expect(history.save).toHaveBeenCalledWith(
        expect.objectContaining({
          conversationId: 'chat-9',
          outcome: {
            card: { status: 'proposed', suggestion_id: 'suggestion-1' },
          },
          chatAuthorIds: [],
          reads: [],
        }),
      );
    });

    it('saves a card with its chips, and names no author for a consent sweep to take it out by (#8548)', async () => {
      const attached: AskAttachedShown[] = [
        { kind: 'channel', id: 'ch-1', name: 'general' },
      ];
      const { run, history } = build({
        events: [START, SEARCHING, CARD],
        authors: ['author-1'],
        attached,
      });
      await run({ save: { conversationId: null } });
      expect(history.save).toHaveBeenCalledWith(
        expect.objectContaining({ attached, chatAuthorIds: [] }),
      );
    });

    it('still ends the turn when the save does not happen', async () => {
      const { run } = build({ saved: null });
      const events = await run({ save: { conversationId: null } });
      expect(shown(events).at(-1)).toBe('done');
      expect(shown(events)).not.toContain('conversation');
    });

    it('does not save an answer that could not be given', async () => {
      const unavailable: AskStreamEvent = {
        v,
        type: 'done',
        answer: {
          ...(DONE as { answer: AskAnswerShape }).answer,
          status: 'unavailable',
          reason: 'not_available',
          text: '',
        },
      };
      const { run, history } = build({
        events: [START, SEARCHING, unavailable],
      });
      await run({ save: { conversationId: null } });
      expect(history.save).not.toHaveBeenCalled();
    });
  });
});
