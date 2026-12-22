import type { AgentToolContext } from '../agent-tool';
import { HelpSearch } from './help-pages';
import { SearchHelpTool } from './search-help.tool';

const context: AgentToolContext = {
  chapterId: 'chapter-1',
  userId: 'user-1',
  now: new Date('2026-12-22T12:00:00.000Z'),
  timeZone: 'America/New_York',
  permissions: new Set(['ai:use']),
  enabledModules: null,
};

const tool = new SearchHelpTool();
const search = (query: string) => tool.run({ query }, context);

describe('search_help', () => {
  it('hands over a few whole pages, named as help and open to anyone in the chapter', async () => {
    const result = await search('chat');
    expect(result.chapterId).toBe('chapter-1');
    expect(result.sources.length).toBeGreaterThan(0);
    expect(result.sources.length).toBeLessThanOrEqual(4);
    for (const source of result.sources) {
      expect(source).toMatchObject({
        kind: 'help',
        date: null,
        target: null,
        chat: false,
        audience: { type: 'chapter' },
      });
      expect(source.id).toMatch(/^help:[a-z-/]+$/);
      expect(result.note).not.toContain(source.title);
    }
    expect(result.note).toContain('nothing about this chapter');
  });

  it('names every page when no page holds the words, so the model can look again', async () => {
    const miss = await search('zebra crossing');
    expect(miss.sources).toEqual([]);
    expect(miss.note).toMatch(/^No help page holds those words\./);
    expect(miss.note?.split('; ').length).toBeGreaterThan(30);
    expect((await search('')).note).toMatch(/^The help pages are: /);
  });

  it('ranks a page about the word above one that mentions it', () => {
    const page = (path: string, title: string, text: string) => ({
      path,
      title,
      description: '',
      text,
    });
    const found = new HelpSearch([
      page('a', 'Chat', 'You can also open a poll from here.'),
      page('b', 'Make a poll', 'Choose Poll. Write the options.'),
      page('c', 'Photos', 'Add a photo.'),
    ]).find('polls', 3);
    expect(found.map(({ path }) => path)).toEqual(['b', 'a']);
  });
});
