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
  tasks:
    "redirects to the Activity tab, where tasks live (#5948), and draws nothing",
};
