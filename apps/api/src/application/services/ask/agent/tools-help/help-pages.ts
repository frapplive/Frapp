import { readFileSync, readdirSync } from 'node:fs';
import { join, resolve } from 'node:path';

/**
 * The public help pages (`help/` at the repository's root, served at
 * www.frapp.live/help), as Ask reads them: the copy that shipped with this
 * server, so an answer describes the app the member is using and no request
 * leaves it.
 *
 * `scripts/ci/__tests__/help-site.test.mjs` loads this file as it is and
 * holds the search to the real pages, because a change to `help/` alone runs
 * that test and not the API's. So it imports nothing but Node.
 */
export interface HelpPage {
  /** Its path on the help site, without a leading slash: `members/tasks`. */
  path: string;
  title: string;
  description: string;
  /** Plain words: no markup, because a citation is matched word for word. */
  text: string;
}

/** Words too common in a question to say what it is about. */
const COMMON = new Set(
  'a about am an and any are as at be been but by can cant could did do does dont for frapp from get got had has have help how i if im in into is isnt it its just let make me my need no not of on or our please should so some someone something that the their them there they this to up us use using was way we what when where which who why will with wont work would you your'.split(
    ' ',
  ),
);

/** A word cut to its stem, enough that "excused" finds "excuse". */
function stem(word: string): string {
  let root = word;
  if (root.length > 3) root = root.replace(/([^s])s$/, '$1');
  if (root.length > 4) root = root.replace(/(?:ing|ed)$/, '');
  if (root.length > 3) root = root.replace(/e$/, '');
  return root.replace(/y$/, 'i');
}

function wordsOf(text: string): string[] {
  return (
    text
      .toLowerCase()
      .replace(/['’]/g, '')
      .match(/[\p{L}\p{N}]+/gu) ?? []
  )
    .filter((word) => !COMMON.has(word))
    .map(stem);
}

/** A page's Markdown as the words a reader sees. */
function plain(markdown: string): string {
  return markdown
    .replace(/!\[[^\]]*\]\([^)]*\)/g, '')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/<\/?[A-Z][^>]*>/g, '')
    .replace(/^#{1,6} +/gm, '')
    .replace(/\*\*|`/g, '')
    .replace(/^Related: .*$/gm, '')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function parsePage(path: string, file: string): HelpPage {
  const [, head = '', body = ''] =
    /^---\n([\s\S]*?)\n---\n([\s\S]*)$/.exec(file) ?? [];
  const field = (name: string) =>
    new RegExp(`^${name}: "(.*)"$`, 'm').exec(head)?.[1] ?? '';
  return {
    path,
    title: field('title'),
    description: field('description'),
    text: plain(body),
  };
}

/**
 * `src/` and `dist/` mirror each other, so the same climb reaches the folder
 * from either; `apps/api/Dockerfile` copies it into the image at the same
 * place.
 */
export function loadHelpPages(
  dir: string = resolve(__dirname, '../../../../../../../../help'),
): HelpPage[] {
  return readdirSync(dir, { recursive: true })
    .map(String)
    .filter((file) => file.endsWith('.mdx'))
    .sort()
    .map((file) =>
      parsePage(
        file.replaceAll('\\', '/').replace(/\.mdx$/, ''),
        readFileSync(join(dir, file), 'utf8'),
      ),
    );
}

/** What a word is worth where it is found: a title says what a page is about. */
const TITLE_WEIGHT = 4;
const DESCRIPTION_WEIGHT = 2;

/** BM25's usual settings: how soon repeats stop counting, and page length. */
const K1 = 1.2;
const B = 0.75;

/** A page scoring under this share of the best one is about something else. */
const KEEP_SHARE = 0.4;

/** The help pages, searched by their words (BM25). Best first. */
export class HelpSearch {
  readonly #pages: {
    page: HelpPage;
    counts: Map<string, number>;
    length: number;
  }[];
  readonly #meanLength: number;
  readonly pages: readonly HelpPage[];

  constructor(pages: readonly HelpPage[]) {
    this.pages = pages;
    this.#pages = pages.map((page) => {
      const counts = new Map<string, number>();
      const add = (text: string, weight: number) => {
        for (const word of wordsOf(text)) {
          counts.set(word, (counts.get(word) ?? 0) + weight);
        }
      };
      add(page.title, TITLE_WEIGHT);
      add(page.description, DESCRIPTION_WEIGHT);
      add(page.text, 1);
      const length = [...counts.values()].reduce((sum, n) => sum + n, 0);
      return { page, counts, length };
    });
    this.#meanLength =
      this.#pages.reduce((sum, { length }) => sum + length, 0) /
      Math.max(this.#pages.length, 1);
  }

  find(query: string, limit: number): HelpPage[] {
    const wanted = [...new Set(wordsOf(query))];
    const weights = wanted.map((word) => {
      const having = this.#pages.filter(({ counts }) =>
        counts.has(word),
      ).length;
      return Math.log(1 + (this.#pages.length - having + 0.5) / (having + 0.5));
    });
    const scored = this.#pages
      .map(({ page, counts, length }) => ({
        page,
        score: wanted.reduce((sum, word, index) => {
          const n = counts.get(word) ?? 0;
          const norm = K1 * (1 - B + (B * length) / this.#meanLength);
          return sum + (weights[index] * n * (K1 + 1)) / (n + norm);
        }, 0),
      }))
      .filter(({ score }) => score > 0)
      .sort((a, b) => b.score - a.score);
    const best = scored[0]?.score ?? 0;
    return scored
      .filter(({ score }) => score >= best * KEEP_SHARE)
      .slice(0, limit)
      .map(({ page }) => page);
  }
}
