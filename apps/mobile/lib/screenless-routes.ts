/**
 * The routes under `app/(app)` that draw no screen of their own, and why: one
 * list for the checks that every pushed screen has a way back
 * (`every-screen-has-a-way-back.spec.ts`) and takes the bottom safe-area
 * inset (`tab-layout.spec.tsx`), so the two can't drift apart.
 *
 * Read only by specs; nothing in the app imports it.
 */
export const SCREENLESS_ROUTES: Readonly<Record<string, string>> = {
  ask: "opens the Ask sheet over Chat home and dismisses back to it",
  chat: "forwards to Chat home or a thread and draws nothing",
  minutes: "forwards to Documents on the Minutes file type and draws nothing",
  tasks: "redirects to the Activity tab, where tasks live (#5948), and draws nothing",
  // Registered ahead of their screens, because the stack layout is frozen
  // (#6263); each pops down to You until its screen fills it in.
  "photo-album": "pops down to You until the album screen fills it in",
  photos: "pops down to You until the Photos screen fills it in",
};

/**
 * Routes registered on the frozen stack ahead of their screens
 * (`spec/ui/mobile/navigation.md` § Hotspot freeze). Their exemptions are
 * meant to go when the screen lands, so their check is stricter: the file may
 * draw nothing at all and import no component, and filling it in fails until
 * the entry above is removed and the screen meets both checks.
 */
export const ROUTES_AHEAD_OF_THEIR_SCREENS: ReadonlySet<string> = new Set([
  "photo-album",
  "photos",
]);
