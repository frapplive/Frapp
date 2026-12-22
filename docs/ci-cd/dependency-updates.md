# Dependency updates (Dependabot)

What you need to take a dependency update to merge, and the traps a green check doesn't show. The old text is in Git history at `89bcc2a`.

[`.github/dependabot.yml`](../../.github/dependabot.yml) holds the schedule, the groups and the ignore list, and every hold has its reason in a comment there. This page keeps only what that file can't.

## Taking a Dependabot pull request

1. Triage a red check as on any pull request ([`pr-babysitting.md`](pr-babysitting.md#the-pull-request-lifecycle)).
2. Read the `package-lock.json` diff even when everything is green. The diff should be the bumps alone. A new nested copy (`apps/<x>/node_modules/<pkg>`) means the package split in two ([below](#a-grouped-bump-of-a-peer-depended-package-can-land-a-second-copy-not-an-upgrade)). Coverage never runs in CI, so a broken `@vitest/coverage-v8` passes.
3. Use `@dependabot recreate` or `@dependabot rebase` to rebuild a bad lockfile. Either one resolves with the npm pinned on `main`, so fix the pin first if the pin is the cause.
4. If `check:mobile-native-version` fails, the bump moved native code under a version that already shipped. Raise `expo.version` in `apps/mobile/app.json` and push that to the pull request ([why](../../spec/environments/README.md#mobile-eas)).
5. A `@sentry/react-native` bump fails `apps/mobile/lib/sentry/options.spec.ts` on purpose. Read the new version's native breadcrumbs before you update the test, because they never pass through our JavaScript filter.

`npm run check:npm-audit` is the only vulnerability signal. Dependabot alerts are off in the repo's settings, and turning them on is Paul's step ([#921](https://github.com/frapplive/Frapp/issues/921)). Accepted findings are in `scripts/npm-audit-allowlist.json`.

When you edit `dependabot.yml`:

- Another group that opens a pull request every week needs `open-pull-requests-limit` raised by one. Dependabot drops what is over the limit without saying so.
- An `ignore` entry also stops that package's security pull requests. The audit catches high and critical ones, and nothing catches the rest.
- Never ignore `@testing-library/jest-dom`. Its releases are what lift the vitest hold.

## Dependabot resolves with the root `packageManager` npm

Dependabot rebuilds the lockfile with the npm that the root `package.json` names in `packageManager`. CI installs with whatever npm its Node 24 carries. Keep the pin at the npm CI's Node carries. An older one has dropped `@emnapi/*` entries and `libc` fields, and then `npm ci` failed.

The pin reaches Dependabot only. When you repair a lockfile by hand, run `npx npm@<pin>`, not `npm` ([`security-fixes.md`](../security/security-fixes.md#npm-audit-triage-issue-245)).

Before moving the pin, replay a bump from `main`:

```bash
npx npm@<candidate> install <pkg>@<version> --workspace=<ws> --force --ignore-scripts --package-lock-only
```

The lockfile diff must be that bump alone, with every `@emnapi/*` entry and `libc` field still there and no new nested copy. `package-manager-pin.test.mjs` only checks that the pin is exact and not below its floor.

## A grouped bump of a peer-depended package can land a second copy, not an upgrade

The sign is a type error that names the same type on both sides, such as `INestApplication<any>` not assignable to `INestApplication<any>`, with only `package-lock.json` changed. npm kept the old copy at the root and nested the new one under the workspace.

Move the whole family together, with the pinned npm. For NestJS:

```bash
npx npm@<pin> update @nestjs/common @nestjs/core @nestjs/platform-express @nestjs/testing --package-lock-only
```

Don't use `npm dedupe`. It stops on the `openapi-typescript` peer conflict. The other remedies are in [`security-fixes.md`](../security/security-fixes.md#why-the-pin-bump-alone-was-not-enough).

## The ignore list is a runtime constraint, not a preference

React, React Native and the Expo packages move together in a planned Expo SDK upgrade, never one at a time. React Native needs its exact React version, and a wrong one kills the phone app on first render with CI green. Nothing compiles Swift or runs `pod install` before a merge, and the Android builds on a pull request are advisory, so an iOS break first shows in the Frapp Staging build on `main`.

- **What belongs on the list:** a package locked to React's exact version, or a native module that must match the Expo SDK. That covers every `expo-*` package `apps/mobile` declares, even one that looks like plain JavaScript. A JavaScript-only library stays off, because `check-types` or a test catches a bad bump.
- `npm run check:expo-sdk-line` fails when the list and `apps/mobile/package.json` disagree, or when an Expo package is off the SDK's version line.
- Don't shorten the list to `expo-*`. That also freezes `expo-server-sdk`, the API's push library.
- `expo-speech-recognition` isn't Expo's own package, so nothing checks its version. Move it by hand with each SDK upgrade.
- `@sentry/react-native` and `@stripe/stripe-react-native` have native code but still get updates. They run ahead of the SDK's versions on purpose, and the check skips them.

Root `overrides` in `package.json` are a manual job: Dependabot doesn't bump them for packages we don't depend on directly. When a package is both an override and a direct dependency, as `undici` is, move the two together. Otherwise the override silently keeps the old version installed.

## `colorjs.io` is ignored: it is a vendored-generator pin, not a dependency

Move it only by copying in a newer upstream generator, then run its spec: [`packages/chapter-theme/src/vendor/README.md`](../../packages/chapter-theme/src/vendor/README.md).

## The ESLint 10 major is held on a plugin, not on our code

`eslint-plugin-react` has no release that supports ESLint 10. Check with `npm view eslint-plugin-react peerDependencies.eslint`. When it allows 10, remove both ignore entries, `eslint` and `@eslint/js`, and move the two together.

## The vitest 5 major is held on jest-dom's matcher types

Two things have to be true before the two ignore entries go ([#2445](https://github.com/frapplive/Frapp/issues/2445)):

1. `apps/web` has jest-dom 8.0.0, whose types fit vitest 5 only through `@testing-library/jest-dom/vitest`. Change the import in `apps/web/tests/setup.ts` in the same pull request, because the plain one still fails with `Property 'toBeInTheDocument' does not exist`. Our full type check hasn't run on the pair.
2. `apps/mobile/lib/theme.spec.tsx` stops looking for a `Platform.select` call made while the module loads. vitest 5 doesn't keep that call. Until the test is rewritten, leave `clearMocks` unset in `apps/mobile/vitest.config.ts`.

Keep the `vitest` group when the hold goes. `vitest` and `@vitest/coverage-v8` require each other's exact version, and moving one alone installs a second vitest instead of failing.

## `@stripe/stripe-react-native` 0.78 is held on Stripe's Swift Package path

From 0.78 the package takes Stripe's iOS SDK from Swift Package Manager, which needs dynamic frameworks. Our app links its pods statically, so `pod install` stops in the iOS build after the merge. `npm run check:mobile-native-declarations` catches a bump made by hand.

Lifting it is a choice of linkage, and either way needs an EAS iOS build that finishes before the merge ([#3130](https://github.com/frapplive/Frapp/issues/3130)):

- `useFrameworks: "dynamic"` through `expo-build-properties` is the path Stripe supports. It changes how every pod links.
- `$StripeDisableSPM = true` in the generated Podfile keeps static linking, but Stripe has marked it deprecated. The check can't see it, so teach the check about it in the same pull request.

## A group regeneration can drop `jsdom`, and vitest resolves it from the root

vitest looks for `jsdom` from its own place in the root `node_modules`, and npm never installs an optional peer by itself. So `jsdom` is a root devDependency, and removing it as a duplicate breaks every jsdom suite with `Cannot find package 'jsdom'`.

The general rule: a workspace declares every package it imports. One that resolves only because npm happened to hoist it breaks at the next lockfile rebuild, in a pull request that never touched it.

## GitHub Actions updates

A green pull request proves little here. The audit doesn't cover actions, and actions used only in deploys, schedules or manual runs never run on a pull request.

- Read the upstream diff of a third-party action before merging, `Infisical/secrets-action` above all, because it handles secrets.
- An `Infisical/secrets-action` bump also changes the commit SHA and version in `scripts/ci/__tests__/infisical-secrets-action.test.mjs`.
- `actions/*` are pinned to a major tag, so their minor releases arrive with no pull request.
- `scripts/ci/drill/Dockerfile` is built only by the API watch drill (`api-watch-drill.yml`), which a person starts, so a bad base image there shows up only then.
- Move a Node major by hand, with `.nvmrc`.
- Move `electron-builder` by hand in `tools/desktop-release` and in the two `dist` scripts of `apps/desktop/package.json`, in the same pull request.
