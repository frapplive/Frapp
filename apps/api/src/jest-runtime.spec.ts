import * as vm from 'node:vm';

/**
 * `test/jest-runtime.js` does nothing if Jest stops compiling through
 * `vm.compileFunction`, and the only sign would be a slow suite. These hold the
 * two halves of it: Jest still goes through it, and it still leaves the import
 * callback off a file that can't use one.
 */
describe('test/jest-runtime.js', () => {
  // `import * as` copies the exports under ts-jest, so take the live module.
  const live = jest.requireActual<typeof vm>('node:vm');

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
});
