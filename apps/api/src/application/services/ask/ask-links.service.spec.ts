import type { AskSource } from '@repo/validation';
import type { ChatLinkPreview } from '#domain/entities/chat.entity';
import {
  AskLinksService,
  citedTask,
  type AskLinkSource,
} from './ask-links.service';

const CHAPTER = 'chapter-a';
const DRIVE =
  'https://drive.google.com/file/d/1AbC_dEf-GhIjKlMnOp_Qr/view?usp=sharing';

const message = (id: string): AskSource => ({
  id: `message:${id}`,
  kind: 'chat',
  title: '#cabinet',
  detail: null,
  date: '2026-11-12T18:00:00.000Z',
  target: { type: 'message', channel_id: 'channel-1', message_id: id },
  author: 'Jordan Lee',
});

const tasksSource: AskSource = {
  id: 'tool:my_tasks',
  kind: 'tasks',
  title: 'Your tasks',
  detail: null,
  date: null,
  target: { type: 'page', page: 'tasks' },
};

const card = (over: Partial<ChatLinkPreview> = {}): ChatLinkPreview => ({
  url: DRIVE,
  title: 'Fall retreat waiver.pdf',
  site_name: 'Google Drive',
  description: null,
  has_image: true,
  ...over,
});

const said = (id: string, text: string): AskLinkSource => ({
  id: `message:${id}`,
  text: `Jordan Lee, member: ${text}`,
});

function build(cards: Record<string, ChatLinkPreview> = {}) {
  const findCards = jest.fn(async () => new Map(Object.entries(cards)));
  return { links: new AskLinksService({ findCards } as never), findCards };
}

describe('AskLinksService', () => {
  it('names a link from the card of the message that posted it', async () => {
    const { links, findCards } = build({ m1: card() });
    await expect(
      links.linksOf(
        CHAPTER,
        { text: `Fill it out here: ${DRIVE}`, sources: [message('m1')] },
        [said('m1', `fill this out ${DRIVE}`)],
      ),
    ).resolves.toEqual([
      {
        url: DRIVE,
        title: 'Fall retreat waiver.pdf',
        source: 0,
        has_image: true,
      },
    ]);
    expect(findCards).toHaveBeenCalledWith(CHAPTER, ['m1']);
  });

  it('never makes a link of an address only the model, or a source it did not cite, has', async () => {
    const { links, findCards } = build();
    await expect(
      links.linksOf(
        CHAPTER,
        {
          text: `Go to https://evil.test/a or ${DRIVE}`,
          sources: [message('m1')],
        },
        // m2 was read and holds the address, but nothing cites it.
        [said('m1', 'the form is due Friday'), said('m2', DRIVE)],
      ),
    ).resolves.toEqual([]);
    expect(findCards).not.toHaveBeenCalled();
  });

  it("does not put a message's card on its second link", async () => {
    const other = 'https://example.com/other';
    const { links } = build({ m1: card() });
    await expect(
      links.linksOf(
        CHAPTER,
        { text: `See ${other}`, sources: [message('m1')] },
        [said('m1', `${DRIVE} and ${other}`)],
      ),
    ).resolves.toEqual([
      { url: other, title: null, source: 0, has_image: false },
    ]);
  });

  it('points at the message with a card when several sources have the link', async () => {
    const { links } = build({ m2: card() });
    const [link] = await links.linksOf(
      CHAPTER,
      { text: DRIVE, sources: [message('m1'), message('m2')] },
      [said('m1', DRIVE), said('m2', DRIVE)],
    );
    expect(link).toMatchObject({ source: 1, has_image: true });
  });

  it('still sends the links when the previews can not be read', async () => {
    const links = new AskLinksService({
      findCards: jest.fn(async () => {
        throw new Error('down');
      }),
    } as never);
    await expect(
      links.linksOf(CHAPTER, { text: DRIVE, sources: [message('m1')] }, [
        said('m1', DRIVE),
      ]),
    ).resolves.toEqual([
      { url: DRIVE, title: null, source: 0, has_image: false },
    ]);
  });
});

describe('citedTask', () => {
  const tasks = [
    {
      id: 't1',
      title: 'Fill out the form',
      named: '"Fill out the form"',
      line: '"Fill out the form": due Friday, November 13, 2026. Not started.',
    },
    {
      id: 't2',
      title: 'Book the hall',
      named: '"Book the hall"',
      line: '"Book the hall": due Saturday, November 14, 2026. Not started.',
    },
  ];
  const given: AskLinkSource[] = [
    { id: 'tool:my_tasks', text: tasks.map((t) => t.line).join('\n'), tasks },
    said('m1', '"Book the hall" is next'),
  ];
  const cite = (...quotes: [number, string][]) => ({
    sources: [tasksSource, message('m1')],
    citations: quotes.map(([source, quote]) => ({ source, at: 0, quote })),
  });

  it('is the task a quote names, by its title or by its line', () => {
    expect(citedTask(cite([0, '"Fill out the form": due']), given)).toEqual({
      id: 't1',
      title: 'Fill out the form',
    });
    expect(
      citedTask(cite([0, 'due Saturday, November 14, 2026']), given),
    ).toEqual({ id: 't2', title: 'Book the hall' });
  });

  it('is nothing when the quote fits no one task, or the answer cites two', () => {
    expect(citedTask(cite([0, 'Not started']), given)).toBeNull();
    expect(
      citedTask(cite([0, tasks[0].named], [0, tasks[1].named]), given),
    ).toBeNull();
  });

  it('never takes a task from another kind of source', () => {
    expect(citedTask(cite([1, '"Book the hall" is next']), given)).toBeNull();
  });
});
