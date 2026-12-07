import { readDeployedCommit } from './deployed-commit';

describe('readDeployedCommit', () => {
  it('returns undefined when DEPLOYED_GIT_COMMIT is unset', () => {
    expect(readDeployedCommit({})).toBeUndefined();
  });

  it('returns undefined for empty or whitespace-only values', () => {
    expect(readDeployedCommit({ DEPLOYED_GIT_COMMIT: '' })).toBeUndefined();
    expect(readDeployedCommit({ DEPLOYED_GIT_COMMIT: '   ' })).toBeUndefined();
  });

  it('returns a full SHA after trimming', () => {
    expect(
      readDeployedCommit({
        DEPLOYED_GIT_COMMIT: '  0ca478e9105105ff7013834615eee81499813d0e  ',
      }),
    ).toBe('0ca478e9105105ff7013834615eee81499813d0e');
  });

  it('accepts an abbreviated SHA', () => {
    expect(readDeployedCommit({ DEPLOYED_GIT_COMMIT: '0ca478e' })).toBe(
      '0ca478e',
    );
  });

  describe('the pre-#5378 name, RENDER_GIT_COMMIT', () => {
    const SHA = '0ca478e9105105ff7013834615eee81499813d0e';

    it('is read when DEPLOYED_GIT_COMMIT is unset or empty', () => {
      expect(readDeployedCommit({ RENDER_GIT_COMMIT: SHA })).toBe(SHA);
      expect(
        readDeployedCommit({
          DEPLOYED_GIT_COMMIT: '  ',
          RENDER_GIT_COMMIT: SHA,
        }),
      ).toBe(SHA);
    });

    it('loses to DEPLOYED_GIT_COMMIT when both are set', () => {
      expect(
        readDeployedCommit({
          DEPLOYED_GIT_COMMIT: SHA,
          RENDER_GIT_COMMIT: 'd85d933302834b3376c9733a761819020d7b0939',
        }),
      ).toBe(SHA);
    });
  });

  it('rejects values that are not a git SHA', () => {
    expect(
      readDeployedCommit({ DEPLOYED_GIT_COMMIT: 'banana' }),
    ).toBeUndefined();
    expect(
      readDeployedCommit({ DEPLOYED_GIT_COMMIT: '0ca478e91051 extra' }),
    ).toBeUndefined();
    expect(
      readDeployedCommit({
        DEPLOYED_GIT_COMMIT: 'not-a-sha-even-if-long-enough-0123456789',
      }),
    ).toBeUndefined();
  });
});
