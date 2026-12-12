/**
 * How a React page talks to the console: JSON reads, and writes sent the way
 * the server pages' forms send them (the session's token and a one-time
 * value in a urlencoded form, src/http/server.ts `requireCsrf`).
 */

/** Leaving the app for a full load. One place, so a spec can watch it. */
export const leave = {
  to(href: string) {
    window.location.assign(href);
  },
};

/** The session ended: the browser is on its way to sign in. */
class SignedOut extends Error {}

/** A read the console answered with an error: its status, so a page can tell "no such thing" (404) from a failure. */
export class ReadFailed extends Error {
  constructor(readonly status: number) {
    super(`The console answered ${status}.`);
  }
}

export async function getJson<T>(url: string, signal?: AbortSignal): Promise<T> {
  const response = await fetch(url, { headers: { Accept: "application/json" }, credentials: "same-origin", ...(signal ? { signal } : {}) });
  // 401: no session. 403: the account is no longer on the allowlist, and the server has ended its session.
  // Either way the next page is the server's to draw.
  if (response.status === 401 || response.status === 403) {
    leave.to("/");
    throw new SignedOut("Signed out.");
  }
  if (!response.ok) throw new ReadFailed(response.status);
  return (await response.json()) as T;
}

/** The session's token, which the server writes into the shell page. */
const csrf = () => document.querySelector<HTMLMetaElement>('meta[name="console-csrf"]')?.content ?? "";

/** A fresh one-time value, so the same press received twice does its work once (src/once.ts). */
function newOnce(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(18));
  return btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

/**
 * The one-time value a press's post carries, by the press's signal (kit/press.tsx). A press keeps its value across
 * Retry, so a retry of a press that was done on the server is answered "already sent", never done twice (src/once.ts);
 * and a press whose answer is slow or lost looks the value up to learn how it ended. A post with no press behind it gets
 * a fresh value.
 */
const pressOnces = new WeakMap<AbortSignal, string>();

/** Ties a press's signal to the one-time value its post sends. */
export function bindOnce(signal: AbortSignal, once: string) {
  pressOnces.set(signal, once);
}

export { newOnce };

/** Posts a form to the console. The browser adds the Origin the server checks. `signal` names its press's one-time value, and ends the post once the press is settled by that value (kit/press.tsx). */
export function postForm(path: string, fields: Record<string, string> = {}, signal?: AbortSignal): Promise<Response> {
  return fetch(path, {
    method: "POST",
    credentials: "same-origin",
    headers: { "Content-Type": "application/x-www-form-urlencoded", Accept: "application/json" },
    body: new URLSearchParams({ ...fields, csrf: csrf(), once: (signal && pressOnces.get(signal)) ?? newOnce() }).toString(),
    ...(signal ? { signal } : {}),
  });
}

/** The session ends on the server, then the browser goes to sign in. False when the server did not end it: the person is still signed in and is told so. The sidebar's menu and Settings both sign out with it. */
export async function signOut(): Promise<boolean> {
  try {
    // The answer to a sign-out is a redirect to the sign-in page, which `fetch` follows.
    if (!(await postForm("/auth/logout")).ok) return false;
  } catch {
    return false;
  }
  leave.to("/");
  return true;
}

/** A write's JSON answer, or, when it sent none, the refusal that says what the console answered. */
export async function answerOf<T>(response: Response): Promise<T | { problem: string }> {
  const body = (await response.json().catch(() => null)) as T | null;
  return body ?? { problem: `The console answered ${response.status}.` };
}
