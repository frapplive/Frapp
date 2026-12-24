import { directoryCardMarkText } from './chapter-card-mark';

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
