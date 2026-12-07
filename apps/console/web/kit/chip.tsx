import type { ReactNode } from "react";

import { Link } from "../link.js";

interface ChipProps {
  children: ReactNode;
  /** Picked: drawn in gold. */
  on?: boolean;
  /** A chip that is a filter with an address of its own, so Back undoes it. */
  to?: string;
  /** A chip that switches something on this page without an address. */
  onPress?: () => void;
}

/**
 * A chip. With an address or a press it is a filter; with neither it is a
 * plain label, and a label is never a thing to press.
 */
export function Chip({ children, on = false, to, onPress }: ChipProps) {
  const className = `chip${on ? " on" : ""}`;
  if (to !== undefined) {
    return (
      <Link to={to} className={className} current={on}>
        {children}
      </Link>
    );
  }
  if (onPress) {
    return (
      <button type="button" className={className} aria-pressed={on} onClick={onPress}>
        {children}
      </button>
    );
  }
  return <span className={className}>{children}</span>;
}
