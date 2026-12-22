# Demo data & screenshots

How to fill a Supabase project with an invented chapter: the local stack for demos and screenshots, and a hosted project for the account App Review signs in to.
The old text is in Git history at `89bcc2a`.

Nothing in the seed names a real chapter or person. Keep it that way.

## Seed the demo chapter

With the local stack up:

```bash
scripts/demo/setup-demo.sh
```

It rebuilds the chapter from scratch each time and prints the login. The login works on the local stack only.

The seed links the login to a member inside its own transaction, so the login must exist first. A login that is not linked signs in as a new person with no chapter, with no error. `setup-demo.sh` runs the steps in the right order; do the same by hand.

## Seed a hosted project

Staging takes the same commands as production, so try a change to the seed there first. `seed-demo.mjs` is in `scripts/demo/`; its header lists the variables each command reads.

- `--namespace` is the chapter's identity. App Review's is `a9900000`. The local one is `c0ffee00`.
- `--reviewer` seeds what [`apps/mobile/store/README.md` § Seed the reviewer's chapter](../../apps/mobile/store/README.md#seed-the-reviewers-chapter) promises Apple.
- Create the login with `auth`, never in the Supabase dashboard. The seed links only a login that `auth` made for that namespace, because any other account could be a real person's.
- Read the address `auth` prints before you seed. If it has a typo and no account exists there, `auth` creates one, and the seed makes whoever owns that inbox the demo chapter's president. No check catches this.

### Production (App Review)

Seeding production is the owner's decision each time.

**Use the workflow.** Deploy production seeds the chapter by itself on a run that makes an iPhone store build. At any other time, run **Actions → App Review seed → Run workflow** on `main`, and approve the `production` environment. Don't start it while a store-build deploy is running.

- **Seed on the day you submit, every time.** Event dates count from the day of the seed, and `verify` fails about two days later, once the Chapter Meeting has started.
- The login is Infisical `prod`'s `APP_REVIEW_EMAIL` and `APP_REVIEW_PASSWORD`. Each run sets the account's password to that value, so it must match App Store Connect → App Review Information → Sign-In Required.

**By hand**, only when the workflow can't run. In Git Bash on Windows, start each `npm run infisical` command with `MSYS_NO_PATHCONV=1` ([why](../internal/environment/LOCAL_DEV.md#git-bash-on-windows)). Use a terminal you close afterwards, because the local scripts read the same two variables:

```bash
export DEMO_EMAIL=<the App Review login's email>
read -rs DEMO_PASSWORD && export DEMO_PASSWORD
```

1. Create the login, or set its password:
   `DEMO_ALLOW_PRODUCTION=true npm run infisical -- run --env=prod --path=/ -- node scripts/demo/seed-demo.mjs auth --namespace a9900000`
2. If a demo chapter is already there, remove it with steps 1 and 2 of [To remove a demo chapter](#to-remove-a-demo-chapter). Seeding over it would leave the reviewer's uploaded files in Storage with nothing pointing at them.
3. Write the seed's SQL:
   `node scripts/demo/seed-demo.mjs sql --namespace a9900000 --reviewer > "${TMPDIR:-/tmp}/reviewer.sql"`
   Run that file in the `frapp-prod` SQL editor, or with `psql "<connection string>" -v ON_ERROR_STOP=1 -f`. Then delete it: it holds the login's email.
4. Upload the files:
   `DEMO_ALLOW_PRODUCTION=true npm run infisical -- run --env=prod --path=/ -- node scripts/demo/seed-demo.mjs storage --namespace a9900000`
5. Check it:
   `npm run infisical -- run --env=prod --path=/ -- node scripts/demo/seed-demo.mjs verify --namespace a9900000 --reviewer --api-url https://api.frapp.live`
   It ends with `verify: every check passed`.

### To remove a demo chapter

In this order, because step 1 can refuse and step 2 can't be undone. Before a new seed, stop after step 2.

1. `node scripts/demo/seed-demo.mjs sql --namespace a9900000 --remove > "${TMPDIR:-/tmp}/remove.sql"`, run the way step 3 above runs the seed. It refuses while anything outside the demo chapter still points at a demo account.
2. `DEMO_ALLOW_PRODUCTION=true npm run infisical -- run --env=prod --path=/ -- node scripts/demo/seed-demo.mjs storage --namespace a9900000 --remove`
3. Only to delete the login for good:
   `DEMO_ALLOW_PRODUCTION=true npm run infisical -- run --env=prod --path=/ -- node scripts/demo/seed-demo.mjs auth --namespace a9900000 --remove`

## Capture screenshots

With the stack seeded and running:

```bash
node scripts/demo/capture-screenshots.mjs   # web, into screenshots/web/
node scripts/demo/capture-mobile.mjs        # phone, into screenshots/mobile-app/
```

- The phone script needs Expo's web build running first: [§ Mobile setup](#mobile-setup).
- For web, use a production build (`npm run build -w apps/web && npm run start -w apps/web`). `next dev` puts its badge in every shot.
- Don't commit the output. `screenshots/` is ignored by Git on purpose.
- The store sets are `capture-mobile.mjs --store`. Follow [`mobile.md` § 6.4](../ops/deployment/mobile.md#64-store-screenshots).
- Browse `localhost`, never `127.0.0.1`. The API's CORS list names only `localhost`, and from the number every screen shows its empty state, as if the seed had failed.
- Run `setup-demo.sh` again before a second capture. Opening a channel marks it read, so its unread badge is gone the next time.
- A seeded login has accepted no Terms, so the first sign-in lands on the Terms prompt. The scripts tick it; by hand, tick the box and continue.
- In a cloud sandbox, prefix either script with `CHROMIUM_PATH=/opt/pw-browsers/chromium`. Never run `playwright install` there.

### Mobile setup

A cloud sandbox's bring-up writes `apps/mobile/.env.local`. On a laptop, write it yourself, with the key from `npm run -s supabase -- status -o env`:

```bash
EXPO_PUBLIC_SUPABASE_URL=http://127.0.0.1:54321
EXPO_PUBLIC_SUPABASE_ANON_KEY=<ANON_KEY from supabase status>
EXPO_PUBLIC_API_URL=http://localhost:3001
EXPO_PUBLIC_WEB_SECURE_STORE=1
```

Then, from `apps/mobile`:

```bash
npx expo start --web --port 3002 --clear
```

- Use port 3002. It is the one the API's CORS list allows. The landing site's dev server uses it too, so don't run both.
- Expo builds these values into the bundle. After changing one, restart with `--clear`. Give the first bundle a minute.
- Without `EXPO_PUBLIC_WEB_SECURE_STORE=1` no session is kept and every screen goes back to sign-in. Never set it for a hosted build: it keeps the session in `localStorage`, which any script on the page can read.
- The host's check-in code needs `EVENT_CHECK_IN_TOKEN_SECRET` in `apps/api/.env.local`, or the API answers 503. Any text works locally. The sandbox's bring-up writes one.
- Starting Expo web creates `expo-env.d.ts` and `.expo/types/` in `apps/mobile`. If `npm run check-types -w apps/mobile` then reports style errors that CI doesn't, delete those two. Don't change the component it names.
