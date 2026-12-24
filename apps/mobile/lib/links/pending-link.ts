import { HOME_PATH } from "@/frapp/shell/places";

/**
 * A link opened while signed out, kept across the sign-in (#4767, #6050).
 *
 * The app claims the dashboard's links, so the browser, which would carry the
 * address through its own sign-in (`redirectTo`), never sees one. The `(app)`
 * gate sends a signed-out member to sign-in, and once signed in the `(auth)`
 * gate opens what is kept here instead of Chat home.
 *
 * Memory only, unlike the remembered invite: a sign-in that takes longer than
 * {@link PENDING_LINK_MS}, or outlives the app, has moved on.
 */
export const PENDING_LINK_MS = 15 * 60 * 1000;

let pending: { address: string; at: number } | null = null;

/**
 * The screen in front as one path, its parameters in a fixed order so the
 * address kept and the address opened later compare equal.
 */
export function screenAddress(
  pathname: string,
  params: Readonly<Record<string, string | string[] | undefined>>,
): string {
  const query = Object.keys(params)
    .sort()
    .flatMap((name) =>
      [params[name] ?? []]
        .flat()
        .map(
          (value) => `${encodeURIComponent(name)}=${encodeURIComponent(value)}`,
        ),
    )
    .join("&");
  return query ? `${pathname}?${query}` : pathname;
}

/**
 * What opening the app by its icon asks for: its own address (`app/index.tsx`),
 * which a phone still gives as the gate first draws, or the Chat home that
 * leads to.
 */
const FROM_ITS_ICON: readonly string[] = ["/", HOME_PATH];

/**
 * Keep `address` for the sign-in the gate is about to send the member to. The
 * app opened by its icon is no link: signing in opens the app as it always
 * does, on their channel, and a link kept before stays the one to open.
 */
export function rememberPendingLink(address: string, now = Date.now()): void {
  if (FROM_ITS_ICON.includes(address)) return;
  // The gate runs more than once on its way to sign-in: the same link keeps
  // the time it was first kept, so the window can't keep sliding.
  if (pending?.address === address) return;
  pending = { address, at: now };
}

/** The link to open once signed in, left in place, or null. */
export function peekPendingLink(now = Date.now()): string | null {
  if (!pending) return null;
  if (now - pending.at > PENDING_LINK_MS) {
    pending = null;
    return null;
  }
  return pending.address;
}

/** Forget it: it has been opened, or whoever it was kept for signed out. */
export function clearPendingLink(): void {
  pending = null;
}
