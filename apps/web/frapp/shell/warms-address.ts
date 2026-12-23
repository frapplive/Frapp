/**
 * Marks a button that opens one of the shell's addresses, so what it opens
 * starts loading as it is pointed at, as a link's does (`WarmAhead`, #7607).
 */
export function warmsAddress(address: string) {
  return { "data-warm": address };
}
