/**
 * Marks the connection pill so `useGatedDialog` can send keyboard focus to it
 * when a dialog closes onto a now-disabled trigger
 * (`spec/ui/resilience/connection-state.md` / #1753).
 *
 * An attribute, not an id: the pill is mounted twice, in the top bar and
 * floating for the routes with no bar, and only one of them is ever drawn
 * (`connection-pill.tsx`). Focus goes to the one that is.
 *
 * Lives in its own module so `subscription-gate` does not import
 * `connection-pill.tsx` (which reads `useNetwork`) — a spec that mocks
 * `network-provider` would otherwise initialize that mock while the
 * factory's `networkMock` import was still unbound.
 */
export const CONNECTION_PILL_ATTR = "data-connection-pill";
