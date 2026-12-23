import type * as v8 from 'node:v8';
import type * as vm from 'node:vm';

/**
 * `test/jest-runtime.js` does nothing if Jest stops compiling through
 * `vm.compileFunction`, and the only sign would be a slow suite or one that
 * runs out of memory. These hold its parts: Jest still goes through it, a file
 * that can't import loses the callback, and V8 forgets only what keeps one.
 */
describe('test/jest-runtime.js', () => {
  // `import * as` copies the exports under ts-jest, so take the live modules.
  const live = jest.requireActual<typeof vm>('node:vm');
  const { setFlagsFromString } = jest.requireActual<typeof v8>('node:v8');

  it('is what Jest compiles a module through', () => {
    const compile = jest.spyOn(live, 'compileFunction');
    jest.isolateModules(() => {
      jest.requireActual('./domain/utils/csv');
    });
    const files = compile.mock.calls.map(([, , options]) => options?.filename);
    compile.mockRestore();
    expect(files).toContainEqual(expect.stringMatching(/utils\/csv\.ts$/));
  });

  it('leaves the import callback off a file with no import() in its text', async () => {
    const importModuleDynamically = jest.fn();
    const run = live.compileFunction(
      'return eval("imp" + "ort(\'node:fs\')")',
      [],
      { importModuleDynamically },
    ) as () => Promise<unknown>;
    await expect(run()).rejects.toMatchObject({
      code: 'ERR_VM_DYNAMIC_IMPORT_CALLBACK_MISSING',
    });
    expect(importModuleDynamically).not.toHaveBeenCalled();
  });

  it('keeps it for a file that has one', async () => {
    const run = live.compileFunction("return import('node:fs')", [], {
      importModuleDynamically: () => {
        throw new Error('asked Jest');
      },
    }) as () => Promise<unknown>;
    await expect(run()).rejects.toThrow('asked Jest');
  });

  describe("V8's memory of what it compiled", () => {
    const importModuleDynamically = jest.fn();
    const flagsSetBy = (compile: () => unknown) => {
      const engine = jest.requireActual<typeof v8>('node:v8');
      const set = jest
        .spyOn(engine, 'setFlagsFromString')
        .mockImplementation(setFlagsFromString);
      try {
        compile();
      } catch {
        // One case compiles a file with a syntax error.
      }
      const flags = set.mock.calls.map(([flag]) => flag);
      set.mockRestore();
      return flags;
    };
    const OFF_THEN_ON = ['--no-compilation-cache', '--compilation-cache'];

    it('is kept for a file with no import()', () => {
      expect(
        flagsSetBy(() =>
          live.compileFunction('return 1', [], { importModuleDynamically }),
        ),
      ).toEqual([]);
    });

    it.each<[string, () => unknown]>([
      [
        'a file that has one',
        () =>
          live.compileFunction("return import('node:fs')", [], {
            importModuleDynamically,
          }),
      ],
      [
        'such a file that does not parse',
        () =>
          live.compileFunction("return import('node:fs'", [], {
            importModuleDynamically,
          }),
      ],
      ['an ES module', () => new live.SourceTextModule('export {}')],
    ])('is off while it compiles %s, and on again after', (_, compile) => {
      expect(flagsSetBy(compile)).toEqual(OFF_THEN_ON);
    });
  });
});
