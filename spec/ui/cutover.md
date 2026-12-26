# The UI cutover: where the new tree lives, the fence and the sweep

The app was rebuilt in a fenced new tree and switched over for everyone on 2026-12-17 (epic [#6440](https://github.com/frapplive/Frapp/issues/6440)).
This page holds what still binds: where the new tree lives, what keeps old code out of it, and how the sweep ([#6461](https://github.com/frapplive/Frapp/issues/6461)) deletes the old code.
The code, the lint messages and their tests are the record of the rest.
The old text is in Git history at `d12b766`.

## Where the new tree lives

- Web: `apps/web/frapp/` holds the components and the shell, and pages go in `apps/web/app/(frapp)/(shell)/`. Phone: `apps/mobile/frapp/`, with pages in `apps/mobile/app/(app)/` and signed-out screens in `app/(auth)/`.
- The kit is `frapp/ui/` in each app, and `packages/ui` for each component that has moved to one home for both ([`packages/ui/README.md`](../../packages/ui/README.md)). Every colour and size comes from `packages/theme/src/tokens.ts`, and neither app writes its own.
- A new web page also gets a line in `SHELL_PAGES` (`frapp/shell/pages.ts`). A new phone screen gets one in `frapp/shell/places.ts`.
- On web, a page that someone with no account or no chapter must open goes in `(standalone)`, `(open)`, `(public)` or `(handoff)`, never in `(shell)`, because the shell's gate sends that person away.
- An old address that should still work gets a line in its app's flip map (`frapp/flip-map.js` on web, `frapp/flip-map.ts` on the phone), because sent links, old notifications and bookmarks still name it.

### The new tree's own root

- These old pieces still run at the root of each app. They are live, so fix them where they are, and never copy from them. Moving them ([#8193](https://github.com/frapplive/Frapp/issues/8193)) comes before the sweep.
- Web: `app/current-app-root.tsx` (the old providers, connection pill and toaster, for `/` and `/dashboard`, which only redirect), and the root `app/error.tsx`, `app/not-found.tsx` and `app/global-error.tsx`.
- Phone, all from `app/_layout.tsx`:
  - `components/app-runtime.tsx`, which hosts push, chat's live updates, the badge, presence, the meeting recorder, update checks on resume and `useOnboardingRedirect`. That redirect still runs over every screen, beside the new gate.
  - The launch cover, the update prompt (`ClientPolicyGate`), the root error screen, the Signet theme and navigation theme, and a second font loader.

### The new tree's gate

- No page of the shell draws until `resolveAppGate` (`@repo/hooks`) has every answer it needs (`AppGateVerdict` lists them), such as a chapter, the current Terms, a role that grants something and a finished welcome. Drawing earlier would flash member data at someone who may not have it. The one exception is what this device kept for a member it let in last time ([`caching.md` § Shell cache](resilience/caching.md#shell-cache)).
- While it waits with nothing kept, web draws the app's empty frame (`AppFrame`): the window, the sidebar's places as working links, and the page's own loading shape. The frame shows only once the browser has read all of it, because half a frame's rows move as the rest arrives. The server sends one frame to everyone with the page, so a slow laptop never opens to a blank window, and it holds nothing about the account. Which places the member has, the chapter's colour and the member's density come from this browser's copy of the last visit (`lib/shell-cache/frame-copy.ts`), dropped on sign-out and on a change of account or chapter. A slow or failed start is said inside that frame ([`connection-state.md` § Starting on a bad network](resilience/connection-state.md#starting-on-a-bad-network)).
- An invite's page sits outside the gate, because it shows the chapter before sign-in.
- Starting a chapter also sits outside it, because that makes the account a member halfway through its own steps.

## The fence

The new tree never imports old UI and draws only from its own tokens, so the sweep can delete the old code whole.
Two CI checks hold the imports and one holds the tokens and CSS. None of them applies outside the new tree.

- When a new screen needs something from behind the fence, move it into the new tree, into `packages/ui` if both apps draw it, or into another shared package if it is data or logic. Don't open the fence for it.
- Only a spec is exempt, by its filename. A `*.config.ts` or a test helper in the new tree is checked, because a shipped file can import it.

### Imports

- What is checked, fenced and open is listed in `scripts/ui-fence.cjs`. Web's `lib/` is fenced whole, but for the modules named one by one in `scripts/web-plumbing-modules.cjs`.
- A module crosses only by being added to those lists by name. Never open a folder or a pattern, because a later file in it would cross unseen.
- `packages/ui` holds the components both apps draw, on the same tokens ([its README](../../packages/ui/README.md)). Any other shared package says who or what a thing is, and each app paints it. A package that reads the old theme fails every new screen that leads to it.

**Not caught:**

- Anything that isn't an import: a value passed as a prop or through a context, or a route named in a string.
- On the phone the new screens sit under the old root layout, so a context mounted there reaches them unless the new tree mounts its own over it, as `frapp/face-paint.tsx` does for initials. Check a context added there by eye.
- A raw colour stored as data in a shared package: role colours, event hues, accent presets, holiday glyphs and chat backgrounds. These are what a chapter or a person picked.

### Tokens

- The rules, and the fix for each, are in `packages/eslint-config/ui-rules.js` and its messages. A missing value goes in `packages/theme/src/tokens.ts`.
- The lint can't see these, so review does:
  - a spacing step used for one side of a box, or for a tile larger than any symbol, where a size token should be;
  - an arbitrary breakpoint (`fr:min-[900px]:`);
  - a number passed as a call's argument, or kept in a constant whose name doesn't say it is a time or a distance;
  - a style object kept in a constant;
  - a class that reaches the page some way other than `className`.

### CSS

- The new tree has one stylesheet, `apps/web/frapp/frapp.css`, and it only sets up Tailwind and brings in the rules generated for `packages/ui`. The class check reads its list of known classes from that file, so one stray line there could switch the check off.

## How the flip moves routes

The flip is done. What is left is the sweep, then the table, in that order.

### The sweep PR

- First move or rebuild what still runs from old folders, never delete it: the pieces under [§ The new tree's own root](#the-new-trees-own-root), the phone's `lib/` modules that only `AppRuntime` reaches, and the live code that still writes to the old toast store (`lib/chat/chat-provider.tsx`, `lib/chat/use-chat-channel.ts`, `lib/realtime/use-own-status.ts` and `lib/backwork-bulk/`). `frapp/root/toast-bridge.tsx` can go only after that last one.
- Then delete the old components, hooks, `lib/` modules and specs on both apps, the Signet theme in `@repo/theme`, the Signet name in code (except the palette's `--signet-accent-*` keys, [accent engine § Two key sets](design-system/accent-engine.md#two-key-sets)), and the old folders' lines in `.jscpd.json`.
- Delete the Signet theme only when nothing outside the two apps reads it. Its own specs, and `spec/ui/design-system/foundations.md` which one of them opens, go with it.
- The epic also removes Groups. Its API is still called by new screens, so check each caller first. Drop its tables in a later PR, once the API without them is live.
- The spec pages to delete or rewrite are listed on [#6461](https://github.com/frapplive/Frapp/issues/6461#issuecomment-7325261357).
- The API stops reading `public.new_frapp_preview`: the `/v1/users/me/new-frapp` route and its module, the `new_frapp_preview` field in the bootstrap answer, and that field's mapping in `packages/api-sdk/src/first-screen-batch.ts`.
- Phone builds already installed read that route at launch. If `npm run check:api-breaking:shipped` says one still needs it, keep the `GET` and answer `{ allowed: false, on: false, notice_seen: true, new_look: true, announcement_seen: true }` without touching the table.

### Dropping the table

- `public.new_frapp_preview` goes last, in its own PR, after the sweep's API is live on production. A merge applies migrations before it deploys the API, and the API before the sweep answers 500 without the table.
- Drop the trigger `users_drop_new_frapp_preview` on `public.users`, then the function `public.new_frapp_preview_drop_for_deleted_user()`, then the table. Dropping only the table succeeds, and then the next account deletion fails, because the trigger still deletes from it. The SQL is under Rollback in `frapp-internal/database-changes/2026-12/20261201024318-new-frapp-preview.mdx`.
