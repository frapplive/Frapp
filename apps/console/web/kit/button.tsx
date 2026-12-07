import type { ReactNode } from "react";

import { Link } from "../link.js";

interface ButtonProps {
  /** What pressing it does, or where it lands: "Sign out", "Open the queue". Never "OK" or "Go". */
  children: ReactNode;
  onPress?: () => void;
  /** The quieter, outlined look, for the second thing to do. */
  quiet?: boolean;
  type?: "button" | "submit";
  disabled?: boolean;
}

/** A button that does something on this page. Its label names what. */
export function Button({ children, onPress, quiet = false, type = "button", disabled = false }: ButtonProps) {
  return (
    <button type={type} className={`btn${quiet ? " gh" : ""}`} onClick={onPress} disabled={disabled}>
      {children}
    </button>
  );
}

/** A button that goes somewhere. Its label names where, and it carries the new-tab symbol when that is off the console (link.tsx). */
export function LinkButton({ to, children, quiet = false }: { to: string; children: ReactNode; quiet?: boolean }) {
  return (
    <Link to={to} className={`btn${quiet ? " gh" : ""}`}>
      {children}
    </Link>
  );
}
