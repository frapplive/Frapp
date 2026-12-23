'use strict';

const v8 = require('node:v8');
const vm = require('node:vm');

/**
 * Jest's own runtime, changed so that Node reuses what it has compiled. Every
 * Jest config here names it as `runtime`.
 *
 * Each spec file loads its modules afresh, so the same files are compiled for
 * hundreds of specs. V8 remembers a compiled file and hands it back, but not
 * when the call carries an `importModuleDynamically` callback under
 * `--experimental-vm-modules`: Node then marks every compile as its own, so
 * nothing is reused, and what V8 remembers holds on to the finished spec's
 * whole module graph. Jest passes that callback for every file, and we need the
 * flag for packages that ship only ES modules (docs/guides/testing.md § 2a).
 * The unit suite took nearly three times as long and ran workers out of memory.
 *
 * So a file with no `import(` in it is compiled without the callback, which it
 * could never call. One that has it, and every ES module, is compiled with
 * V8's memory switched off, so the spec's modules are let go when it ends.
 */
const MAY_IMPORT = /\bimport\b\s*[(./]/;

function unremembered(compile) {
  v8.setFlagsFromString('--no-compilation-cache');
  try {
    return compile();
  } finally {
    v8.setFlagsFromString('--compilation-cache');
  }
}

const { compileFunction, SourceTextModule } = vm;

vm.compileFunction = (source, parameters, options) => {
  if (!options?.importModuleDynamically) {
    return compileFunction(source, parameters, options);
  }
  if (MAY_IMPORT.test(source)) {
    return unremembered(() => compileFunction(source, parameters, options));
  }
  return compileFunction(source, parameters, {
    ...options,
    importModuleDynamically: undefined,
  });
};

// Absent without the flag, as when someone runs `npx jest` on one spec by hand.
if (SourceTextModule) {
  vm.SourceTextModule = new Proxy(SourceTextModule, {
    construct: (target, args, newTarget) =>
      unremembered(() => Reflect.construct(target, args, newTarget)),
  });
}

// Jest's own copy, so this can never be a different version from the Jest that
// loads it.
const jestCore = require.resolve('@jest/core', {
  paths: [require.resolve('jest')],
});
module.exports = require(
  require.resolve('jest-runtime', { paths: [jestCore] }),
);
