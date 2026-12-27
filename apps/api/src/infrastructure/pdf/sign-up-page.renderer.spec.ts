import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { Logger } from '@nestjs/common';
import {
  decodePDFRawStream,
  PDFArray,
  PDFDocument,
  PDFName,
  PDFRawStream,
} from 'pdf-lib';
import { drawQr } from '@repo/formatting/qr';
import { extractText, getDocumentProxy } from 'unpdf';
import type { SignUpPage } from '#domain/adapters/pdf.interface';
import { SignUpPageRenderer } from './sign-up-page.renderer';

const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
  'base64',
);

function page(over: Partial<SignUpPage> = {}): SignUpPage {
  return {
    chapterName: 'Beta Theta Omega',
    school: 'Westfield University',
    line: 'Scan to sign up for rush',
    url: 'https://app.example.com/f/94vqd4wd9a?src=quad-table',
    link: 'app.example.com/f/94vqd4wd9a',
    place: 'Quad table',
    accent: { primary: '#EFB63B', onPrimary: '#1B1820' },
    mark: { letters: 'ΒΘΩ', logo: null },
    ...over,
  };
}

const render = (over?: Partial<SignUpPage>) =>
  new SignUpPageRenderer().render(page(over));

/** Every word on the page, in the order it is drawn, a space between lines. */
async function words(bytes: Uint8Array): Promise<string> {
  const { text } = await extractText(await getDocumentProxy(bytes.slice()), {
    mergePages: true,
  });
  return text.replace(/\s+/g, ' ').trim();
}

/** How many pictures the file carries, their see-through layers left out. */
async function pictures(bytes: Uint8Array): Promise<number> {
  const pdf = await PDFDocument.load(bytes);
  return pdf.context
    .enumerateIndirectObjects()
    .filter(
      ([, object]) =>
        object instanceof PDFRawStream &&
        object.dict.get(PDFName.of('Subtype')) === PDFName.of('Image') &&
        object.dict.get(PDFName.of('ColorSpace')) !== PDFName.of('DeviceGray'),
    ).length;
}

/** What the page draws, as the file writes it: one operator to a line. */
async function drawn(bytes: Uint8Array): Promise<string> {
  const pdf = await PDFDocument.load(bytes);
  const contents = pdf.getPage(0).node.Contents();
  const streams = contents instanceof PDFArray ? contents.asArray() : [];
  return streams
    .map((each) => pdf.context.lookup(each) as PDFRawStream)
    .map((each) => Buffer.from(decodePDFRawStream(each).decode()))
    .join('\n');
}

/** A code's outline as a PDF writes it. */
function outline(url: string): string {
  let [x, y] = ['0', '0'];
  return [...drawQr(url, { mark: true }).path.matchAll(/([MHVZ])([\d ]*)/g)]
    .map(([, step, to]) => {
      if (step === 'Z') return 'h';
      if (step === 'M') [x, y] = to.split(' ');
      else if (step === 'H') x = to;
      else y = to;
      return `${x} ${y} ${step === 'M' ? 'm' : 'l'}`;
    })
    .join('\n');
}

describe('the page a chapter prints for its sign-up form', () => {
  it('is one letter sheet', async () => {
    const pdf = await PDFDocument.load(await render());
    expect(pdf.getPages().map((each) => each.getSize())).toEqual([
      { width: 612, height: 792 },
    ]);
  });

  it('says whose it is, what to do, the link to type and where it goes', async () => {
    expect(await words(await render())).toBe(
      'Beta Theta Omega Westfield University ΒΘΩ Scan to sign up for rush app.example.com/f/94vqd4wd9a Quad table',
    );
  });

  it('carries the code for its own link', async () => {
    const quad = page().url;
    const fair = quad.replace('quad-table', 'fair-booth');
    expect(await drawn(await render())).toContain(outline(quad));
    expect(await drawn(await render({ url: fair }))).toContain(outline(fair));
  });

  it('puts the photo in the code in place of the letters', async () => {
    const bytes = await render({
      mark: { letters: 'ΒΘΩ', logo: { bytes: PNG } },
    });
    expect(await pictures(bytes)).toBe(1);
    expect(await words(bytes)).not.toContain('ΒΘΩ');
  });

  it('falls back to the letters for a photo it cannot read', async () => {
    const warn = jest.spyOn(Logger.prototype, 'warn').mockImplementation();
    const webp = { bytes: new Uint8Array(Buffer.from('RIFF0000WEBPVP8 ')) };
    const bytes = await render({ mark: { letters: 'ΒΘΩ', logo: webp } });
    expect(await words(bytes)).toContain('ΒΘΩ');
    expect(warn).toHaveBeenCalled();
    warn.mockRestore();
  });

  it('keeps a long name and school whole', async () => {
    const over = {
      chapterName: 'Alpha Kappa Delta Phi Lambda Chapter of Upsilon Province',
      school: 'California State Polytechnic University, San Luis Obispo',
    };
    const text = await words(await render(over));
    expect(text).toContain(over.chapterName);
    expect(text).toContain(over.school);
  });

  it('sets letters its font has, and leaves out what it cannot draw', async () => {
    const text = await words(
      await render({ chapterName: 'ΣΑΕ Łódź 李 Chapter 🎉', school: '' }),
    );
    expect(text).toMatch(/^ΣΑΕ Łódź Chapter ΒΘΩ/);
  });

  it('draws a page for a name with nothing it can draw', async () => {
    const text = await words(
      await render({ chapterName: '李', school: '', place: null }),
    );
    expect(text).toBe(
      'ΒΘΩ Scan to sign up for rush app.example.com/f/94vqd4wd9a',
    );
  });

  it.each(['Figtree-Bold.ttf', 'Figtree-Letters.ttf'])(
    "sets it in the apps' own %s",
    (file) => {
      // The image the API runs in carries no @repo/theme, so it has a copy.
      const theme = join(
        __dirname,
        '../../../../../packages/theme/fonts',
        file,
      );
      expect(
        readFileSync(join(__dirname, 'fonts', file)).equals(
          readFileSync(theme),
        ),
      ).toBe(true);
    },
  );
});
