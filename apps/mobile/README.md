# Frapp Mobile App (`apps/mobile`)

Expo app for member workflows on iOS and Android.

## Local development

From repo root:

```bash
npm run start -w apps/mobile
```

Then scan the QR code in Expo Go (same local network).
Running the app needs Expo Go or an installed build on a phone or emulator, which a headless cloud VM cannot host.
The Vitest unit tests run headless (including in CI); see [`docs/mobile/testing.md` § Unit tests](../../docs/mobile/testing.md#unit-tests).

## Environment

Create `.env.local` with the required variables. See [`docs/internal/environment/ENV_REFERENCE.md`](../../docs/internal/environment/ENV_REFERENCE.md) for the complete list and values per environment, and [`docs/mobile/testing.md`](../../docs/mobile/testing.md) for the full device-run walkthrough.

## Common commands

```bash
# Start Expo
npm run start -w apps/mobile

# Platform shortcuts
npm run ios -w apps/mobile
npm run android -w apps/mobile
npm run web -w apps/mobile

# Lint
npm run lint -w apps/mobile

# Type check
npm run check-types -w apps/mobile

# Unit tests
npm run test -w apps/mobile
npm run test:cov -w apps/mobile
```

## Build/submit configuration

- EAS profiles: `apps/mobile/eas.json`
- Expo app metadata: `apps/mobile/app.json` (static), extended by `apps/mobile/app.config.js` for
  the Google services path, the fences on public values, and the staging variant (each explained in
  its opening comment). See
  [`ENV_REFERENCE.md`](../../docs/internal/environment/ENV_REFERENCE.md) § apps/mobile.
