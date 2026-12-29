import { HOUSE_SEED } from '@repo/chapter-theme';
import { orgDefaultAccent } from '@repo/org-archetypes';
import { chapterCardColor, directoryCardMarkText } from './chapter-card-mark';

describe('directoryCardMarkText', () => {
  it("shows a listed chapter's letters", () => {
    expect(
      directoryCardMarkText({ org_name: 'Zeta Psi', org_letters: 'ΖΨ' }),
    ).toBe('ΖΨ');
  });

  it('leaves them out for an organization that never shows them', () => {
    expect(
      directoryCardMarkText({
        org_name: 'Phi Gamma Delta',
        org_letters: 'ΦΓΔ',
      }),
    ).toBeNull();
  });
});

describe('chapterCardColor', () => {
  const name = 'Phi Gamma Delta';

  it('is the color the chapter picked', () => {
    expect(
      chapterCardColor({ name, branding: { colors: { accent: '#0A7F5C' } } }),
    ).toBe('#0A7F5C');
  });

  it("is its organization's own until it picks one, and never a value that is no color", () => {
    const own = orgDefaultAccent(name);
    expect(own).toMatch(/^#[0-9A-F]{6}$/i);
    expect(chapterCardColor({ name, branding: null })).toBe(own);
    expect(
      chapterCardColor({ name, branding: { colors: { accent: 'red;' } } }),
    ).toBe(own);
  });

  it("is Frapp's gold for an organization with none", () => {
    expect(chapterCardColor({ name: 'A house nobody lists' })).toBe(HOUSE_SEED);
  });
});
