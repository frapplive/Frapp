/**
 * The web shell's addresses (#6034; `spec/ui/web-dashboard/README.md`
 * § Addresses owns the rules). The pure half: what an address becomes, and
 * the History API calls that move it. A page reads them through Next's
 * `useSearchParams`.
 *
 * Next folds `pushState` and `replaceState` into its router, so
 * `useSearchParams` follows these calls with no navigation, no server read
 * and no scroll ("Native History API" in Next's linking guide). It does that
 * only for a state object without its own `__NA` mark: one carrying `__NA`
 * passes straight through and the router never hears of the new address.
 * So the state written here is ours, minus Next's marks, and Next copies its
 * own back on.
 */

/**
 * A change to the query: a value sets the parameter; `null`, `undefined` or
 * an empty string removes it.
 */
export type AddressChanges = Readonly<
  Record<string, string | null | undefined>
>;

/**
 * The state key that marks an entry this tab pushed to open something: the
 * addresses of the entries under it that this tab pushed it over, oldest
 * first, the last being the entry right under it. Closing to one of them goes
 * Back that many entries, so Forward reopens what was closed, even when two
 * layers close at once (an event with its editor open).
 */
export const ADDRESS_FROM_KEY = "frappAddressFrom";

/** The relative address (`/events?day=…`) of a URL. */
function relative(url: URL): string {
  return `${url.pathname}${url.search}${url.hash}`;
}

/** `href` with `changes` merged into its query; the other parameters stay. */
export function addressWith(href: string, changes: AddressChanges): string {
  const url = new URL(href, "http://frapp.invalid");
  for (const [name, value] of Object.entries(changes)) {
    if (value === null || value === undefined || value === "") {
      url.searchParams.delete(name);
    } else url.searchParams.set(name, value);
  }
  // Re-serialized even with no change, so two spellings compare equal.
  url.search = url.searchParams.toString();
  return relative(url);
}

/**
 * The current address, serialized the way `addressWith` writes one (`+` for a
 * space, `?flag=`), so the two compare equal.
 */
export function currentAddress(): string {
  return addressWith(relative(new URL(window.location.href)), {});
}

/**
 * An address without its fragment: the chain records and compares these, so
 * a `#main-content` the skip link left on the address can't make a close
 * miss the entry it was opened over.
 */
function withoutHash(address: string): string {
  const at = address.indexOf("#");
  return at === -1 ? address : address.slice(0, at);
}

/** The addresses this tab pushed the current entry over (`ADDRESS_FROM_KEY`). */
function pushedOver(state: Record<string, unknown>): string[] {
  const chain = state[ADDRESS_FROM_KEY];
  return Array.isArray(chain)
    ? chain.filter((entry): entry is string => typeof entry === "string")
    : [];
}

/** The current entry's own state, without Next's marks (see the header). */
export function ownState(): Record<string, unknown> {
  const state = window.history.state as Record<string, unknown> | null;
  const own: Record<string, unknown> = { ...state };
  delete own.__NA;
  delete own._N;
  delete own.__PRIVATE_NEXTJS_INTERNALS_TREE;
  return own;
}

/**
 * Opens something: merges `changes` into the address and pushes it, marked
 * with the address it was pushed from. Does nothing when nothing changes.
 */
export function pushAddress(changes: AddressChanges): void {
  const from = currentAddress();
  pushTo(from, addressWith(from, changes));
}

/** Pushes `to` over `from`, marked with `from`, unless they are the same. */
function pushTo(from: string, to: string): void {
  if (to === from) return;
  const state = ownState();
  window.history.pushState(
    { ...state, [ADDRESS_FROM_KEY]: [...pushedOver(state), withoutHash(from)] },
    "",
    to,
  );
}

/**
 * Moves through something in place (a day, a month, a sort, a one-shot mark
 * acted on, a dead id dropped): merges `changes` and replaces the entry,
 * keeping its mark. When that would make it the same address as the entry
 * this tab pushed it over (a dead record opened from its list), it goes
 * Back instead, so no
 * Back press lands on an identical address.
 */
export function replaceAddress(changes: AddressChanges): void {
  const from = currentAddress();
  const to = addressWith(from, changes);
  if (to === from) return;
  const state = ownState();
  if (pushedOver(state).at(-1) === withoutHash(to)) {
    window.history.back();
    return;
  }
  window.history.replaceState(state, "", to);
}

/**
 * Closes something (its back arrow, X or Escape): the address without
 * `names`. When this tab pushed the current entry over that address, one
 * entry down or more, it goes Back to it, so Forward reopens what was closed. Otherwise (it arrived
 * from a link, a notification or another tab) it replaces the entry with
 * that address, so Back leaves the page as it would have.
 */
export function closeAddress(names: readonly string[]): void {
  const from = currentAddress();
  closeTo(
    from,
    addressWith(from, Object.fromEntries(names.map((name) => [name, null]))),
  );
}

/**
 * Closes from `from` to `to`: Back to it when this tab pushed the current
 * entry over it, one entry down or more, else a replace with it.
 */
function closeTo(from: string, to: string): void {
  if (to === from) return;
  if (backToAddress((address) => address === withoutHash(to))) return;
  window.history.replaceState(ownState(), "", to);
}

/**
 * Takes a one-shot mark (`?new=1`, `&message=`, `&excuse=1`, `?setting=`)
 * off the address once it has been acted on, in place. With `expected`, only
 * while the mark still holds that value, so a newer mark isn't lost.
 */
export function consumeAddressParam(name: string, expected?: string): void {
  const value = new URL(window.location.href).searchParams.get(name);
  if (value === null) return;
  if (expected !== undefined && value !== expected) return;
  replaceAddress({ [name]: null });
}

/**
 * Opens a page of the same route addressed in full (`href`, a Chapter
 * settings row's link): pushes it, marked with the address it was pushed
 * from, as `pushAddress` does for a change. Does nothing when `href` is the
 * address already.
 */
export function pushAddressHref(href: string): void {
  pushTo(currentAddress(), addressWith(href, {}));
}

/**
 * Closes a page to its parent addressed in full (`href`, a back arrow's
 * link): Back to it when this tab pushed the current entry over it, one
 * entry down or more, so Forward reopens what was closed; otherwise a
 * replace with it, so Back leaves as it would have. Same route only.
 */
export function closeToAddress(href: string): void {
  closeTo(currentAddress(), addressWith(href, {}));
}

/**
 * Goes Back to the last address `under` picks among those this tab pushed the
 * current entry over, so Forward reopens what was closed, and says whether
 * there was one.
 */
export function backToAddress(under: (address: string) => boolean): boolean {
  const chain = pushedOver(ownState());
  let at = chain.length - 1;
  while (at >= 0 && !under(chain[at]!)) at--;
  if (at === -1) return false;
  window.history.go(at - chain.length);
  return true;
}

/** The part of the browser's Navigation API read here; TypeScript has none. */
type TabHistory = {
  readonly currentEntry: { readonly index: number } | null;
  entries(): readonly {
    readonly index: number;
    readonly url: string | null;
    /** False past a reload: going there would load the app again. */
    readonly sameDocument: boolean;
  }[];
};

/**
 * Goes Back to the nearest entry showing `href`, whatever pages are between,
 * and says whether it did. The marks above are on this page's own entries;
 * one the router pushed on another page only the browser knows of, through
 * its Navigation API. `false` in a browser without it.
 */
export function backToPage(href: string): boolean {
  const { navigation } = window as { navigation?: TabHistory };
  const here = navigation?.currentEntry?.index;
  if (navigation === undefined || here === undefined) return false;
  const to = withoutHash(addressWith(href, {}));
  const under = navigation
    .entries()
    .filter(
      ({ index, url, sameDocument }) =>
        index < here &&
        sameDocument &&
        url !== null &&
        withoutHash(addressWith(url, {})) === to,
    )
    .at(-1);
  if (!under) return false;
  window.history.go(under.index - here);
  return true;
}

/**
 * Goes to `href` without asking the server, when it is the page already
 * open with another query (one conversation to the next on `/chat`) or one
 * `ownPage` names, and says whether it did. Any other address needs Next's
 * router, so it answers `false` and leaves the address alone.
 *
 * `router.push` asks the server for the page again even when only the query
 * changed: the new app's pages are served from `/x` by a cookie rewrite,
 * which the browser can't resolve, so every such move went through the
 * proxy and a function before anything changed on screen (#7518, measured
 * on staging: 86 to 784 ms a switch before the conversation began to draw).
 * The History API moves the address in place, as `pushAddress` does.
 *
 * A push is a fresh entry, as the router's is: it is not marked as opened
 * over the one under it, since nothing closes back to the last
 * conversation. A replace keeps the entry's mark.
 *
 * `ownPage` says which addresses the shell draws itself, so a move from one
 * to another may change the pathname too (#7605, #9423; the shell's table is
 * `frapp/shell/page-views.tsx`). Next keeps the page it has mounted and its
 * server props, so what the shell draws reads where it is from `usePathname`
 * and `useSearchParams`, which follow the move. Back, Forward and a reload
 * stay right: the first two restore the tree Next stored with the entry, and
 * a reload asks the server for the address shown.
 */
export function goWithinPage(
  href: string,
  mode: "push" | "replace" = "push",
  ownPage?: (pathname: string) => boolean,
): boolean {
  const target = new URL(href, window.location.href);
  if (target.origin !== window.location.origin) return false;
  if (
    target.pathname !== window.location.pathname &&
    !(ownPage?.(target.pathname) && ownPage(window.location.pathname))
  ) {
    return false;
  }
  const to = addressWith(relative(target), {});
  if (to === currentAddress()) return true;
  if (mode === "push") window.history.pushState({}, "", to);
  else window.history.replaceState(ownState(), "", to);
  return true;
}

/** Where Next keeps its page on a history entry. */
const NEXT_PAGE = "__PRIVATE_NEXTJS_INTERNALS_TREE";

/** The page Next holds, as it wrote it on the entry shown. */
export function heldPage(): unknown {
  return (window.history.state as Record<string, unknown> | null)?.[NEXT_PAGE];
}

/**
 * Keeps Back and Forward from asking the server, between the addresses the
 * shell draws itself (`ownPage`, #9423). Next restores the page it stored
 * with an entry. One from before the app last loaded names a page this load
 * doesn't hold, so Next asks the server for it, and after a deploy the
 * answer loads the whole app. The shell draws by the address alone, so such
 * an entry is given the page Next holds now (`held`), and Next hears of
 * that one. Returns how to stop.
 */
export function keepOwnPagesOnBack(
  ownPage: (pathname: string) => boolean,
  held: () => unknown,
): () => void {
  let handingOn = false;
  const onPop = (event: PopStateEvent) => {
    if (handingOn || !ownPage(window.location.pathname)) return;
    const state = event.state as Record<string, unknown> | null;
    const page = held();
    if (!state?.__NA || page === undefined) return;
    event.stopImmediatePropagation();
    const now = { ...state, [NEXT_PAGE]: page };
    // It carries Next's mark, so this write passes its router by.
    window.history.replaceState(now, "");
    handingOn = true;
    window.dispatchEvent(new PopStateEvent("popstate", { state: now }));
    handingOn = false;
  };
  window.addEventListener("popstate", onPop, true);
  return () => window.removeEventListener("popstate", onPop, true);
}
