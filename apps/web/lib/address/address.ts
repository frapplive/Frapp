/**
 * The web shell's addresses (#6034; `spec/ui/web-dashboard/README.md`
 * § Addresses owns the rules): what one becomes, and what the History API
 * keeps with it. What moves it is `frapp/shell/screen-history.ts`.
 *
 * Next folds `pushState` and `replaceState` into its router, so
 * `useSearchParams` follows a move with no navigation, no server read
 * and no scroll ("Native History API" in Next's linking guide). It does that
 * only for a state object without its own `__NA` mark: one carrying `__NA`
 * passes straight through and the router never hears of the new address.
 * So the state written is ours, minus Next's marks (`ownState`), and Next
 * copies its own back on.
 */

/**
 * A change to the query: a value sets the parameter; `null`, `undefined` or
 * an empty string removes it.
 */
export type AddressChanges = Readonly<
  Record<string, string | null | undefined>
>;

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

/** The current entry's own state, without Next's marks (see the header). */
export function ownState(): Record<string, unknown> {
  const state = window.history.state as Record<string, unknown> | null;
  const own: Record<string, unknown> = { ...state };
  delete own.__NA;
  delete own._N;
  delete own.__PRIVATE_NEXTJS_INTERNALS_TREE;
  return own;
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
