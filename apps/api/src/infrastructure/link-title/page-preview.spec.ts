import { sniffImageType } from '#domain/utils/image-type';
import { pagePreviewFromHtml } from './page-preview';

const PAGE = new URL('https://news.example.com/story');

describe('pagePreviewFromHtml (#4806)', () => {
  it('prefers Open Graph, then the Twitter card, then the page’s own tags', () => {
    expect(
      pagePreviewFromHtml(
        `<head><title>Plain</title>
          <meta name="twitter:title" content="Tweet title">
          <meta name="description" content="Plain description">
          <meta name="twitter:image" content="https://img.example.com/t.jpg">
        </head>`,
        PAGE,
      ),
    ).toEqual({
      title: 'Tweet title',
      site_name: null,
      description: 'Plain description',
      image_url: 'https://img.example.com/t.jpg',
    });
  });

  it('falls back to <title> and decodes entities', () => {
    expect(
      pagePreviewFromHtml('<title>Rock &amp; roll</title>', PAGE),
    ).toMatchObject({ title: 'Rock & roll', image_url: null });
  });

  it('draws no card for a page with no title, or a sign-in page', () => {
    expect(pagePreviewFromHtml('<head></head>', PAGE)).toBeNull();
    expect(pagePreviewFromHtml('<title>Sign in</title>', PAGE)).toBeNull();
  });

  it('drops an image that is not public https', () => {
    for (const image of [
      'javascript:alert(1)',
      'https://127.0.0.1/a.png',
      'https://localhost/a.png',
      'data:image/png;base64,AAAA',
    ]) {
      expect(
        pagePreviewFromHtml(
          `<title>T</title><meta property="og:image" content="${image}">`,
          PAGE,
        )?.image_url,
      ).toBeNull();
    }
  });

  it('upgrades an http image and resolves a relative one against the page', () => {
    expect(
      pagePreviewFromHtml(
        '<title>T</title><meta property="og:image" content="http://img.example.com/a.png">',
        PAGE,
      )?.image_url,
    ).toBe('https://img.example.com/a.png');
    expect(
      pagePreviewFromHtml(
        '<title>T</title><meta property="og:image" content="../a.png">',
        PAGE,
      )?.image_url,
    ).toBe('https://news.example.com/a.png');
  });

  it('cuts a long title and strips bidi controls', () => {
    const preview = pagePreviewFromHtml(
      `<title>‮${'x'.repeat(500)}</title>`,
      PAGE,
    );
    expect(Array.from(preview!.title)).toHaveLength(200);
    expect(preview!.title).not.toContain('‮');
  });
});

describe('sniffImageType', () => {
  it('reads the four drawable types from their bytes', () => {
    expect(sniffImageType(new Uint8Array([0xff, 0xd8, 0xff, 0xe0]))).toBe(
      'image/jpeg',
    );
    expect(sniffImageType(Buffer.from('GIF89a'))).toBe('image/gif');
    expect(sniffImageType(Buffer.from('RIFF\0\0\0\0WEBPVP8 '))).toBe(
      'image/webp',
    );
    expect(sniffImageType(Buffer.from('<svg/>'))).toBeNull();
  });
});
